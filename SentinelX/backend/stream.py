"""A single ordered partition per source. Durable, idempotent local writes, at-least-once outputs."""

import json
import logging
import os
import threading
import time

from confluent_kafka import Consumer, KafkaError, Producer
from confluent_kafka.admin import AdminClient, NewTopic

from backend import pipeline as ml
from backend.store import SOURCES, TOPIC

LOG = logging.getLogger("uvicorn.error")
INBOUND = {TOPIC + "transactions": "live", TOPIC + "replay": "replay"}
TOPICS = [*INBOUND, TOPIC + "scored", TOPIC + "review", TOPIC + "rejected"]
for name in TOPICS:
    ml.published.labels(name)
for source in INBOUND.values():
    for route in ("Routine", "High risk", "Review"):
        ml.processed.labels(source, route)
for stage in ml.ORDER:
    ml.stage_duration.labels(stage)
    for state in ("ok", "failed", "skipped"):
        ml.steps.labels(stage, state)
for kind in ("invalid", "broker_or_processing"):
    ml.errors.labels(kind)
for outcome in ("Legitimate", "Suspicious", "Investigating"):
    ml.reviewed.labels(outcome)


class Stream:
    def __init__(self, store):
        self.store = store
        self.pipe = ml.Pipeline(store)
        self.config = {
            "bootstrap.servers": os.getenv("KAFKA_BOOTSTRAP_SERVERS", "127.0.0.1:9092"),
            "log_level": 2,
        }
        self.enabled = os.getenv("KAFKA_ENABLED", "true").lower() == "true"
        self.producer = None
        self.ready = False
        self.error = None
        self.stop = threading.Event()
        self.play = threading.Event()
        self.cursor = store.query("SELECT count(*) n FROM payments WHERE source='replay'")[0]["n"]
        self.rate = 5
        self.worker = threading.Thread(target=self.run, daemon=True)

    def send(self, topic, key, value):
        producer = self.producer
        if producer is None:
            raise RuntimeError("Kafka is unavailable")
        result = []
        producer.produce(topic, key=key, value=value, on_delivery=lambda err, _: result.append(err))
        until = time.monotonic() + 6
        while not result and time.monotonic() < until:
            producer.poll(0.02)
        if not result or result[0]:
            raise RuntimeError("Kafka did not acknowledge delivery")
        ml.published.labels(topic).inc()

    def flush_outbox(self):
        for event in self.store.query("SELECT * FROM outbox ORDER BY seq LIMIT 100"):
            self.send(event["topic"], event["event_key"], event["body"])
            with self.store.lock, self.store.db:
                self.store.db.execute("DELETE FROM outbox WHERE seq=?", (event["seq"],))

    def consume(self, consumer, msg):
        if msg.error():
            raise RuntimeError(str(msg.error()))
        source = INBOUND[msg.topic()]
        try:
            raw = json.loads(msg.value() or b"")
            self.pipe.run(source, raw)
        except ValueError as exc:
            ml.errors.labels("invalid").inc()
            # Do not log raw payment fields or validation inputs.
            key = f"{msg.topic()}:{msg.partition()}:{msg.offset()}"
            self.send(
                TOPIC + "rejected", key, json.dumps({"event_id": key, "reason": type(exc).__name__})
            )
        self.flush_outbox()
        consumer.commit(message=msg, asynchronous=False)

    def connect(self):
        admin = AdminClient(self.config)
        futures = admin.create_topics(
            [NewTopic(t, num_partitions=1, replication_factor=1) for t in TOPICS], request_timeout=5
        )
        for future in futures.values():
            try:
                future.result()
            except Exception as exc:
                if (
                    not exc.args
                    or not hasattr(exc.args[0], "code")
                    or exc.args[0].code() != KafkaError.TOPIC_ALREADY_EXISTS
                ):
                    raise
        self.producer = Producer(
            {**self.config, "enable.idempotence": True, "message.timeout.ms": 5000, "linger.ms": 2}
        )
        consumer = Consumer(
            {
                **self.config,
                "group.id": os.getenv("KAFKA_GROUP", "sentinelx-v2"),
                "enable.auto.commit": False,
                "auto.offset.reset": "earliest",
                "allow.auto.create.topics": False,
            }
        )
        try:
            consumer.subscribe(list(INBOUND))
            last_tick = next_event = 0
            self.flush_outbox()
            while not self.stop.is_set():
                msg = consumer.poll(0.04)
                if msg is not None:
                    self.consume(consumer, msg)
                now = time.monotonic()
                if now - last_tick > 2:
                    last_tick = now
                    assignment = consumer.assignment()
                    if assignment:
                        consumer.get_watermark_offsets(assignment[0], timeout=2)
                    self.ready = len(assignment) == len(INBOUND)
                    self.error = None
                    ml.connected.set(int(self.ready))
                if self.ready and self.play.is_set() and now >= next_event:
                    if self.cursor >= len(self.store.replay):
                        self.play.clear()
                        continue
                    event = self.store.replay[self.cursor]
                    self.send(TOPIC + "replay", event.transaction_id, event.model_dump_json())
                    self.cursor += 1
                    next_event = now + 1 / self.rate
        finally:
            self.ready = False
            self.producer = None
            ml.connected.set(0)
            consumer.close()

    def run(self):
        while self.enabled and not self.stop.is_set():
            try:
                self.connect()
            except Exception as exc:  # noqa: BLE001 - keep the consumer alive and retry uncommitted work
                self.error = type(exc).__name__
                ml.errors.labels("broker_or_processing").inc()
                LOG.warning("Stream interrupted (%s). Retrying in 4 seconds.", self.error)
                self.stop.wait(4)

    def status(self):
        return {
            "enabled": self.enabled,
            "ready": self.ready,
            "error": self.error,
            "playing": self.play.is_set(),
            "cursor": self.cursor,
            "rate": self.rate,
            "total": len(self.store.replay),
            "latency": getattr(self.pipe, "last_ms", None),
            "stages": self.pipe.stages(),
        }


def monitor(store, stop):
    previous = -1
    while not stop.wait(2):
        version = store.revision
        if previous != version:
            for source in SOURCES:
                store.refresh_metrics(source)
            previous = version
        ml.outstanding.set(store.query("SELECT count(*) n FROM outbox")[0]["n"])

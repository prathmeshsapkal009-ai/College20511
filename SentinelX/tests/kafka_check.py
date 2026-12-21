"""Integration test on the local broker with a unique test namespace and an in-memory DB."""

import json
import os
import time
import uuid

from confluent_kafka import Consumer, TopicPartition
from confluent_kafka.admin import AdminClient
from fastapi.testclient import TestClient

namespace = "sxcheck-" + uuid.uuid4().hex + "."
broker = "127.0.0.1:9092"
os.environ.update(
    KAFKA_ENABLED="true",
    SENTINEL_DB=":memory:",
    KAFKA_TOPIC_PREFIX=namespace,
    KAFKA_BOOTSTRAP_SERVERS=broker,
    KAFKA_GROUP=namespace + "worker",
    REVIEW_FLOOR=".03",
    HIGH_THRESHOLD=".12",
)
from backend import main
from backend.stream import TOPICS


def wait_for(condition, seconds=30):
    until = time.monotonic() + seconds
    while time.monotonic() < until:
        if condition():
            return
        time.sleep(0.2)
    raise AssertionError("Timed out waiting for broker or event")


def test_live():
    with TestClient(main.app) as client:
        wait_for(lambda: main.stream.ready)
        payment = next(
            p
            for p in main.store.replay[:100]
            if client.post("/api/predict", json=p.model_dump(mode="json")).json()["route"] == "Review"
        )
        payment = payment.model_copy(update={"transaction_id": "FRESH-CASE-001"})
        raw = payment.model_dump(mode="json")
        for _ in range(2):
            assert client.post("/api/stream", json=raw).status_code == 202
        main.stream.send(namespace + "transactions", "invalid", "{}")
        reader = Consumer(
            {"bootstrap.servers": broker, "group.id": namespace + "reader", "enable.auto.commit": False}
        )
        try:
            reader.assign(
                [TopicPartition(namespace + t, 0, 0) for t in ("scored", "review", "rejected")]
            )
            received = {}

            def collect():
                msg = reader.poll(1)
                if msg and not msg.error():
                    received[msg.topic()[len(namespace) :]] = json.loads(msg.value())
                return len(received) == 3

            wait_for(collect)
            assert received["review"]["route"] == "Review"
            assert received["review"]["event_id"] == "live:" + payment.transaction_id
            assert received["review"]["probability"] == received["scored"]["probability"]
            assert len(received["review"]["factors"]) == 4
            for suffix in ("scored", "review", "rejected"):
                assert (
                    reader.get_watermark_offsets(TopicPartition(namespace + suffix, 0), timeout=5)[1]
                    == 1
                )
            assert client.get("/api/transactions?source=live&status=Open").json()["total"] == 1
            assert client.get("/api/health").json()["latest"]["live"]["id"] == payment.transaction_id
            assert main.store.query("SELECT id,decision FROM training_cases") == [
                {"id": payment.transaction_id, "decision": "Pending"}
            ]
            print(
                "Kafka passed. One review, one pending training case, one score, one rejection, no duplicate."
            )
        finally:
            reader.close()


if __name__ == "__main__":
    try:
        test_live()
    finally:
        # Only these run-specific test topics are disposable.
        assert all(t.startswith(namespace) for t in TOPICS)
        admin = AdminClient({"bootstrap.servers": broker})
        for job in admin.delete_topics(TOPICS, request_timeout=10).values():
            job.result()

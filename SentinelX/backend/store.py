import hashlib
import json
import os
import sqlite3
from datetime import datetime, timezone
from threading import RLock

import numpy as np
from scipy.stats import ks_2samp

from backend import learning
from backend import pipeline as ml
from ml_engine.database import NOTE_FIELDS, PAYMENT_FIELDS, Postgres, database_url
from ml_engine.features import ROOT, Payment, dataset, encode
from ml_engine.hybrid import ScoringHistory, inputs

SOURCES = ("history", "live", "replay")
TOPIC = os.getenv("KAFKA_TOPIC_PREFIX", "sentinelx.")
SCHEMA = """
CREATE TABLE IF NOT EXISTS payments(
 source TEXT, id TEXT, ts TEXT, customer TEXT, account TEXT, recipient TEXT, device TEXT,
 amount REAL, channel TEXT, category TEXT, probability REAL, route TEXT, status TEXT,
 payload TEXT, vector BLOB, label INTEGER, model TEXT,
 PRIMARY KEY(source,id));
CREATE INDEX IF NOT EXISTS source_time ON payments(source,ts);
CREATE INDEX IF NOT EXISTS cases ON payments(source,status,route);
CREATE TABLE IF NOT EXISTS notes(
 source TEXT, id TEXT, at TEXT, outcome TEXT, remarks TEXT, owner TEXT);
CREATE TABLE IF NOT EXISTS outbox(
 seq INTEGER PRIMARY KEY AUTOINCREMENT, topic TEXT, event_key TEXT, body TEXT);
CREATE TABLE IF NOT EXISTS metadata(version TEXT);
"""
FIELDS = "id,ts,customer,account,recipient,device,amount,channel,category,probability,route,status,model"
INSERT = f"INSERT INTO payments ({PAYMENT_FIELDS}) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)"


def record(source, p, x, prob, risk, signals, label=None):
    return (
        source,
        p.transaction_id,
        p.timestamp_ist.isoformat(),
        p.customer_id,
        p.account_id,
        p.recipient_id,
        p.device_id,
        p.amount_inr,
        p.channel,
        p.spending_category,
        float(prob),
        risk,
        "Clear" if risk == "Routine" else "Pending",
        p.model_dump_json(),
        x.tobytes(),
        label,
        ml.MODEL["version"],
        json.dumps(signals, separators=(",", ":")),
    )


class Store:
    def __init__(self, path=None):
        default = ROOT / "runtime" / "sentinelx.db"
        default.parent.mkdir(exist_ok=True)
        self.lock = RLock()
        url = database_url() if path is None else ""
        self.postgres = bool(url)
        if self.postgres:
            self.db = Postgres(url)
            legacy = os.getenv("SENTINEL_IMPORT_SQLITE")
            if legacy:
                self.db.import_legacy(legacy)
        else:
            self.db = sqlite3.connect(path or os.getenv("SENTINEL_DB", default), check_same_thread=False)
            self.db.row_factory = sqlite3.Row
            self.db.execute("PRAGMA journal_mode=WAL")
            self.db.executescript(SCHEMA + learning.SCHEMA)
            if "signals" not in {r["name"] for r in self.db.execute("PRAGMA table_info(payments)")}:
                self.db.execute("ALTER TABLE payments ADD COLUMN signals TEXT")
        self.training_patterns = set()
        self.histories = {"live": ScoringHistory(), "replay": ScoringHistory()}
        self.replay = []
        self.reference = []
        self.drift = {}
        self.latest_review = {}
        self.revision = 0
        self.seed()
        for source, history in self.histories.items():
            for row in self.db.execute(
                "SELECT payload FROM payments WHERE source=? ORDER BY rowid", (source,)
            ):
                history.observe(Payment.model_validate_json(row["payload"]))
            latest = self.query(
                "SELECT id,source,route FROM payments WHERE source=? AND route!='Routine' ORDER BY ts DESC LIMIT 1",
                (source,),
            )
            if latest:
                self.latest_review[source] = latest[0]
        for source in SOURCES:
            self.refresh_metrics(source)

    def seed(self):
        with (ROOT / "Fraud_detection.csv").open("rb") as dataset_file:
            csv_version = hashlib.file_digest(dataset_file, "sha256").hexdigest()
        version = json.dumps(
            [ml.MODEL["version"], ml.MODEL["scale"], ml.MODEL["offset"], csv_version,
             ml.FLOOR, ml.HIGH, ml.DETECTOR.report["version"]]
        )
        rebuild = not self.db.execute("SELECT 1 FROM metadata WHERE version=?", (version,)).fetchone()
        h = ScoringHistory()
        batch = []

        def save():
            probabilities = ml.predict([row[1] for row in batch])
            anomalies = ml.DETECTOR.score([row[3] for row in batch])
            rows = (record("history", p, x, prob, *ml.DETECTOR.decide(prob, score, network, ml.FLOOR, ml.HIGH), y)
                    for (p, x, y, _, network), prob, score in zip(batch, probabilities, anomalies))
            if self.postgres:
                self.db.copy_rows("payments", rows)
            else:
                self.db.executemany(INSERT, rows)
            batch.clear()

        with self.db:
            if rebuild:
                self.db.execute("DELETE FROM payments WHERE source='history'")
                self.db.execute("DELETE FROM metadata")
            for p, label in dataset():
                if p.timestamp_ist.month == 1:
                    self.training_patterns.add(learning.signature(p))
                if p.timestamp_ist.month == 2:
                    self.reference.append(p.amount_inr)
                if p.timestamp_ist.month < 3:
                    self.histories["replay"].observe(p)
                else:
                    self.replay.append(p)
                if rebuild:
                    features = h.features(p)
                    batch.append((p, encode(features, ml.MODEL["columns"]), label, inputs(features), h.network(p)))
                    h.observe(p)
                    if len(batch) >= 4000:
                        save()
            if rebuild:
                if batch:
                    save()
                self.db.execute("""UPDATE payments SET status=(SELECT outcome FROM notes n
                    WHERE n.source='history' AND n.id=payments.id ORDER BY n.rowid DESC LIMIT 1)
                    WHERE source='history' AND id IN (SELECT id FROM notes WHERE source='history')""")
                self.db.execute("INSERT INTO metadata VALUES(?)", (version,))

    def query(self, sql, params=()):
        with self.lock:
            return [dict(row) for row in self.db.execute(sql, params)]

    def is_duplicate(self, source, p):
        row = self.db.execute(
            "SELECT payload FROM payments WHERE source=? AND id=?", (source, p.transaction_id)
        ).fetchone()
        if row and row["payload"] != p.model_dump_json():
            raise ValueError("Transaction ID reused with different data")
        return row is not None

    def save_event(self, source, state):
        p, prob = state["payment"], state["prob"]
        key = source + ":" + p.transaction_id
        event = dict(
            event_id=key,
            source=source,
            transaction_id=p.transaction_id,
            timestamp=p.timestamp_ist.isoformat(),
            probability=prob,
            route=state["route"],
            model=ml.MODEL["version"],
            factors=state["why"],
            signals=state["signals"],
        )
        topics = ["scored"]
        if state["route"] != "Routine":
            topics.append("review")
        with self.db:
            self.db.execute(INSERT, record(source, p, state["x"], prob, state["route"], state["signals"]))
            if source == "live":
                reasons = []
                if state["route"] != "Routine":
                    reasons.extend(state["signals"]["triggers"])
                if learning.signature(p) not in self.training_patterns:
                    reasons.append("Unseen combination")
                if reasons:
                    learning.capture(
                        self.db, p.transaction_id, " · ".join(reasons), encode(state["features"])
                    )
            self.db.executemany(
                "INSERT INTO outbox(topic,event_key,body) VALUES(?,?,?)",
                [(TOPIC + name, key, json.dumps(event)) for name in topics],
            )
        if state["route"] != "Routine":
            self.latest_review[source] = {
                "id": p.transaction_id,
                "source": source,
                "route": state["route"],
            }
        self.revision += 1

    def feedback(self, source, key, decision):
        with self.lock, self.db:
            result = self.db.execute(
                "UPDATE payments SET status=? WHERE source=? AND id=?", (decision.outcome, source, key)
            )
            if not result.rowcount:
                return False
            self.db.execute(
                f"INSERT INTO notes ({NOTE_FIELDS}) VALUES(?,?,?,?,?,?)",
                (
                    source,
                    key,
                    datetime.now(timezone.utc).isoformat(),
                    decision.outcome,
                    decision.remarks,
                    decision.owner,
                ),
            )
            ml.reviewed.labels(decision.outcome).inc()
            self.revision += 1
        return True

    def refresh_metrics(self, source):
        counts = self.query(
            """SELECT route,count(*) n FROM payments WHERE source=?
                            AND status IN ('Pending','Investigating') GROUP BY route""",
            (source,),
        )
        for risk in ("Review", "High risk", "Routine"):
            ml.pending.labels(source, risk).set(sum(r["n"] for r in counts if r["route"] == risk))
        current = [
            r["amount"]
            for r in self.query(
                "SELECT amount FROM payments WHERE source=? ORDER BY ts DESC LIMIT 2000", (source,)
            )
        ]
        result = ks_2samp(self.reference, current) if len(current) >= 30 else None
        self.drift[source] = dict(
            reference=len(self.reference),
            current=len(current),
            mean_reference=float(np.mean(self.reference)),
            mean=float(np.mean(current)) if current else None,
            ks=float(result.statistic) if result else None,
            p=float(result.pvalue) if result else None,
        )
        if result:
            ml.drift.labels(source).set(result.statistic)
        ml.outstanding.set(self.query("SELECT count(*) n FROM outbox")[0]["n"])

"""Private review queue for live payment examples. Public feedback cannot label a case."""

import json
from datetime import UTC, datetime
from typing import Annotated, Literal

import numpy as np
from fastapi import HTTPException, Security
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field

from backend import pipeline as ml
from ml_engine.access import authorized

SCHEMA = """
CREATE TABLE IF NOT EXISTS training_cases(
 id TEXT PRIMARY KEY,reason TEXT NOT NULL, saved TEXT NOT NULL, features TEXT NOT NULL,
 decision TEXT NOT NULL DEFAULT 'Pending' CHECK(decision IN ('Pending','Fraud','Legitimate','Excluded')),
 revision INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS training_audit(
 id TEXT,revision INTEGER,at TEXT NOT NULL,decision TEXT NOT NULL,reviewer TEXT NOT NULL,
 evidence TEXT NOT NULL, PRIMARY KEY(id,revision));
CREATE INDEX IF NOT EXISTS training_by_state ON training_cases(decision,saved);
"""

Status = Literal["Pending", "Fraud", "Legitimate", "Excluded"]
bearer = HTTPBearer(auto_error=False)


def require_operator(auth: Annotated[HTTPAuthorizationCredentials | None, Security(bearer)]):
    if not auth or not authorized(auth.credentials):
        raise HTTPException(
            401, "A valid training key is required.", headers={"WWW-Authenticate": "Bearer"}
        )


class Verdict(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    decision: Status
    reviewer: str = Field(min_length=1, max_length=80)
    evidence: str = Field(min_length=1, max_length=1200)
    revision: int = Field(ge=0)


def signature(p):
    return p.channel, p.payment_type, p.device_type, p.spending_category


def now():
    return datetime.now(UTC).isoformat()


def capture(db, key, reason, features):
    # Only live payments can be candidates. Replayed CSV IDs cannot cross the holdout boundary.
    return db.execute(
        """INSERT INTO training_cases(id,reason,saved,features)
        SELECT ?,?,?,? WHERE NOT EXISTS
        (SELECT 1 FROM payments WHERE source='history' AND id=?)
        ON CONFLICT(id) DO NOTHING""",
        (key, reason, now(), json.dumps(features, allow_nan=False), key),
    ).rowcount


def nominate(store, key):
    with store.lock, store.db:
        row = store.db.execute(
            "SELECT model,vector,payload FROM payments WHERE source='live' AND id=?", (key,)
        ).fetchone()
        if not row:
            raise HTTPException(404, "Choose a payment from Kafka live.")
        if store.db.execute("SELECT 1 FROM training_cases WHERE id=?", (key,)).fetchone():
            return {"saved": False}
        model = ml.MODEL
        if row["model"] != model["version"]:
            archive = ml.archived_booster(row["model"])
            if not archive:
                raise HTTPException(409, "Original feature schema unavailable.")
            model = archive[0]
        features = dict(
            zip(model["columns"], np.frombuffer(row["vector"], np.float32).tolist(), strict=True)
        )
        p = json.loads(row["payload"])
        for prefix, field in (
            ("Channel", "channel"),
            ("Device", "device_type"),
            ("Category", "spending_category"),
            ("Recipient", "recipient_type"),
            ("Payment", "payment_type"),
        ):
            features[prefix + " = " + p[field]] = 1
        if not capture(store.db, key, "Analyst nomination", features):
            raise HTTPException(409, "Historical dataset IDs are excluded from new training cases.")
        return {"saved": True}


def listing(store, status, offset):
    with store.lock:
        totals = {
            r["decision"]: r["n"]
            for r in store.query("SELECT decision,count(*) AS n FROM training_cases GROUP BY decision")
        }
        rows = store.query(
            """SELECT c.id,c.reason,c.saved,c.decision,c.revision,p.amount,p.ts,p.channel,
            p.route,p.probability,p.model,a.at,a.reviewer,a.evidence
            FROM training_cases c JOIN payments p ON p.id=c.id AND p.source='live'
            LEFT JOIN training_audit a ON a.id=c.id AND a.revision=c.revision
            WHERE c.decision=? ORDER BY c.saved DESC,c.id LIMIT 20 OFFSET ?""",
            (status, offset),
        )
    return {"counts": totals, "cases": rows}


def decide(store, key, verdict):
    with store.lock, store.db:
        row = store.db.execute(
            "SELECT decision,revision FROM training_cases WHERE id=?", (key,)
        ).fetchone()
        if not row:
            raise HTTPException(404, "Training case unavailable.")
        if row["revision"] != verdict.revision:
            raise HTTPException(
                409, "Another review was saved. Refresh and review the current decision."
            )
        if (row["decision"] == "Pending") == (verdict.decision == "Pending"):
            raise HTTPException(409, "Reopen a decided case before assigning a new outcome.")
        change = store.db.execute(
            "UPDATE training_cases SET decision=?,revision=revision+1 WHERE id=? AND revision=?",
            (verdict.decision, key, verdict.revision),
        )
        if change.rowcount != 1:
            raise HTTPException(409, "Training case changed. Refresh before continuing.")
        store.db.execute(
            "INSERT INTO training_audit VALUES(?,?,?,?,?,?)",
            (key, verdict.revision + 1, now(), verdict.decision, verdict.reviewer, verdict.evidence),
        )
    return {"decision": verdict.decision}

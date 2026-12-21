"""Offline candidate training with authorized, explicitly labeled live examples."""

import json
import os
import sqlite3
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
from dotenv import load_dotenv

from ml_engine.access import authorized
from ml_engine.database import connect, database_url
from ml_engine.features import ROOT, History, dataset, encode
from ml_engine.train import classifier, training_backend


def train_approved(token, device="cuda", db_path=None, out=None):
    if not authorized(token):
        raise PermissionError("A valid training key is required.")
    load_dotenv(ROOT / ".env")
    url = database_url() if db_path is None else ""
    if url:
        db = connect(url, read_only=True)
    else:
        database = Path(db_path or os.getenv("SENTINEL_DB", ROOT / "runtime/sentinelx.db"))
        if not database.is_file():
            raise ValueError("Start the dashboard to create the training case library.")
        db = sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)
        db.row_factory = sqlite3.Row
    try:
        rows = db.execute("""SELECT c.features, c.decision
          FROM training_cases c JOIN payments p ON p.source='live' AND c.id=p.id
          JOIN training_audit a ON c.id=a.id AND c.revision=a.revision AND c.decision=a.decision
          WHERE c.decision IN ('Fraud','Legitimate')
          AND NOT EXISTS (SELECT 1 FROM payments h WHERE h.source='history' AND h.id=p.id)
          ORDER BY p.ts,c.id""").fetchall()
    finally:
        db.close()
    if not rows:
        raise ValueError("No verified live examples. The active model is unchanged.")
    # Use the same baseline training period. Calibration and holdout dates predate the
    # new labels and cannot validate this candidate. Keep it out of production.
    hist = History()
    examples = []
    labels = []
    for p, y in dataset():
        if p.timestamp_ist.month != 1:
            break
        examples.append(encode(hist.features(p)))
        labels.append(y)
        hist.observe(p)
    for row in rows:
        examples.append(json.loads(row["features"]))
        labels.append(int(row["decision"] == "Fraud"))
    columns = sorted({name for row in examples for name in row})
    matrix = np.asarray([[row.get(k, 0) for k in columns] for row in examples], dtype=np.float32)
    current = json.loads((ROOT / "models/model.json").read_text(encoding="utf-8"))
    params = current["training"]
    model = classifier(params["depth"], params["weight"], params["rounds"], device)
    model.fit(matrix, np.array(labels))
    report = {
        "status": "Awaiting independent calibration and validation",
        "base_version": current["version"],
        "training": training_backend(model, device),
        "approved_fraud": sum(row["decision"] == "Fraud" for row in rows),
        "approved_legitimate": sum(row["decision"] == "Legitimate" for row in rows),
        "examples": len(labels),
        "columns": columns,
    }
    destination = Path(out or ROOT / "runtime" / "candidates") / datetime.now(UTC).strftime(
        "%Y%m%dT%H%M%S%fZ"
    )
    destination.mkdir(parents=True, exist_ok=False)
    model.get_booster().save_model(destination / "candidate.ubj")
    (destination / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(
        f"Saved candidate in {destination} using {len(rows)} authorized live examples. Active model unchanged."
    )
    return report

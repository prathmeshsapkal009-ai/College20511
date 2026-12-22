"""Streaming scoring DAG. Historical batch scoring uses the same feature and model code."""

import hashlib
import json
import math
import os
import re
from functools import lru_cache
from graphlib import TopologicalSorter
from time import perf_counter

import numpy as np
import xgboost as xgb
from dotenv import load_dotenv
from prometheus_client import Counter, Gauge, Histogram
from scipy.special import expit

from ml_engine.features import ROOT, Payment, encode
from ml_engine.hybrid import Detector, inputs

load_dotenv(ROOT / ".env")


def load_booster(directory, expected=None):
    model = json.loads((directory / "model.json").read_text(encoding="utf-8"))
    binary = (directory / "xgboost.ubj").read_bytes()
    version = hashlib.sha256(binary).hexdigest()[:10]
    if version != model["version"] or (expected is not None and version != expected):
        raise RuntimeError("Booster and metadata do not match.")
    booster = xgb.Booster()
    booster.load_model(bytearray(binary))
    booster.set_param({"device": "cpu", "nthread": 1})
    return model, booster


@lru_cache(maxsize=3)
def archived_booster(version):
    if not re.fullmatch(r"[a-f0-9]{10}", version):
        return None
    try:
        return load_booster(ROOT / "models" / "archive" / version, version)
    except (OSError, ValueError, RuntimeError, KeyError, xgb.core.XGBoostError):
        return None


MODEL, BOOSTER = load_booster(ROOT / "models")
DETECTOR = Detector(MODEL)
FLOOR = float(os.getenv("REVIEW_FLOOR", MODEL["floor"]))
HIGH = float(os.getenv("HIGH_THRESHOLD", MODEL["high"]))
if not 0 <= FLOOR < HIGH <= 1:
    raise ValueError("Require 0 <= REVIEW_FLOOR < HIGH_THRESHOLD <= 1")

DAG = {
    "Validate": (),
    "History": ("Validate",),
    "XGBoost": ("History",),
    "Isolation Forest": ("History",),
    "NetworkX": ("History",),
    "Route": ("XGBoost", "Isolation Forest", "NetworkX"),
    "Tree SHAP": ("XGBoost",),
    "Persist": ("Route", "Tree SHAP"),
}


def compile_dag(graph):
    """Validate declared nodes and group tasks that have the same readiness boundary."""
    if not graph:
        raise ValueError("The scoring graph cannot be empty")
    for name, parents in graph.items():
        if len(set(parents)) != len(parents) or not set(parents).issubset(graph):
            raise ValueError(f"Invalid dependencies for {name}")
    sorter = TopologicalSorter(graph)
    sorter.prepare()  # Raises CycleError before a consumer can start.
    levels = []
    while sorter.is_active():
        available = set(sorter.get_ready())
        ready = tuple(name for name in graph if name in available)
        levels.append(ready)
        sorter.done(*ready)
    return tuple(levels)


LEVELS = compile_dag(DAG)
ORDER = tuple(name for level in LEVELS for name in level)
stage_duration = Histogram(
    "sentinel_stage_seconds",
    "Execution time per scoring stage",
    ["stage"],
    buckets=(0.00001, 0.00005, 0.0001, 0.0005, 0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.5, 1),
)
steps = Counter("sentinel_stage", "DAG executions", ["stage", "result"])
latency = Histogram(
    "sentinel_scoring_seconds",
    "DAG processing latency",
    ["source"],
    buckets=(0.001, 0.002, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5),
)
processed = Counter("sentinel_payments", "Unique streamed payments", ["source", "route"])
pending = Gauge("sentinel_pending", "Pending review cases", ["source", "route"])
drift = Gauge("sentinel_amount_ks", "Amount KS vs February", ["source"])
connected = Gauge("sentinel_kafka_connected", "Kafka consumer assigned and polling")
errors = Counter("sentinel_stream_errors", "Kafka errors by type", ["kind"])
reviewed = Counter("sentinel_decisions", "Human decisions", ["outcome"])
published = Counter("sentinel_published", "Events sent to Kafka", ["topic"])
outstanding = Gauge("sentinel_outbox", "Unpublished Kafka events")
for metric in ("precision", "recall", "f1", "average_precision"):
    val = MODEL["test"]["combined"].get(metric, MODEL["test"].get(metric))
    Gauge("sentinel_holdout_" + metric, "March test set, original thresholds").set(val)
for queue in ("high", "combined"):
    results = MODEL["test"][queue]
    Gauge(
        "sentinel_holdout_" + queue + "_accuracy", "March test set, original thresholds"
    ).set((results["tp"] + results["tn"]) / MODEL["split"]["test"])


def predict(matrix):
    raw = BOOSTER.inplace_predict(np.asarray(matrix, dtype=np.float32), predict_type="margin")
    return expit(raw.astype(float) * MODEL["scale"] + MODEL["offset"])


def route(prob):
    if prob >= HIGH:
        return "High risk"
    if prob >= FLOOR:
        return "Review"
    return "Routine"


def explain(vector, version=None):
    """Explain the original event with the booster and calibration that produced its score."""
    model, booster = MODEL, BOOSTER
    if version is not None and version != MODEL["version"]:
        archived = archived_booster(version)
        if not archived:
            return None
        model, booster = archived
    if len(vector) != len(model["columns"]):
        raise ValueError("Feature count does not match this model")
    x = xgb.DMatrix(vector.reshape(1, -1), nthread=1)
    values = booster.predict(x, pred_contribs=True, approx_contribs=False)[0].astype(float)
    values *= model["scale"]
    base = values[-1] + model["offset"]
    items = [
        {"feature": k, "value": float(v), "impact": float(i)}
        for k, v, i in zip(model["columns"], vector, values[:-1])
    ]
    items.sort(key=lambda i: -abs(i["impact"]))
    return {"base": float(base), "factors": items, "probability": float(expit(base + sum(values[:-1])))}


class Pipeline:
    def __init__(self, store):
        self.store = store
        self.counts = dict.fromkeys(ORDER, 0)
        self.failures = dict.fromkeys(ORDER, 0)
        self.skipped = dict.fromkeys(ORDER, 0)
        self.last_duration = dict.fromkeys(ORDER)
        self.last_result = dict.fromkeys(ORDER, "waiting")

    def stages(self):
        """One consistent snapshot across the split and join, without payment data."""
        with self.store.lock:
            return [
                {
                    "name": name,
                    "parents": DAG[name],
                    "count": self.counts[name],
                    "failed": self.failures[name],
                    "skipped": self.skipped[name],
                    "last_result": self.last_result[name],
                    "last_ms": self.last_duration[name],
                }
                for name in ORDER
            ]

    def _execute(self, handlers):
        if handlers.keys() != DAG.keys():
            raise RuntimeError("Scoring handlers do not match the graph")
        # Run each ready group serially on the ordered Kafka consumer. A failed group
        # cannot release its successors. A duplicate stops deliberately at Validate.
        remaining = set(ORDER)
        try:
            for level in LEVELS:
                for name in level:
                    remaining.remove(name)
                    started = perf_counter()
                    try:
                        proceed = handlers[name]()
                    except Exception:
                        self.failures[name] += 1
                        self.last_result[name] = "failed"
                        steps.labels(name, "failed").inc()
                        raise
                    finally:
                        duration = perf_counter() - started
                        self.last_duration[name] = round(duration * 1000, 3)
                        stage_duration.labels(name).observe(duration)
                    self.counts[name] += 1
                    self.last_result[name] = "ok"
                    steps.labels(name, "ok").inc()
                    if proceed is False:
                        return False
            return True
        finally:
            for name in remaining:
                self.skipped[name] += 1
                self.last_result[name] = "skipped"
                self.last_duration[name] = None
                steps.labels(name, "skipped").inc()

    def run(self, source, raw):
        """Run on the single Kafka consumer. Mutate history only after the durable commit."""
        with self.store.lock, latency.labels(source).time():
            start = perf_counter()
            history = self.store.histories[source]
            state = {}

            def validate():
                p = Payment.model_validate(raw)
                state["payment"] = p
                return not self.store.is_duplicate(source, p)

            def features():
                state["features"] = history.features(state["payment"])
                state["x"] = encode(state["features"], MODEL["columns"])

            def score():
                state["prob"] = float(predict([state["x"]])[0])

            def classify():
                state["route"], state["signals"] = DETECTOR.decide(
                    state["prob"], state["anomaly"], state["network"], FLOOR, HIGH
                )

            def evidence():
                explanation = explain(state["x"])
                if not math.isclose(explanation["probability"], state["prob"], abs_tol=1e-5):
                    raise RuntimeError("Tree SHAP explanation does not match the score")
                state["why"] = explanation["factors"][:4]

            def persist():
                self.store.save_event(source, state)
                history.observe(state["payment"])
                processed.labels(source, state["route"]).inc()

            handlers = {
                "Validate": validate,
                "History": features,
                "XGBoost": score,
                "Isolation Forest": lambda: state.update(anomaly=DETECTOR.score([inputs(state["features"])])[0]),
                "NetworkX": lambda: state.update(network=history.network(state["payment"])),
                "Route": classify,
                "Tree SHAP": evidence,
                "Persist": persist,
            }
            if not self._execute(handlers):
                return False
            self.last_ms = round((perf_counter() - start) * 1000, 2)
            return True

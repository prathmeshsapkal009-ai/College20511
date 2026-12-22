"""Point-in-time network signals and portable Isolation Forest inference."""

import hashlib
import json
from collections import deque
from io import BytesIO

import networkx as nx
import numpy as np

from ml_engine.features import DAY, ROOT, History

# Numeric inputs available at scoring time. No labels, entity IDs or model predictions.
FEATURES = (
    "Amount (INR)", "Amount vs usual", "Amount vs previous", "Account age (days)",
    "Outside home city", "Night payment", "Change of phone", "New device away from home",
    "Payments in 10 min", "Payments in 1 hour", "Payments in 24 hours", "Spend in 24 hours",
    "New city within 24 hours", "Device change within 10 min", "Recipient change within 10 min",
    "New recipient", "Other senders in 7 days", "Recipient payments in 24 hours",
    "Recipient shared-phone activity", "Recipient phone changes in 7 days",
)
POLICY = "network-7d-v1"


def inputs(features):
    return [features[key] for key in FEATURES]


class ScoringHistory(History):
    """One graph per source. Only observe() changes it, never a preview or failed payment."""

    def __init__(self):
        super().__init__()
        self.graph = nx.Graph()
        self.expiry = deque()

    def network(self, p):
        cutoff = p.timestamp_ist.timestamp() - 7 * DAY
        customer = ("customer", p.customer_id)

        def others(node):
            return {
                n for n, edge in self.graph[node].items()
                if n != customer and edge["last"] >= cutoff
            } if node in self.graph else set()

        phone = others(("phone", p.device_id)) if p.device_type in ("Android", "iOS") else set()
        senders = others(("person", p.recipient_id)) if p.recipient_type == "Individual" else set()
        return {
            "phone_users": len(phone),
            "other_senders": len(senders),
            "common_customers": len(phone & senders),
            "flagged": bool(phone) or len(senders) >= 3,
        }

    def observe(self, p):
        super().observe(p)
        now = p.timestamp_ist.timestamp()
        while self.expiry and self.expiry[0][0] < now - 7 * DAY:
            when, a, b = self.expiry.popleft()
            if self.graph.has_edge(a, b) and self.graph[a][b]["last"] == when:
                self.graph.remove_edge(a, b)
                for node in (a, b):
                    if self.graph.degree(node) == 0:
                        self.graph.remove_node(node)
        customer = ("customer", p.customer_id)
        nodes = []
        if p.device_type in ("Android", "iOS"):
            nodes.append(("phone", p.device_id))
        if p.recipient_type == "Individual":
            nodes.append(("person", p.recipient_id))
        for node in nodes:
            self.graph.add_edge(customer, node, last=now)
            self.expiry.append((now, customer, node))


def scores(trees, rows):
    """Traverse sklearn's exported trees in parallel, chunking large uploads."""
    data = np.asarray(rows, dtype=np.float32)
    if data.ndim != 2 or data.shape[1] != len(FEATURES) or not np.isfinite(data).all():
        raise ValueError("Invalid anomaly features")
    result = np.empty(len(data))
    for start in range(0, len(data), 1024):
        batch = data[start:start + 1024]
        indices = np.arange(len(batch))[:, None]
        node = np.broadcast_to(trees["roots"], (len(batch), len(trees["roots"])))
        for _ in range(int(trees["depth"])):
            left = batch[indices, trees["feature"][node]] <= trees["threshold"][node]
            node = np.where(left, trees["left"][node], trees["right"][node])
        result[start:start + len(batch)] = np.exp2(-trees["path"][node].mean(axis=1))
    return result


def combine(prob, anomaly, network, floor, high, cutoff, version):
    base = "High risk" if prob >= high else "Review" if prob >= floor else "Routine"
    triggers = []
    if base != "Routine":
        triggers.append("XGBoost")
    if anomaly >= cutoff:
        triggers.append("Isolation Forest")
    if network["flagged"]:
        triggers.append("NetworkX")
    route = "Review" if base == "Routine" and triggers else base
    return route, {
        "version": version, "base_route": base, "triggers": triggers,
        "anomaly_score": float(anomaly), "anomaly_threshold": cutoff, "network": network,
    }


class Detector:
    def __init__(self, model, directory=ROOT / "models"):
        raw = (directory / "isolation.npz").read_bytes()
        with np.load(BytesIO(raw), allow_pickle=False) as file:
            self.report = json.loads(file["report"].item())
            self.trees = {k: file[k] for k in file.files if k != "report"}
        if (self.report["xgboost"] != model["version"] or self.report["features"] != list(FEATURES)
                or self.report["policy"] != POLICY):
            raise RuntimeError("Incompatible detector. Run python -m ml_engine.hybrid_train")
        self.report["version"] = hashlib.sha256(raw).hexdigest()[:12]

    def decide(self, prob, anomaly, network, floor, high):
        return combine(prob, anomaly, network, floor, high,
                       self.report["threshold"], self.report["version"])

    def score(self, rows):
        return scores(self.trees, rows)

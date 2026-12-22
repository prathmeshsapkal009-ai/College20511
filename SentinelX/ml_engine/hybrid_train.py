"""Fit the behavioral detector and measure extra reviews against frozen XGBoost predictions."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import xgboost as xgb
from scipy.special import expit
from sklearn.ensemble import IsolationForest

from ml_engine.features import ROOT, dataset, encode
from ml_engine.hybrid import FEATURES, POLICY, ScoringHistory, inputs, scores

# Aim for one extra anomaly review per 100 otherwise routine validation payments.
TAIL = 0.01


def expected_path(n):
    n = np.asarray(n, dtype=float)
    return np.where(n <= 1, 0, np.where(n == 2, 1,
        2 * (np.log(np.maximum(n - 1, 1)) + np.euler_gamma) - 2 * (n - 1) / np.maximum(n, 1)))


def fit_forest(rows):
    """Return numeric arrays only. No pickled Python objects are loaded by the API."""
    if len(rows) < 2:
        raise ValueError("Isolation Forest requires at least two legitimate examples")
    forest = IsolationForest(n_estimators=128, max_samples=min(256, len(rows)),
                             random_state=14, n_jobs=1).fit(rows)
    parts = {name: [] for name in ("feature", "threshold", "left", "right", "path")}
    roots, size, depth = [], 0, 0
    for estimator in forest.estimators_:
        tree = estimator.tree_
        roots.append(size)
        depth = max(depth, tree.max_depth)
        # Self-loops leave short paths at their terminal node until the deepest tree finishes.
        idx = np.arange(tree.node_count)
        parts["left"].append(size + np.where(tree.children_left < 0, idx, tree.children_left))
        parts["right"].append(size + np.where(tree.children_right < 0, idx, tree.children_right))
        parts["feature"].append(np.maximum(tree.feature, 0))
        parts["threshold"].append(tree.threshold)
        length = tree.compute_node_depths() - 1 + expected_path(tree.n_node_samples)
        parts["path"].append(length / expected_path(forest.max_samples_))
        size += tree.node_count
    trees = {k: np.concatenate(v) for k, v in parts.items()}
    trees.update(roots=np.asarray(roots), depth=np.asarray(depth))
    return trees, forest


def evaluate(y, baseline, isolated, network):
    flagged = baseline | isolated | network
    extra = flagged & ~baseline
    tp, fp = int(y[flagged].sum()), int((1 - y[flagged]).sum())
    fn, tn = int(y.sum() - tp), int((1 - y).sum() - fp)
    return {
        "tp": tp, "fp": fp, "fn": fn, "tn": tn,
        "precision": tp / max(1, tp + fp), "recall": tp / max(1, tp + fn),
        "accuracy": (tp + tn) / len(y), "f1": 2 * tp / max(1, 2 * tp + fp + fn),
        "additional_reviews": int(extra.sum()), "additional_fraud": int(y[extra].sum()),
        "additional_false_alerts": int((1 - y[extra]).sum()),
        "isolation_extra": int((isolated & ~baseline).sum()),
        "network_extra": int((network & ~baseline).sum()),
        "overlap_extra": int((isolated & network & ~baseline).sum()),
    }


def train_hybrid(directory=ROOT / "models"):
    model = json.loads((directory / "model.json").read_text(encoding="utf-8"))
    booster = xgb.Booster()
    booster.load_model(directory / "xgboost.ubj")
    h = ScoringHistory()
    dates, labels, behavior, network, matrix = [], [], [], [], []
    for payment, label in dataset():
        f = h.features(payment)
        dates.append(payment.timestamp_ist.date().isoformat())
        labels.append(label)
        behavior.append(inputs(f))
        network.append(h.network(payment)["flagged"])
        matrix.append(encode(f, model["columns"]))
        h.observe(payment)
    dates, y = np.asarray(dates), np.asarray(labels)
    fit = (dates < "2025-02-01") & (y == 0)
    valid = (dates >= "2025-02-15") & (dates < "2025-03-01")
    test = dates >= "2025-03-01"
    behavior = np.asarray(behavior, dtype=np.float32)
    network = np.asarray(network)
    trees, forest = fit_forest(behavior[fit])
    anomaly = scores(trees, behavior)
    # Check every exported prediction against the actual scikit-learn implementation.
    np.testing.assert_allclose(anomaly, -forest.score_samples(behavior), rtol=1e-10, atol=1e-12)
    raw = booster.inplace_predict(np.stack(matrix), predict_type="margin").astype(float)
    baseline = expit(model["scale"] * raw + model["offset"]) >= model["floor"]
    cutoff = float(np.quantile(anomaly[valid & ~baseline], 1 - TAIL, method="higher"))
    report = {
        "xgboost": model["version"], "features": list(FEATURES), "policy": POLICY,
        "training_rows": int(fit.sum()), "trees": len(forest.estimators_),
        "threshold": cutoff, "validation_tail": TAIL,
    }
    for name, mask in (("validation", valid), ("test", test)):
        report[name] = evaluate(y[mask], baseline[mask], anomaly[mask] >= cutoff, network[mask])
    with TemporaryDirectory(dir=directory) as tmp:
        archive = Path(tmp) / "isolation.npz"
        np.savez_compressed(archive, report=json.dumps(report), **trees)
        archive.replace(directory / "isolation.npz")
    print(json.dumps({k: v for k, v in report.items() if k != "features"}, indent=2))
    return report


if __name__ == "__main__":
    train_hybrid()

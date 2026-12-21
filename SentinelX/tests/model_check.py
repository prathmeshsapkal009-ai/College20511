"""Reproduce the saved model's validation and holdout results with the original CSV."""

import numpy as np
from sklearn.metrics import average_precision_score, confusion_matrix, roc_auc_score

from backend.pipeline import MODEL, predict
from ml_engine.features import History, dataset, encode
from ml_engine.train import high_threshold


def verify():
    history = History()
    samples = {"validation": [], "test": []}
    for payment, label in dataset():
        if payment.timestamp_ist.date().isoformat() >= "2025-02-15":
            split = "validation" if payment.timestamp_ist.month == 2 else "test"
            features = history.features(payment)
            samples[split].append((encode(features, MODEL["columns"]), label))
        history.observe(payment)

    for split, rows in samples.items():
        assert len(rows) == MODEL["split"][split], "Use the original evaluation dataset"
        matrix, labels = zip(*rows)
        y = np.asarray(labels)
        predictions = predict(matrix)
        report = MODEL[split]
        assert np.isclose(average_precision_score(y, predictions), report["average_precision"])
        assert np.isclose(roc_auc_score(y, predictions), report["roc_auc"])
        if split == "validation":
            assert high_threshold(y, predictions) == MODEL["high"]
            assert report["high"]["recall"] >= MODEL["min_validation_high_recall"]
            best = max(MODEL["validation_ap"], key=lambda row: row["average_precision"])
            assert np.isclose(best["average_precision"], report["average_precision"])
            for field in ("depth", "weight", "rounds", "updater", "device"):
                assert MODEL["training"][field] == best[field]
        for name, cutoff in (("high", MODEL["high"]), ("combined", MODEL["floor"])):
            metrics = report[name]
            flags = predictions >= cutoff
            counts = confusion_matrix(y, flags, labels=[0, 1]).ravel()
            assert list(counts) == [metrics[k] for k in ("tn", "fp", "fn", "tp")]
            assert np.isclose((flags == y).mean(), metrics["accuracy"])
        print(f"Verified {split} metrics for {len(rows):,} payments.")


if __name__ == "__main__":
    verify()

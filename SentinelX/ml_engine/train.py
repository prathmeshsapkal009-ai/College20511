"""Run from the project root with python -m ml_engine.train."""

import argparse
import hashlib
import json
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import xgboost as xgb
from scipy.special import expit
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    average_precision_score,
    brier_score_loss,
    confusion_matrix,
    roc_auc_score,
)

from ml_engine.features import ROOT, History, dataset, encode

# (max depth, positive class weight, tree count). Only January is used for fitting.
CANDIDATES = (
    (2, 1, 165), (2, 1, 250), (2, 2, 150), (2, 3, 160), (2, 3, 220), (2, 3, 300),
    (3, 1, 90), (3, 1, 140), (3, 2, 150), (3, 2, 240), (3, 3, 230),
    (4, 1, 150), (4, 2, 90), (4, 5, 140), (5, 1, 120), (5, 10, 100),
    (6, 1, 70), (6, 2, 100),
)
REVIEW_FLOOR = 0.03
MIN_HIGH_RECALL = 0.30


def metrics(y, prob, threshold):
    tn, fp, fn, tp = map(int, confusion_matrix(y, prob >= threshold, labels=[0, 1]).ravel())
    return {
        "tp": tp,
        "fp": fp,
        "tn": tn,
        "fn": fn,
        "accuracy": (tp + tn) / len(y),
        "recall": tp / max(1, tp + fn),
        "precision": tp / max(1, tp + fp),
        "f1": 2 * tp / max(1, 2 * tp + fp + fn),
    }


def high_threshold(y, prob):
    """Maximize validation accuracy subject to a fraud recall minimum, breaking ties by recall."""
    if len(np.unique(y)) != 2:
        raise ValueError("Validation requires both fraud and legitimate payments")
    # Search the same 0.1 percentage point steps shown to analysts.
    cuts = np.arange(int(REVIEW_FLOOR * 1000) + 1, 1001) / 1000
    positives = np.sort(prob[y == 1])
    negatives = np.sort(prob[y == 0])
    tp = len(positives) - np.searchsorted(positives, cuts)
    tn = np.searchsorted(negatives, cuts)
    eligible = tp >= MIN_HIGH_RECALL * len(positives)
    if not eligible.any():
        raise ValueError("No high-risk threshold met the validation recall target")
    return float(cuts[eligible][(tp + tn)[eligible].argmax()])


def evaluate(y, prob, high):
    return {
        "average_precision": float(average_precision_score(y, prob)),
        "roc_auc": float(roc_auc_score(y, prob)),
        "brier": float(brier_score_loss(y, prob)),
        "high": metrics(y, prob, high),
        "combined": metrics(y, prob, REVIEW_FLOOR),
    }


def training_backend(model, requested):
    """Verify the running booster, since XGBoost can fall back to CPU when no GPU is visible."""
    config = json.loads(model.get_booster().save_config())["learner"]
    device = config["generic_param"]["device"]
    trainer = config["gradient_booster"]["gbtree_train_param"]
    updater = trainer["updater"]
    if requested == "cuda" and (device.split(":")[0] != "cuda" or "grow_gpu_hist" not in updater):
        raise RuntimeError(
            f"CUDA training requested but XGBoost used {device} ({updater}). "
            "Check the NVIDIA driver and CUDA-enabled XGBoost installation. "
            "To train on CPU explicitly, pass --device cpu."
        )
    return {"device": device, "updater": updater, "tree_method": trainer["tree_method"]}


def save_model(model, report, out, *, with_isolation=False):
    """Stage both files before replacing them. Keep the previous booster for older Kafka cases."""
    out.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=out) as staging:
        tmp = Path(staging)
        booster = tmp / "xgboost.ubj"
        model.get_booster().save_model(booster)
        report["version"] = hashlib.sha256(booster.read_bytes()).hexdigest()[:10]
        metadata = tmp / "model.json"
        metadata.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        if with_isolation:
            from ml_engine.hybrid_train import train_hybrid

            train_hybrid(tmp)
        if (out / booster.name).exists() and (out / metadata.name).exists():
            version = hashlib.sha256((out / booster.name).read_bytes()).hexdigest()[:10]
            if version != report["version"]:
                previous = json.loads((out / metadata.name).read_text(encoding="utf-8"))
                if previous["version"] != version:
                    raise RuntimeError(
                        "Existing booster and metadata do not match. No model was replaced."
                    )
                archive = out / "archive" / version
                archive.mkdir(exist_ok=True, parents=True)
                for name in (booster.name, metadata.name):
                    shutil.copy2(out / name, archive / name)
        booster.replace(out / booster.name)
        metadata.replace(out / metadata.name)
        if with_isolation:
            (tmp / "isolation.npz").replace(out / "isolation.npz")


def classifier(depth, weight, rounds, device):
    return xgb.XGBClassifier(
        n_estimators=rounds,
        max_depth=depth,
        learning_rate=0.06,
        subsample=0.85,
        colsample_bytree=0.85,
        reg_lambda=4,
        min_child_weight=4,
        scale_pos_weight=weight,
        tree_method="hist",
        device=device,
        random_state=14,
        n_jobs=3,
    )


def train(device="cuda", out=ROOT / "models"):
    if device not in ("cuda", "cpu"):
        raise ValueError("Choose cuda or cpu")
    if device == "cuda" and not xgb.build_info().get("USE_CUDA"):
        raise RuntimeError(
            "This XGBoost build lacks CUDA support. Install a CUDA build or pass --device cpu."
        )
    hist = History()
    data, labels, dates = [], [], []
    for p, y in dataset():
        data.append(hist.features(p))
        hist.observe(p)
        labels.append(y)
        dates.append(p.timestamp_ist.strftime("%Y-%m-%d"))
    dates = np.array(dates)
    fit = dates < "2025-02-01"
    calibration = (dates >= "2025-02-01") & (dates < "2025-02-15")
    valid = (dates >= "2025-02-15") & (dates < "2025-03-01")
    test = dates >= "2025-03-01"
    columns = sorted({k for row in data[: int(fit.sum())] for k in encode(row)})
    X = np.stack([encode(row, columns) for row in data])
    y = np.asarray(labels)
    candidates = []
    for depth, weight, rounds in CANDIDATES:
        model = classifier(depth, weight, rounds, device)
        model.fit(X[fit], y[fit])
        backend = training_backend(model, device)
        print(
            f"Fit {rounds} trees at depth {depth} on {backend['device']} using {backend['updater']}",
            flush=True,
        )
        # Validation, calibration and serving all consume host NumPy arrays.
        model.set_params(device="cpu")
        score = model.predict(X[valid], output_margin=True)
        ap = float(average_precision_score(y[valid], score))
        candidates.append((ap, model, backend))
    _, chosen, backend = max(candidates, key=lambda c: c[0])
    raw = chosen.predict(X, output_margin=True).astype(float)
    # scikit-learn 1.10 renamed the inverse regularization parameter C to alpha = 1 / C.
    regularization = {"alpha": 0.1} if "alpha" in LogisticRegression().get_params() else {"C": 10}
    platt = LogisticRegression(**regularization).fit(raw[calibration, None], y[calibration])
    scale, offset = float(platt.coef_[0, 0]), float(platt.intercept_[0])
    if scale <= 0:
        raise ValueError("Invalid calibration")
    prob = expit(scale * raw + offset)
    high = high_threshold(y[valid], prob[valid])
    report = {
        "name": "XGBoost",
        "training": {
            **backend,
            "xgboost_version": xgb.__version__,
            "depth": chosen.max_depth,
            "weight": chosen.scale_pos_weight,
            "rounds": chosen.n_estimators,
        },
        "columns": columns,
        "scale": scale,
        "offset": offset,
        "high": high,
        "floor": REVIEW_FLOOR,
        "min_validation_high_recall": MIN_HIGH_RECALL,
        "split": {
            key: int(mask.sum())
            for key, mask in zip(
                ["training", "calibration", "validation", "test"], [fit, calibration, valid, test]
            )
        },
        "validation_ap": [
            {
                "depth": m.max_depth,
                "weight": m.scale_pos_weight,
                "rounds": m.n_estimators,
                "average_precision": ap,
                "device": actual["device"],
                "updater": actual["updater"],
            }
            for ap, m, actual in candidates
        ],
        "validation": evaluate(y[valid], prob[valid], high),
        "test": evaluate(y[test], prob[test], high),
        "importance": dict(
            sorted(zip(columns, map(float, chosen.feature_importances_)), key=lambda entry: -entry[1])[
                :12
            ]
        ),
    }
    save_model(chosen, report, out, with_isolation=True)
    print(json.dumps({k: v for k, v in report.items() if k != "columns"}, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Train and calibrate SentinelX XGBoost models.")
    parser.add_argument(
        "--device",
        choices=("cuda", "cpu"),
        default="cuda",
        help="XGBoost training device (default: cuda)",
    )
    parser.add_argument(
        "--include-approved",
        action="store_true",
        help="Create an isolated candidate using verified live examples. Requires the training key.",
    )
    args = parser.parse_args()
    if args.include_approved:
        from getpass import getpass

        from ml_engine.retrain import train_approved

        try:
            train_approved(getpass("Private training key: "), args.device)
        except (PermissionError, ValueError) as exc:
            parser.error(str(exc))
    else:
        train(device=args.device)

"""Local scoring, time ordering, replay parity, reviews and duplicate delivery."""

import json
import os
from datetime import timedelta
from graphlib import CycleError
from unittest.mock import patch

from fastapi.testclient import TestClient

os.environ.update(
    KAFKA_ENABLED="false", SENTINEL_DB=":memory:", REVIEW_FLOOR=".03", HIGH_THRESHOLD=".12"
)
from backend import main
from backend import pipeline as ml


def verify():
    assert ml.route(0.029999) == "Routine"
    assert ml.route(0.03) == "Review"
    assert ml.route(0.11999) == "Review"
    assert ml.route(0.12) == "High risk"
    assert ml.LEVELS[-2] == ("Route", "Tree SHAP")
    assert ml.LEVELS[-1] == ("Persist",)
    for malformed, error in [
        ({"A": ("B",), "B": ("A",)}, CycleError),
        ({"A": ("missing",)}, ValueError),
        ({"A": (), "B": ("A", "A")}, ValueError),
    ]:
        try:
            ml.compile_dag(malformed)
            raise AssertionError("invalid scoring graph accepted")
        except error:
            pass
    for stage, deps in ml.DAG.items():
        assert all(ml.ORDER.index(parent) < ml.ORDER.index(stage) for parent in deps)
    with TestClient(main.app) as client:
        store, pipe = main.store, main.stream.pipe

        def get(path):
            response = client.get("/api/" + path)
            assert response.status_code == 200, response.text[:250]
            return response.json()

        assert get("dashboard/summary")["totals"]["total"] == 50000
        assert get("models/metrics")["split"]["test"] == 17209
        assert get("drift")["current"] == 2000
        assert get("transactions?status=Open&route=Review")["total"] > 0
        assert not get("health")["stream"]["enabled"]
        assert client.get("/api/explain/invalid").status_code == 404
        assert client.post("/api/predict", json={}).status_code == 422
        assert client.get("/api/transactions?source=invalid").status_code == 422
        assert client.post("/api/replay", json={"playing": True}).status_code == 503
        assert get("alerts")[0]["route"] != "Routine"

        # Independently recover all combined holdout counts from the persisted scoring decisions.
        march = store.query("""SELECT label,route,count(*) AS n FROM payments
            WHERE source='history' AND ts>='2025-03-01' GROUP BY label,route""")
        results = ml.DETECTOR.report["test"]
        for label, metric in ((1, "tp"), (0, "fp")):
            assert sum(r["n"] for r in march if r["label"] == label and r["route"] != "Routine") == results[metric]
        seen = set()
        for payment in store.replay[:150]:
            raw = payment.model_dump(mode="json")
            key = payment.transaction_id
            expected = get("transactions/" + key)
            assert pipe.run("replay", {**raw, "is_fraud": 1, "txn_count_1h": 40000})
            assert not pipe.run("replay", raw)
            score = get(f"transactions/{key}?source=replay")
            assert expected["probability"] == score["probability"]
            assert expected["signals"] == score["signals"] and expected["route"] == score["route"]
            assert abs(score["explanation"]["probability"] - score["probability"]) < 1e-5
            assert "is_fraud" not in score["payment"]
            seen.add(score["route"])
            messages = store.query("SELECT topic,body FROM outbox WHERE event_key=?", ("replay:" + key,))
            assert json.loads(messages[0]["body"])["signals"] == score["signals"]
            assert len(messages) == (1 if score["route"] == "Routine" else 2)
            if score["route"] == "Review":
                assert messages[1]["topic"].endswith(".review")
                assert json.loads(messages[1]["body"])["transaction_id"] == key
                target = key
        assert len(seen) == 3
        stages = {s["name"]: s for s in get("health")["stream"]["stages"]}
        assert stages["Validate"]["count"] == 300 and stages["Validate"]["skipped"] == 0
        assert stages["Persist"]["count"] == 150 and stages["Persist"]["skipped"] == 150
        assert stages["Persist"]["last_result"] == "skipped"
        assert stages["Persist"]["parents"] == ["Route", "Tree SHAP"]
        assert get("dashboard/summary?source=replay")["hourly"]
        assert get(f"investigate/{target}/graph?source=replay")[0]["kind"] == "customer"
        assert get("health")["latest"]["replay"]["id"]
        assert get(f"explain/{target}?source=replay")["factors"]
        old = get("transactions?source=replay&status=Open")["total"]
        note = {"remarks": "Checked receipt", "owner": "Analyst", "outcome": "Legitimate"}
        assert client.post(f"/api/feedback/{target}?source=replay", json=note).is_success
        assert get(f"transactions/{target}?source=replay")["notes"][0]["remarks"] == note["remarks"]
        assert get(f"transactions/{target}")["status"] == "Pending"
        assert get("transactions?source=replay&status=Open")["total"] == old - 1

        from ml_engine.hybrid import ScoringHistory

        first = store.replay[0]
        history = ScoringHistory()
        mobile = first.model_copy(update={"device_type": "Android", "recipient_type": "Individual"})
        for i in range(3):
            past = mobile.model_copy(update={"customer_id": f"other{i}"})
            history.observe(past)
        net = history.network(mobile)
        assert net == {"phone_users": 3, "other_senders": 3, "common_customers": 3, "flagged": True}
        route, signals = ml.DETECTOR.decide(0.001, 0, net, ml.FLOOR, ml.HIGH)
        assert route == "Review" and signals["triggers"] == ["NetworkX"]
        later = mobile.model_copy(update={"timestamp_ist": mobile.timestamp_ist + timedelta(days=8)})
        expired = history.network(later)
        assert not expired["flagged"]
        route, signals = ml.DETECTOR.decide(0.001, 1, expired, ml.FLOOR, ml.HIGH)
        assert route == "Review" and signals["triggers"] == ["Isolation Forest"]
        second = first.model_copy(
            update={
                "transaction_id": "FOLLOWUP",
                "timestamp_ist": first.timestamp_ist + timedelta(seconds=90),
            }
        )
        a, b = [p.model_dump(mode="json") for p in (first, second)]
        assert client.post("/api/predict/batch", json=[a, a]).status_code == 422
        assert (
            client.post("/api/predict", json={**a, "timestamp_ist": "2025-03-01T00:00:00"}).status_code
            == 422
        )
        assert client.post("/api/predict", json={**a, "amount_inr": -1}).status_code == 422
        batch = client.post("/api/predict/batch", json=[b, a]).json()
        # A broken explanation must never cause a partial case, outbox event or history update.
        with patch.object(ml, "explain", return_value={"probability": 2.0, "factors": []}):
            try:
                pipe.run("live", a)
                raise AssertionError("Persist ran after a failed explanation")
            except RuntimeError as exc:
                assert "Tree SHAP" in str(exc)
        assert get("transactions?source=live")["total"] == 0
        assert not store.query("SELECT 1 FROM outbox WHERE event_key LIKE 'live:%'")
        stages = {s["name"]: s for s in get("health")["stream"]["stages"]}
        assert stages["Tree SHAP"]["last_result"] == "failed"
        assert stages["Route"]["last_result"] == "ok"
        assert stages["Persist"]["last_result"] == "skipped"
        assert pipe.run("live", a)
        assert all(
            s["last_result"] == "ok" and s["last_ms"] >= 0 for s in get("health")["stream"]["stages"]
        )
        assert get("transactions?source=live")["total"] == 1
        preview = client.post("/api/predict", json=b).json()
        assert batch[1]["probability"] == preview["probability"]
        assert {f["feature"]: f["value"] for f in preview["explanation"]["factors"]}[
            "Repeat within 10 min"
        ] == 1
        assert pipe.run("live", b)
        assert get("transactions/FOLLOWUP?source=live")["probability"] == preview["probability"]
        for invalid in [{**a, "transaction_id": "LATE"}, {**a, "amount_inr": 99999}]:
            try:
                pipe.run("live", invalid)
                raise AssertionError("invalid payment accepted")
            except ValueError:
                pass
        assert get("transactions?source=live")["total"] == 2
        metrics = client.get("/metrics").text
        assert "sentinel_stage_total" in metrics and "sentinel_stage_seconds_bucket" in metrics
        print("API, SHAP, Kafka routing, review isolation and historical parity checks passed.")


if __name__ == "__main__":
    verify()

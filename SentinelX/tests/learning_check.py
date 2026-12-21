"""Isolated case authorization, graph scope and approved-only retraining checks."""

import os
import secrets
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import networkx as nx
from fastapi.testclient import TestClient

os.environ.update(KAFKA_ENABLED="false", GEMINI_API_KEY="")
from backend import main
from ml_engine import access
from ml_engine.retrain import train_approved


def check():
    with TemporaryDirectory() as folder, patch.object(access, "KEY_FILE", Path(folder) / "test.key"):
        database = Path(folder) / "cases.db"
        os.environ["SENTINEL_DB"] = str(database)
        secret = secrets.token_urlsafe(32)
        headers = {"Authorization": "Bearer " + secret}
        prefix = "/api/training/cases"
        with TestClient(main.app) as client:
            assert client.get(prefix, headers=headers).status_code == 401
            access.KEY_FILE.write_text(secret, encoding="ascii")
            assert client.get(prefix).status_code == 401
            assert client.get(prefix, headers={"Authorization": "Bearer wrong"}).status_code == 401
            assert client.get(prefix, headers=headers).json()["counts"] == {}
            assert client.get("/training.key").status_code == 404
            store = main.store
            pipe = main.stream.pipe
            first = store.replay[0].model_dump(mode="json")
            assert pipe.run("replay", first)
            assert (
                client.post(
                    prefix + "/" + first["transaction_id"] + "/save", headers=headers
                ).status_code
                == 404
            )
            for n in range(3):
                raw = {**first, "transaction_id": f"NEW-{n}", "channel": "Unknown payment channel"}
                assert pipe.run("live", raw)
                assert not pipe.run("live", raw)
            assert client.get(prefix, headers=headers).json()["counts"] == {"Pending": 3}
            assert client.post(prefix + "/NEW-0/save").status_code == 401
            assert client.post(prefix + "/NEW-0/save", headers=headers).json() == {"saved": False}
            assert client.post(
                "/api/feedback/NEW-0?source=live",
                json={"outcome": "Suspicious", "owner": "Tester", "remarks": "ordinary note"},
            ).is_success
            assert client.get(prefix, headers=headers).json()["counts"] == {"Pending": 3}
            graph = client.get("/api/investigate/NEW-1/entities?source=live").json()
            assert graph["total"] == 1 and graph["shown"] == 1
            assert {n["name"] for n in graph["nodes"] if n["kind"] == "payment"} == {"NEW-0", "NEW-1"}
            assert nx.is_directed_acyclic_graph(
                nx.DiGraph([(e["from"], e["to"]) for e in graph["edges"]])
            )
            assert client.get("/api/investigate/NEW-1/entities?source=history").status_code == 404
            assert not any("payload" in n.get("payment", {}) for n in graph["nodes"])
            noexamples = Path(folder) / "models"
            for token, error in [("incorrect", PermissionError), (secret, ValueError)]:
                try:
                    train_approved(token, db_path=database, out=noexamples)
                    raise AssertionError("Unexpected retraining")
                except error:
                    pass
            assert not noexamples.exists()

            def verify(n, decision, revision=0):
                body = {
                    "decision": decision,
                    "reviewer": "Test user",
                    "evidence": "Confirmed independently in a test",
                    "revision": revision,
                }
                path = prefix + f"/NEW-{n}/decision"
                assert client.post(path, json=body).status_code == 401
                return client.post(path, json=body, headers=headers)

            assert verify(0, "Fraud").status_code == 200
            assert verify(0, "Legitimate").status_code == 409
            assert verify(1, "Legitimate").status_code == 200
            assert verify(2, "Excluded").status_code == 200
            assert verify(1, "Pending", 1).status_code == 200
            assert len(store.query("SELECT * FROM training_audit")) == 4
            assert client.get(prefix, headers=headers).headers["cache-control"] == "no-store"
            assert (
                "Confirmed independently" not in client.get("/api/transactions/NEW-0?source=live").text
            )
            assert secret not in client.get("/api/health").text
        with TestClient(main.app) as client:
            assert client.get(prefix, headers=headers).json()["counts"] == {
                "Fraud": 1,
                "Excluded": 1,
                "Pending": 1,
            }
        report = train_approved(secret, db_path=database, out=noexamples)
        assert (
            report["examples"] == 17361
            and report["approved_fraud"] == 1
            and report["approved_legitimate"] == 0
        )
        assert "Channel = Unknown payment channel" in report["columns"]
        assert report["training"]["device"].startswith("cuda")
        assert len(list(noexamples.glob("*/candidate.ubj"))) == 1
    print(
        "Protected cases, source isolation, graph, reopens, persistence and CUDA candidate training passed."
    )


if __name__ == "__main__":
    check()

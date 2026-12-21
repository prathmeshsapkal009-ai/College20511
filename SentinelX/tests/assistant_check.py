"""Check assistant evidence and rendering policy without a network request or operator data changes."""

import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

os.environ.update(KAFKA_ENABLED="false", SENTINEL_DB=":memory:", GEMINI_API_KEY="", GEMINI_MODEL="")
from backend.main import app


def check():
    with TestClient(app) as client:

        def ask(message, **options):
            r = client.post("/api/assistant/chat", json=dict(message=message, **options))
            assert r.status_code == 200, r.text[:200]
            result = r.json()
            assert result["schema_version"] == "sentinelx.cdm.v1"
            return result

        assert not client.get("/api/assistant/status").json()["configured"]
        with TemporaryDirectory() as folder, patch.dict(os.environ):
            os.environ.pop("GEMINI_API_KEY")
            private = Path(folder) / "gemini.env"
            with patch("backend.assistant.PRIVATE_SETTINGS", private):
                assert not client.get("/api/assistant/status").json()["configured"]
                private.write_text(
                    "GEMINI_API_KEY=test-only-private-key\nGEMINI_MODEL=test-model\n",
                    encoding="utf-8-sig",
                )
                status = client.get("/api/assistant/status")
                assert status.json()["configured"] and "test-only-private-key" not in status.text
                assert client.get("/gemini.env").status_code == 404
                assert client.get("/.env").status_code == 404
                with patch(
                    "backend.assistant.httpx.post", side_effect=httpx.ReadTimeout("offline")
                ) as mock:
                    reply = ask("How many payments are pending review?")
                    assert mock.call_args.kwargs["headers"]["x-goog-api-key"] == "test-only-private-key"
                    assert "test-only-private-key" not in json.dumps(reply)
                private.write_text("GEMINI_API_KEY=\nGEMINI_MODEL=test-model\n")
                assert not client.get("/api/assistant/status").json()["configured"]
        for msg in [
            "How many fraud labels are there?",
            "How many payments were there in the last 7 days?",
            "Daily payment volume, text only",
            "Compare fraud by channel, JSON only",
            "Fraud rate by channel, no graphs please",
            "Compare flagged transactions, don't plot them",
            "Explain the chart of predicted alerts",
            "What graphs are available for risk?",
            "Summarize alert activity in JSON only, without graphs",
            "What is transaction volume?",
        ]:
            r = ask(msg)
            assert "chart" not in r and r["via"] == "Local evidence", msg
        counts = ask("How many fraudulent transactions were recorded?")
        assert counts["evidence"]["value"] == 1000 and counts["evidence"]["payments"] == 50000
        by_channel = ask("Show fraud by channel without a graph")["evidence"]["breakdown"]
        automatic = ask("Compare fraud by channel")
        assert "UPI App" in automatic["answer"]
        assert automatic["chart"]["type"] == "bar"
        assert {p["label"]: p["value"] for p in automatic["chart"]["points"]} == by_channel
        assert len(ask("Daily payment volume for the last 7 days")["chart"]["points"]) == 7
        assert ask("Which channel had the most alerts?")["chart"]["type"] == "bar"
        pending = ask("How many payments are pending review?")
        assert "waiting for review" in pending["answer"] and "chart" not in pending
        assert by_channel["UPI App"] == 590
        upi = ask("What is the UPI fraud rate? Include JSON.")
        assert upi["evidence"]["payments"] == 30134 and upi["evidence"]["value"] == round(
            590 / 30134 * 100, 3
        )
        assert "UPI App" in upi["answer"] and "chart" not in upi
        assert len(ask("Compare UPI and Card POS alerts")["chart"]["points"]) == 2
        assert ask("What was the average payment?")["evidence"]["metric"] == "average amount"
        chart = ask("Plot that as a bar graph", previous_question="Show fraud by channel")["chart"]
        assert chart["type"] == "bar" and {p["label"]: p["value"] for p in chart["points"]} == by_channel
        assert "chart" not in ask(
            "Summarize it in JSON only", previous_question="Plot payments by channel"
        )
        trend = ask("Show a line chart of alerts for the past 7 days")
        assert len(trend["chart"]["points"]) == 7 and trend["chart"]["type"] == "line"
        assert sum(p["value"] for p in trend["chart"]["points"]) == trend["evidence"]["value"]
        pie = ask("Give me a pie chart of payment routes")
        assert pie["chart"]["type"] == "pie" and len(pie["chart"]["points"]) == 3
        labels = ask("Show a pie chart of fraud vs legitimate transactions")
        assert {p["label"]: p["value"] for p in labels["chart"]["points"]} == {
            "Fraud": 1000,
            "Legitimate": 49000,
        }
        assert "chart" not in ask("Payment overview, graphs are not required")
        assert "chart" not in ask("What can you tell me from the graph of alerts?")
        assert ask("Graph fraud rate by channel")["chart"]["unit"] == "%"
        assert ask("Plot drift")["chart"]["unit"] == "INR"
        test = ask("Model precision and recall")
        scores = client.get("/api/models/metrics").json()["test"]["combined"]
        assert test["evidence"]["detected"] == scores["tp"] and test["chart"]["type"] == "bar"
        assert f"{scores['tp']} of 350" in ask("How well did the model detect fraud in March?")["answer"]
        assert "chart" not in ask("Plot alerts", source="live")
        target = "TX65686104"
        payment = client.get("/api/transactions/" + target).json()
        reason = ask("Why was " + target + " flagged?")
        assert reason["evidence"]["probability"] == round(payment["probability"], 6)
        assert "chart" not in reason and "shared phone" in reason["answer"]
        assert (
            ask("Which factors raised or lowered the risk?", key=target)["chart"]["unit"] == "log odds"
        )
        assert "chart" not in ask("Explain the SHAP factors, no chart", key=target)
        assert ask("Plot the SHAP drivers", key=target)["chart"]["unit"] == "log odds"
        history = ask("Graph this customer's spending history", key=target)
        assert history["chart"]["points"][-1]["value"] == payment["amount"]
        assert ask("Summarize connections", key=target)["evidence"]["links"]["device"]
        assert (
            client.post("/api/assistant/chat", json={"key": target, "topic": "history"}).status_code
            == 200
        )
        for value in ["", "  ", "a" * 1201]:
            assert client.post("/api/assistant/chat", json={"message": value}).status_code == 422
        assert (
            client.post("/api/assistant/chat", json={"message": "Show TX999999999999"}).status_code
            == 404
        )
        with patch.dict(os.environ, {"GEMINI_API_KEY": "test-only", "GEMINI_MODEL": "test-only"}):

            def fake(url, **kw):
                request = kw["json"]
                assert request["generationConfig"]["responseMimeType"] == "application/json"
                sent = request["contents"][0]["parts"][0]["text"]
                assert all(
                    secret not in sent
                    for secret in [
                        target,
                        payment["customer"],
                        payment["device"],
                        "person@example.org",
                        "test-only",
                    ]
                )
                assert "notes" not in sent
                return httpx.Response(
                    200,
                    request=httpx.Request("POST", url),
                    json={
                        "candidates": [
                            {
                                "content": {
                                    "parts": [
                                        {
                                            "text": json.dumps(
                                                {
                                                    "answer": "Evidence reviewed.",
                                                    "next_steps": ["Verify device."],
                                                }
                                            )
                                        }
                                    ]
                                }
                            }
                        ]
                    },
                )

            with patch("backend.assistant.httpx.post", side_effect=fake):
                answer = ask(
                    "Why was " + target + " flagged? person@example.org " + payment["customer"],
                    key=target,
                )
                assert (
                    answer["via"] == "Gemini"
                    and answer["answer"] == "Evidence reviewed."
                    and "chart" not in answer
                )
                assert answer["evidence"] == reason["evidence"]
            rogue = httpx.Response(
                200,
                request=httpx.Request("POST", "https://example.invalid"),
                json={
                    "candidates": [
                        {
                            "content": {
                                "parts": [
                                    {
                                        "text": json.dumps(
                                            {
                                                "answer": "x",
                                                "next_steps": [],
                                                "chart": {"points": [1, 2, 3]},
                                            }
                                        )
                                    }
                                ]
                            }
                        }
                    ]
                },
            )
            with patch("backend.assistant.httpx.post", return_value=rogue):
                r = ask("Summarize fraud")
                assert r["via"] == "Local evidence" and "chart" not in r
            with patch("backend.assistant.httpx.post", side_effect=httpx.ReadTimeout("offline")):
                assert ask("Graph payments by channel")["via"] == "Local evidence"
    print(
        "Plain answers, data, automatic charts, opt-outs, scope, redaction and mock Gemini checks passed."
    )


if __name__ == "__main__":
    check()

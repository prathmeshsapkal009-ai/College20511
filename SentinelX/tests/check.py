"""Headless regression suite for the compiled app with isolated data and optional test topics."""

import json
import os
import socket
import threading
import time
import uuid
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import uvicorn
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
out = ROOT / "runtime"
out.mkdir(exist_ok=True)
broker_test = os.getenv("TEST_KAFKA") == "1"


def verify(url):
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get("CHROMIUM"))
        page = b.new_page(viewport={"width": 1440, "height": 960})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.set_default_timeout(7000)
        page.goto(url)
        expect(page.locator("tbody .id")).to_have_count(6)
        if broker_test:
            expect(page.get_by_text("Replay stream", exact=True)).to_be_visible(timeout=20000)
        page.evaluate("document.fonts.ready")
        for width in [1440, 1280, 1024, 768, 390]:
            page.set_viewport_size({"width": width, "height": 960})
            page.wait_for_timeout(160)
            page.screenshot(path=out / f"dashboard-{width}.png", full_page=True)
            assert page.evaluate("document.body.scrollWidth") <= width, width
        page.set_viewport_size({"width": 1280, "height": 900})
        for name, path in [("Grafana", "/d/sentinelx"), ("Prometheus", "/alerts")]:
            link = page.get_by_role("link", name=name, exact=True)
            expect(link).to_have_attribute("target", "_blank")
            assert link.get_attribute("href").endswith(path)
        page.get_by_role("link", name="SHAP", exact=True).click()
        expect(page.locator("h1")).to_have_text("SHAP explorer")
        assert page.url.endswith("#shap")
        expect(page.locator(".shap-report .driver").first).to_be_visible()
        page.get_by_label("Choose a payment").select_option(index=1)
        selected = page.get_by_label("Choose a payment").input_value()
        expect(page.locator(".shap-report .code")).to_have_text(selected)
        page.get_by_label("SHAP payment ID").fill("TX65686104")
        page.get_by_role("button", name="Find payment").click()
        expect(page.locator(".shap-report .code")).to_have_text("TX65686104")
        page.get_by_role("button", name="All drivers").click()
        expect(page.locator(".shap-report .driver").nth(6)).to_be_visible()
        page.set_viewport_size({"width": 390, "height": 850})
        assert page.evaluate("document.body.scrollWidth") <= 390
        page.get_by_role("button", name="Investigate", exact=True).click()
        expect(page.locator(".drawer .code").first).to_have_text("TX65686104")
        page.keyboard.press("Escape")
        page.set_viewport_size({"width": 1280, "height": 900})
        page.go_back()
        expect(page.locator("h1")).to_have_text("Fraud overview")
        page.locator("tbody .id").first.click()
        expect(page.get_by_text("Tree SHAP", exact=True)).to_be_visible()
        page.screenshot(path=out / "evidence.png")
        page.locator(".drawer").get_by_text("Ask assistant", exact=True).click()
        page.get_by_label("Ask the assistant").fill("Why was this payment flagged?")
        page.get_by_label("Send question").click()
        expect(page.locator(".assistant-answer p")).to_contain_text("chance of fraud")
        expect(page.locator(".assistant-json")).to_have_count(0)
        page.get_by_text("View data (JSON)", exact=True).click()
        details = json.loads(page.locator(".assistant-json").inner_text())
        assert details["transaction_id"] and "series" not in details and "schema_version" not in details
        page.get_by_label("Ask the assistant").fill("Plot the SHAP contributions")
        page.get_by_label("Ask the assistant").press("Enter")
        expect(page.locator(".assistant-plot .recharts-bar")).to_be_visible()
        page.screenshot(path=out / "assistant-drivers.png")
        page.get_by_text("Connections", exact=True).click()
        expect(page.locator('.drawer .network-node[data-node="root"]')).to_be_visible()
        page.locator('.drawer .network-node[data-node="device"]').click()
        expect(page.locator(".node-details")).to_contain_text("Distinct customers")
        page.get_by_label("Reset graph").click()
        page.screenshot(path=out / "network-drawer.png")
        page.get_by_text("Review payment", exact=True).click()
        page.get_by_label("Evidence and notes").fill("Test note in isolated database")
        page.get_by_text("Save review", exact=True).click()
        expect(page.get_by_text("Review saved.")).to_be_visible()
        page.reload()
        page.locator("tbody .id").first.click()
        page.get_by_text("Review payment", exact=True).click()
        expect(page.get_by_text("Test note in isolated database")).to_be_visible()
        page.keyboard.press("Escape")
        for n in range(6):
            page.locator("aside .nav").nth(n).click()
            expect(page.locator("aside .nav.selected")).to_have_count(1)
            if n == 1:
                page.get_by_label("Search transactions").fill("TX65686104")
                expect(page.locator("tbody .id")).to_have_count(1)
            if n == 2:
                expect(page.locator("tbody .id")).to_have_count(14)
            if n == 3:
                expect(page.get_by_text("Detection trade-off")).to_be_visible()
                expect(page.get_by_role("columnheader", name="Accuracy")).to_be_visible()
            if n == 4:
                expect(page.locator(".step")).to_have_count(8)
                expect(page.locator(".dag [data-edge]")).to_have_count(10)
                for edge in [
                    "XGBoost->Route",
                    "XGBoost->Tree SHAP",
                    "Route->Persist",
                    "Tree SHAP->Persist",
                ]:
                    expect(page.locator(f'.dag [data-edge="{edge}"]')).to_have_count(1)
                page.mouse.move(0, 0)
                page.screenshot(path=out / "pipeline.png")
                page.locator(".dag .step").filter(has_text="Persist").click()
                expect(page.locator(".dag-details p")).to_contain_text("Waits for both")
                page.locator(".dag-links").get_by_role("button", name="Tree SHAP").click()
                expect(page.locator(".dag-details strong")).to_have_text("Tree SHAP")
                page.set_viewport_size({"width": 390, "height": 850})
                expect(page.locator(".dag [data-edge]")).to_have_count(10)
                page.wait_for_timeout(160)
                page.screenshot(path=out / "pipeline-mobile.png", full_page=True)
                assert page.evaluate("document.body.scrollWidth") <= 390
                page.set_viewport_size({"width": 1280, "height": 900})
            if n == 5:
                page.locator("input[type=file]").set_input_files(ROOT / "datasets/sample.csv")
                expect(page.get_by_text("Download scores")).to_be_visible()
                page.get_by_text("Compare", exact=True).click()
                expect(page.get_by_text("original alerts", exact=False)).to_be_visible()
        page.get_by_label("Toggle theme").click()
        expect(page.locator(".app.light")).to_have_count(1)
        page.get_by_label("Toggle theme").click()
        page.get_by_role("button", name="Ask assistant", exact=True).click()
        expect(page.locator(".assistant-start")).to_be_visible()
        expect(page.locator(".assistant-top .tag")).to_have_text("Local evidence")
        page.mouse.move(0, 0)
        page.wait_for_timeout(200)
        page.screenshot(path=out / "assistant-start.png")
        page.get_by_text("Review workload", exact=True).click()
        expect(page.locator(".assistant-answer p")).to_contain_text("waiting for review")
        expect(page.locator(".assistant-json, .assistant-plot")).to_have_count(0)
        page.locator(".assistant-tools").get_by_text("Review queue", exact=True).click()
        expect(page.locator("h1")).to_have_text("Review queue")
        assert page.url.endswith("#reviews")
        page.go_back()
        expect(page.locator(".assistant-answer p")).to_contain_text("waiting for review")
        page.get_by_text("New chat", exact=True).click()
        page.get_by_text("Compare channels", exact=True).click()
        expect(page.locator(".assistant-answer p")).to_contain_text("UPI App")
        expect(page.locator(".assistant-plot .recharts-bar")).to_be_visible()
        expect(page.locator(".assistant-json")).to_have_count(0)
        page.mouse.move(0, 0)
        page.wait_for_timeout(200)
        page.screenshot(path=out / "assistant-chart.png")
        page.get_by_text("View data (JSON)", exact=True).click()
        shown = json.loads(page.locator(".assistant-json").inner_text())
        assert shown["data"]["value"] == sum(p["value"] for p in shown["series"]["points"])
        assert "schema_version" not in shown and "answer" not in shown
        with page.expect_download() as download:
            page.get_by_label("Download JSON").last.click()
        assert json.loads(download.value.path().read_text(encoding="utf-8")) == shown
        page.get_by_text("Hide data", exact=True).click()
        page.set_viewport_size({"width": 390, "height": 850})
        page.wait_for_timeout(200)
        page.screenshot(path=out / "assistant-mobile.png")
        assert page.evaluate("document.body.scrollWidth") <= 390
        expect(page.get_by_text("View data (JSON)", exact=True)).to_be_in_viewport()
        page.set_viewport_size({"width": 1280, "height": 900})
        page.locator(".assistant-tools").get_by_text("Transactions", exact=True).click()
        expect(page.get_by_label("Period", exact=True)).to_have_value("90")
        expect(page.get_by_label("Status", exact=True)).to_have_value("Flagged")
        page.go_back()
        page.get_by_text("New chat", exact=True).click()
        expect(page.locator(".assistant-json")).to_have_count(0)
        page.get_by_text("Activity over time", exact=True).click()
        expect(page.locator(".assistant-plot .recharts-line")).to_be_visible()
        page.get_by_label("Ask the assistant").fill("Give me that in JSON only")
        page.get_by_label("Ask the assistant").press("Enter")
        last_turn = page.locator(".assistant-turn").last
        expect(last_turn.locator(".assistant-json")).to_be_visible()
        expect(last_turn.locator(".assistant-answer,.assistant-plot")).to_have_count(0)
        assert (
            len(json.loads(last_turn.locator(".assistant-json").inner_text())["series"]["points"]) == 90
        )
        page.get_by_label("Source", exact=True).select_option("live")
        expect(page.locator(".assistant-json")).to_have_count(0)
        page.locator("aside .nav").first.click()
        expect(page.get_by_text("No activity in this stream yet")).to_be_visible()
        page.get_by_role("link", name="SHAP", exact=True).click()
        expect(page.get_by_text("No payments in this source yet.")).to_be_visible()
        page.go_back()
        if broker_test:
            page.get_by_text("Replay stream", exact=True).click()
            expect(page.locator(".toast")).to_be_visible(timeout=18000)
            page.get_by_text("Pause replay", exact=True).click()
            expect(page.get_by_text("Replay stream", exact=True)).to_be_visible()
            expect(page.locator("tbody .id").first).to_be_visible()
            page.locator("aside .nav").nth(2).click()
            page.locator("tbody .id").first.click()
            expect(page.get_by_text("Tree SHAP", exact=True)).to_be_visible()
        # A pre-upgrade API can continue streaming during a frontend deployment.
        page.route(
            "**/api/assistant/status",
            lambda route: route.fulfill(status=404, json={"detail": "Not found"}),
        )
        page.goto(url + "/#assistant")
        page.reload()
        expect(page.locator(".assistant-top .tag")).to_have_text("Local evidence")
        page.get_by_label("Ask the assistant").fill("How many fraudulent transactions?")
        page.get_by_label("Send question").click()
        expect(page.locator(".assistant-answer p")).to_contain_text("1,000 of 50,000")
        expect(page.locator(".assistant-json, .assistant-plot")).to_have_count(0)
        page.get_by_text("View data (JSON)", exact=True).click()
        result = json.loads(page.locator(".assistant-json").inner_text())
        assert result["data"]["fraud_labels"] == 1000 and "series" not in result
        page.get_by_label("Ask the assistant").fill(
            "Draw a pie chart of fraud vs legitimate transactions"
        )
        page.get_by_label("Send question").click()
        expect(page.locator(".assistant-plot .recharts-pie")).to_be_visible()
        page.get_by_text("View data (JSON)", exact=True).last.click()
        pie = json.loads(page.locator(".assistant-json").last.inner_text())
        assert [p["value"] for p in pie["series"]["points"]] == [1000, 49000]
        page.get_by_label("Ask the assistant").fill("Why was TX65686104 flagged? No graph.")
        page.get_by_label("Send question").click()
        expect(last_turn.locator(".assistant-answer p")).to_contain_text("shared phone")
        page.get_by_text("View data (JSON)", exact=True).last.click()
        expect(page.locator(".assistant-json")).to_have_count(3)
        last = json.loads(page.locator(".assistant-json").last.inner_text())
        assert "series" not in last and last["data"]["drivers"]
        page.get_by_text("Open payment", exact=True).click()
        expect(page.locator(".drawer .code").first).to_have_text("TX65686104")
        page.get_by_label("Close investigation").click()
        page.get_by_text("New chat", exact=True).click()
        page.get_by_text("Compare channels", exact=True).click()
        expect(page.locator(".assistant-answer p")).to_contain_text("UPI App")
        expect(page.locator(".assistant-plot .recharts-bar")).to_be_visible()
        page.get_by_label("Ask the assistant").fill("Show fraud by channel in JSON only")
        page.get_by_label("Ask the assistant").press("Enter")
        expect(last_turn.locator(".assistant-json")).to_be_visible()
        assert (
            json.loads(last_turn.locator(".assistant-json").inner_text())["data"]["breakdown"]["UPI App"]
            == 590
        )
        expect(last_turn.locator(".assistant-answer,.assistant-plot")).to_have_count(0)
        page.get_by_label("Ask the assistant").fill("What is the UPI fraud rate? Include JSON.")
        page.get_by_label("Ask the assistant").press("Enter")
        expect(last_turn.locator(".assistant-answer p")).to_contain_text("590 of 30,134")
        channel_data = json.loads(last_turn.locator(".assistant-json").inner_text())["data"]
        assert channel_data["channel"] == "UPI App" and channel_data["fraud_labels"] == 590
        page.get_by_role("button", name="Entity graph", exact=True).click()
        expect(page.locator(".entity-shell")).to_be_visible()
        root = page.locator('.network-node[data-node="root"]')
        expect(root).to_be_visible()
        assert page.locator(".network-node").count() > 10
        page.mouse.move(0, 0)
        page.screenshot(path=out / "network.png", full_page=True)
        original = root.get_attribute("transform")
        box = root.bounding_box()
        page.mouse.move(box["x"] + box["width"] / 2, box["y"] + 15)
        page.mouse.down()
        page.mouse.move(box["x"] + 70, box["y"] + 35, steps=5)
        page.mouse.up()
        assert original != root.get_attribute("transform")
        page.get_by_label("Zoom in", exact=True).click()
        assert "scale(1.25)" in page.locator(".network-svg > g").get_attribute("transform")
        page.get_by_label("Reset graph").click()
        assert original == root.get_attribute("transform")
        page.locator('.network-node[data-node="tx0"]').click()
        expect(page.locator(".node-details")).to_contain_text("Shared with")
        page.get_by_label("Graph payment ID").fill("TX65686104")
        page.get_by_text("Find payment", exact=True).click()
        expect(page.locator(".node-details h3")).to_have_text("TX65686104")
        page.set_viewport_size({"width": 390, "height": 850})
        page.screenshot(path=out / "network-mobile.png", full_page=True)
        assert page.evaluate("document.body.scrollWidth") <= 390
        page.set_viewport_size({"width": 1280, "height": 900})
        from backend import main
        from ml_engine import access

        tempkey = "private-ui-testing-operator-only-" + uuid.uuid4().hex
        with TemporaryDirectory() as tmp, patch.object(access, "KEY_FILE", Path(tmp) / "test.key"):
            access.KEY_FILE.write_text(tempkey, encoding="ascii")
            sample = main.store.replay[0].model_dump(mode="json")
            sample.update(transaction_id="NEW-UI-001", channel="New test channel")
            main.stream.pipe.run("live", sample)
            page.get_by_role("button", name="Training cases", exact=True).click()
            page.get_by_label("Training key").fill("wrong")
            page.get_by_text("Unlock library", exact=True).click()
            expect(page.locator(".library-login [role=alert]")).to_be_visible()
            page.get_by_label("Training key").fill(tempkey)
            page.get_by_text("Unlock library", exact=True).click()
            page.locator(".library-row").first.click()
            expect(page.locator(".verification")).to_contain_text("NEW-UI-001")
            page.get_by_label("Reviewer", exact=True).fill("Test operator")
            page.get_by_label("Verified outcome").select_option("Fraud")
            page.get_by_label("Verification evidence").fill("Simulated confirmation in isolated DB")
            page.screenshot(path=out / "training-library.png")
            page.get_by_text("Save decision", exact=True).click()
            expect(page.locator(".case-library [role=status]")).to_contain_text("Fraud saved")
            assert (
                page.evaluate("JSON.stringify(localStorage)+JSON.stringify(sessionStorage)").find(
                    tempkey
                )
                < 0
            )
            page.get_by_text("Lock", exact=True).click()
            expect(page.get_by_text("Unlock library", exact=True)).to_be_visible()
        assert not errors, errors
        b.close()
        print("Dashboard checks passed")


if __name__ == "__main__":
    namespace = "sxui-" + uuid.uuid4().hex + "."
    os.environ.update(
        GEMINI_API_KEY="",
        GEMINI_MODEL="",
        SENTINEL_DB=":memory:",
        KAFKA_ENABLED=str(broker_test).lower(),
        KAFKA_BOOTSTRAP_SERVERS="127.0.0.1:9092",
        KAFKA_GROUP=namespace + "worker",
        KAFKA_TOPIC_PREFIX=namespace,
    )
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        server = uvicorn.Server(uvicorn.Config("backend.main:app", log_level="warning"))
        thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        try:
            for _ in range(300):
                if server.started:
                    break
                time.sleep(0.1)
            assert server.started, "Test API startup failed"
            verify(f"http://127.0.0.1:{sock.getsockname()[1]}")
        finally:
            server.should_exit = True
            thread.join(10)
            if broker_test:
                from confluent_kafka.admin import AdminClient

                from backend.stream import TOPICS

                assert all(t.startswith(namespace) for t in TOPICS)
                admin = AdminClient({"bootstrap.servers": "127.0.0.1:9092"})
                for job in admin.delete_topics(TOPICS, request_timeout=10).values():
                    job.result()

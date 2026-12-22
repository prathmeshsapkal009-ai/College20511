"""Verify through TLS without printing credentials, review records or response bodies."""

import argparse
import base64
import csv
import json
import secrets
import ssl
import time
from http.client import HTTPSConnection
from pathlib import Path


def verify(private, exercise=False, persisted=False):
    domain = next(
        line.split("=", 1)[1]
        for line in (private / "deploy.env").read_text().splitlines()
        if line.startswith("SENTINEL_DOMAIN=")
    )
    local = domain == "localhost"
    if (exercise or persisted) and not local:
        raise SystemExit(
            "Synthetic writes and restart tests are restricted to the localhost test stack."
        )
    port = 18443 if local else 443
    local_cert = private / "tls/localhost.crt"
    if not local_cert.is_file():
        local_cert = private / "ca.crt"
    context = ssl.create_default_context(cafile=str(local_cert) if local else None)
    password = (private / "dashboard.password").read_text().strip()
    key = (private / "settings" / "training.key").read_text().strip()
    login = "Basic " + base64.b64encode(("analyst:" + password).encode()).decode()
    origin = f"https://{domain}" + (":18443" if local else "")

    def request(
        path, status=200, *, auth=True, token="", body=None, site=origin, as_json=True
    ):
        headers = {}
        if auth:
            headers["Authorization"] = login
        if token:
            headers["X-Training-Key"] = token
        if body is not None:
            headers.update({"Content-Type": "application/json", "Origin": site})
        connection = HTTPSConnection(domain, port, timeout=12, context=context)
        try:
            method = "GET" if body is None else "POST"
            connection.request(
                method, path, None if body is None else json.dumps(body), headers
            )
            response = connection.getresponse()
            data = response.read()
            if response.status != status:
                raise RuntimeError(
                    f"{method} {path} expected {status}, received {response.status}"
                )
            return json.loads(data) if status == 200 and as_json else data
        finally:
            connection.close()

    for path in ("/", "/api/health", "/grafana/api/health", "/prometheus/-/ready"):
        request(path, 401, auth=False)
    request("/api/predict", 403, body={}, site="https://other.invalid")
    request("/metrics", 404)
    request("/openapi.json", 404)
    if b'id="root"' not in request("/", as_json=False):
        raise RuntimeError("Dashboard HTML missing")
    health = request("/api/health")
    if health["database"] != "PostgreSQL":
        raise RuntimeError("Deployment did not connect to PostgreSQL")
    if not health["stream"]["ready"]:
        raise RuntimeError("Kafka consumer is offline")
    total = request("/api/dashboard/summary?days=90")["totals"]["total"]
    if total < 1 or request("/api/dataset")["total"] != total:
        raise RuntimeError("History is empty or inconsistent")
    request("/api/training/cases", 401)
    request("/api/training/cases", 401, token="invalid")
    request("/api/training/cases", token=key)
    request("/grafana/api/health")
    request("/grafana/api/dashboards/uid/sentinelx")
    for _ in range(10):
        result = request(
            "/prometheus/api/v1/query?query=up%7Bjob%3D%22sentinelx%22%7D"
        )["data"]["result"]
        if result and result[0]["value"][1] == "1":
            break
        time.sleep(1)
    else:
        raise RuntimeError("Prometheus has not scraped SentinelX yet")
    print(
        "HTTPS, login, PostgreSQL, restricted training access, Kafka and monitoring passed."
    )

    if exercise or persisted:
        marker = private / "test-event"
        if exercise:
            with (private / "Fraud_detection.csv").open(
                encoding="utf-8-sig", newline=""
            ) as file:
                payment = next(csv.DictReader(file))
            txid = "TEST-" + secrets.token_hex(8)
            marker.write_text(txid)
            payment.update(transaction_id=txid, channel="Fictional test channel")
            prediction = request("/api/predict", body=payment)
            if not 0 <= prediction["probability"] <= 1 or not prediction["explanation"]:
                raise RuntimeError("Scoring or explanation missing")
            request("/api/stream", 202, body=payment)
        txid = marker.read_text()
        for _ in range(25):
            status = "Pending" if exercise else "Excluded"
            cases = request("/api/training/cases?status=" + status, token=key)["cases"]
            if any(row["id"] == txid for row in cases):
                request(f"/api/investigate/{txid}/entities?source=live")
                if exercise:
                    request(f"/api/feedback/{txid}?source=live", body={
                        "outcome": "Investigating", "owner": "CI", "remarks": "Synthetic test"
                    })
                    path = f"/api/training/cases/{txid}/decision"
                    verdict = {"decision": "Excluded", "revision": 0,
                               "reviewer": "CI", "evidence": "Synthetic test"}
                    request(path, 401, body=verdict)
                    request(path, token=key, body=verdict)
                    request(path, 409, token=key, body=verdict)
                detail = request(f"/api/transactions/{txid}?source=live")
                signals = detail.get("signals") or {}
                if not signals.get("version") or "anomaly_score" not in signals or "flagged" not in signals.get("network", {}):
                    raise RuntimeError("Missing persisted detector evidence")
                if not detail["notes"] or detail["notes"][0]["remarks"] != "Synthetic test":
                    raise RuntimeError("Missing PostgreSQL feedback")
                print("Verified live case, connected graph, private label and feedback.")
                return
            time.sleep(1)
        raise RuntimeError("Missing live case")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--private-dir", type=Path, default=Path.home() / "sentinelx/private"
    )
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--exercise", action="store_true")
    mode.add_argument("--persisted", action="store_true")
    args = parser.parse_args()
    verify(args.private_dir, args.exercise, args.persisted)

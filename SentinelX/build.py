"""Compile the API-served dashboard. Run from any directory."""

import csv
import json
import shutil
import subprocess
from pathlib import Path

frontend = Path(__file__).resolve().parent / "frontend"
npm = shutil.which("npm.cmd") or shutil.which("npm")
if not npm:
    raise SystemExit("Install Node.js and npm first.")
if not (frontend / "node_modules" / "vite").is_dir():
    subprocess.run([npm, "ci"], cwd=frontend, check=True)
for args in (["test"], ["run", "build"]):
    subprocess.run([npm, *args], cwd=frontend, check=True)

# A dashboard loaded against an older running API has only prediction summaries.
# Publish daily aggregate label counts for this dataset, without raw payment records.
counts = {}
with (frontend.parent / "Fraud_detection.csv").open(encoding="utf-8-sig", newline="") as data:
    for row in csv.DictReader(data):
        group = counts.setdefault(row["transaction_date"], {})
        channel = row["channel"]
        group[channel] = group.get(channel, 0) + int(row["is_fraud"])
(frontend / "dist" / "label-counts.json").write_text(json.dumps(counts), encoding="utf-8")

"""Start the local dashboard and its supporting services."""
import os
import subprocess
import sys
from pathlib import Path

import uvicorn
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent

if __name__ == "__main__":
    os.chdir(ROOT)
    load_dotenv(ROOT / ".env")
    if os.getenv("KAFKA_ENABLED", "true").lower() == "true":
        subprocess.run(["docker", "compose", "up", "-d"], check=True)
    if not (ROOT / "frontend/dist/index.html").is_file():
        subprocess.run([sys.executable, "build.py"], check=True)
    if not all((ROOT / "models" / f).exists() for f in ("model.json", "xgboost.ubj")):
        subprocess.run([sys.executable, "-m", "ml_engine.train"], check=True)
    uvicorn.run("backend.main:app", host="127.0.0.1", port=8000, workers=1)

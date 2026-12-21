"""One-time setup on the Docker host. Never overwrite data or print credentials."""

import argparse
import csv
import os
import re
import secrets
import shutil
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
CADDY = re.search(r"image: (caddy:\S+)", (HERE / "compose.yaml").read_text()).group(1)


def setup(domain: str, dataset: Path, private: Path):
    domain = domain.lower()
    local = domain == "localhost"
    if not local and (
        len(domain) > 253
        or "." not in domain
        or not domain.split(".")[-1].isalpha()
        or not all(
            re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", x)
            for x in domain.split(".")
        )
    ):
        raise SystemExit(
            "Use a bare DNS hostname such as fraud.example.org or localhost for testing."
        )
    private = private.expanduser().resolve()
    if private.is_relative_to(HERE.parent) or any(c in str(private) for c in "'\r\n$"):
        raise SystemExit(
            "Choose a private directory outside the project without quotes or special characters."
        )
    if private.exists():
        raise SystemExit("The private directory already exists. No files changed.")
    with dataset.open(encoding="utf-8-sig", newline="") as csv_file:
        records = csv.DictReader(csv_file)
        fields = {
            "transaction_id",
            "timestamp_ist",
            "amount_inr",
            "customer_id",
            "is_fraud",
        }
        if not fields.issubset(records.fieldnames or []) or next(records, None) is None:
            raise SystemExit("Supply a nonempty SentinelX payment CSV.")
    password = secrets.token_urlsafe(32)
    hashed = subprocess.run(
        [
            "docker",
            "run",
            "--rm",
            "-i",
            CADDY,
            "caddy",
            "hash-password",
            "--algorithm",
            "bcrypt",
        ],
        input=password + "\n",
        text=True,
        stdout=subprocess.PIPE,
        check=True,
    ).stdout.strip()
    if not re.fullmatch(r"\$2[aby]\$\d\d\$[./a-zA-Z0-9]{53}", hashed):
        raise SystemExit("Could not create the login hash.")
    private.mkdir(mode=0o700, parents=True)
    settings = private / "settings"
    settings.mkdir()
    settings.chmod(0o755)
    # Only the parent owner can traverse the private directory on the host.
    # Inside the container UID 10001 can read the two explicitly mounted paths.
    payments = private / "Fraud_detection.csv"
    shutil.copyfile(dataset, payments)
    payments.chmod(0o644)

    def write(file, text, mode=0o600):
        file.write_text(text + "\n", encoding="utf-8", newline="\n")
        file.chmod(mode)

    write(private / "users", "analyst " + hashed)
    write(private / "dashboard.password", password)
    write(settings / "training.key", secrets.token_urlsafe(36), 0o644)
    write(
        settings / "gemini.env",
        "GEMINI_API_KEY=\nGEMINI_MODEL=gemini-3.1-flash-lite",
        0o644,
    )
    http, https = (
        ("127.0.0.1:18080", "127.0.0.1:18443")
        if local
        else ("0.0.0.0:80", "0.0.0.0:443")
    )
    write(
        private / "deploy.env",
        (
            f"SENTINEL_DOMAIN={domain}\n"
            f"SENTINEL_PRIVATE_DIR='{private.as_posix()}'\n"
            f"SENTINEL_HTTP_BIND={http}\nSENTINEL_HTTPS_BIND={https}"
        ),
    )
    print(
        f"Private files created in {private}. Login user is analyst. Keep dashboard.password private."
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--domain", required=True)
    parser.add_argument("--dataset", type=Path, required=True)
    parser.add_argument(
        "--private-dir", type=Path, default=Path.home() / "sentinelx/private"
    )
    args = parser.parse_args()
    os.umask(0o077)
    setup(args.domain, args.dataset, args.private_dir)
    from database import provision

    provision(args.private_dir.expanduser())

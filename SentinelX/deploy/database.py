"""Generate local Supabase database credentials once, outside the release directory."""

import argparse
import os
import secrets
from pathlib import Path


def provision(private: Path):
    private = private.resolve()
    if not (private / "deploy.env").is_file():
        raise SystemExit("Run setup.py first.")
    admin_env = private / "postgres.env"
    url = private / "database.url"
    if admin_env.exists() or url.exists():
        if not admin_env.is_file() or not url.is_file():
            raise SystemExit("Incomplete database configuration. Restore the missing private file.")
        return
    password = secrets.token_urlsafe(40)
    with admin_env.open("x", encoding="ascii", newline="\n") as file:
        file.write(f"POSTGRES_PASSWORD={secrets.token_urlsafe(40)}\nSENTINEL_APP_PASSWORD={password}\n")
    admin_env.chmod(0o600)
    with url.open("x", encoding="ascii", newline="\n") as file:
        file.write(f"postgresql://sentinelx_app:{password}@database:5432/postgres?sslmode=disable\n")
    # The parent is owner-only. Only this file is mounted in the unprivileged API.
    url.chmod(0o644)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--private-dir", type=Path, default=Path.home() / "sentinelx/private")
    os.umask(0o077)
    provision(parser.parse_args().private_dir)

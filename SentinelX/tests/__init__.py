"""Tests must never inherit a live PostgreSQL write target from .env or Docker."""

import os

os.environ["SENTINEL_DATABASE_URL"] = ""
os.environ["SENTINEL_DATABASE_URL_FILE"] = os.getenv("SENTINEL_TEST_DATABASE_URL_FILE", "")
os.environ["SENTINEL_IMPORT_SQLITE"] = ""

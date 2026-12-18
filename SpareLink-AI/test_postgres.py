"""Opt-in integration tests against a disposable PostgreSQL database on loopback."""
from contextlib import contextmanager
import os
from pathlib import Path
import secrets
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import urlsplit

from fastapi.testclient import TestClient
import psycopg
from psycopg import sql

import api
from database import Database, postgres_options


class ConfigurationTests(unittest.TestCase):
    def test_postgres_requires_tls_off_loopback(self):
        url = "postgresql://user@db.example.org/postgres"
        self.assertEqual(postgres_options(url)["sslmode"], "require")
        self.assertEqual(postgres_options(url + "?sslmode=verify-full")["sslmode"], "verify-full")
        with self.assertRaises(ValueError):
            postgres_options(url + "?sslmode=disable")

    def test_invalid_config_never_opens_sqlite(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "unexpected.sqlite"
            with self.assertRaises(ValueError), Database(path, "https://invalid").running():
                self.fail("Invalid configuration was accepted")
            self.assertFalse(path.exists())


@contextmanager
def isolated_postgres():
    # Never test against SUPABASE_DB_URL. Only create/drop our own temporary DB.
    url = os.environ["SPARELINK_TEST_DB_URL"]
    parsed = urlsplit(url)
    if parsed.hostname != "127.0.0.1" or parsed.query or parsed.fragment:
        raise ValueError("Use a local PostgreSQL test URI at 127.0.0.1 without query options")
    name = "sparelink_test_" + secrets.token_hex(8)
    db_url = parsed._replace(path="/" + name).geturl()
    with psycopg.connect(url, autocommit=True, hostaddr="127.0.0.1") as admin:
        admin.execute(sql.SQL("create database {}").format(sql.Identifier(name)))
        try:
            with psycopg.connect(db_url) as con:
                for file in sorted((api.root / "supabase" / "migrations").glob("*.sql")):
                    con.execute(file.read_text(encoding="utf-8"))
            with tempfile.TemporaryDirectory() as tmp:
                path = Path(tmp) / "unexpected.sqlite"
                with patch.object(api, "db", Database(path, db_url)):
                    yield
                if path.exists():
                    raise AssertionError("PostgreSQL unexpectedly wrote a local file")
        finally:
            admin.execute(sql.SQL("drop database {}").format(sql.Identifier(name)))


@unittest.skipUnless(os.getenv("SPARELINK_TEST_DB_URL"), "Requires isolated local PostgreSQL")
class PostgresTests(unittest.TestCase):
    def test_setup_and_persistence(self):
        with isolated_postgres(), patch.dict(os.environ, SPARELINK_SETUP_PASSWORD=""):
            for invalid in ("", "ChangeMe!123"):
                os.environ["SPARELINK_SETUP_PASSWORD"] = invalid
                with self.assertRaisesRegex(RuntimeError, "SPARELINK_SETUP_PASSWORD"), TestClient(api.app):
                    self.fail("Server accepted an insecure setup password")
            password = secrets.token_urlsafe(24)
            os.environ["SPARELINK_SETUP_PASSWORD"] = password
            with TestClient(api.app) as client:
                self.assertEqual(client.get("/health").json()["database"], "postgresql")
                with api.db.transaction() as con:
                    self.assertEqual(con.execute("select role from accounts").fetchall(), [("Admin",)])
                credentials = {"email": "admin@sparelink.local", "password": password}
                token = client.post("/auth/login", json=credentials).json()["token"]
                with api.db.transaction() as con:
                    self.assertNotEqual(con.execute("select token from sessions").fetchone()[0], token)
                headers = {"Authorization": "Bearer " + token}
                snapshot = client.get("/workspace", headers=headers).json()
                snapshot["state"]["inv"][0]["name"] = "बेअरिंग ? 100%"
                self.assertEqual(client.put("/workspace", json=snapshot, headers=headers).status_code, 200)
                self.assertEqual(client.put("/workspace", json=snapshot, headers=headers).status_code, 409)
                self.assertEqual(client.post("/stock/confirm", json={"inventory_ids": [0]}, headers=headers).status_code, 200)
                with self.assertRaisesRegex(RuntimeError, "rollback"), api.db.transaction() as con:
                    con.execute("delete from stock_updates")
                    raise RuntimeError("rollback")
                with api.db.transaction() as con:
                    self.assertEqual(con.execute("select count(*) from stock_updates").fetchone()[0], 1)

            del os.environ["SPARELINK_SETUP_PASSWORD"]
            with TestClient(api.app) as client:
                result = client.get("/workspace", headers=headers).json()
                self.assertEqual(result["state"]["inv"][0]["name"], "बेअरिंग ? 100%")
                self.assertEqual(result["revision"], 2)
                self.assertEqual(client.post("/auth/logout", headers=headers).status_code, 200)
                self.assertEqual(client.get("/auth/me", headers=headers).status_code, 401)

    def test_registration_upload_and_cache(self):
        with isolated_postgres(), patch.dict(os.environ, SPARELINK_SETUP_PASSWORD=secrets.token_urlsafe(24)), TestClient(api.app) as client:
            company = {"email": "new@example.org", "password": secrets.token_urlsafe(16),
                       "role": "Supplier", "business_name": "Supplier"}
            created = client.post("/auth/register", json=company).json()
            self.assertEqual(client.post("/auth/register", json=company).status_code, 409)
            headers = {"Authorization": "Bearer " + created["token"]}
            index = created["account"]["businessIndex"]
            for content in (b"%PDF-1.4 first", b"%PDF-1.4 replacement\x00\xff"):
                response = client.post("/supplier/onboarding", headers=headers,
                    data={"latitude": "21.1", "longitude": "79.1", "registration": "ABC123"},
                    files={"document": ("proof.pdf", content, "application/pdf")})
                self.assertEqual(response.status_code, 200)
                self.assertEqual(client.get(f"/supplier/{index}/document", headers=headers).content, content)
            route = {"from_lat": 21.1, "from_lng": 79.1, "to_lat": 21.2, "to_lng": 79.2}
            with patch("api.httpx.Client.get", side_effect=api.httpx.ConnectError("offline")) as get:
                for expected in (False, True):
                    self.assertEqual(client.post("/route/estimate", headers=headers, json=route).json()["cached"], expected)
                self.assertEqual(get.call_count, 1)

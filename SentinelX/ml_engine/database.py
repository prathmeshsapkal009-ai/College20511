"""PostgreSQL access shared by the API and approved-case trainer."""

import os
import sqlite3
from contextlib import closing
from itertools import islice
from pathlib import Path

PAYMENT_FIELDS = (
    "source,id,ts,customer,account,recipient,device,amount,channel,category,"
    "probability,route,status,payload,vector,label,model,signals"
)
NOTE_FIELDS = "source,id,at,outcome,remarks,owner"
TABLES = {
    "payments": PAYMENT_FIELDS,
    "notes": NOTE_FIELDS,
    "outbox": "topic,event_key,body",
    "training_cases": "id,reason,saved,features,decision,revision",
    "training_audit": "id,revision,at,decision,reviewer,evidence",
    "metadata": "version",
}


def database_url():
    filename = os.getenv("SENTINEL_DATABASE_URL_FILE")
    if filename:
        value = Path(filename).read_text(encoding="utf-8-sig").strip()
        if not value:
            raise RuntimeError("The configured PostgreSQL connection file is empty.")
        return value
    return os.getenv("SENTINEL_DATABASE_URL", "").strip()


def connect(url, *, read_only=False):
    import psycopg
    from psycopg.conninfo import conninfo_to_dict
    from psycopg.rows import dict_row

    try:
        options = conninfo_to_dict(url)
    except psycopg.Error:
        raise RuntimeError("Invalid SentinelX database connection string.") from None
    if not options.get("host"):
        raise RuntimeError("A PostgreSQL host is required.")
    if (
        options["host"] not in {"database", "localhost", "127.0.0.1", "::1"}
        and options.get("sslmode") != "verify-full"
    ):
        raise RuntimeError("Remote PostgreSQL requires sslmode=verify-full and a trusted CA.")
    conn = psycopg.connect(
        **options, autocommit=True, connect_timeout=10, prepare_threshold=None, row_factory=dict_row
    )
    try:
        conn.execute("SET search_path TO pg_catalog, sentinelx")
        # Preserve the exact float8 prediction on a text-protocol round trip.
        conn.execute("SET extra_float_digits TO 3")
        if read_only:
            conn.execute("SET default_transaction_read_only = on")
        conn.execute("SELECT 1 FROM sentinelx.metadata LIMIT 1")
    except Exception:
        conn.close()
        raise
    return conn


class Postgres:
    """The ordered worker and HTTP handlers share one session under Store.lock."""

    def __init__(self, url):
        self._url = url
        self._conn = connect(url)
        self._tx = None

    @property
    def connection(self):
        if self._conn.closed and self._tx is None:
            self._conn = connect(self._url)
        return self._conn

    def __enter__(self):
        if self._tx is not None:
            raise RuntimeError("Unexpected nested store transaction")
        tx = self.connection.transaction()
        tx.__enter__()
        self._tx = tx
        return self

    def __exit__(self, *error):
        try:
            return self._tx.__exit__(*error)
        finally:
            self._tx = None

    def close(self):
        self._conn.close()

    def execute(self, sql, params=()):
        # Store SQL is static, with qmark placeholders. Never interpolate bound data.
        if not params:
            return self.connection.execute(sql)
        return self.connection.execute(sql.replace("?", "%s"), params)

    def executemany(self, sql, rows):
        with self.connection.cursor() as cur:
            cur.executemany(sql.replace("?", "%s"), rows)

    def copy_rows(self, table, rows):
        columns = TABLES[table]
        # PostgreSQL COPY FROM cannot enforce RLS. Keep the same restricted role
        # for bulk loads and ordinary requests, with one bound INSERT per batch.
        values = "(" + ",".join(["%s"] * len(columns.split(","))) + ")"
        iterator = iter(rows)
        while batch := list(islice(iterator, 500)):
            placeholders = ",".join([values] * len(batch))
            self.connection.execute(
                f"INSERT INTO sentinelx.{table} ({columns}) VALUES {placeholders}",
                [value for row in batch for value in row],
            )

    def import_legacy(self, path):
        """Copy the original ordered SQLite records once, as a single transaction."""
        path = Path(path)
        if not path.is_file() or self.execute("SELECT 1 FROM metadata LIMIT 1").fetchone():
            return
        with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as old, self:
            old.execute("BEGIN")
            if not old.execute("SELECT 1 FROM metadata LIMIT 1").fetchone():
                raise RuntimeError("Legacy database has no dataset version. Migration stopped.")
            for table, columns in TABLES.items():
                if self.execute(f"SELECT 1 FROM {table} LIMIT 1").fetchone():
                    raise RuntimeError("Refusing to merge into a partially populated database.")
                count = old.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
                projection = columns
                if table == "payments" and "signals" not in {r[1] for r in old.execute("PRAGMA table_info(payments)")}:
                    projection = columns.removesuffix(",signals") + ",NULL"
                self.copy_rows(table, old.execute(f"SELECT {projection} FROM {table} ORDER BY rowid"))
                actual = self.execute(f"SELECT count(*) AS n FROM {table}").fetchone()["n"]
                if count != actual:
                    raise RuntimeError(f"Count mismatch during {table} migration.")

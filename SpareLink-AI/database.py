"""Transactional storage for the local SQLite file or a private Supabase schema."""
from contextlib import closing, contextmanager
from pathlib import Path
import sqlite3

import psycopg
from psycopg.conninfo import conninfo_to_dict
from psycopg_pool import ConnectionPool


def postgres_options(url: str) -> dict:
    if not url.startswith(("postgresql://", "postgres://")):
        raise ValueError("SUPABASE_DB_URL must be a PostgreSQL connection URI")
    try:
        config = conninfo_to_dict(url)
    except psycopg.ProgrammingError:
        raise ValueError("Invalid SUPABASE_DB_URL. Check the URI and password encoding.") from None
    host = config.get("host")
    if not host:
        raise ValueError("SUPABASE_DB_URL must include a database host")
    options = {"connect_timeout": 8, "prepare_threshold": None}
    if host not in {"localhost", "127.0.0.1", "::1"}:
        mode = config.get("sslmode", "require")
        if mode not in {"require", "verify-ca", "verify-full"}:
            raise ValueError("Remote PostgreSQL connections require TLS")
        options["sslmode"] = mode
    return options


class Connection:
    """Shared queries use ? for bound values and never for SQL literals."""

    def __init__(self, raw: sqlite3.Connection | psycopg.Connection):
        self.raw = raw

    def execute(self, statement: str, params: tuple = ()):
        if isinstance(self.raw, psycopg.Connection):
            statement = statement.replace("?", "%s")
        return self.raw.execute(statement, params)


class Database:
    def __init__(self, path: Path, url: str = ""):
        self.path = path
        self.url = url.strip()
        self.pool: ConnectionPool | None = None

    @contextmanager
    def running(self):
        if not self.url:
            with closing(sqlite3.connect(self.path)) as con:
                con.executescript(SQLITE_SCHEMA)
            yield
            return

        with ConnectionPool(
            self.url, kwargs=postgres_options(self.url), open=False,
            min_size=1, max_size=5, timeout=10, name="sparelink",
            check=ConnectionPool.check_connection,
        ) as pool:
            self.pool = pool
            try:
                yield
            finally:
                self.pool = None

    @contextmanager
    def transaction(self):
        if self.url:
            if self.pool is None:
                raise RuntimeError("PostgreSQL connection pool is closed")
            with self.pool.connection() as con:
                # Scope the search path to this transaction, including on pooled connections.
                con.execute("set local search_path = pg_catalog, sparelink")
                yield Connection(con)
        else:
            with closing(sqlite3.connect(self.path)) as con, con:
                yield Connection(con)


SQLITE_SCHEMA = """
create table if not exists workspace (id integer primary key, revision integer, body text);
create table if not exists accounts (
    id integer primary key, email text unique not null, password_hash text not null,
    business_index integer not null, role text not null, active integer not null default 1,
    created_at integer not null
);
create table if not exists sessions (
    token text primary key, account_id integer not null, expires_at integer not null,
    created_at integer not null
);
create table if not exists stock_updates (
    id integer primary key, business_index integer not null, inventory_id integer not null,
    quantity integer not null, confirmed_at integer not null, account_id integer not null
);
create table if not exists route_cache (
    cache_key text primary key, distance_km real not null, duration_min integer not null,
    source text not null, expires_at integer not null
);
create table if not exists verification_documents (
    business_index integer primary key, filename text not null, content_type text not null,
    content blob not null, submitted_at integer not null
);
"""

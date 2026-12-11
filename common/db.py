"""Postgres helpers: pool, simple ordered SQL migrations, bulk insert, run log.

Shared between longtail-stock-desk and tokenized-stocks-atlas (keep the two copies in sync).
"""
from __future__ import annotations

import json
import logging
import os
import pathlib
from typing import Any, Iterable, Sequence

from psycopg.types.json import Jsonb
from psycopg_pool import AsyncConnectionPool

log = logging.getLogger("db")


async def open_pool() -> AsyncConnectionPool:
    pool = AsyncConnectionPool(os.environ["DATABASE_URL"], min_size=1, max_size=8, open=False,
                               kwargs={"autocommit": True})
    await pool.open(wait=True, timeout=60)
    return pool


async def migrate(pool: AsyncConnectionPool, directory: str | pathlib.Path) -> None:
    files = sorted(pathlib.Path(directory).glob("*.sql"))
    async with pool.connection() as conn:
        await conn.execute("create table if not exists schema_migrations(name text primary key, applied_at timestamptz default now())")
        done = {r[0] for r in await (await conn.execute("select name from schema_migrations")).fetchall()}
        for f in files:
            if f.name in done:
                continue
            log.info("applying migration %s", f.name)
            async with conn.transaction():
                await conn.execute(f.read_text())
                await conn.execute("insert into schema_migrations(name) values (%s)", (f.name,))


def j(v: Any) -> Jsonb | None:
    return None if v is None else Jsonb(v)


async def insert_many(pool: AsyncConnectionPool, table: str, cols: Sequence[str], rows: Iterable[Sequence[Any]],
                      on_conflict: str = "") -> int:
    """Bulk insert. on_conflict is appended verbatim, e.g. "on conflict do nothing"."""
    rows = list(rows)
    if not rows:
        return 0
    sql = f"insert into {table} ({', '.join(cols)}) values ({', '.join(['%s'] * len(cols))}) {on_conflict}"
    async with pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.executemany(sql, rows)
    return len(rows)


async def log_run(pool: AsyncConnectionPool, task: str, ok: bool, n: int, ms: int, error: str | None = None,
                  detail: dict | None = None) -> None:
    try:
        async with pool.connection() as conn:
            await conn.execute(
                "insert into collector_runs(task, ok, n, ms, error, detail) values (%s,%s,%s,%s,%s,%s)",
                (task, ok, n, ms, (error or "")[:2000] or None, j(detail)))
    except Exception:  # never let logging kill a task
        log.exception("failed to log run")


def dumps(v: Any) -> str:
    return json.dumps(v, default=str)

"""Postgres (Supabase) access.

Three ways to open a transaction — pick the narrowest one that works:

* user_tx(user_id) — runs as the Postgres `authenticated` role with that user's id
  in the JWT claims, so every Row Level Security policy applies (auth.uid() works).
  Use this for every logged-in user operation.
* anon_tx()        — runs as the `anon` role (public customers). Anon can only call
  the whitelisted SECURITY DEFINER functions (public_menu, place_order, ...).
* admin_tx()       — privileged connection, bypasses RLS. ONLY for platform tasks that
  no user can do for themselves: creating a new restaurant at sign-up, accepting a
  staff invite, verifying the kitchen PIN, and the demo seed script.
"""

import json
import os
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncIterator

import asyncpg
from dotenv import load_dotenv

load_dotenv(Path(__file__).parent.parent / ".env")

_pool: asyncpg.Pool | None = None


async def _init_conn(conn: asyncpg.Connection) -> None:
    await conn.set_type_codec("jsonb", encoder=json.dumps, decoder=json.loads, schema="pg_catalog")
    await conn.set_type_codec("json", encoder=json.dumps, decoder=json.loads, schema="pg_catalog")


async def get_pool() -> asyncpg.Pool:
    global _pool
    if _pool is None:
        # statement_cache_size=0: required behind Supabase's transaction pooler (pgbouncer).
        _pool = await asyncpg.create_pool(
            os.environ["SUPABASE_DB_URL"], min_size=1, max_size=10, statement_cache_size=0, init=_init_conn
        )
    return _pool


async def close_pool() -> None:
    global _pool
    if _pool is not None:
        await _pool.close()
        _pool = None


@asynccontextmanager
async def _scoped_tx(role: str, claims: dict) -> AsyncIterator[asyncpg.Connection]:
    """BEGIN + identity setup sent as ONE round trip (the DB is in a remote region, so
    round trips dominate latency). `claims` only ever contains a validated UUID + role."""
    pool = await get_pool()
    async with pool.acquire() as conn:
        claims_sql = json.dumps(claims).replace("'", "''")
        await conn.execute(
            f"begin; select set_config('request.jwt.claims', '{claims_sql}', true); set local role {role};"
        )
        try:
            yield conn
        except BaseException:
            await conn.execute("rollback")
            raise
        else:
            await conn.execute("commit")


@asynccontextmanager
async def user_tx(user_id: str) -> AsyncIterator[asyncpg.Connection]:
    uid = str(uuid.UUID(user_id))  # never interpolate anything but a canonical UUID
    async with _scoped_tx("authenticated", {"sub": uid, "role": "authenticated"}) as conn:
        yield conn


@asynccontextmanager
async def anon_tx() -> AsyncIterator[asyncpg.Connection]:
    async with _scoped_tx("anon", {"role": "anon"}) as conn:
        yield conn


@asynccontextmanager
async def admin_tx() -> AsyncIterator[asyncpg.Connection]:
    pool = await get_pool()
    async with pool.acquire() as conn:
        async with conn.transaction():
            yield conn

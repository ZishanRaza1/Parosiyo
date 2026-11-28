"""Apply SQL migrations in backend/migrations/ to the Supabase Postgres database.

Run:  cd /app/backend && python migrate.py
Each file runs once, in name order, inside its own transaction, and is recorded in
public.schema_migrations so re-running is safe.
"""

import asyncio
import os
from pathlib import Path

import asyncpg
from dotenv import load_dotenv

ROOT = Path(__file__).parent
load_dotenv(ROOT / ".env")


async def main() -> None:
    conn = await asyncpg.connect(os.environ["SUPABASE_DB_URL"], statement_cache_size=0)
    try:
        await conn.execute(
            "create table if not exists public.schema_migrations (name text primary key, applied_at timestamptz default now())"
        )
        await conn.execute("alter table public.schema_migrations enable row level security")
        done = {r["name"] for r in await conn.fetch("select name from public.schema_migrations")}
        for path in sorted((ROOT / "migrations").glob("*.sql")):
            if path.name in done:
                print(f"skip   {path.name}")
                continue
            async with conn.transaction():
                await conn.execute(path.read_text())
                await conn.execute("insert into public.schema_migrations(name) values($1)", path.name)
            print(f"apply  {path.name}")
    finally:
        await conn.close()


if __name__ == "__main__":
    asyncio.run(main())

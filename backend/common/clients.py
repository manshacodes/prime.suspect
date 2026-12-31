"""Shared Postgres and Redis connections."""

import os

from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool
from redis.asyncio import Redis


def postgres(env: str = "DATABASE_URL", size: int = 4, keep_open: int = 1) -> AsyncConnectionPool:
    return AsyncConnectionPool(
        os.environ[env],
        min_size=keep_open,
        max_size=size,
        open=False,
        kwargs={"autocommit": True, "row_factory": dict_row},
        check=AsyncConnectionPool.check_connection,
    )


def redis(env: str = "REDIS_URL") -> Redis:
    return Redis.from_url(
        os.environ[env], decode_responses=True, socket_connect_timeout=3, socket_timeout=8
    )


async def rows(pool: AsyncConnectionPool, sql: str, *args) -> list[dict]:
    async with pool.connection() as conn:
        cur = await conn.execute(sql, args)
        return await cur.fetchall() if cur.description else []


async def row(pool: AsyncConnectionPool, sql: str, *args) -> dict | None:
    found = await rows(pool, sql, *args)
    return found[0] if found else None

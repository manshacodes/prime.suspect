"""Connects calls: takes them off the queue and saves them in the database, oldest first.

A call leaves the queue only after it is saved, so a failure never loses one.
"""

import asyncio
import os

import psycopg
from redis.exceptions import RedisError

from common.clients import postgres, redis
from show.common import CALL_FIELDS, beat, live_config, log, read_call


async def save(call: dict) -> None:
    """Uses its own short connection, so a slow save cannot block the heartbeat."""
    async with await psycopg.AsyncConnection.connect(os.environ["DATABASE_URL"]) as conn:
        await conn.execute(
            """INSERT INTO calls (id, kind, name, "to", from_city, to_city, sent_at)
               VALUES (%s, %s, %s, %s, %s, %s, %s) ON CONFLICT DO NOTHING""",
            [call[field] for field in CALL_FIELDS],
        )
        if call["kind"] == "probe":
            await conn.execute(
                "DELETE FROM calls WHERE kind = 'probe' AND saved_at < now() - interval '2 minutes'"
            )


async def save_oldest(queue, name: str) -> str | None:
    """Saves one call. Returns "saved", None if the queue is empty, or what went wrong."""
    oldest = await queue.lindex(name, -1)
    if oldest is None:
        return None
    try:
        await save(read_call(oldest))
    except ValueError as error:
        return f"could not read the oldest call, trying it again: {error}"
    except psycopg.Error as error:
        return f"could not connect call, trying it again: {str(error).split('FATAL:')[-1].strip()}"
    await queue.lrem(name, -1, oldest)
    return "saved"


async def main() -> None:
    db, queue = postgres(size=1), redis()
    await db.open()
    listening = None
    saved = 0
    while True:
        try:
            wanted = (await live_config(db))["worker_queue"]
            if wanted != listening:
                listening = wanted
                await log(db, "worker", "info", f"worker listening on queue '{listening}'")
            await beat(db, "worker", {"listens_to": listening, "saved_since_start": saved})
            result = await save_oldest(queue, listening)
            if result == "saved":
                saved += 1
                continue
            if result:
                await log(db, "worker", "error", result)
        except (RedisError, psycopg.Error, OSError) as error:
            print("worker:", type(error).__name__, error)
        await asyncio.sleep(1 if listening else 2)


if __name__ == "__main__":
    asyncio.run(main())

"""Takes wishes off the queue and saves them in the database."""

import asyncio
import json

from redis.exceptions import RedisError

from common.clients import postgres, redis, rows
from show.common import beat, live_config, log


async def save(db, wish: dict) -> None:
    await rows(
        db,
        """INSERT INTO wishes (id, kind, name, message, sent_at)
           VALUES (%s, %s, %s, %s, %s) ON CONFLICT DO NOTHING""",
        wish["id"], wish["kind"], wish["name"], wish["message"], wish["sent_at"],
    )
    if wish["kind"] == "probe":
        await rows(
            db, "DELETE FROM wishes WHERE kind = 'probe' AND saved_at < now() - interval '2 minutes'"
        )


async def main() -> None:
    db, queue = postgres(), redis()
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
            item = await queue.brpop([listening], timeout=1)
            if item:
                await save(db, json.loads(item[1]))
                saved += 1
        except (RedisError, OSError) as error:
            print("worker:", type(error).__name__, error)
            await asyncio.sleep(1)


if __name__ == "__main__":
    asyncio.run(main())

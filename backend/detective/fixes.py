"""The only changes Prime Suspect may make, and only after a person approves.

Uses the separate `operator` login, so the detective itself stays read-only.
"""

import asyncio
from dataclasses import dataclass

from psycopg.types.json import Jsonb

from common.clients import rows

FIXES = {
    "restore_worker_queue": {
        "label": "Point the worker back at its previous queue",
        "does": "Rolls back only the worker's queue name. Waiting wishes are then saved.",
    },
    "clear_firework_cache": {
        "label": "Clear cached firework frames and undo their last change",
        "does": "Deletes temporary picture frames from Redis and rolls back the frame settings. No wishes are deleted.",
    },
}


@dataclass
class Operator:
    db: object
    redis: object

    async def _roll_back(self, *keys: str) -> None:
        found = await rows(self.db, "SELECT config FROM releases ORDER BY id DESC LIMIT 20")
        live = found[0]["config"]
        for old in found[1:]:
            if any(old["config"][k] != live[k] for k in keys):
                fixed = live | {k: old["config"][k] for k in keys}
                await rows(
                    self.db, "INSERT INTO releases (title, config) VALUES (%s, %s)",
                    f"Fix: roll back {', '.join(keys)}", Jsonb(fixed),
                )
                return

    async def apply(self, fix: str) -> None:
        if fix == "restore_worker_queue":
            await self._roll_back("worker_queue")
        elif fix == "clear_firework_cache":
            await self._roll_back("fx_frames", "fx_ttl_seconds")
            await asyncio.sleep(3)  # let the web server pick up the new setting first
            async for key in self.redis.scan_iter("fx:*", count=500):
                await self.redis.unlink(key)
        else:
            raise ValueError(f"unknown fix {fix}")

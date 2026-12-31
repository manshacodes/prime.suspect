"""The only changes Prime Suspect may make, and only after a person approves.

Uses the separate `operator` login, so the detective itself stays read-only.
"""

import asyncio
from dataclasses import dataclass

from psycopg.types.json import Jsonb

from common.clients import rows
from show.common import PUBLISH_QUEUE, SET_ASIDE, read_wish

FIXES = {
    "restore_worker_queue": {
        "label": "Point the worker back at its previous queue",
        "does": "Rolls back only the worker's queue name. Waiting wishes are then saved.",
    },
    "free_database_connections": {
        "label": "Undo the last change to the big screens",
        "does": "Rolls back only the number of screens, which closes the extra connections. Waiting wishes are then saved.",
    },
    "set_broken_wish_aside": {
        "label": "Move the broken wish out of the way",
        "does": "Puts unreadable wishes from the front of the queue on a separate list for a person to read. Nothing is deleted.",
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

    async def _set_aside_broken(self) -> None:
        for _ in range(100):
            oldest = await self.redis.lindex(PUBLISH_QUEUE, -1)
            if oldest is None:
                return
            try:
                read_wish(oldest)
                return  # the front of the queue is fine, so there is nothing to move
            except ValueError:
                await self.redis.lmove(PUBLISH_QUEUE, SET_ASIDE, "RIGHT", "LEFT")

    async def apply(self, fix: str) -> None:
        if fix == "restore_worker_queue":
            await self._roll_back("worker_queue")
        elif fix == "free_database_connections":
            await self._roll_back("wall_screens")
        elif fix == "set_broken_wish_aside":
            await self._set_aside_broken()
        elif fix == "clear_firework_cache":
            await self._roll_back("fx_frames", "fx_ttl_seconds")
            await asyncio.sleep(3)  # let the web server pick up the new setting first
            async for key in self.redis.scan_iter("fx:*", count=500):
                await self.redis.unlink(key)
        else:
            raise ValueError(f"unknown fix {fix}")

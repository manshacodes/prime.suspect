"""Live numbers for the control room. Read-only, and used for display, never as proof."""

import asyncio
import time

import psycopg
from redis.exceptions import RedisError

from common.clients import row
from show.common import PUBLISH_QUEUE

TEST_CALLS_SHOWN = 20


class Live:
    def __init__(self, db, redis, probe) -> None:
        self.db, self.redis, self.probe = db, redis, probe
        self._latest: dict = {}
        self._read_at = 0.0
        self._lock = asyncio.Lock()

    async def read(self) -> dict:
        """At most one real reading a second, however many screens are open."""
        async with self._lock:
            if time.monotonic() - self._read_at >= 1:
                names = ("redis", "queue", "worker", "database")
                found = await asyncio.gather(
                    *(self._or_none(r) for r in (self._redis(), self._queue(), self._worker(), self._database()))
                )
                self._latest = dict(zip(names, found))
                self._read_at = time.monotonic()
        return self._latest | {"web": self._web(), "test_calls": self._test_calls()}

    async def _or_none(self, reading) -> dict | None:
        """None means we could not look. The screen must not show an old or made-up number."""
        try:
            return await asyncio.wait_for(reading, timeout=3)
        except (psycopg.Error, RedisError, OSError, TimeoutError, KeyError, TypeError):
            return None

    async def _redis(self) -> dict:
        info = await self.redis.info("memory")
        return {
            "used_mb": round(info["used_memory"] / 2**20, 1),
            "limit_mb": round(info["maxmemory"] / 2**20, 1),
        }

    async def _queue(self) -> dict:
        return {"waiting": await self.redis.llen(PUBLISH_QUEUE)}

    async def _worker(self) -> dict:
        r = await row(
            self.db,
            """SELECT extract(epoch FROM now() - beat_at)::float AS age
               FROM service_status WHERE service = 'worker'""",
        )
        return {"seconds_ago": round(r["age"], 1)}

    async def _database(self) -> dict:
        r = await row(self.db, "SELECT used, allowed FROM show_connections")
        return {"used": r["used"], "limit": r["allowed"]}

    def _web(self) -> dict | None:
        if not self.probe.sent:
            return None
        last = self.probe.sent[-1]
        return {"status": last.status, "seconds_ago": round(time.monotonic() - last.at, 1)}

    def _test_calls(self) -> list[dict]:
        newest = list(self.probe.sent)[-TEST_CALLS_SHOWN:][::-1]
        return [
            {
                "from_city": s.from_city, "to_city": s.to_city,
                "seconds_ago": round(time.monotonic() - s.at, 1),
                "state": "connected" if s.saved else "calling" if s.id else "refused",
            }
            for s in newest
        ]

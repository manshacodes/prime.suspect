"""The alarm. Sends a small test call every two seconds and checks that it connects."""

import asyncio
import random
import time
from collections import deque
from dataclasses import dataclass, field

import httpx
import psycopg

from common.clients import rows

EVERY_SECONDS = 2
ALERT_AFTER_SECONDS = 8
CITIES = ["delhi", "mumbai", "london", "new-york", "tokyo", "sydney", "paris", "dubai", "singapore", "toronto"]


@dataclass
class Sent:
    at: float
    status: int | None
    id: str | None
    from_city: str = ""
    to_city: str = ""
    saved: bool = False


@dataclass
class Probe:
    http: httpx.AsyncClient
    db: object
    sent: deque = field(default_factory=lambda: deque(maxlen=60))
    broken_since: float | None = None
    healthy_since: float | None = None

    async def send(self) -> Sent:
        start, end = random.sample(CITIES, 2)
        call = {"name": "Prime Suspect", "to": "Test line", "from_city": start, "to_city": end, "kind": "probe"}
        entry = Sent(time.monotonic(), None, None, start, end)
        try:
            answer = await self.http.post("/api/show/calls", json=call)
            entry.status = answer.status_code
            entry.id = answer.json().get("id") if answer.status_code == 202 else None
        except httpx.HTTPError:
            pass
        self.sent.append(entry)
        return entry

    async def refresh(self) -> None:
        waiting = [s.id for s in self.sent if s.id and not s.saved]
        if waiting:
            found = {
                str(r["id"])
                for r in await rows(self.db, "SELECT id FROM calls WHERE id = ANY(%s::uuid[])", waiting)
            }
            for s in self.sent:
                s.saved = s.saved or s.id in found
        now = time.monotonic()
        # Judge only calls old enough to have had a fair chance of being saved.
        due = [s for s in self.sent if now - s.at > 2]
        if due and due[-1].saved:
            self.healthy_since = self.healthy_since or now
            self.broken_since = None
        elif due:
            self.broken_since = self.broken_since or due[-1].at
            self.healthy_since = None

    @property
    def alarm(self) -> bool:
        return bool(self.broken_since) and time.monotonic() - self.broken_since > ALERT_AFTER_SECONDS

    def healthy_for(self) -> float:
        return time.monotonic() - self.healthy_since if self.healthy_since else 0.0

    async def confirm_recovery(self, timeout: float = 25) -> bool:
        """True only when a call sent after this call is really saved."""
        started = time.monotonic()
        while time.monotonic() - started < timeout:
            await asyncio.sleep(1)
            if any(s.saved and s.at > started for s in self.sent):
                # Stop the old alarm now, or it would open a second case for the same outage.
                self.broken_since, self.healthy_since = None, time.monotonic()
                return True
        return False

    async def run_forever(self) -> None:
        while True:
            try:
                await self.send()
                await asyncio.sleep(EVERY_SECONDS / 2)
                await self.refresh()
            except (psycopg.Error, OSError) as error:
                print("probe:", type(error).__name__, error)
            await asyncio.sleep(EVERY_SECONDS / 2)

"""One visitor at a time. Only the public link uses this.

There is one real website to break, so two visitors pressing buttons at once would spoil each
other's case. nginx asks here before it passes on any press. The first visitor to press gets
the turn and a clean start. The turn is free again when they stop pressing for a while.
"""

import asyncio
import os
import time
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, Header, Response
from fastapi.responses import JSONResponse

FREE_AFTER = 180  # seconds without a press. Then somebody else may take the turn.
TIDY_AFTER = 600  # seconds without a press. Then the show is repaired, so nobody finds it broken.
BREAKS_A_DAY = 200  # a limit on what strangers can spend on AI


class Turns:
    def __init__(self, clean, now=time.monotonic) -> None:
        self.clean, self.now = clean, now
        self.holder: str | None = None
        self.pressed_at = 0.0
        self.day, self.breaks = 0, 0
        self.lock = asyncio.Lock()

    def idle(self) -> float:
        return self.now() - self.pressed_at

    async def ask(self, visitor: str, path: str) -> bool:
        async with self.lock:
            if visitor != self.holder:
                if self.holder and self.idle() < FREE_AFTER:
                    return False
                await self.clean()  # nobody starts with the last visitor's crime or saved checks
                self.holder = visitor
            if path.endswith("/break") and not self.may_break():
                return False
            self.pressed_at = self.now()
            return True

    def may_break(self) -> bool:
        today = int(self.now() // 86400)
        if today != self.day:
            self.day, self.breaks = today, 0
        self.breaks += 1
        return self.breaks <= BREAKS_A_DAY

    async def tidy(self) -> None:
        async with self.lock:
            if self.holder and self.idle() > TIDY_AFTER:
                await self.clean()
                self.holder = None

    def reason(self) -> str:
        if self.breaks > BREAKS_A_DAY:
            return "This public demo has been broken enough for one day. Please come back tomorrow."
        minutes = max(1, round((FREE_AFTER - self.idle()) / 60))
        return ("Somebody else is on a case right now, and there is only one website to break. "
                f"If they stop, it is yours in about {minutes} minute{'s' if minutes > 1 else ''}. You can watch theirs in the Control room.")


async def clean() -> None:
    async with httpx.AsyncClient(transport=httpx.AsyncHTTPTransport(uds=os.environ["JUDGE_SOCKET"]), timeout=15) as judge:
        (await judge.post("http://judge/api/judge/reset")).raise_for_status()
    async with httpx.AsyncClient(base_url=os.environ["DETECTIVE_URL"], timeout=15) as detective:
        (await detective.post("/api/detective/forget")).raise_for_status()


turns = Turns(clean)


async def keep_tidy() -> None:
    while True:
        await asyncio.sleep(20)
        try:
            await turns.tidy()
        except httpx.HTTPError as error:
            print("turn:", type(error).__name__, error)


@asynccontextmanager
async def lifespan(_: FastAPI):
    task = asyncio.create_task(keep_tidy())
    yield
    task.cancel()


app = FastAPI(title="Whose turn is it", lifespan=lifespan)


@app.get("/ask")
async def ask(x_visitor: str = Header(max_length=64), x_path: str = Header("")):
    return Response(status_code=204 if await turns.ask(x_visitor, x_path) else 403)


@app.get("/wait")
async def wait():
    return JSONResponse({"detail": turns.reason()}, 409)

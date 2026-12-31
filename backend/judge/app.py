"""The judge's side: breaks the show for real and keeps the answer sealed.

The detective has no code that calls this service, and Docker Compose keeps the
two on separate networks. Nothing here writes the chosen fault to a shared table
or log. A judge can check that nothing changed afterwards: the seal shown at
the start is the SHA-256 of the answer plus a random code, both revealed later.
"""

import hashlib
import json
import secrets
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import FastAPI, HTTPException
from psycopg.types.json import Jsonb
from pydantic import BaseModel

from common.clients import postgres, redis, row, rows

FAULTS = {
    "redis_full": {
        "label": "Redis ran out of memory",
        "config": {"fx_frames": 4000, "fx_ttl_seconds": 0},
    },
    "wrong_queue": {
        "label": "The worker is watching the wrong queue",
        "config": {"worker_queue": "calls-live"},
    },
    "db_connections": {
        "label": "The big screens used up every database connection",
        "config": {"wall_screens": 60},
    },
    "stuck_call": {
        "label": "A broken call is jamming the front of the queue",
        "config": {},
    },
}
# A call from an older version of the page, which sent both cities as one "route".
BROKEN_CALL = {"id": "0", "kind": "guest", "name": "Old page", "to": "Mum", "route": "delhi/london"}
# A fake log line that blames an innocent part. Nothing is wrong with that part.
FAKE_CLUES = {
    "clock": ("web", "clock failed: show time is 5h30m ahead of its source"),
    "database": ("worker", "could not connect call: database has no free connections"),
    "worker": ("worker", "worker crashed: unhandled exception in save loop"),
}
HEALTHY = {
    "worker_queue": "calls",
    "fx_frames": 50,
    "fx_ttl_seconds": 60,
    "wall_screens": 2,
    "banner": "Midnight is close. Call home.",
}

db = postgres(size=2)
cache = redis()
sealed: dict | None = None
clues_hidden = False


@asynccontextmanager
async def lifespan(_: FastAPI):
    await db.open()
    yield
    await db.close()
    await cache.aclose()


app = FastAPI(title="Judge", lifespan=lifespan)


class Break(BaseModel):
    fault: Literal["redis_full", "wrong_queue", "db_connections", "stuck_call", "surprise"]
    hide_clues: bool = False
    fake_clue: Literal["none", "clock", "database", "worker"] = "none"


class Clues(BaseModel):
    hidden: bool


async def release(title: str, config: dict) -> None:
    await rows(db, "INSERT INTO releases (title, config) VALUES (%s, %s)", title, Jsonb(config))


async def set_clues(hidden: bool) -> None:
    """Really take away (or give back) the detective's access to the best clues."""
    global clues_hidden
    verb, word = ("REVOKE", "FROM") if hidden else ("GRANT", "TO")
    await rows(db, f"{verb} SELECT ON app_logs, releases, service_status, show_connections {word} detective")
    sign = "-" if hidden else "+"
    await cache.execute_command("ACL", "SETUSER", "detective", f"{sign}info", f"{sign}lindex")
    clues_hidden = hidden


@app.get("/api/judge")
async def status():
    return {
        "broken": sealed is not None,
        "clues_hidden": clues_hidden,
        "seal": sealed and sealed["seal"],
        "revealed": sealed["answer"] if sealed and sealed["revealed"] else None,
    }


@app.post("/api/judge/break")
async def break_show(order: Break):
    global sealed
    if sealed and not sealed["revealed"]:
        raise HTTPException(409, "The show already has a sealed fault. Open the envelope or reset first.")
    if order.fault == "db_connections" and order.fake_clue == "database":
        raise HTTPException(409, "The database really is guilty in that one. Frame someone else.")
    # Framing only works on an innocent part, so a surprise never picks the framed one.
    choices = [f for f in FAULTS if not (f == "db_connections" and order.fake_clue == "database")]
    fault = secrets.choice(choices) if order.fault == "surprise" else order.fault
    answer = {"fault": fault, "fake_clue": order.fake_clue, "code": secrets.token_hex(16)}
    text = json.dumps(answer, sort_keys=True)
    live = (await row(db, "SELECT config FROM releases ORDER BY id DESC LIMIT 1"))["config"]
    if order.hide_clues != clues_hidden:
        await set_clues(order.hide_clues)
    sealed = {
        "seal": hashlib.sha256(text.encode()).hexdigest(),
        "revealed": False,
        "answer": {
            "fault": fault,
            "label": FAULTS[fault]["label"],
            "fake_clue": FAKE_CLUES[order.fake_clue][1] if order.fake_clue != "none" else None,
            "text": text,
        },
    }
    # Same title and the same harmless banner change every time, so the release
    # note alone gives nothing away.
    await release(
        "Midnight release", live | {"banner": "Almost midnight. The lines are open."} | FAULTS[fault]["config"]
    )
    if fault == "stuck_call":
        await cache.rpush("calls", json.dumps(BROKEN_CALL))  # the front of the line
    if order.fake_clue != "none":
        await rows(
            db, "INSERT INTO app_logs (service, level, message) VALUES (%s, 'error', %s)",
            *FAKE_CLUES[order.fake_clue],
        )
    return await status()


@app.post("/api/judge/clues")
async def clues(order: Clues):
    await set_clues(order.hidden)
    return await status()


@app.post("/api/judge/reveal")
async def reveal():
    if not sealed:
        raise HTTPException(409, "Nothing is sealed.")
    sealed["revealed"] = True
    return await status()


@app.post("/api/judge/reset")
async def reset():
    """Put the show back to a healthy start with ten minutes on the clock."""
    global sealed
    await release("Opening night", HEALTHY)
    # Only now drop the older ones, so there is never a moment without a live release.
    await rows(db, "DELETE FROM releases WHERE id < (SELECT max(id) FROM releases)")
    await set_clues(False)
    async for key in cache.scan_iter("fx:*", count=500):
        await cache.unlink(key)
    await cache.unlink("calls", "calls-live", "calls-set-aside")
    await rows(db, "DELETE FROM app_logs")
    await rows(db, "UPDATE stage SET midnight_at = now() + interval '10 minutes'")
    sealed = None
    return await status()

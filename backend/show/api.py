"""The New Year show: countdown, live demo calls, and the firework frame cache."""

import asyncio
import json
import os
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Literal

import psycopg
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from redis.exceptions import RedisError

from common.clients import postgres, redis, row, rows
from show.common import PUBLISH_QUEUE, beat, live_config, log

FRAME_BYTES = 64 * 1024

db = postgres(keep_open=4)
cache = redis()
screens: list[psycopg.AsyncConnection] = []  # one open connection for each big screen


async def warm_firework_frames() -> str | None:
    """Keep the configured number of firework frames in Redis. Returns an error, if any."""
    config = await live_config(db)
    ttl = config["fx_ttl_seconds"]  # 0 means the frames never expire
    try:
        if not await cache.exists("fx:blank"):
            await cache.set("fx:blank", os.urandom(FRAME_BYTES // 2).hex())
        for n in range(config["fx_frames"]):
            is_new = await cache.copy("fx:blank", f"fx:frame:{n}")
            if is_new and ttl:
                await cache.expire(f"fx:frame:{n}", ttl)
    except RedisError as error:
        return f"could not cache all {config['fx_frames']} firework frames: {error}"
    return None


async def connect_wall_screens() -> str | None:
    """Open or close connections until there is one for each configured big screen."""
    wanted = (await live_config(db))["wall_screens"]
    while len(screens) > wanted:
        await screens.pop().close()
    try:
        while len(screens) < wanted:
            screens.append(await psycopg.AsyncConnection.connect(os.environ["DATABASE_URL"], autocommit=True))
    except psycopg.OperationalError as error:
        return f"could not connect screen {len(screens) + 1} of {wanted}: {str(error).split('FATAL:')[-1].strip()}"
    return None


async def housekeeping() -> None:
    last_error_at = 0.0
    loop = asyncio.get_running_loop()
    while True:
        try:
            await beat(db, "web", {"publishes_to": PUBLISH_QUEUE})
            problems = [await warm_firework_frames(), await connect_wall_screens()]
            if any(problems) and loop.time() - last_error_at > 10:
                last_error_at = loop.time()
                for problem in filter(None, problems):
                    await log(db, "web", "warning", problem)
        except Exception as error:  # keep the show alive whatever happens here
            print("housekeeping:", type(error).__name__, error)
        await asyncio.sleep(2)


@asynccontextmanager
async def lifespan(_: FastAPI):
    await db.open()
    await log(db, "web", "info", "web server started")
    task = asyncio.create_task(housekeeping())
    yield
    task.cancel()
    await db.close()
    await cache.aclose()


app = FastAPI(title="New Year show", lifespan=lifespan)


CITY = Field(pattern=r"^[a-z][a-z-]{1,29}$")  # a short id such as "new-york"


class Call(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    to: str = Field(min_length=1, max_length=40)
    from_city: str = CITY
    to_city: str = CITY
    kind: Literal["guest", "probe"] = "guest"


@app.post("/api/show/calls", status_code=202)
async def send_call(call: Call):
    call_id = str(uuid.uuid4())
    payload = call.model_dump() | {
        "id": call_id,
        "sent_at": datetime.now(timezone.utc).isoformat(),
    }
    try:
        await cache.lpush(PUBLISH_QUEUE, json.dumps(payload))
    except RedisError as error:
        await log(db, "web", "error", f"could not queue call: {error}")
        raise HTTPException(503, "The line is down. Please try again.")
    return {"id": call_id}


@app.get("/api/show")
async def show():
    stage = await row(db, "SELECT midnight_at, now() AS server_time FROM stage")
    calls = await rows(
        db,
        """SELECT id, name, "to", from_city, to_city, saved_at FROM calls
           WHERE kind = 'guest' ORDER BY saved_at DESC LIMIT 40""",
    )
    config = await live_config(db)
    return stage | {"banner": config["banner"], "calls": calls}

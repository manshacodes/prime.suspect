"""Prime Suspect's web API."""

import asyncio
import os
from contextlib import asynccontextmanager
from typing import Literal

import httpx
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from common.clients import postgres, redis
from detective import ai, search
from detective.checks import FACTS, Tools, facts_of
from detective.fixes import FIXES, Operator
from detective.investigator import MAX_AI_CALLS, WAITING, Investigator
from detective.live import Live
from detective.mock import MockNebius
from detective.probe import Probe
from detective.store import Store

look_db, fix_db = postgres(), postgres("OPERATOR_DATABASE_URL", size=2)
look_redis, fix_redis = redis(), redis("OPERATOR_REDIS_URL")
http = httpx.AsyncClient(base_url=os.environ["SHOW_URL"], timeout=5)
probe = Probe(http, look_db)
store = Store(look_db)
# A real key always wins. The mock only fills in while there is none.
mocking = not ai.connected() and os.environ.get("NEBIUS_MOCK") == "on"
brain = MockNebius() if mocking else ai.Nebius()
live = Live(look_db, look_redis, probe)
detective = Investigator(Tools(look_db, look_redis, probe), Operator(fix_db, fix_redis), store, brain)


@asynccontextmanager
async def lifespan(_: FastAPI):
    await look_db.open()
    await fix_db.open()
    await store.close_unfinished()
    tasks = [asyncio.create_task(probe.run_forever()), asyncio.create_task(detective.watch())]
    yield
    for t in tasks:
        t.cancel()
    await http.aclose()
    await look_db.close()
    await fix_db.close()


app = FastAPI(title="Prime Suspect", lifespan=lifespan)


class Decision(BaseModel):
    cause: str = Field(min_length=3, max_length=200)
    fix: Literal[tuple(FIXES)]
    proof: list[str] = Field(min_length=1)


def waiting_case(case_id: int, *states: str) -> dict:
    case = detective.case
    if not case or case["id"] != case_id or case["state"] not in (states or WAITING):
        raise HTTPException(409, "This case is not waiting for that.")
    return case


@app.get("/api/detective")
async def overview():
    return {
        "show_is_healthy": probe.healthy_since is not None,
        "connected": {"nebius": ai.connected(), "tavily": search.connected(), "mock": mocking},
        "max_ai_calls": MAX_AI_CALLS,
        "live": await live.read(),
        "cases": await store.recent_cases(),
        "saved_checks": await store.saved_checks(),
        "fixes": FIXES,
        "facts": FACTS,
    }


@app.post("/api/detective/cases/{case_id}/approve", status_code=202)
async def approve(case_id: int):
    waiting_case(case_id, "awaiting_approval")
    await detective.approve()


@app.post("/api/detective/cases/{case_id}/decide", status_code=202)
async def decide(case_id: int, decision: Decision):
    case = waiting_case(case_id, "not_sure", "needs_person")
    if not set(decision.proof) <= set(facts_of(case["results"])):
        raise HTTPException(422, "Choose proof from the facts that were checked.")
    await detective.decide(decision.cause, decision.fix, decision.proof)


@app.post("/api/detective/cases/{case_id}/look-again", status_code=202)
async def look_again(case_id: int):
    waiting_case(case_id)
    await detective.look_again()


@app.post("/api/detective/forget", status_code=202)
async def forget():
    """Drop every saved check, to start a demo from nothing."""
    await store.retire()

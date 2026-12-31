"""Investigate any public website from outside. Runs apart from the show, with no way to its data."""

import asyncio
import secrets
import time
from collections import OrderedDict, deque
from datetime import datetime, timezone

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from inspector import checks, findings, web_search
from inspector.guard import Address, Refused, read_address
from inspector.verdict import judge
from inspector.world import World

STEPS = {
    "names": "Look the name up in DNS",
    "registration": "Read the domain record",
    "servers": "Knock on the server's doors",
    "certificate": "Read the certificate",
    "page": "Open the page three times",
    "plain_door": "Try it without https",
    "twin": "Try it with or without www",
    "second_look": "Second look, by Tavily",
    "known_trouble": "Search for a known outage",
    "docs": "Search for the fix",
}
KEEP, AT_ONCE, PER_MINUTE = 50, 3, 15


class Investigation:
    def __init__(self, target: Address, world: World) -> None:
        self.target, self.world, self.readings = target, world, {}
        self.case = {
            "id": secrets.token_urlsafe(8), "host": target.host, "url": target.url, "state": "investigating",
            "opened_at": now(), "closed_at": None, "steps": [], "verdict": None,
            "known_trouble": None, "docs": None, "tavily": web_search.connected(),
        }

    async def step(self, name: str, work):
        """Run one check and note how it went. A check that breaks is reported as missing, never guessed."""
        note = {"id": name, "about": STEPS[name], "at": now(), "state": "running", "seconds": None, "lines": [], "mark": None}
        self.case["steps"].append(note)
        start = time.monotonic()
        try:
            async with asyncio.timeout(100):
                result = await work
        except (OSError, TimeoutError, ValueError, KeyError, Refused):
            result = None
        note["seconds"] = round(time.monotonic() - start, 1)
        note["state"] = "missing" if result is None else "done"
        if result is not None:
            self.readings[name] = result
            lines, note["mark"] = findings.SAY[name](result)
            note["lines"] += lines
            if name == "page" and result["seconds"] is not None:
                note["speed"] = {"seconds": result["seconds"], "mark": findings.speed(result["seconds"])}
        return result

    def tell_visit(self, number: int, visit) -> None:
        """Shows each visit at once, instead of all three at the end."""
        self.case["steps"][-1]["lines"].append(findings.one_visit(number, visit))

    async def look(self) -> None:
        world, target = self.world, self.target
        names, _ = await asyncio.gather(
            self.step("names", checks.names(world, target)),
            self.step("registration", checks.registration(world, target)),
        )
        if names is None:
            self.readings["names"] = {"answers": {}, "codes": [], "ips": [], "private": False}
            return
        if names["private"] or not names["codes"]:
            return
        if not names["ips"]:
            await self.step("twin", checks.twin(world, target))
            return

        doors = await self.step("servers", checks.servers(world, names["ips"]))
        if doors is None or not doors["tried"]:
            return
        cert = None
        if doors["secure_open"]:
            cert = await self.step("certificate", checks.certificate(world, target, doors["first_open"]))
        if doors["secure_open"] or doors["plain_open"]:
            start = target if doors["secure_open"] else Address("http", target.host, target.path)
            trusted = not cert or cert.get("trusted", False)
            if not cert or cert["handshake"]:
                await self.step("page", checks.page(world, start, trusted, self.tell_visit))
        if doors["secure_open"] and doors["plain_open"] and cert and cert.get("trusted"):
            await self.step("plain_door", checks.plain_door(world, target))
        if not (doors["secure_open"] or doors["plain_open"]) or (cert and cert.get("code") == 62):
            await self.step("twin", checks.twin(world, target))
        if not (doors["secure_open"] or doors["plain_open"]) and web_search.connected():
            await self.step("second_look", web_search.try_to(web_search.second_look(target.url)))

    async def run(self) -> None:
        try:
            await self.look()
            verdict = judge(self.target.host, self.readings)
            docs = verdict.pop("docs")
            self.case["verdict"] = verdict
            if web_search.connected():
                extra = [self.search("known_trouble", web_search.known_trouble(self.target.host))]
                if docs:
                    extra.append(self.search("docs", web_search.how_to_fix(*docs)))
                await asyncio.gather(*extra)
            self.case["state"] = verdict["state"]
        except Exception:
            self.case["state"] = "failed"
            raise
        finally:
            self.case["closed_at"] = now()

    async def search(self, name: str, work) -> None:
        self.case[name] = await self.step(name, web_search.try_to(work))


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


app = FastAPI(title="Prime Suspect: any website")
world = World()
kept: OrderedDict[str, Investigation] = OrderedDict()
running: set[asyncio.Task] = set()
started: deque[float] = deque()


class Request(BaseModel):
    address: str = Field(min_length=1, max_length=500)


@app.post("/api/website", status_code=202)
async def investigate(request: Request) -> dict:
    try:
        target = read_address(request.address)
    except Refused as refusal:
        raise HTTPException(422, str(refusal)) from None
    while started and time.monotonic() - started[0] > 60:
        started.popleft()
    if len(running) >= AT_ONCE or len(started) >= PER_MINUTE:
        raise HTTPException(429, "Too many checks at once. Please try again in a minute.")
    started.append(time.monotonic())
    investigation = Investigation(target, world)
    kept[investigation.case["id"]] = investigation
    while len(kept) > KEEP:
        kept.popitem(last=False)
    task = asyncio.create_task(investigation.run())
    running.add(task)
    task.add_done_callback(running.discard)
    return {"id": investigation.case["id"]}


@app.get("/api/website/{case_id}")
async def read(case_id: str) -> dict:
    if case_id not in kept:
        raise HTTPException(404, "This case is no longer kept. Please check the website again.")
    return kept[case_id].case

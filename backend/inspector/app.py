"""Investigate any public website from outside. Runs apart from the show, with no way to its data."""

import asyncio
import contextlib
import os
import secrets
import time
from collections import OrderedDict, deque
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from inspector import checks, findings, web_search
from inspector.guard import Address, Refused, read_address
from inspector.practice import FAULTS, PracticeSite
from inspector.verdict import judge
from inspector.watch import EVERY, LIMIT, Desk, Full, Site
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
    """One look at one website. A light one is the short check that the watcher repeats: it opens the
    page once and never searches the web. For the practice site there is no news to search for."""

    def __init__(self, target: Address, world: World, light: bool = False, practice: bool = False) -> None:
        self.target, self.world, self.readings, self.light, self.practice = target, world, {}, light, practice
        if practice:
            self.readings["registration"] = {"known": False, "made_up": True}
        self.case = {
            "id": secrets.token_urlsafe(8), "host": target.host, "url": target.url, "state": "investigating",
            "opened_at": now(), "closed_at": None, "steps": [], "verdict": None,
            "known_trouble": None, "docs": None, "tavily": web_search.connected() and not light,
            "practice": practice, "watched": None,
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
        names, *_ = await asyncio.gather(
            self.step("names", checks.names(world, target)),
            *([] if "registration" in self.readings else [self.step("registration", checks.registration(world, target))]),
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
                await self.step("page", checks.page(world, start, trusted, self.tell_visit, 1 if self.light else checks.OPENS))
        if doors["secure_open"] and doors["plain_open"] and cert and cert.get("trusted") and not self.light:
            await self.step("plain_door", checks.plain_door(world, target))
        if self.light:
            return
        if not (doors["secure_open"] or doors["plain_open"]) or (cert and cert.get("code") == 62):
            await self.step("twin", checks.twin(world, target))
        if not (doors["secure_open"] or doors["plain_open"]) and self.case["tavily"] and not self.practice:
            await self.step("second_look", web_search.try_to(web_search.second_look(target.url)))

    async def run(self) -> None:
        try:
            await self.look()
            verdict = judge(self.target.host, self.readings)
            docs = verdict.pop("docs")
            self.case["verdict"] = verdict
            if self.case["tavily"]:
                extra = [] if self.practice else [self.search("known_trouble", web_search.known_trouble(self.target.host))]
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


world, practice = World(), PracticeSite()


def inspect(site: Site, light: bool) -> Investigation:
    return Investigation(site.target, practice.world if site.practice else world, light, site.practice)


@asynccontextmanager
async def lifespan(app: FastAPI):
    global desk
    await practice.become(None)
    desk = Desk(inspect, Site(practice.target, practice=True), os.environ.get("WATCH_FILE"))
    clock = asyncio.create_task(desk.run())
    yield
    clock.cancel()
    with contextlib.suppress(asyncio.CancelledError):
        await clock
    practice.stop()


app = FastAPI(title="Prime Suspect: any website", lifespan=lifespan)
desk: Desk | None = None
kept: OrderedDict[str, Investigation] = OrderedDict()
running: set[asyncio.Task] = set()
started: deque[float] = deque()


class Request(BaseModel):
    address: str = Field(min_length=1, max_length=500)


class Break(BaseModel):
    fault: str | None = None


def allow(address: str) -> Address:
    """A public address, and not too many of them in one minute."""
    try:
        target = read_address(address)
    except Refused as refusal:
        raise HTTPException(422, str(refusal)) from None
    while started and time.monotonic() - started[0] > 60:
        started.popleft()
    if len(started) >= PER_MINUTE:
        raise HTTPException(429, "Too many checks at once. Please try again in a minute.")
    return target


@app.post("/api/website", status_code=202)
async def investigate(request: Request) -> dict:
    target = allow(request.address)
    if len(running) >= AT_ONCE:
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


@app.get("/api/website/watched")
async def watched() -> dict:
    return {
        "now": now(), "every": EVERY, "limit": LIMIT, "tavily": web_search.connected(),
        "sites": [site.show() for site in desk.everyone()],
        "practice": {"fault": practice.fault, "faults": [{"id": k, "label": v} for k, v in FAULTS.items()]},
    }


@app.post("/api/website/watched", status_code=201)
async def watch(request: Request) -> dict:
    target = allow(request.address)
    try:
        site = desk.add(target)
    except Full as full:
        raise HTTPException(409, str(full)) from None
    started.append(time.monotonic())
    return {"id": site.kept["id"]}


@app.delete("/api/website/watched/{site_id}")
async def stop_watching(site_id: str) -> dict:
    if not desk.remove(site_id):
        raise HTTPException(404, "This website is not being watched.")
    return {}


@app.post("/api/website/practice")
async def break_practice(request: Break) -> dict:
    """Only our own practice site can be broken, and only in these ways."""
    if request.fault is not None and request.fault not in FAULTS:
        raise HTTPException(422, "The practice site cannot break in that way.")
    await practice.become(request.fault)
    return {}


@app.get("/api/website/{case_id}")
async def read(case_id: str) -> dict:
    if case_id in kept:
        return kept[case_id].case
    if case := desk and desk.case(case_id):
        return case
    raise HTTPException(404, "This case is no longer kept. Please check the website again.")

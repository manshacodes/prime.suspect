"""Watches websites: looks again every few minutes, and opens a case by itself when one breaks.

The rules, all fixed and without AI:
1. One bad check is never an alarm. The same trouble must show up in two checks in a row.
2. A slow answer is noted, and is never an alarm.
3. A check that settles nothing (blocked, or our own network is down) changes nothing.
4. Coming back up also needs two good checks in a row.
Only checks that really ran are kept and shown.
"""

import asyncio
import json
import logging
import re
import secrets
import time
from collections.abc import Callable
from datetime import datetime, timezone
from pathlib import Path

from inspector.guard import Address
from inspector.verdict import count

EVERY, AGAIN = 300, 30  # seconds between checks, and before looking again at something odd
PRACTICE_EVERY, PRACTICE_AGAIN = 4, 1.5
LIMIT, AT_ONCE = 10, 3
KEEP_CHECKS, KEEP_EVENTS, KEEP_CASES = 60, 30, 3
RECORD_SECONDS = 12 * 3600  # the domain record changes rarely, so it is not asked for every time
UP = "up"


class Full(Exception):
    """No room for another website. The message is shown to the person."""


def iso(at: float) -> str:
    return datetime.fromtimestamp(at, timezone.utc).isoformat()


def lasted(seconds: float) -> str:
    s = max(1, round(seconds))
    if s < 60:
        return count(s, "second")
    if s < 3600:
        return f"{s // 60} min {s % 60} s"
    return f"{s // 3600} h {s % 3600 // 60} min"


def meaning_of(verdict: dict) -> str | None:
    """"up", the name of the trouble, or None when the check settled nothing."""
    if verdict["state"] in ("healthy", "warning"):
        return UP
    if verdict["state"] == "not_sure":
        return None
    slow_only = all(s["id"] == "speed" for s in verdict["suspects"] if s["status"] == "guilty")
    return UP if slow_only else verdict["headline"]


class Site:
    """One watched website. Everything in `kept` survives a restart."""

    def __init__(self, target: Address, practice: bool = False, kept: dict | None = None) -> None:
        self.target, self.practice = target, practice
        self.every, self.again = (PRACTICE_EVERY, PRACTICE_AGAIN) if practice else (EVERY, AGAIN)
        self.busy, self.due = False, 0.0
        self.kept = {
            "id": "practice" if practice else secrets.token_urlsafe(8), "added_at": time.time(), "checked_at": None,
            "sure": None,  # what two checks agreed on: "up", or the name of the trouble
            "hunch": None,  # something new that one check saw: {"seen", "since"}
            "unsure": None, "slow": None, "down_since": None, "warnings": [],
            "certificate_until": None, "record": None, "record_at": 0, "total": 0, "checks": [], "events": [], "cases": [],
        } | (kept or {})

    @property
    def down(self) -> bool:
        return self.kept["sure"] not in (None, UP)

    def tell(self, kind: str, text: str, case: str | None = None) -> None:
        self.kept["events"].append({"at": iso(time.time()), "kind": kind, "text": text, "case": case})
        del self.kept["events"][:-KEEP_EVENTS]

    def take(self, verdict: dict, readings: dict, at: float) -> bool:
        """Weigh one finished check. True means: this trouble is confirmed and new, so open a case."""
        k, seen = self.kept, meaning_of(verdict)
        if k["checked_at"] and at - k["checked_at"] > 3 * self.every + 60:
            self.tell("gap", f"No checks for {lasted(at - k['checked_at'])}. Prime Suspect was off or asleep.")
        page, certificate = readings.get("page") or {}, readings.get("certificate") or {}
        k["checked_at"], k["total"] = at, k["total"] + 1
        k["checks"].append({"at": iso(at), "ok": None if seen is None else seen == UP, "seconds": page.get("seconds")})
        del k["checks"][:-KEEP_CHECKS]
        if certificate.get("trusted"):
            k["certificate_until"] = certificate["until"]

        if seen is None:
            if k["unsure"] != verdict["meaning"]:
                self.tell("unsure", f"This check settled nothing. {verdict['meaning']}")
            k["unsure"], k["hunch"] = verdict["meaning"], None
            return False
        k["unsure"] = None
        if seen == UP:
            self.warn(verdict)
        return self.weigh(seen, at)

    def warn(self, verdict: dict) -> None:
        """Early warnings: said once, not after every check."""
        def kinds(warnings):  # "in 6 days" and "in 5 days" are the same warning
            return {re.sub(r"\d+", "", w) for w in warnings}

        old = kinds(self.kept["warnings"])
        for warning in verdict["warnings"]:
            if not kinds([warning]) <= old:
                self.tell("warning", f"Early warning. {warning}")
        self.kept["warnings"] = verdict["warnings"]
        slow = next((s["proof"] for s in verdict["suspects"] if s["id"] == "speed" and s["status"] == "guilty"), None)
        if slow and not self.kept["slow"]:
            self.tell("slow", f"{slow} Noted, but a slow answer is not an alarm.")
        self.kept["slow"] = slow

    def weigh(self, seen: str, at: float) -> bool:
        k, hunch = self.kept, self.kept["hunch"]
        if seen == k["sure"]:
            if hunch:
                self.tell("blip", "Only a blip. The next check was fine." if seen == UP else "Still down.")
            k["hunch"] = None
            return False
        if k["sure"] is None and seen == UP:
            self.tell("up", "Only a blip. The next check was fine." if hunch else "First check done. It works.")
            k["sure"], k["hunch"] = UP, None
            return False
        # Two bad checks in a row count, even if the site fails in a new way the second time.
        repeated = hunch and (hunch["seen"] == seen or (not self.down and UP not in (hunch["seen"], seen)))
        if not repeated:
            k["hunch"] = {"seen": seen, "since": at}
            self.tell("hunch", "It answers again. Looking once more to be sure." if seen == UP
                      else f"Something is wrong: {seen[0].lower()}{seen[1:]}. Looking again before we call it.")
            return False
        k["hunch"] = None
        if seen == UP:
            self.tell("up", f"Back up. It was down for about {lasted(hunch['since'] - k['down_since'])}.")
            if k["cases"]:
                k["cases"][-1]["watched"]["recovered_at"] = iso(hunch["since"])
            k["sure"], k["down_since"] = UP, None
            return False
        k["down_since"] = k["down_since"] or hunch["since"]
        k["sure"] = seen
        return True

    def attach(self, case: dict, changed: bool) -> None:
        """The case that was opened because of this trouble."""
        case["watched"] = {"first_seen": iso(self.kept["down_since"]), "recovered_at": None}
        self.kept["cases"].append(case)
        del self.kept["cases"][:-KEEP_CASES]
        self.tell("down", "The trouble changed. A new case is open." if changed else "Two checks agree. A case is open.", case["id"])

    def show(self) -> dict:
        k = self.kept
        return {
            "id": k["id"], "host": self.target.host, "url": self.target.url, "practice": self.practice,
            "state": "down" if self.down else "unsure" if k["unsure"] else "first" if k["sure"] is None else "up",
            "trouble": k["sure"] if self.down else None, "hunch": k["hunch"] and k["hunch"]["seen"],
            "unsure": k["unsure"], "slow": k["slow"], "warnings": k["warnings"], "certificate_until": k["certificate_until"],
            "down_since": k["down_since"] and iso(k["down_since"]), "added_at": iso(k["added_at"]),
            "checked_at": k["checked_at"] and iso(k["checked_at"]), "next_at": iso(self.due) if self.due else None,
            "checking": self.busy, "every": self.every, "total": k["total"], "checks": k["checks"], "events": k["events"],
            "case": k["cases"][-1] if k["cases"] else None,
        }


class Desk:
    """The list of watched websites, and the clock that sends the inspector out."""

    def __init__(self, inspect: Callable, practice: Site | None = None, file: str | None = None) -> None:
        # inspect(site, light) makes an investigation. A light one is a short check without any web search.
        self.inspect, self.practice, self.file = inspect, practice, Path(file) if file else None
        self.sites: list[Site] = []
        self.gate = asyncio.Semaphore(AT_ONCE)
        self.tasks: set[asyncio.Task] = set()
        self.load()

    def everyone(self) -> list[Site]:
        return ([self.practice] if self.practice else []) + self.sites

    def add(self, target: Address) -> Site:
        for site in self.sites:
            if site.target == target:
                return site
        if len(self.sites) >= LIMIT:
            raise Full(f"We watch {LIMIT} websites at most. Stop watching one first.")
        site = Site(target)
        site.tell("added", f"Watching started. One look every {EVERY // 60} minutes.")
        self.sites.append(site)
        self.save()
        return site

    def remove(self, site_id: str) -> bool:
        before = len(self.sites)
        self.sites = [s for s in self.sites if s.kept["id"] != site_id]
        self.save()
        return len(self.sites) < before

    def case(self, case_id: str) -> dict | None:
        return next((c for s in self.everyone() for c in s.kept["cases"] if c["id"] == case_id), None)

    def start(self, work) -> asyncio.Task:
        task = asyncio.create_task(work)
        self.tasks.add(task)
        task.add_done_callback(self.tasks.discard)
        return task

    async def run(self) -> None:
        while True:
            for site in self.everyone():
                if not site.busy and time.time() >= site.due:
                    site.busy = True
                    self.start(self.check(site))
            await asyncio.sleep(0.25)

    async def check(self, site: Site) -> None:
        try:
            if site.practice:  # never waits behind the real ones
                await self.look(site)
            else:
                async with self.gate:
                    await self.look(site)
        finally:
            site.due = time.time() + (site.again if site.kept["hunch"] else site.every)
            site.busy = False
            if not site.practice:
                self.save()

    async def look(self, site: Site) -> None:
        k, started = site.kept, time.time()
        check = self.inspect(site, light=True)
        if k["record"] and started - k["record_at"] < RECORD_SECONDS:
            check.readings["registration"] = k["record"]
        await check.run()
        if "registration" in check.readings and check.readings["registration"] is not k["record"]:
            k["record"], k["record_at"] = check.readings["registration"], started
        was_down = site.down
        if site.take(check.case["verdict"], check.readings, started):
            full = self.inspect(site, light=False)
            site.attach(full.case, changed=was_down)
            self.start(self.finish(full, site))

    async def finish(self, investigation, site: Site) -> None:
        await investigation.run()
        if not site.practice:
            self.save()

    def load(self) -> None:
        try:
            saved = json.loads(self.file.read_text()) if self.file else []
            self.sites = [Site(Address(*s["target"]), kept=s["kept"]) for s in saved]
        except FileNotFoundError:
            pass
        except (OSError, ValueError, KeyError, TypeError):
            logging.exception("The list of watched websites could not be read, so it starts empty")
        for site in self.sites:
            for case in site.kept["cases"]:
                if not case["closed_at"]:  # we were switched off in the middle of it
                    case |= {"state": "failed", "closed_at": iso(time.time())}

    def save(self) -> None:
        if not self.file:
            return
        rows = [{"target": [s.target.scheme, s.target.host, s.target.path], "kept": s.kept} for s in self.sites]
        try:
            new = self.file.with_suffix(".new")
            new.write_text(json.dumps(rows))
            new.replace(self.file)
        except OSError:
            logging.exception("The list of watched websites could not be saved")

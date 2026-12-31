"""The detective's checks. All of them only look, never change anything.

That is enforced outside this code too: the `detective` database role has only
SELECT on the show's tables, and its Redis user can only run PING, LLEN and INFO.

Each check returns readings for people, plus yes/no facts. Only facts can be used
as proof or saved for next time. Logs and release notes give text but no facts,
so a log line on its own can never convict a suspect.
"""

import asyncio
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime, timezone

import httpx
import psycopg
from redis.exceptions import RedisError

from common.clients import row, rows
from show.common import PUBLISH_QUEUE, read_wish


@dataclass
class Tools:
    db: object
    redis: object
    probe: object  # the running health probe, see probe.py


@dataclass
class Check:
    name: str
    about: str
    facts: dict[str, str]  # fact name -> what it means when true
    run: Callable[[Tools], Awaitable[tuple[dict, dict]]]


async def redis_memory(t: Tools):
    info = await t.redis.info("memory")
    used, limit = info["used_memory"], info["maxmemory"]
    readings = {
        "used_mb": round(used / 2**20, 1),
        "limit_mb": round(limit / 2**20, 1),
        "when_full": info["maxmemory_policy"],
    }
    return readings, {"memory_full": bool(limit) and used >= limit * 0.98}


async def wish_queue(t: Tools):
    before = await t.redis.llen("wishes")
    await asyncio.sleep(5)  # the probe sends a wish every 2 seconds
    after = await t.redis.llen("wishes")
    return {"waiting": before, "waiting_5s_later": after}, {"queue_growing": after > before}


async def front_of_queue(t: Tools):
    oldest = await t.redis.lindex(PUBLISH_QUEUE, -1)
    problem = None
    try:
        if oldest is not None:
            read_wish(oldest)
    except ValueError as error:
        problem = str(error)
    # Say what is wrong with it, but never show what somebody wished for.
    return {"a_wish_is_waiting": oldest is not None, "problem": problem}, {"oldest_wish_readable": not problem}


async def queue_routing(t: Tools):
    found = {
        r["service"]: r["detail"]
        for r in await rows(t.db, "SELECT service, detail FROM service_status")
    }
    sends_to = found["web"]["publishes_to"]
    listens_to = found["worker"]["listens_to"]
    return (
        {"web_sends_to": sends_to, "worker_listens_to": listens_to},
        {"queue_names_match": sends_to == listens_to},
    )


async def worker_alive(t: Tools):
    r = await row(t.db, "SELECT beat_at, detail FROM service_status WHERE service = 'worker'")
    age = (datetime.now(timezone.utc) - r["beat_at"]).total_seconds()
    return (
        {"last_seen_seconds_ago": round(age, 1), "saved_since_start": r["detail"]["saved_since_start"]},
        {"worker_running": age < 10},
    )


async def database(t: Tools):
    r = await row(
        t.db,
        "SELECT used, allowed, pg_is_in_recovery() AS read_only FROM show_connections",
    )
    return (
        {"connections_the_show_uses": r["used"], "its_limit": r["allowed"]},
        {
            "database_answers": True,
            "connections_exhausted": r["used"] >= r["allowed"] - 1,
            "database_read_only": r["read_only"],
        },
    )


async def send_path(t: Tools):
    sent = await t.probe.send()
    return {"http_status": sent.status or "no answer"}, {"web_accepts_wishes": sent.status == 202}


async def show_clock(t: Tools):
    answer = await t.probe.http.get("/api/show")
    answer.raise_for_status()
    shown = datetime.fromisoformat(answer.json()["server_time"])
    off_by = abs((datetime.now(timezone.utc) - shown).total_seconds())
    return {"seconds_off": round(off_by, 1)}, {"clock_correct": off_by < 5}


async def recent_releases(t: Tools):
    found = await rows(
        t.db, "SELECT id, created_at, title, config FROM releases ORDER BY id DESC LIMIT 4"
    )
    out = []
    for new, old in zip(found, found[1:] + [None]):
        changed = (
            {k: [old["config"].get(k), v] for k, v in new["config"].items() if old["config"].get(k) != v}
            if old
            else {}
        )
        out.append(
            {"title": new["title"], "at": new["created_at"].isoformat(), "changed_from_to": changed}
        )
    return {"releases": out}, {}


async def app_logs(t: Tools):
    found = await rows(
        t.db,
        """SELECT service, level, message, count(*) AS times, max(created_at) AS last_at
           FROM app_logs WHERE created_at > now() - interval '15 minutes'
           GROUP BY service, level, message ORDER BY max(created_at) DESC LIMIT 12""",
    )
    return {"lines": [r | {"last_at": r["last_at"].isoformat()} for r in found]}, {}


CHECKS = {
    c.name: c
    for c in [
        Check("app_logs", "Recent log lines from the web server and worker", {}, app_logs),
        Check("recent_releases", "What the latest releases changed", {}, recent_releases),
        Check(
            "send_path", "Send one test wish through the public page",
            {"web_accepts_wishes": "the web server accepted a new wish"}, send_path,
        ),
        Check(
            "wish_queue", "Watch the wishes queue for five seconds",
            {"queue_growing": "wishes are piling up unread in the queue"}, wish_queue,
        ),
        Check(
            "front_of_queue", "Look at the oldest waiting wish",
            {"oldest_wish_readable": "nothing broken is blocking the front of the queue"}, front_of_queue,
        ),
        Check(
            "worker_alive", "Look for the worker's latest heartbeat",
            {"worker_running": "the worker sent a heartbeat in the last 10 seconds"}, worker_alive,
        ),
        Check(
            "queue_routing", "Compare the queue the web server sends to with the one the worker reads",
            {"queue_names_match": "both sides use the same queue"}, queue_routing,
        ),
        Check(
            "redis_memory", "Read Redis memory use and its limit",
            {"memory_full": "Redis is at its memory limit"}, redis_memory,
        ),
        Check(
            "show_clock", "Compare the show's clock with our own",
            {"clock_correct": "the show's clock is within 5 seconds of ours"}, show_clock,
        ),
        Check(
            "database", "Check that the database answers and has free connections",
            {
                "database_answers": "the database answered a query",
                "connections_exhausted": "the show has no free database connections left",
                "database_read_only": "the database refuses writes",
            },
            database,
        ),
    ]
}
FACTS = {f"{c.name}.{fact}": meaning for c in CHECKS.values() for fact, meaning in c.facts.items()}


async def run_check(name: str, tools: Tools) -> dict:
    """Run one check. A clue we cannot get is reported as missing, never guessed."""
    result = {"check": name, "about": CHECKS[name].about, "at": datetime.now(timezone.utc).isoformat()}
    try:
        readings, facts = await asyncio.wait_for(CHECKS[name].run(tools), timeout=12)
        return result | {"ok": True, "readings": readings, "facts": facts}
    except (psycopg.Error, RedisError, httpx.HTTPError, TimeoutError, OSError) as error:
        reason = (str(error).strip().splitlines() or [""])[0] or type(error).__name__
        return result | {"ok": False, "missing_because": reason[:160], "readings": {}, "facts": {}}
    except (KeyError, TypeError) as error:
        return result | {
            "ok": False, "missing_because": f"incomplete answer ({error})", "readings": {}, "facts": {},
        }


def facts_of(results: dict[str, dict]) -> dict[str, bool]:
    return {f"{name}.{k}": v for name, r in results.items() for k, v in r["facts"].items()}

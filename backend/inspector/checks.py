"""The outside checks, in the order they are shown. Each returns plain readings that can be read as proof."""

import asyncio
import json
import re
from datetime import datetime, timezone

from inspector.guard import Address
from inspector.world import World, in_order, knock, public_ips, read_certificate, title_of, visit

NO_ERROR, SERVER_FAILED, NO_SUCH_NAME = 0, 2, 3
MAX_SERVERS = 4
OPENS = 3  # how many times we open the page, to catch faults that come and go

# Words that a website's own error page uses. They say what the site itself reports, nothing more.
# Only short pages count, so an article about one of these errors is not taken for the error.
SAYS = {
    "Error establishing a database connection": "it cannot reach its database",
    "SQLSTATE[HY000]": "its database gave an error",
    "Welcome to nginx!": "only the empty nginx starter page is there",
    "Apache2 Ubuntu Default Page": "only the empty Apache starter page is there",
    "This Account has been suspended": "the hosting company has suspended the account",
    "Account Suspended": "the hosting company has suspended the account",
    "There isn't a GitHub Pages site here": "no GitHub Pages site is published at this address",
    "DEPLOYMENT_NOT_FOUND": "the deployment does not exist on Vercel",
    "NoSuchBucket": "the storage bucket behind the site does not exist",
}
ROBOT_WALL = re.compile(r"just a moment\.\.\.|captcha|verify you are human|access denied|attention required", re.I)


async def names(world: World, target: Address) -> dict:
    found = await world.look_up(target.host)
    return {
        "answers": found.status,
        "codes": sorted(found.codes),
        "addresses": len(found.ips),
        "private": any(not world.allowed(ip) for ip in found.ips),
        # A private address is never shown or visited.
        "ips": [ip for ip in in_order(found.ips) if world.allowed(ip)],
        "server_asked_for": target.host,
    }


async def twin(world: World, target: Address) -> dict:
    """The same site with or without www. Often only one of the two was set up."""
    host = target.host.removeprefix("www.") if target.host.startswith("www.") else f"www.{target.host}"
    if "." not in host:
        return {"host": host, "works": False}
    seen = await visit(world, Address("https", host, "/"))
    return {"host": host, "works": seen.problem is None and (seen.status or 500) < 400}


async def registration(world: World, target: Address) -> dict:
    """The public record of who may use the name, and until when. Not every country publishes it."""
    labels = target.host.split(".")
    options = [".".join(labels[i:]) for i in range(max(0, len(labels) - 3), len(labels) - 1)]
    seen = await asyncio.gather(*(visit(world, Address("https", "rdap.org", f"/domain/{d}")) for d in options))
    for domain, answer in zip(options, seen):
        if answer.status != 200 or answer.problem:
            continue
        try:
            record = json.loads(answer.text)
            until = next((e["eventDate"] for e in record.get("events", []) if e["eventAction"] == "expiration"), None)
            days = (datetime.fromisoformat(until) - datetime.now(timezone.utc)).days if until else None
        except (ValueError, KeyError, TypeError):
            continue
        held = [s for s in record.get("status", []) if "hold" in s or "redemption" in s or "pending delete" in s]
        return {"known": True, "domain": domain, "until": until, "days_left": days, "held": held}
    # rdap.org passes the question on to the registry, so a "not found" only counts from there.
    missing = bool(seen) and all(a.status == 404 and len(a.hops) > 1 and not a.problem for a in seen)
    return {"known": False, "not_registered": missing, "domain": options[-1] if options else target.host}


async def servers(world: World, ips: list[str]) -> dict:
    tried = ips[:MAX_SERVERS]
    secure, plain = await asyncio.gather(
        asyncio.gather(*(knock(ip, world.ports["https"]) for ip in tried)),
        asyncio.gather(*(knock(ip, world.ports["http"]) for ip in tried)),
    )
    # A network without IPv6 says nothing about the website, so those tries do not count.
    counted = [(ip, s, p) for ip, s, p in zip(tried, secure, plain) if not (s.get("no_route") and ":" in ip)]
    return {
        "tried": len(counted),
        "secure_open": sum(s["open"] for _, s, _ in counted),
        "plain_open": sum(p["open"] for _, _, p in counted),
        "each": [{"ip": ip, "secure": s, "plain": p} for ip, s, p in counted],
        "first_open": next((ip for ip, s, _ in counted if s["open"]), None),
    }


async def certificate(world: World, target: Address, ip: str) -> dict:
    return await read_certificate(world, ip, target.host)


async def page(world: World, target: Address, trusted: bool, tell=lambda number, visit: None, times: int = OPENS) -> dict:
    """Open the page a few times, one after the other."""
    opens = []
    for _ in range(times):
        opens.append(await visit(world, target, check_certificate=trusted))
        tell(len(opens), opens[-1])
        if opens[-1].problem in ("loop", "refused", "certificate", "no_name"):
            break  # it will say the same again
    last = opens[-1]
    headers, text = last.headers, last.text
    walled = "challenge" in headers.get("cf-mitigated", "") or (
        last.status in (401, 403, 406, 429, 503) and bool(ROBOT_WALL.search(title_of(text) or text[:3000]))
    )
    good = sorted(v.seconds for v in opens if v.problem is None)
    return {
        "opens": [{"status": v.status, "problem": v.problem, "seconds": v.seconds} for v in opens],
        "status": last.status,
        "problem": last.problem,
        "detail": last.detail,
        "hops": last.hops,
        "title": title_of(text),
        "robot_wall": walled,
        "server": headers.get("server", "")[:60],
        "site_says": next((meaning for words, meaning in SAYS.items() if words in text and len(text) < 12000), None),
        "seconds": good[len(good) // 2] if good else None,
        "certificate_ignored": not trusted,
    }


async def plain_door(world: World, target: Address) -> dict:
    """What a person gets when they type the address without https."""
    seen = await visit(world, Address("http", target.host, "/"), check_certificate=False)
    return {"works": seen.problem is None, "ends_secure": seen.end.startswith("https://")}

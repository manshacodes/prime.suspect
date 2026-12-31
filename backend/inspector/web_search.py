"""Tavily: what other people say, how to fix it, and a second pair of eyes. It never decides the verdict."""

import asyncio
import os
import re
import time
from urllib.parse import urlsplit

import httpx

URL = "https://api.tavily.com"
TROUBLE = re.compile(r"\b(outages?|down|status|incident|disruption|not working)\b", re.I)
DAILY = int(os.environ.get("TAVILY_DAILY_LIMIT") or 0)  # searches a day on a public link. 0 means no limit.
asked = {"day": 0, "times": 0}
guides: dict[str, tuple[float, dict]] = {}  # searches for a fix that we already made. There are only as many as verdicts.


def connected() -> bool:
    return bool(os.environ.get("TAVILY_API_KEY"))


def spend() -> None:
    """Counts one search. On a public link anybody can press Investigate, and each search costs a credit."""
    today = int(time.time() // 86400)
    if asked["day"] != today:
        asked.update(day=today, times=0)
    if DAILY and asked["times"] >= DAILY:
        raise ValueError("No searches left today")
    asked["times"] += 1


async def ask(path: str, **body) -> dict:
    spend()
    async with httpx.AsyncClient(timeout=10) as http:
        answer = await http.post(
            f"{URL}/{path}", json=body, headers={"Authorization": f"Bearer {os.environ['TAVILY_API_KEY']}"}
        )
        answer.raise_for_status()
        return answer.json()


def site_name(host: str) -> str:
    """'github' for www.github.com, 'iitd' for iitd.ac.in: the longest part is nearly always the name."""
    return max(host.removeprefix("www.").split(".")[:-1], key=len)


def about_this_site(result: dict, host: str) -> bool:
    """Search engines love to answer with something. Keep only pages about trouble at this very site."""
    page = urlsplit(result["url"])
    everything = f"{result['title']} {result['url']} {result.get('content', '')}".lower()
    name = site_name(host)
    owners = {name, f"{name}status", f"status{name}", f"is{name}down"}
    return (
        page.scheme == "https"
        and (host.removeprefix("www.") in everything or not owners.isdisjoint((page.hostname or "").split(".")))
        and TROUBLE.search(f"{result['title']} {page.hostname}") is not None
    )


def official(result: dict, host: str) -> bool:
    """The site's own status page, such as www.githubstatus.com or status.example.com."""
    where = urlsplit(result["url"]).hostname or ""
    base = host.removeprefix("www.")
    return "status" in where and (where.endswith(f".{base}") or where.removeprefix("www.").startswith(f"{site_name(host)}status."))


async def known_trouble(host: str) -> dict:
    query = f"{host} outage today official status page"
    found = (await ask("search", query=query, max_results=8, search_depth="basic", time_range="week"))["results"]
    kept = [
        {"title": r["title"][:140], "url": r["url"], "official": official(r, host), "date": r.get("published_date")}
        for r in found if about_this_site(r, host)
    ]
    return {"query": query, "results": sorted(kept, key=lambda r: not r["official"])[:3]}


async def how_to_fix(query: str, domains: list[str] | None) -> dict:
    """The guides for one fault stay the same for a day, so the same search is not paid for twice."""
    if query in guides and time.monotonic() - guides[query][0] < 24 * 3600:
        return guides[query][1]
    only = {"include_domains": domains} if domains else {}
    found = (await ask("search", query=query, max_results=5, search_depth="basic", **only))["results"]
    pages = {  # by title, because the same page often comes back under several addresses
        r["title"]: {"title": r["title"][:140], "url": r["url"], "official": bool(domains)}
        for r in reversed(found) if r["url"].startswith("https://") and "@" not in r["url"] and not r["url"].endswith((".md", ".json"))
    }
    answer = {"query": query, "results": list(reversed(pages.values()))[:3]}
    guides[query] = (time.monotonic(), answer)
    return answer


async def second_look(url: str) -> dict:
    """Can Tavily read the page from its own network? It may be a saved copy, so this proves nothing alone."""
    found = await ask("extract", urls=[url], extract_depth="basic")
    return {"readable": any((r.get("raw_content") or "").strip() for r in found.get("results", []))}


async def try_to(work):
    """Search is a bonus. If it fails, the case goes on and says so."""
    try:
        return await asyncio.wait_for(work, 25)
    except (httpx.HTTPError, TimeoutError, KeyError, ValueError):
        return None

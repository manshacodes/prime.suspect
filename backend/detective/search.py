"""Tavily: looks up a public error message. Nothing private leaves the building."""

import asyncio
import os
import time

import httpx

URL = "https://api.tavily.com/search"
# Log text itself is never sent. A log line can only pick one of these public searches.
PUBLIC_ERRORS = {
    "command not allowed when used memory > 'maxmemory'":
        "Redis OOM command not allowed when used memory > 'maxmemory' noeviction",
    "You can't write against a read only replica": "Redis READONLY can't write against a read only replica",
    "max number of clients reached": "Redis max number of clients reached",
    "too many clients already": "PostgreSQL max_connections sorry, too many clients already",
    "too many connections for role": "PostgreSQL CONNECTION LIMIT too many connections for role",
    "remaining connection slots are reserved": "PostgreSQL remaining connection slots are reserved",
}


OFFICIAL_DOCS = {"Redis": "redis.io/docs/latest/develop", "PostgreSQL": "postgresql.org/docs/current"}
MAX_RESULTS = 4
GOOD_MATCH = 0.6  # Tavily's own score, 0 to 1. Weaker pages from the manuals are usually off topic.
KEEP_FOR = 24 * 3600  # seconds. The guides for one public error do not change within a day, so we pay for them once.
PATIENCE = 8  # seconds. A search normally takes one or two, and a case must not wait for a slow web service.


found: dict[str, tuple[float, dict]] = {}


def connected() -> bool:
    return bool(os.environ.get("TAVILY_API_KEY"))


def public_error(log_result: dict) -> str | None:
    """The public search for the first known error in the logs, or None."""
    for line in log_result.get("readings", {}).get("lines", []):
        for error, query in PUBLIC_ERRORS.items():
            if error in line["message"]:
                return query
    return None


def usable(result: dict) -> bool:
    """A normal web page we can link to, not a raw data file."""
    return result["url"].startswith("https://") and not result["url"].endswith((".json", ".md"))


def merge(official: list[dict], web: list[dict]) -> list[dict]:
    """Good matches from the official docs first, then the open web, each page once."""
    pages = {}
    good = [r for r in official if r["score"] >= GOOD_MATCH]
    for r, is_official in [(r, True) for r in good] + [(r, False) for r in web]:
        page = r["url"].split("#")[0].rstrip("/")
        if usable(r) and page not in pages:
            pages[page] = {
                "title": r["title"], "url": r["url"], "content": r["content"][:700], "official": is_official,
            }
    return list(pages.values())[:MAX_RESULTS]


async def search(error: str) -> dict:
    """Two searches at once: the maker's own docs, and the open web to fill the gaps."""
    if error in found and time.monotonic() - found[error][0] < KEEP_FOR:
        return found[error][1]
    query = f"{error} cause and fix"
    docs = OFFICIAL_DOCS[error.split()[0]]

    async with httpx.AsyncClient(timeout=PATIENCE) as http:
        async def ask(**only) -> list[dict]:
            answer = await http.post(
                os.environ.get("TAVILY_URL", URL),
                headers={"Authorization": f"Bearer {os.environ['TAVILY_API_KEY']}"},
                json={"query": query, "search_depth": "basic", "max_results": MAX_RESULTS} | only,
            )
            answer.raise_for_status()
            return answer.json()["results"]

        official, web = await asyncio.gather(ask(include_domains=[docs]), ask())
    answer = {"query": query, "results": merge(official, web)}
    if answer["results"]:
        found[error] = (time.monotonic(), answer)
    return answer

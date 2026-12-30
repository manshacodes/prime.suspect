"""Tavily: looks up a public error message. Nothing private leaves the building."""

import os

import httpx

URL = "https://api.tavily.com/search"
# Log text itself is never sent. A log line can only pick one of these public searches.
PUBLIC_ERRORS = {
    "command not allowed when used memory > 'maxmemory'":
        "Redis OOM command not allowed when used memory > 'maxmemory' noeviction",
    "You can't write against a read only replica": "Redis READONLY can't write against a read only replica",
    "max number of clients reached": "Redis max number of clients reached",
    "too many clients already": "PostgreSQL FATAL sorry, too many clients already",
    "remaining connection slots are reserved": "PostgreSQL remaining connection slots are reserved",
}


def connected() -> bool:
    return bool(os.environ.get("TAVILY_API_KEY"))


def public_error(log_result: dict) -> str | None:
    """The public search for the first known error in the logs, or None."""
    for line in log_result.get("readings", {}).get("lines", []):
        for error, query in PUBLIC_ERRORS.items():
            if error in line["message"]:
                return query
    return None


async def search(error: str) -> dict:
    query = f"{error} cause and fix"
    async with httpx.AsyncClient(timeout=20) as http:
        answer = await http.post(
            os.environ.get("TAVILY_URL", URL),
            headers={"Authorization": f"Bearer {os.environ['TAVILY_API_KEY']}"},
            json={"query": query, "search_depth": "basic", "max_results": 4},
        )
        answer.raise_for_status()
    return {
        "query": query,
        "results": [
            {"title": r["title"], "url": r["url"], "content": r["content"][:700]}
            for r in answer.json()["results"]
            if r["url"].startswith("https://")
        ],
    }

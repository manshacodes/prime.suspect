"""Resets the show and checks it is ready to demo. start.sh runs this inside the show container."""

import sys
import time

import httpx

web = httpx.Client(base_url="http://web", timeout=20)


def wait(what: str, ready, seconds: int = 60):
    until = time.monotonic() + seconds
    while time.monotonic() < until:
        try:
            if value := ready():
                return value
        except httpx.HTTPError:
            pass  # still starting
        time.sleep(1)
    sys.exit(f"NOT READY: {what}. Run ./start.sh again, or look at: docker compose logs")


def get(path: str) -> dict:
    return web.get(path).raise_for_status().json()


def post(path: str) -> bool:
    return web.post(path, json={}).raise_for_status().is_success


def settled() -> dict | None:
    """Wishes are flowing and no case is still open."""
    now = get("/api/detective")
    busy = now["cases"] and now["cases"][0]["state"] not in ("resolved", "closed")
    return now if now["show_is_healthy"] and not busy else None


wait("the judge page does not answer", lambda: post("/api/judge/reset"))
time.sleep(6)  # let the old state clear before looking
if "fresh" in sys.argv:
    wait("the detective does not answer", lambda: post("/api/detective/forget"))
state = wait("test wishes are not reaching the database", settled)

link = state["connected"]
nebius = "key added" if link["nebius"] else "mock answers, labelled on screen" if link["mock"] else "no key, a person solves cases"
print("READY. Test wishes are reaching the database.")
print(f"  Nebius: {nebius}")
print(f"  Tavily: {'key added' if link['tavily'] else 'NO KEY, so no live web search'}")
print(f"  Saved checks: {len(state['saved_checks'])}")

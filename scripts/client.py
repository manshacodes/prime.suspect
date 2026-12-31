"""Small helper for the scripts. Needs only Python, and the app running on port 8080."""

import json
import os
import time
import urllib.request

BASE = os.environ.get("PRIME_SUSPECT_URL", "http://localhost:8080")


def call(path: str, body: dict | None = None, method: str = "GET"):
    request = urllib.request.Request(
        BASE + path, method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"Content-Type": "application/json", "Cookie": "visitor=script"},
    )
    with urllib.request.urlopen(request, timeout=30) as answer:
        text = answer.read()
    return json.loads(text) if text else None


def post(path: str, body: dict | None = None):
    return call(path, body or {}, "POST")


def latest() -> dict | None:
    cases = call("/api/detective")["cases"]
    return cases[0] if cases else None


def wait(what: str, ready, timeout: float = 150):
    until = time.monotonic() + timeout
    while time.monotonic() < until:
        if value := ready():
            return value
        time.sleep(0.5)
    raise SystemExit(f"Gave up waiting for: {what}")


def healthy_start() -> int:
    """Reset the show, wait until calls flow, and return the newest case number."""
    post("/api/judge/reset")
    time.sleep(6)
    wait("a healthy show", lambda: call("/api/detective")["show_is_healthy"]
         and (not (c := latest()) or c["state"] in ("resolved", "closed")))
    return (latest() or {"id": 0})["id"]


def wait_for_case(after: int, *states: str) -> dict:
    return wait(
        f"a case to reach {' or '.join(states)}",
        lambda: (c := latest()) and c["id"] > after and c["state"] in states and c,
    )


DIAGNOSED = ("awaiting_approval", "not_sure", "needs_person")

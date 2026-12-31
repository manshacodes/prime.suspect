"""Things the show's web server and worker both need."""

import json

from psycopg.types.json import Jsonb

from common.clients import row, rows

# The queue the web server always publishes to.
PUBLISH_QUEUE = "calls"
# Unreadable calls are kept here for a person to look at. They are never deleted.
SET_ASIDE = "calls-set-aside"
CALL_FIELDS = ("id", "kind", "name", "to", "from_city", "to_city", "sent_at")


def read_call(text: str) -> dict:
    """Turns queue text into a call. Raises ValueError if it is not one."""
    call = json.loads(text)
    if not isinstance(call, dict):
        raise ValueError("not a call")
    if missing := [f for f in CALL_FIELDS if f not in call]:
        raise ValueError(f"missing {', '.join(missing)}")
    return call


async def live_config(db) -> dict:
    return (await row(db, "SELECT config FROM releases ORDER BY id DESC LIMIT 1"))["config"]


async def log(db, service: str, level: str, message: str) -> None:
    await rows(
        db,
        "INSERT INTO app_logs (service, level, message) VALUES (%s, %s, %s)",
        service, level, message,
    )


async def beat(db, service: str, detail: dict) -> None:
    await rows(
        db,
        """INSERT INTO service_status (service, beat_at, detail) VALUES (%s, now(), %s)
           ON CONFLICT (service) DO UPDATE SET beat_at = now(), detail = EXCLUDED.detail""",
        service, Jsonb(detail),
    )

"""Things the show's web server and worker both need."""

import json

from psycopg.types.json import Jsonb

from common.clients import row, rows

# The queue the web server always publishes to.
PUBLISH_QUEUE = "wishes"
# Unreadable wishes are kept here for a person to look at. They are never deleted.
SET_ASIDE = "wishes-set-aside"
WISH_FIELDS = ("id", "kind", "name", "message", "sent_at")


def read_wish(text: str) -> dict:
    """Turns queue text into a wish. Raises ValueError if it is not one."""
    wish = json.loads(text)
    if not isinstance(wish, dict):
        raise ValueError("not a wish")
    if missing := [f for f in WISH_FIELDS if f not in wish]:
        raise ValueError(f"missing {', '.join(missing)}")
    return wish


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

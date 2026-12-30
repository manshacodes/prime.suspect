"""Cases and saved checks, kept in Postgres."""

from psycopg.types.json import Jsonb

from common.clients import row, rows


class Store:
    def __init__(self, db) -> None:
        self.db = db

    async def open_case(self, symptom: str) -> dict:
        data = {
            "symptom": symptom, "route": None, "timeline": [], "results": {}, "suspects": [], "clues": [],
            "missing": [], "verdict": None, "sceptic": None, "search": None, "ai_calls": [],
            "saved_tried": [], "failed_fixes": [], "saved_as": None, "diagnosis_seconds": None,
        }
        r = await row(
            self.db,
            "INSERT INTO casefile.cases (state, data) VALUES ('investigating', %s) RETURNING id, opened_at",
            Jsonb(data),
        )
        return data | {"id": r["id"], "opened_at": r["opened_at"].isoformat(), "state": "investigating"}

    async def save_case(self, case: dict) -> None:
        data = {k: v for k, v in case.items() if k not in ("id", "opened_at", "state")}
        await rows(
            self.db, "UPDATE casefile.cases SET state = %s, data = %s WHERE id = %s",
            case["state"], Jsonb(data), case["id"],
        )

    async def close_unfinished(self) -> None:
        await rows(
            self.db,
            """UPDATE casefile.cases SET state = 'closed'
               WHERE state NOT IN ('resolved', 'closed')""",
        )

    async def recent_cases(self, limit: int = 20) -> list[dict]:
        found = await rows(
            self.db, "SELECT id, opened_at, state, data FROM casefile.cases ORDER BY id DESC LIMIT %s", limit
        )
        return [r["data"] | {k: r[k] for k in ("id", "opened_at", "state")} for r in found]

    async def saved_checks(self, symptom: str | None = None) -> list[dict]:
        return await rows(
            self.db,
            """SELECT * FROM casefile.saved_checks
               WHERE NOT retired AND (%s::text IS NULL OR symptom = %s) ORDER BY id""",
            symptom, symptom,
        )

    async def save_check(self, symptom, cause, fix, signature, case_id, solved_by) -> int:
        r = await row(
            self.db,
            """INSERT INTO casefile.saved_checks (symptom, cause, fix, signature, from_case, solved_by)
               VALUES (%s, %s, %s, %s, %s, %s) RETURNING id""",
            symptom, cause, fix, Jsonb(signature), case_id, solved_by,
        )
        return r["id"]

    async def count_use(self, saved_id: int) -> None:
        await rows(self.db, "UPDATE casefile.saved_checks SET uses = uses + 1 WHERE id = %s", saved_id)

    async def retire(self, saved_id: int | None = None) -> None:
        await rows(
            self.db,
            "UPDATE casefile.saved_checks SET retired = true WHERE %s::int IS NULL OR id = %s",
            saved_id, saved_id,
        )

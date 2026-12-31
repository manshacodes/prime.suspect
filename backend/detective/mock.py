"""A stand-in for Nebius, used only while there is no Nebius key.

THIS IS NOT AI. The sentences are written by hand and the choices are plain ifs, so
that the rest of the app can be shown and tested. The screen labels every mock answer.
Real calls are in ai.py and take over as soon as NEBIUS_API_KEY is set.
"""

import asyncio

from detective.fixes import FIXES

MODEL = "mock, not AI"

SUSPECTS = {
    # suspect: (fact that settles it, value that convicts, fix, cause)
    "Redis memory": (
        "redis_memory.memory_full", True, "clear_firework_cache",
        "Redis is full, so it refuses new wishes",
    ),
    "Worker queue": (
        "queue_routing.queue_names_match", False, "restore_worker_queue",
        "The worker is reading a different queue from the one wishes go to",
    ),
    "Database connections": (
        "database.connections_exhausted", True, "free_database_connections",
        "The big screens used up every database connection, so wishes cannot be saved",
    ),
    "Stuck wish": (
        "front_of_queue.oldest_wish_readable", False, "set_broken_wish_aside",
        "One broken wish is stuck at the front and blocks everyone behind it",
    ),
}


CLAIMS = {
    # words in a log line: (what it says, fact that tests it, value if the line is true)
    "when used memory": ("Redis is out of memory", "redis_memory.memory_full", True),
    "clock failed": ("The clock is wrong", "show_clock.clock_correct", False),
    "no free connections": ("The database is out of connections", "database.connections_exhausted", True),
    "too many connections for role": ("The show is out of connections", "database.connections_exhausted", True),
    "could not read the oldest wish": ("A wish is unreadable", "front_of_queue.oldest_wish_readable", False),
    "worker crashed": ("The worker is not running", "worker_alive.worker_running", False),
}


class MockNebius:
    async def ask(self, role: str, evidence: dict) -> tuple[dict, dict]:
        await asyncio.sleep(1)
        answer = self._sceptic() if role == "sceptic" else self._detective(evidence)
        return answer, {"role": role, "model": MODEL, "seconds": 0, "tokens": 0, "mock": True}

    def _sceptic(self) -> dict:
        return {
            "holds": True,
            "strongest_objection": "Mock sceptic: no real challenge was made to this theory.",
            "other_explanation": "",
            "check_to_settle_it": "none",
        }

    def _detective(self, evidence: dict) -> dict:
        facts = {
            f"{r['check']}.{name}": value
            for r in evidence["check_results"] for name, value in r["facts"].items()
        }
        suspects, guilty, unknown = [], None, []
        for name, (fact, convicts, fix, cause) in SUSPECTS.items():
            seen = facts.get(fact)
            status = "open" if seen is None else "prime" if seen == convicts else "cleared"
            if seen is None:
                unknown.append(fact)
            if status == "prime" and fix in FIXES:
                guilty = (fact, fix, cause)
            suspects.append({
                "name": name, "status": status,
                "evidence_for": [f"{cause}."] if status == "prime" else [],
                "evidence_against": ["Its check came back normal."] if status == "cleared" else [],
                "settled_by": [] if seen is None else [fact],
            })
        logs = next((r for r in evidence["check_results"] if r["check"] == "app_logs"), {})
        clues = [
            {"quote": line["message"], "says": says, "tested_by": fact, "value_if_true": value}
            for line in logs.get("readings", {}).get("lines", [])
            for words, (says, fact, value) in CLAIMS.items() if words in line["message"]
        ]
        decided = guilty is not None and not unknown
        fact, fix, cause = guilty if decided else ("", "none", "")
        return {
            "suspects": suspects,
            "clues": clues,
            "next_checks": [f.split(".")[0] for f in unknown],
            "verdict": {
                "decided": decided, "cause": cause, "fix": fix, "proof": [fact] if decided else [],
                "still_missing": [f"A result from the {f.split('.')[0]} check" for f in unknown],
            },
            "thinking_note": "Mock answer. No AI has read this evidence.",
        }

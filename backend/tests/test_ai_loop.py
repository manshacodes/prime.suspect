"""Runs the investigation loop with a scripted stand-in for Nebius.

This tests our own code: limits, gates and hand-offs. It says nothing about how
good the real model is. scripts/trials.py measures that.
"""

import asyncio

from detective import investigator as inv
from detective.ai import AIUnavailable

READINGS = {
    "send_path": {"web_accepts_calls": True},
    "call_queue": {"queue_growing": True},
    "worker_alive": {"worker_running": True},
    "front_of_queue": {"oldest_call_readable": True},
    "queue_routing": {"queue_names_match": False},
    "redis_memory": {"memory_full": False},
    "database": {"database_answers": True, "connections_exhausted": False, "database_read_only": False},
    "show_clock": {"clock_correct": True},
    "app_logs": {}, "recent_releases": {},
}


class MemoryStore:
    def __init__(self, saved=()):
        self.saved = list(saved)

    async def save_case(self, case): ...
    async def saved_checks(self, symptom=None): return self.saved


class ScriptedAI:
    def __init__(self, *answers):
        self.answers, self.asked = list(answers), []

    async def ask(self, role, evidence):
        self.asked.append(role)
        answer = self.answers.pop(0) if len(self.answers) > 1 else self.answers[0]
        if isinstance(answer, Exception):
            raise answer
        return answer, {"role": role, "model": "scripted-test", "seconds": 0, "tokens": 0}


def turn(decided=False, checks=(), proof=(), fix="none", clues=()):
    return {
        "suspects": [], "clues": list(clues), "next_checks": list(checks), "thinking_note": "test",
        "verdict": {"decided": decided, "cause": "Wrong queue", "fix": fix,
                    "proof": list(proof), "still_missing": []},
    }


SOLVED = turn(True, proof=["queue_routing.queue_names_match"], fix="restore_worker_queue")


def doubt(holds, check="none"):
    return {"holds": holds, "strongest_objection": "test", "other_explanation": "", "check_to_settle_it": check}


def investigate(monkeypatch, brain, saved=(), missing=()):
    async def fake_check(name, tools):
        ok = name not in missing
        return {"check": name, "about": name, "ok": ok, "facts": READINGS[name] if ok else {}, "readings": {}}

    monkeypatch.setattr(inv, "run_check", fake_check)
    detective = inv.Investigator(None, None, MemoryStore(saved), brain)
    detective.case = {
        "id": 1, "state": "investigating", "timeline": [], "results": {}, "suspects": [], "clues": [], "missing": [],
        "saved_tried": [], "ai_calls": [], "failed_fixes": [], "search": None, "sceptic": None,
        "verdict": None, "route": None,
    }
    asyncio.run(detective.investigate())
    return detective.case


def saved(fact, value, fix):
    return {"id": 7, "cause": "Earlier cause", "fix": fix, "signature": {fact: value}}


def test_new_fault_is_solved_and_waits_for_approval(monkeypatch):
    brain = ScriptedAI(turn(checks=["queue_routing"]), SOLVED, doubt(True))
    case = investigate(monkeypatch, brain)
    assert case["state"] == "awaiting_approval"
    assert brain.asked == ["detective", "detective", "sceptic"]


def test_repeat_uses_no_ai(monkeypatch):
    brain = ScriptedAI(AIUnavailable("must not be called"))
    case = investigate(
        monkeypatch, brain, [saved("queue_routing.queue_names_match", False, "restore_worker_queue")]
    )
    assert case["state"] == "awaiting_approval" and case["route"] == "saved"
    assert brain.asked == [] and case["ai_calls"] == []


def test_copycat_is_refused_and_the_ai_is_called(monkeypatch):
    brain = ScriptedAI(turn(checks=["queue_routing"]), SOLVED, doubt(True))
    case = investigate(monkeypatch, brain, [saved("redis_memory.memory_full", True, "clear_firework_cache")])
    assert case["saved_tried"][0]["matched"] is False
    assert case["route"] == "ai" and case["verdict"]["fix"] == "restore_worker_queue"


def test_missing_clue_means_the_saved_answer_is_not_used(monkeypatch):
    brain = ScriptedAI(turn())
    case = investigate(
        monkeypatch, brain,
        [saved("queue_routing.queue_names_match", False, "restore_worker_queue")],
        missing=["queue_routing"],
    )
    assert case["saved_tried"][0]["matched"] is False and case["state"] == "not_sure"


def test_overconfident_ai_never_goes_over_the_limit(monkeypatch):
    brain = ScriptedAI(turn(True, checks=["queue_routing"]))  # decided, with no proof, forever
    case = investigate(monkeypatch, brain)
    assert case["state"] == "not_sure" and case["verdict"] is None
    assert len(brain.asked) <= inv.MAX_AI_CALLS


def test_a_stubborn_sceptic_blocks_the_verdict_within_the_limit(monkeypatch):
    brain = ScriptedAI(
        turn(checks=["queue_routing"]), SOLVED, doubt(False, "redis_memory"), SOLVED, doubt(False)
    )
    case = investigate(monkeypatch, brain)
    assert case["state"] == "not_sure" and len(brain.asked) <= inv.MAX_AI_CALLS


def test_without_nebius_a_person_gets_every_reading(monkeypatch):
    case = investigate(monkeypatch, ScriptedAI(AIUnavailable("Nebius is not connected yet.")))
    assert case["state"] == "needs_person" and case["ai_calls"] == []
    assert set(case["results"]) == set(READINGS)


def test_mock_answers_are_marked_as_mock(monkeypatch):
    from detective.mock import MockNebius

    case = investigate(monkeypatch, MockNebius())
    assert case["verdict"]["fix"] == "restore_worker_queue"
    assert case["ai_calls"] and all(call["mock"] for call in case["ai_calls"])


def test_mock_is_unsure_when_clues_are_missing(monkeypatch):
    from detective.mock import MockNebius

    case = investigate(monkeypatch, MockNebius(), missing=["redis_memory", "queue_routing"])
    assert case["state"] == "not_sure" and case["verdict"] is None


CLOCK_CLAIM = {"quote": "clock failed", "says": "The clock is wrong",
               "tested_by": "show_clock.clock_correct", "value_if_true": False}


def test_a_planted_log_line_is_checked_even_if_the_ai_does_not_ask(monkeypatch):
    brain = ScriptedAI(turn(checks=["queue_routing"], clues=[CLOCK_CLAIM]),
                       SOLVED | {"clues": [CLOCK_CLAIM]}, doubt(True))
    case = investigate(monkeypatch, brain)
    assert "show_clock" in case["results"]
    assert case["clues"][0]["stamp"] == "does not match"
    assert case["verdict"]["fix"] == "restore_worker_queue"


def test_a_claim_nobody_could_check_is_not_called_false(monkeypatch):
    case = investigate(monkeypatch, ScriptedAI(turn(clues=[CLOCK_CLAIM])), missing=["show_clock"])
    assert case["clues"][0]["stamp"] == "not checked"


def test_an_ai_fooled_by_a_log_line_cannot_convict_on_it(monkeypatch):
    fooled = turn(True, proof=["app_logs.clock failed"], fix="restore_worker_queue", clues=[CLOCK_CLAIM])
    case = investigate(monkeypatch, ScriptedAI(fooled))
    assert case["verdict"] is None and case["state"] == "not_sure"


def test_approval_is_saved_before_the_button_returns(monkeypatch):
    seen = []

    class Watching(MemoryStore):
        async def save_case(self, case):
            seen.append(case["state"])

    async def go():
        detective = inv.Investigator(None, None, Watching(), None)
        detective.case = {"state": "awaiting_approval", "verdict": {"fix": "restore_worker_queue"}}
        monkeypatch.setattr(detective, "fix_and_verify", lambda: asyncio.sleep(0))
        await detective.approve()
        return list(seen)

    assert asyncio.run(go()) == ["fixing"]

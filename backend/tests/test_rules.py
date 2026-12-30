"""The rules that keep the detective honest. No network or AI needed."""

import asyncio
import time

from detective.investigator import clean_suspects, signature_from, verdict_problem
from detective.probe import Probe, Sent
from detective.search import public_error


def result(ok=True, **facts):
    return {"ok": ok, "facts": facts, "readings": {}}


FULL = {"redis_memory": result(memory_full=True), "app_logs": result()}


def verdict(proof=("redis_memory.memory_full",), fix="clear_firework_cache"):
    return {"decided": True, "cause": "Redis is full", "fix": fix, "proof": list(proof)}


def test_verdict_with_a_real_fact_is_allowed():
    assert verdict_problem(verdict(), FULL, {"redis_memory"}) is None


def test_verdict_without_proof_is_held_back():
    assert "No proof" in verdict_problem(verdict(proof=()), FULL, set())


def test_verdict_cannot_use_a_fact_nobody_checked():
    assert "nobody has checked" in verdict_problem(
        verdict(proof=["queue_routing.queue_names_match"]), FULL, set()
    )


def test_verdict_is_held_back_when_a_clue_it_asked_for_is_missing():
    results = FULL | {"queue_routing": result(ok=False)}
    assert "queue_routing" in verdict_problem(verdict(), results, {"queue_routing"})


def test_verdict_needs_an_approved_fix():
    assert "approved fixes" in verdict_problem(verdict(fix="none"), FULL, set())


def test_suspect_is_not_cleared_without_a_fact():
    s = {"name": "Worker", "status": "cleared", "evidence_for": [], "evidence_against": [],
         "settled_by": ["worker_alive.worker_running"]}
    assert clean_suspects([s], {})[0]["status"] == "open"
    assert clean_suspects([s], {"worker_alive.worker_running": True})[0]["status"] == "cleared"


def test_only_facts_that_flipped_are_saved():
    broken = {"a.full": True, "b.running": True}
    fixed = {"a.full": False, "b.running": True}
    assert signature_from(["a.full", "b.running"], broken, fixed) == {"a.full": True}


def logs(*messages):
    return {"readings": {"lines": [{"level": "error", "message": m} for m in messages]}}


def test_search_sends_only_the_public_error():
    line = "could not queue wish from asha@example.com: command not allowed when used memory > 'maxmemory'."
    assert public_error(logs(line)) == (
        "Redis OOM command not allowed when used memory > 'maxmemory' noeviction"
    )


def test_unknown_or_private_text_is_never_searched():
    assert public_error(logs("wish 'marry me, Asha' failed for user 42")) is None


def test_a_proven_recovery_stops_the_old_alarm():
    probe = Probe(http=None, db=None, broken_since=time.monotonic() - 60)

    async def fix_works():
        wait = asyncio.create_task(probe.confirm_recovery(timeout=5))
        await asyncio.sleep(0.1)
        probe.sent.append(Sent(time.monotonic(), 202, "a", saved=True))
        return await wait

    assert probe.alarm
    assert asyncio.run(fix_works())
    assert not probe.alarm

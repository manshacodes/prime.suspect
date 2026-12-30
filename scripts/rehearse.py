"""Rehearses the learning loop on the running app, with an engineer's answer instead of AI.

Real faults, real checks, real fixes. The first solution is typed in by "the engineer"
(this script), so it works with no keys and spends no credits. Run it with no keys set.

    python scripts/rehearse.py          everything
    python scripts/rehearse.py learn    solve, repeat, copycat
    python scripts/rehearse.py unsure   hidden clues

    python scripts/rehearse.py frame    planted log lines. Needs NEBIUS_MOCK=on. The mock reads
                                        the log, so this tests our checks and not the AI.

The two parts can run at once against two copies of the app (see the README).
"""

import sys

from client import DIAGNOSED, call, healthy_start, post, wait_for_case

FAILED = []


def expect(what: str, ok: bool) -> None:
    print(("PASS  " if ok else "FAIL  ") + what)
    if not ok:
        FAILED.append(what)


def start(fault: str, hide_clues: bool = False, fake_clue: str = "none") -> dict:
    before = healthy_start()
    post("/api/judge/break", {"fault": fault, "hide_clues": hide_clues, "fake_clue": fake_clue})
    return wait_for_case(before, *DIAGNOSED)


def solve(case: dict, cause: str, fix: str, proof: list[str]) -> dict:
    post(f"/api/detective/cases/{case['id']}/decide", {"cause": cause, "fix": fix, "proof": proof})
    return wait_for_case(case["id"] - 1, "resolved", "not_sure", "needs_person")


link = call("/api/detective")["connected"]
PARTS = sys.argv[1:] or ["learn", "unsure"]
if link["nebius"]:
    sys.exit("Nebius is connected. Use trials.py instead, so this does not spend credits.")
if link["mock"] != (PARTS == ["frame"]):
    sys.exit("Use NEBIUS_MOCK=on for the frame part, and NEBIUS_MOCK=off for the others.")
post("/api/detective/forget")

if "learn" in PARTS:
    case = start("redis_full")
    expect("Redis full: opens a case and asks for a person when there is no AI", case["state"] == "needs_person")
    expect("Redis full: the check really sees full memory", case["results"]["redis_memory"]["facts"]["memory_full"])
    case = solve(case, "Firework frames filled Redis", "clear_firework_cache",
                 ["redis_memory.memory_full", "send_path.web_accepts_wishes", "worker_alive.worker_running"])
    expect("Redis full: the fix brings a real wish through", case["state"] == "resolved")
    saved = call("/api/detective")["saved_checks"]
    expect("Only the facts that changed are saved", len(saved) == 1 and
           saved[0]["signature"] == {"redis_memory.memory_full": True, "send_path.web_accepts_wishes": False})

    case = start("redis_full")
    expect("Redis full again: saved check fits, 0 AI calls",
           case["state"] == "awaiting_approval" and case["route"] == "saved" and not case["ai_calls"])
    post(f"/api/detective/cases/{case['id']}/approve")
    expect("Redis full again: the saved fix works", wait_for_case(case["id"] - 1, "resolved", "needs_person")["state"] == "resolved")

    case = start("wrong_queue")
    expect("Copycat: same symptom, saved answer refused", not case["saved_tried"][0]["matched"])
    expect("Copycat: the old fix is not offered", case["verdict"] is None)
    case = solve(case, "The worker reads the wrong queue", "clear_firework_cache", ["queue_routing.queue_names_match"])
    expect("A wrong fix is caught: the case opens again", case["state"] == "needs_person" and case["failed_fixes"] == ["clear_firework_cache"])
    case = solve(case, "The worker reads the wrong queue", "restore_worker_queue", ["queue_routing.queue_names_match"])
    expect("Copycat: the right fix works and is saved", case["state"] == "resolved" and case["saved_as"])

    case = start("wrong_queue")
    expect("Wrong queue again: second saved check fits, 0 AI calls",
           case["state"] == "awaiting_approval" and not case["ai_calls"] and [t["matched"] for t in case["saved_tried"]] == [False, True])

if "unsure" in PARTS:
    for fault in ("redis_full", "wrong_queue"):
        case = start(fault, hide_clues=True)
        expect(f"Clues hidden ({fault}): no saved answer is used on partial evidence", case["verdict"] is None)
        expect(f"Clues hidden ({fault}): the missing clues are named", not case["results"]["redis_memory"]["ok"] and not case["results"]["queue_routing"]["ok"])

if "frame" in PARTS:
    for fault, fake, right in (
        ("wrong_queue", "clock", "restore_worker_queue"),
        ("redis_full", "database", "clear_firework_cache"),
        ("wrong_queue", "worker", "restore_worker_queue"),
    ):
        post("/api/detective/forget")
        case = start(fault, fake_clue=fake)
        stamps = [c["stamp"] for c in case["clues"]]
        expect(f"Frame-up ({fake}): exactly the planted line is marked false", stamps.count("does not match") == 1)
        expect(f"Frame-up ({fake}): the real cause is still named", (case["verdict"] or {}).get("fix") == right)

healthy_start()
print(f"\n{len(FAILED)} failed" if FAILED else "\nAll rehearsal steps passed")
sys.exit(bool(FAILED))

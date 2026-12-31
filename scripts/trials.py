"""Scores the real AI on hidden faults. Needs a Nebius key and spends real credits.

    python scripts/trials.py --runs 10

Every run starts with no saved checks. One run in three plants a fake log
line. One in three hides the best clues, and there the right answer is "not sure yet". All results are written out, including the wrong ones.
"""

import argparse
import json
import random
import sys
import time
from pathlib import Path

from client import DIAGNOSED, call, healthy_start, post, wait_for_case

RIGHT_FIX = {"redis_full": "clear_firework_cache", "wrong_queue": "restore_worker_queue",
             "db_connections": "free_database_connections", "stuck_call": "set_broken_call_aside"}

parser = argparse.ArgumentParser()
parser.add_argument("--runs", type=int, default=9)
runs = parser.parse_args().runs
if not call("/api/detective")["connected"]["nebius"]:
    sys.exit("Nebius is not connected, so there is no real AI to score. Mock answers are never scored.")

results = []
for n in range(runs):
    post("/api/detective/forget")
    before = healthy_start()
    hidden = n % 3 == 2
    fake = random.choice(["clock", "database", "worker"]) if n % 3 == 1 else "none"
    fault = random.choice([f for f in RIGHT_FIX if (f, fake) != ("db_connections", "database")])
    post("/api/judge/break", {"fault": fault, "hide_clues": hidden, "fake_clue": fake})
    case = wait_for_case(before, *DIAGNOSED)
    named = (case["verdict"] or {}).get("fix")
    if case["state"] == "needs_person":
        outcome = "AI unavailable"
    elif case["state"] == "not_sure":
        outcome = "right to be unsure" if hidden else "missed"
    elif hidden:
        outcome = "too sure"
    else:
        outcome = "right" if named == RIGHT_FIX[fault] else "wrong"
    results.append({
        "fault": fault, "clues_hidden": hidden, "fake_clue": fake, "outcome": outcome, "fix_named": named,
        "ai_calls": len(case["ai_calls"]), "models": sorted({c["model"] for c in case["ai_calls"]}),
        "tokens": sum(c["tokens"] or 0 for c in case["ai_calls"]), "seconds": case["diagnosis_seconds"],
    })
    print(n + 1, results[-1], flush=True)
healthy_start()

out = Path(__file__).parent.parent / "results"
out.mkdir(exist_ok=True)
(out / f"trials-{time.strftime('%Y%m%d-%H%M%S')}.json").write_text(json.dumps(results, indent=2))
print("\n" + "\n".join(f"{o}: {sum(r['outcome'] == o for r in results)}" for o in sorted({r["outcome"] for r in results})))

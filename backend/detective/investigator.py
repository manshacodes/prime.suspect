"""How a case is worked, from alarm to saved check.

1. The alarm opens a case.
2. Every saved check for this symptom is tried first. That uses no AI.
   All of its facts must match. If one does not, the old answer is refused.
3. Only then is the AI called, with a hard limit on calls.
4. Code, not the AI, decides whether a verdict is good enough to show.
5. A person approves. The fix must bring a real test call through.
6. The facts that proved the cause and then flipped become the new saved check.
"""

import asyncio
import time
from datetime import datetime, timezone

from detective import ai, search
from detective.checks import CHECKS, FACTS, Tools, facts_of, run_check
from detective.fixes import FIXES, Operator
from detective.store import Store

SYMPTOM = "Calls are not connecting"
MAX_AI_CALLS = 5
FIRST_LOOK = ["app_logs", "recent_releases", "send_path"]
WAITING = {"awaiting_approval", "not_sure", "needs_person"}


def verdict_problem(verdict: dict, results: dict[str, dict], asked_for: set[str]) -> str | None:
    """Why this verdict may not be shown as an answer. None means it may."""
    facts = facts_of(results)
    if not verdict["proof"]:
        return "No proof was given."
    if unknown := [p for p in verdict["proof"] if p not in facts]:
        return f"The proof uses facts nobody has checked: {', '.join(unknown)}."
    if blocked := sorted(n for n in asked_for if n in results and not results[n]["ok"]):
        return f"A clue it asked for is missing: {', '.join(blocked)}."
    if verdict["fix"] not in FIXES:
        return "None of the approved fixes matches this cause."
    return None


def clean_suspects(suspects: list[dict], facts: dict[str, bool]) -> list[dict]:
    """A suspect stays open unless a fact we really have settles it."""
    out = []
    for s in suspects[:4]:
        settled = [f for f in s["settled_by"] if f in facts]
        status = s["status"] if s["status"] == "open" or settled else "open"
        out.append(s | {"status": status, "settled_by": settled})
    return out


def stamp_clues(clues: list[dict], facts: dict[str, bool]) -> list[dict]:
    """Compare what each log line claims with what a check really saw. Code decides, not the AI."""
    out = []
    for clue in clues[:6]:
        seen = facts.get(clue["tested_by"])
        stamp = "not checked" if seen is None else "matches" if seen == clue["value_if_true"] else "does not match"
        out.append(clue | {"stamp": stamp})
    return out


def signature_from(proof: list[str], broken: dict[str, bool], fixed: dict[str, bool]) -> dict[str, bool]:
    """Keep only facts that were different while broken and after the fix."""
    return {f: broken[f] for f in proof if f in broken and f in fixed and broken[f] != fixed[f]}


class Investigator:
    def __init__(self, tools: Tools, operator: Operator, store: Store, brain) -> None:
        self.tools, self.operator, self.store, self.brain = tools, operator, store, brain
        self.case: dict | None = None
        self.task: asyncio.Task | None = None

    # -- small helpers ------------------------------------------------------
    async def note(self, kind: str, text: str, **extra) -> None:
        self.case["timeline"].append(
            {"at": datetime.now(timezone.utc).isoformat(), "kind": kind, "text": text} | extra
        )
        await self.store.save_case(self.case)

    async def state(self, state: str) -> None:
        self.case["state"] = state
        await self.store.save_case(self.case)

    async def check(self, *names: str) -> None:
        async def one(name: str) -> None:
            result = await run_check(name, self.tools)
            self.case["results"][name] = result
            await self.note("check", result["about"], check=name, ok=result["ok"])

        await asyncio.gather(*(one(n) for n in names))

    def _start(self, work) -> None:
        self.task = asyncio.create_task(self._guard(work))

    async def _guard(self, work) -> None:
        try:
            await work
        except Exception as error:
            print("investigator:", type(error).__name__, error)
            await self.note("problem", f"Prime Suspect hit an internal error ({type(error).__name__}).")
            await self.state("needs_person")

    # -- the alarm ----------------------------------------------------------
    async def watch(self) -> None:
        while True:
            await asyncio.sleep(1)
            try:
                if self.case is None and self.tools.probe.alarm:
                    self.case = await self.store.open_case(SYMPTOM)
                    await self.note("alarm", "Test calls stopped connecting.")
                    self._start(self.investigate())
                elif self.case and self.case["state"] in WAITING and self.tools.probe.healthy_for() > 8:
                    await self.note("closed", "The show recovered without a fix from here.")
                    await self.state("closed")
                    self.case = None
            except Exception as error:
                print("watch:", type(error).__name__, error)

    async def investigate(self) -> None:
        started = time.monotonic()
        if not await self.try_saved_checks():
            await self.use_ai()
        self.case["diagnosis_seconds"] = round(time.monotonic() - started, 1)
        await self.store.save_case(self.case)

    # -- step 2: saved checks, no AI ---------------------------------------
    async def try_saved_checks(self) -> bool:
        saved = await self.store.saved_checks(SYMPTOM)
        needed = {fact.split(".")[0] for s in saved for fact in s["signature"]}
        if needed:
            await self.check(*sorted(needed))
        facts = facts_of(self.case["results"])
        for s in saved:
            compared = [
                {"fact": f, "meaning": FACTS.get(f, f), "expected": want, "seen": facts.get(f)}
                for f, want in s["signature"].items()
            ]
            matched = all(c["expected"] == c["seen"] for c in compared)
            self.case["saved_tried"].append(
                {"id": s["id"], "cause": s["cause"], "matched": matched, "compared": compared}
            )
            if matched:
                self.case["route"] = "saved"
                self.case["verdict"] = {
                    "cause": s["cause"], "fix": s["fix"], "proof": list(s["signature"]),
                    "saved_check": s["id"],
                }
                await self.note("saved_match", f"Saved check {s['id']} matches on every fact. No AI needed.")
                await self.state("awaiting_approval")
                return True
            await self.note(
                "saved_refused",
                f"Same symptom, different cause. Saved check {s['id']} does not fit, so its fix is refused.",
            )
        return False

    # -- steps 3 and 4: the AI, on a short lead -----------------------------
    def _evidence(self, **extra) -> dict:
        c = self.case
        return {
            "alert": SYMPTOM,
            "check_results": [
                {k: r[k] for k in ("check", "ok", "readings", "facts", "missing_because") if k in r}
                for r in c["results"].values()
            ],
            "suspects_so_far": c["suspects"],
            "log_claims_tested_so_far": c["clues"],
            "web_results_for_the_public_error": c["search"] and c["search"].get("results"),
            "fixes_that_already_failed": c["failed_fixes"],
        } | extra

    async def _ask(self, role: str, calls: list, **extra) -> dict:
        answer, receipt = await self.brain.ask(role, self._evidence(**extra))
        calls.append(receipt)
        self.case["ai_calls"].append(receipt)
        await self.store.save_case(self.case)
        return answer

    async def look_up_error(self) -> None:
        if self.case["search"] is not None:
            return
        error = search.public_error(self.case["results"].get("app_logs", {}))
        if not error:
            return
        if not search.connected():
            self.case["search"] = {"query": error, "results": [], "problem": "Tavily is not connected yet."}
            await self.note("search", "Found a public error to look up, but Tavily is not connected yet.")
            return
        try:
            self.case["search"] = await search.search(error)
            await self.note("search", f"Tavily searched for: {error}")
        except Exception as failure:
            self.case["search"] = {"query": error, "results": [], "problem": "The Tavily search failed."}
            await self.note("search", f"The Tavily search failed ({type(failure).__name__}).")

    async def test_log_claims(self, clues: list[dict]) -> bool:
        """Every claim a log makes gets a real check, whether or not the AI asked for it.
        Returns True if that brought in something new."""
        needed = {c["tested_by"].split(".")[0] for c in clues[:6] if c["tested_by"] in FACTS}
        new = sorted(needed - set(self.case["results"]))
        await self.check(*new)
        known = {c["quote"] for c in self.case["clues"] if c["stamp"] == "does not match"}
        self.case["clues"] = stamp_clues(clues, facts_of(self.case["results"]))
        for c in self.case["clues"]:
            if c["stamp"] == "does not match" and c["quote"] not in known:
                await self.note("false_clue", f"A log line does not match the facts: {c['quote']}")
        return bool(new)

    async def use_ai(self) -> None:
        case = self.case
        case["route"] = "ai"
        await self.check(*(n for n in FIRST_LOOK if n not in case["results"]))
        await self.look_up_error()
        calls: list[dict] = []
        asked_for: set[str] = set()
        feedback = None
        try:
            while len(calls) < MAX_AI_CALLS - 1:  # always keep one call for the sceptic
                turn = await self._ask("detective", calls, feedback=feedback)
                feedback = None
                case["suspects"] = clean_suspects(turn["suspects"], facts_of(case["results"]))
                tested = await self.test_log_claims(turn["clues"])
                verdict = turn["verdict"]
                case["missing"] = verdict["still_missing"]
                await self.note("ai", turn["thinking_note"], role="detective")

                if verdict["decided"]:
                    if problem := verdict_problem(verdict, case["results"], asked_for):
                        await self.note("gate", f"Verdict held back. {problem}")
                        feedback = problem
                    else:
                        doubt = await self._ask("sceptic", calls, theory=verdict)
                        case["sceptic"] = doubt
                        await self.note("ai", doubt["strongest_objection"], role="sceptic")
                        if doubt["holds"]:
                            case["verdict"] = verdict
                            await self.state("awaiting_approval")
                            return
                        feedback = f"The sceptic objects: {doubt['strongest_objection']}"
                        settle = doubt["check_to_settle_it"]
                        if settle in CHECKS and settle not in case["results"]:
                            asked_for.add(settle)
                            await self.check(settle)
                            continue

                todo = [n for n in turn["next_checks"] if n not in case["results"]][:4]
                asked_for.update(turn["next_checks"])
                if todo:
                    await self.check(*todo)
                elif not feedback and not tested:
                    break
        except (ai.AIUnavailable, KeyError, TypeError) as error:
            reason = str(error) if isinstance(error, ai.AIUnavailable) else "Nebius sent an answer we could not read."
            await self.note("problem", reason)
            await self._collect_everything()
            await self.state("needs_person")
            return
        await self._collect_everything()
        case["missing"] = case["missing"] or ([feedback] if feedback else [])
        await self.note("not_sure", "Not sure yet. The evidence does not prove one cause.")
        await self.state("not_sure")

    async def _collect_everything(self) -> None:
        """A person is about to take over, so give them every reading we can get."""
        await self.check(*(n for n in CHECKS if n not in self.case["results"]))

    # -- step 5: a person decides -------------------------------------------
    # Each of these saves the new state before the button's request returns, so the
    # screen can never show the old state and invite a second click.
    async def approve(self) -> None:
        await self.state("fixing")
        self._start(self.fix_and_verify())

    async def decide(self, cause: str, fix: str, proof: list[str]) -> None:
        self.case["route"] = "person"
        self.case["verdict"] = {"cause": cause, "fix": fix, "proof": proof}
        await self.approve()

    async def look_again(self) -> None:
        self.case |= {
            "state": "investigating", "results": {}, "suspects": [], "missing": [],
            "sceptic": None, "search": None, "verdict": None, "saved_tried": [], "clues": [],
        }
        await self.store.save_case(self.case)
        self._start(self.investigate())

    async def fix_and_verify(self) -> None:
        case, verdict = self.case, self.case["verdict"]
        await self.note("approved", f"A person approved: {FIXES[verdict['fix']]['label']}.")
        await self.operator.apply(verdict["fix"])
        await self.state("verifying")
        if await self.tools.probe.confirm_recovery():
            await self.note("recovered", "A new test call connected. The lines are back.")
            await self.save_answer()
            await self.state("resolved")
            self.case = None
            return
        case["failed_fixes"].append(verdict["fix"])
        case["verdict"] = None
        await self.note("problem", "The fix ran, but calls are still not connecting. The case is open again.")
        if saved_id := verdict.get("saved_check"):
            await self.store.retire(saved_id)
            await self.note("problem", f"Saved check {saved_id} is retired because its fix did not work.")
        case |= {"state": "investigating", "results": {}, "suspects": [], "clues": [], "sceptic": None, "search": None}
        await self.investigate()

    def _solver(self) -> str:
        if self.case["route"] == "person":
            return "an engineer"
        if any(call.get("mock") for call in self.case["ai_calls"]):
            return "a mock answer, approved by an engineer"
        return "Nebius, approved by an engineer"

    # -- step 6: solve once --------------------------------------------------
    async def save_answer(self) -> None:
        verdict, route = self.case["verdict"], self.case["route"]
        if route == "saved":
            await self.store.count_use(verdict["saved_check"])
            return
        broken = facts_of(self.case["results"])
        again = {p.split(".")[0] for p in verdict["proof"]}
        after = {n: await run_check(n, self.tools) for n in sorted(again)}
        signature = signature_from(verdict["proof"], broken, facts_of(after))
        if not signature:
            await self.note("not_saved", "Not saved. None of the proof changed after the fix.")
            return
        saved_id = await self.store.save_check(
            SYMPTOM, verdict["cause"], verdict["fix"], signature, self.case["id"],
            self._solver(),
        )
        self.case["saved_as"] = saved_id
        await self.note("saved", f"Saved as check {saved_id}. Next time this needs no AI.")

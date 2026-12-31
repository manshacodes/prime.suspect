/* Stands in for the real services in the sample version. It is never part of the real app.
   Each case was recorded from a test run with mock AI answers; only the waiting is acted. */
import type { Call, Case, Clue, CheckResult, Detective, Judge, Live, SavedCheck, Show, TestCall } from "../api";
import recorded from "./recorded.json";

type Fault = keyof typeof recorded.solved;
type Fake = keyof typeof recorded.fakes;
const FAULTS = Object.keys(recorded.solved) as Fault[];
const copy = <T,>(x: unknown) => structuredClone(x) as T;
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

let cases: Case[] = [];
let saved: SavedCheck[] = [];
let broken: { fault: Fault; fake?: Fake } | null = null;
let clues_hidden = false;
let judge: Judge = { broken: false, clues_hidden, seal: null, revealed: null };
let secret: NonNullable<Judge["revealed"]> | null = null;
let round = 0; // a reset leaves older work without effect

/** The case the detective would open for this fault, given what it has solved before. */
function investigate(fault: Fault, fake?: Fake): Case {
  const c = copy<Case>(clues_hidden ? recorded.hidden : recorded.solved[fault]);
  const seen = Object.values(c.results).reduce<Record<string, boolean>>((all, r) => {
    for (const [f, v] of Object.entries(r.facts)) all[`${r.check}.${f}`] = v;
    return all;
  }, {});
  c.id = (cases[0]?.id ?? 0) + 1;
  c.opened_at = new Date().toISOString();
  if (clues_hidden) return c;

  if (fake) {
    const f = copy<{ line: object[]; clue: Clue[]; results: Record<string, CheckResult> }>(recorded.fakes[fake]);
    c.results = { ...f.results, ...c.results };
    const logs = c.results.app_logs.readings;
    logs.lines = [...f.line, ...(logs.lines as object[])];
    c.clues = [...f.clue, ...(c.clues ?? [])];
  }
  c.saved_tried = saved.map((s) => {
    const compared = Object.entries(s.signature).map(([fact, expected]) => ({
      fact, expected, seen: seen[fact] ?? null, meaning: (recorded.facts as Record<string, string>)[fact],
    }));
    return { id: s.id, cause: s.cause, compared, matched: compared.every((x) => x.seen === x.expected) };
  });
  const known = c.saved_tried.find((t) => t.matched);
  if (known) {
    const s = saved.find((x) => x.id === known.id)!;
    const checks = Object.keys(s.signature).map((f) => f.split(".")[0]);
    s.uses++;
    c.route = "saved";
    c.saved_tried = [known];
    c.results = Object.fromEntries(Object.entries(c.results).filter(([k]) => checks.includes(k)));
    Object.assign(c, { suspects: [], clues: [], sceptic: null, search: null, ai_calls: [], diagnosis_seconds: 0.1 });
    c.verdict = { cause: s.cause, fix: s.fix, proof: Object.keys(s.signature), saved_check: s.id };
    c.timeline = [c.timeline[0], { at: c.opened_at, kind: "saved_match", text: `Saved check ${s.id} fits every fact. No AI was needed.` }];
  }
  return c;
}

async function fix(c: Case, mine: number) {
  c.state = "fixing"; await sleep(1100);
  if (mine !== round) return;
  c.state = "verifying"; await sleep(1500);
  if (mine !== round) return;
  c.state = "resolved";
  broken = null; judge.broken = false;
  if (c.route !== "saved" && c.verdict) {
    const id = saved.length + 1;
    const all = Object.values(c.results).flatMap((r) => Object.entries(r.facts).map(([f, v]) => [`${r.check}.${f}`, v] as const));
    saved.push({ id, cause: c.verdict.cause, fix: c.verdict.fix, signature: Object.fromEntries(all.filter(([f]) => c.verdict!.proof.includes(f))), from_case: c.id, solved_by: "a mock answer, approved by you", uses: 0 });
    c.saved_as = id;
  }
}

function reopen(mine: number) {
  if (broken && mine === round) cases.unshift(investigate(broken.fault, broken.fake));
}

async function act(path: string, body: Record<string, unknown>): Promise<string | void> {
  if (path === "/api/judge/break") {
    const fault = body.fault === "surprise" ? FAULTS[Math.floor(Math.random() * FAULTS.length)] : body.fault as Fault;
    const fake = body.fake_clue === "none" ? undefined : body.fake_clue as Fake;
    if (fault === "db_connections" && fake === "database") return "That would be true this time. Pick another fake clue.";
    if (body.hide_clues) clues_hidden = true;
    const text = JSON.stringify({ code: crypto.randomUUID().replaceAll("-", ""), fake_clue: fake ?? null, fault });
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    secret = { fault, label: recorded.labels[fault], fake_clue: fake ? recorded.fakes[fake].text : null, text };
    judge = { broken: true, clues_hidden, seal: [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join(""), revealed: null };
    broken = { fault, fake };
    const mine = ++round;
    setTimeout(() => reopen(mine), 1800);
  } else if (path === "/api/judge/reveal") judge.revealed = secret;
  else if (path === "/api/judge/clues") { clues_hidden = !!body.hidden; judge.clues_hidden = clues_hidden; }
  else if (path === "/api/judge/reset") {
    round++; broken = null; clues_hidden = false; secret = null;
    judge = { broken: false, clues_hidden, seal: null, revealed: null };
    cases.filter((c) => c.state !== "resolved").forEach((c) => { c.state = "closed"; });
  } else if (path === "/api/detective/forget") saved = [];
  else {
    const [, id, step] = path.match(/cases\/(\d+)\/(.+)/) ?? [];
    const c = cases.find((x) => x.id === Number(id));
    if (!c) return;
    if (step === "look-again") { c.state = "closed"; reopen(round); return; }
    if (step === "decide") { c.route = "person"; c.verdict = { cause: String(body.cause), fix: String(body.fix), proof: body.proof as string[] }; }
    fix(c, round);
  }
}

/** The first thing to see: everything works, and two solved cases are on the wall. */
async function begin() {
  const long = new Date(Date.now() - 5 * 60_000).toISOString();
  broken = { fault: "db_connections" };
  cases = [investigate("db_connections")];
  Object.assign(cases[0], { state: "resolved", opened_at: long, saved_as: 1 });
  const v = cases[0].verdict!;
  saved = [{ id: 1, cause: v.cause, fix: v.fix, signature: { [v.proof[0]]: true }, from_case: 1, solved_by: "a mock answer, approved by you", uses: 0 }];
  const second = investigate("stuck_call", "database");
  cases.unshift({ ...second, opened_at: long, state: "resolved", saved_as: 2 });
  saved.push({ id: 2, cause: second.verdict!.cause, fix: second.verdict!.fix, signature: { [second.verdict!.proof[0]]: false }, from_case: 2, solved_by: "a mock answer, approved by you", uses: 0 });
  broken = null;
}

const detective = (): Detective => ({
  show_is_healthy: !broken, live: live(), connected: { nebius: false, tavily: false, mock: true }, max_ai_calls: 5,
  cases, saved_checks: saved, fixes: recorded.fixes, facts: recorded.facts,
});

/* The party page: a few calls that are already up, and the ones made here. */
const PEOPLE = "Asha Dev Meera Kabir Isha Rohan Zoya Arjun Nina Farah".split(" "), HOME = "Mum Papa Nani Didi Dadi Bhaiya".split(" ");
const PAIRS = ["delhi london", "mumbai dubai", "bengaluru san-francisco", "kolkata singapore", "tokyo new-york", "paris delhi", "sydney mumbai", "toronto chandigarh", "chennai melbourne", "nairobi mumbai", "seoul paris", "hyderabad chicago"];
const start = Date.now(), midnight_at = new Date(start + 600_000).toISOString();
let calls: Call[] = PAIRS.map((p, i) => ({ id: `c${i}`, name: PEOPLE[i % 10], to: HOME[i % 6], from_city: p.split(" ")[0], to_city: p.split(" ")[1], saved_at: new Date(start - i * 9000).toISOString() }));
let waiting: Call[] = []; // calls that arrived while the line was down
let brokeAt = 0;
const show = (): Show => {
  if (broken) brokeAt ||= Date.now(); else brokeAt = 0;
  if (!broken) { const through = waiting.filter((c) => Date.now() - Date.parse(c.saved_at) > 1500); waiting = waiting.filter((c) => !through.includes(c)); calls = [...through, ...calls].slice(0, 40); }
  return { midnight_at, server_time: new Date().toISOString(), banner: "", calls };
};
const TEST = "delhi mumbai london new-york tokyo sydney paris dubai singapore toronto".split(" ");
const testCalls = (): TestCall[] => {
  const now = Math.floor(Date.now() / 2000);
  return Array.from({ length: 14 }, (_, i) => {
    const n = now - i, at = n * 2000, down = !!broken && brokeAt > 0 && at > brokeAt - 1000;
    return { from_city: TEST[(n * 7) % 10], to_city: TEST[(n * 7 + 1 + (n % 8)) % 10], seconds_ago: i * 2, state: down ? (broken?.fault === "redis_full" ? "refused" : "calling") : i ? "connected" : "calling" };
  });
};
const live = (): Live => {
  const f = broken?.fault;
  return {
    web: { status: f === "redis_full" ? 503 : 202, seconds_ago: 1 }, redis: { used_mb: f === "redis_full" ? 24.1 : 5.3, limit_mb: 24 },
    queue: { waiting: f && f !== "redis_full" ? Math.floor((Date.now() - (brokeAt || Date.now())) / 2000) + waiting.length : 0 },
    worker: { seconds_ago: 2 }, database: { used: f === "db_connections" ? 20 : 7, limit: 20 }, test_calls: testCalls(),
  };
};
function dial(body: Record<string, unknown>) {
  if (broken?.fault === "redis_full") return null;
  const c = { ...body, id: crypto.randomUUID(), saved_at: new Date().toISOString() } as Call;
  waiting.push(c);
  return { id: c.id };
}

await begin();
const real = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const path = String(input);
  if (!path.startsWith("/api/")) return real(input, init);
  if (init?.method === "POST") {
    if (path === "/api/show/calls") { const got = dial(JSON.parse(String(init.body))); return Response.json(got ?? { detail: "The line is down." }, { status: got ? 202 : 503 }); }
    const refused = await act(path, init.body ? JSON.parse(String(init.body)) : {});
    return Response.json(refused ? { detail: refused } : {}, { status: refused ? 409 : 200 });
  }
  return Response.json(path === "/api/judge" ? judge : path === "/api/show" ? show() : detective());
};

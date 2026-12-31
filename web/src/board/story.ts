/* Turns the real case into clippings on the wall and the order they go up in.
   Nothing here is invented: every clipping, arrow and stamp comes from the case the backend sent. */
import type { Case, CheckResult, Detective, Suspect } from "../api";

export const WORLD = { w: 3000, h: 1600 };

type Look =
  | { kind: "incident" }
  | { kind: "file"; tried: Case["saved_tried"][number] }
  | { kind: "photo"; name: string; suspect?: Suspect }
  | { kind: "logs"; result: CheckResult }
  | { kind: "memo"; result: CheckResult }
  | { kind: "fact"; result: CheckResult }
  | { kind: "news" }
  | { kind: "sticky"; text: string }
  | { kind: "order" }
  | { kind: "nebius" };

/** x is the middle of the clipping and y its top edge. */
export type Paper = { id: string; x: number; y: number; w: number; h: number; tilt: number } & Look;
/** A marker arrow. "after" and "cut" name the beat that draws it and the one that rubs it out. */
export type Thread = { id: string; from: string; to: string; dull?: boolean; after: string; cut?: string };
export type Beat = { id: string; focus: string[]; text: string; ms: number };
export type Story = { papers: Paper[]; threads: Thread[]; beats: Beat[] };

// Every check has its own place, so a paper never jumps when more arrive.
const PLACES: Record<string, [number, number]> = {
  send_path: [285, 1105], redis_memory: [640, 1138], call_queue: [985, 1108], front_of_queue: [1330, 1140],
  queue_routing: [1690, 1112], worker_alive: [2040, 1142], database: [2385, 1106], show_clock: [2730, 1136],
};
const checkOf = (fact: string) => fact.split(".")[0];

export function tell(c: Case, all: Detective): Story {
  const papers: Paper[] = [];
  const threads: Thread[] = [];
  const beats: Beat[] = [];
  const beat = (id: string, focus: string[], text: string, ms = 850) => beats.push({ id, focus, text, ms });
  const tilt = (n: number) => [-3.6, 2.1, -1.2, 4.2, -2.4, 1.1, 3.1][n % 7];

  papers.push({ id: "incident", kind: "incident", x: 1400, y: 40, w: 760, h: 440, tilt: -1.4 });
  beat("incident", ["incident"], `${c.symptom}.`, 1500);

  const order = [...new Set(c.timeline.flatMap((t) => (t.kind === "check" && t.check ? [t.check] : [])))].filter((n) => c.results[n]);
  const pinned = new Set<string>();
  const pinCheck = (name: string, wide = false) => {
    const result = c.results[name];
    if (!result || pinned.has(name)) return;
    pinned.add(name);
    if (name === "app_logs") papers.push({ id: name, kind: "logs", result, x: 335, y: 545, w: 540, h: 500, tilt: 1.8 });
    else if (name === "recent_releases") papers.push({ id: name, kind: "memo", result, x: 2690, y: 560, w: 460, h: 440, tilt: -2.2 });
    else {
      const [x, y] = PLACES[name] ?? [1335, 1130];
      papers.push({ id: name, kind: "fact", result, x, y, w: 385, h: 420, tilt: tilt(name.length) });
    }
    beat(name, wide ? [] : [name], `${result.about}${result.ok ? "." : ". That clue is missing."}`, 750);
  };

  // 1. Old answers are tried first, with no AI.
  c.saved_tried.forEach((tried, i) => {
    const id = `file${tried.id}`;
    papers.push({ id, kind: "file", tried, x: 335 + i * 60, y: 60 + i * 66, w: 620, h: 420, tilt: -2.6 + i * 3.4 });
    threads.push({ id: `t-${id}`, from: "incident", to: id, after: id, cut: tried.matched ? undefined : `${id}:stamp` });
    beat(id, [id, "incident"], `Looks like an old case. Trying saved check ${tried.id}, with no AI.`, 1100);
    [...new Set(tried.compared.map((f) => checkOf(f.fact)))].forEach((n) => pinCheck(n));
    beat(`${id}:stamp`, [id], tried.matched ? "Every fact matches. No AI needed." : tried.compared.some((f) => f.seen === null)
      ? "A fact could not be checked, so the old fix is refused." : "Same symptom, different cause. The old fix is refused.", 1500);
  });

  // 2. First look, then the web.
  const settling = new Set(c.suspects.flatMap((s) => s.settled_by.map(checkOf)));
  order.filter((n) => !settling.has(n)).forEach((n) => pinCheck(n, true));
  if (c.search) {
    papers.push({ id: "news", kind: "news", x: 2660, y: 55, w: 560, h: 440, tilt: 2.4 });
    beat("news", ["news"], c.search.problem ?? `Tavily searched the web for this error and found ${c.search.results.length} ${c.search.results.length === 1 ? "page" : "pages"}.`, 2300);
  }

  // The AI is asked once the first look is over. Its clipping goes up while the answer is still on its way.
  // While there is no key, every sentence says that a mock stands in for Nebius.
  const mock = (role: string) => (c.ai_calls.length ? c.ai_calls.some((a) => a.role === role && a.mock) : all.connected.mock);
  const asked = c.ai_calls.some((a) => a.role === "detective");
  const asking = c.route === "ai" && c.state === "investigating" && ["recent_releases", "app_logs", "send_path"].every((n) => c.results[n]);
  if (asked || asking) {
    papers.push({ id: "nebius", kind: "nebius", x: 838, y: 78, w: 400, h: 430, tilt: 2.2 });
    beat("nebius", ["nebius"], mock("detective") ? "Nebius names the suspects here. A mock answer stands in for now." : "Nebius is asked who could have done it.", 2500);
  }

  // 3. Suspects go up, and real facts clear them.
  // Up to three get big photos. Four or five are smaller, so they still fit between the log and the release.
  const many = c.suspects.length > 3;
  const gap = many ? 1800 / c.suspects.length : 530;
  c.suspects.forEach((s, i) => {
    const id = `s:${s.name}`;
    papers.push({ id, kind: "photo", name: s.name, suspect: s, x: 1500 + (i - (c.suspects.length - 1) / 2) * gap, y: 505 + (i % 2) * 28, w: many ? 395 : 460, h: many ? 540 : 585, tilt: tilt(i + 1) });
    threads.push({ id: `t-${id}`, from: "incident", to: id, after: id, cut: s.status === "cleared" ? `${id}:settled` : undefined });
    beat(id, c.suspects.map((x) => `s:${x.name}`), `Suspect ${i + 1}: ${s.name}.`, 600);
  });
  const settle = (s: Suspect) => {
    const id = `s:${s.name}`;
    s.settled_by.forEach((f) => {
      const name = checkOf(f);
      pinCheck(name);
      if (pinned.has(name)) threads.push({ id: `t-${id}-${f}`, from: id, to: name, dull: s.status !== "prime", after: `${id}:settled` });
    });
    beat(`${id}:settled`, [id, ...s.settled_by.map(checkOf)], s.status === "prime" ? `The evidence points at ${s.name}.` : `${s.name} is cleared.`, 1150);
  };
  c.suspects.filter((s) => s.status === "cleared").forEach(settle);

  // 4. Log lines are only claims. A real check can prove one false.
  (c.clues ?? []).forEach((clue, i) => {
    if (clue.stamp !== "does not match" || !pinned.has("app_logs")) return;
    const name = checkOf(clue.tested_by);
    pinCheck(name);
    if (pinned.has(name)) threads.push({ id: `t-clue${i}`, from: "app_logs", to: name, after: `clue${i}`, cut: `clue${i}:false` });
    beat(`clue${i}`, ["app_logs", name], "A log line blames someone. Checking it against the facts.", 1000);
    beat(`clue${i}:false`, ["app_logs"], "That log line is false.", 1400);
  });

  c.suspects.filter((s) => s.status === "prime").forEach(settle);
  order.forEach((n) => pinCheck(n, true));

  // 5. The verdict.
  const prime = c.suspects.find((s) => s.status === "prime");
  if (c.sceptic && prime) {
    papers.push({ id: "sticky", kind: "sticky", text: c.sceptic.strongest_objection, x: 2200, y: 70, w: 380, h: 420, tilt: -3.2 });
    beat("sticky", [`s:${prime.name}`, "sticky"], mock("sceptic") ? "Nebius tries to prove the answer wrong here. A mock stands in for now." : c.sceptic.holds ? "Nebius is asked again, to prove the answer wrong. It could not." : "Nebius is asked again, to prove the answer wrong. It objects.", 2500);
  }
  const answer = prime ? `s:${prime.name}` : "answer";
  if (c.verdict && !prime) {
    papers.push({ id: "answer", kind: "photo", name: c.verdict.cause, x: 1500, y: 500, w: 470, h: 590, tilt: 1.4 });
    c.saved_tried.filter((t) => t.matched).forEach((t) => threads.push({ id: "t-answer", from: `file${t.id}`, to: "answer", after: "verdict" }));
    c.verdict.proof.map(checkOf).forEach((n) => { pinCheck(n); if (pinned.has(n)) threads.push({ id: `t-proof-${n}`, from: "answer", to: n, after: "verdict" }); });
  }
  if (c.verdict) beat("verdict", [answer], `${c.verdict.cause}.`, 3400);
  if (c.verdict) beat("whole", [], `${c.verdict.cause}.`, 600);
  if (c.state === "not_sure" || c.state === "needs_person") beat("unsure", [], all.connected.nebius || all.connected.mock ? "Not enough proof to name anyone." : "A person has to decide.", 900);
  if (c.state === "resolved") beat("solved", [], "A new call got through. Case solved.", 900);
  return { papers, threads, beats };
}

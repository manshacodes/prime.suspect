/* Turns the real case into things on the cork board and the order they go up in.
   Nothing here is invented: every paper, string and stamp comes from the case the backend sent. */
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
  | { kind: "sticky"; text: string };

/** x and y are where the pin goes in. The paper hangs from there. */
export type Paper = { id: string; x: number; y: number; w: number; h: number; tilt: number } & Look;
/** "after" and "cut" name the beat that ties the string and the one that cuts it. */
export type Thread = { id: string; from: string; to: string; low?: boolean; dull?: boolean; after: string; cut?: string };
export type Beat = { id: string; focus: string[]; text: string; ms: number };
export type Story = { papers: Paper[]; threads: Thread[]; beats: Beat[] };

// Every check has its own place, so a paper never jumps when more arrive.
const PLACES: Record<string, [number, number]> = {
  send_path: [262, 1128], redis_memory: [622, 1086], wish_queue: [980, 1142], front_of_queue: [1335, 1108],
  queue_routing: [1690, 1140], worker_alive: [2045, 1100], database: [2395, 1084], show_clock: [2742, 1130],
};
const checkOf = (fact: string) => fact.split(".")[0];

export function tell(c: Case, all: Detective): Story {
  const papers: Paper[] = [];
  const threads: Thread[] = [];
  const beats: Beat[] = [];
  const beat = (id: string, focus: string[], text: string, ms = 850) => beats.push({ id, focus, text, ms });
  const tilt = (n: number) => [-3.6, 2.1, -1.2, 4.2, -2.4, 1.1, 3.1][n % 7];

  papers.push({ id: "incident", kind: "incident", x: 1500, y: 85, w: 640, h: 300, tilt: -0.8 });
  beat("incident", ["incident"], `${c.symptom}.`, 1500);

  const order = [...new Set(c.timeline.flatMap((t) => (t.kind === "check" && t.check ? [t.check] : [])))].filter((n) => c.results[n]);
  const pinned = new Set<string>();
  const pinCheck = (name: string, wide = false) => {
    const result = c.results[name];
    if (!result || pinned.has(name)) return;
    pinned.add(name);
    if (name === "app_logs") papers.push({ id: name, kind: "logs", result, x: 330, y: 560, w: 520, h: 460, tilt: 1.3 });
    else if (name === "recent_releases") papers.push({ id: name, kind: "memo", result, x: 2690, y: 575, w: 460, h: 430, tilt: -1.7 });
    else {
      const [x, y] = PLACES[name] ?? [1335, 1130];
      papers.push({ id: name, kind: "fact", result, x, y, w: 345, h: 408, tilt: tilt(name.length) });
    }
    beat(name, wide ? [] : [name], `${result.about}${result.ok ? "." : ". That clue is missing."}`, 750);
  };

  // 1. Old answers are tried first, with no AI.
  c.saved_tried.forEach((tried, i) => {
    const id = `file${tried.id}`;
    papers.push({ id, kind: "file", tried, x: 470 + i * 90, y: 90 + i * 70, w: 580, h: 395, tilt: -2 + i * 3 });
    threads.push({ id: `t-${id}`, from: id, to: "incident", low: true, after: id, cut: tried.matched ? undefined : `${id}:stamp` });
    beat(id, [id, "incident"], `Looks like an old case. Trying saved check ${tried.id}, with no AI.`, 1100);
    [...new Set(tried.compared.map((f) => checkOf(f.fact)))].forEach((n) => pinCheck(n));
    beat(`${id}:stamp`, [id], tried.matched ? "Every fact matches. No AI needed." : tried.compared.some((f) => f.seen === null)
      ? "A fact could not be checked, so the old fix is refused." : "Same symptom, different cause. The old fix is refused.", 1500);
  });

  // 2. First look, then the web.
  const settling = new Set(c.suspects.flatMap((s) => s.settled_by.map(checkOf)));
  order.filter((n) => !settling.has(n)).forEach((n) => pinCheck(n, true));
  if (c.search) {
    papers.push({ id: "news", kind: "news", x: 2500, y: 85, w: 620, h: 390, tilt: 2.1 });
    beat("news", ["news"], c.search.problem ?? "Tavily searched the web for the public error.", 1100);
  }

  // 3. Suspects go up, and real facts clear them.
  // Up to three get big photos. Four or five are smaller, so they still fit between the log and the release.
  const many = c.suspects.length > 3;
  const gap = many ? 1840 / c.suspects.length : 530;
  c.suspects.forEach((s, i) => {
    const id = `s:${s.name}`;
    papers.push({ id, kind: "photo", name: s.name, suspect: s, x: 1500 + (i - (c.suspects.length - 1) / 2) * gap, y: 462 + (i % 2) * 26, w: many ? 330 : 385, h: many ? 459 : 535, tilt: tilt(i + 1) });
    threads.push({ id: `t-${id}`, from: "incident", to: id, low: true, after: id, cut: s.status === "cleared" ? `${id}:settled` : undefined });
    beat(id, c.suspects.map((x) => `s:${x.name}`), `Suspect ${i + 1}: ${s.name}.`, 600);
  });
  const settle = (s: Suspect) => {
    const id = `s:${s.name}`;
    s.settled_by.forEach((f) => {
      const name = checkOf(f);
      pinCheck(name);
      if (pinned.has(name)) threads.push({ id: `t-${id}-${f}`, from: id, to: name, low: true, dull: s.status !== "prime", after: `${id}:settled` });
    });
    beat(`${id}:settled`, [id, ...s.settled_by.map(checkOf)], s.status === "prime" ? `The evidence points at ${s.name}.` : `${s.name} is cleared.`, 1150);
  };
  c.suspects.filter((s) => s.status === "cleared").forEach(settle);

  // 4. Log lines are only claims. A real check can prove one false.
  (c.clues ?? []).forEach((clue, i) => {
    if (clue.stamp !== "does not match" || !pinned.has("app_logs")) return;
    const name = checkOf(clue.tested_by);
    pinCheck(name);
    if (pinned.has(name)) threads.push({ id: `t-clue${i}`, from: "app_logs", to: name, low: true, after: `clue${i}`, cut: `clue${i}:false` });
    beat(`clue${i}`, ["app_logs", name], "A log line blames someone. Checking it against the facts.", 1000);
    beat(`clue${i}:false`, ["app_logs"], "That log line is false.", 1400);
  });

  c.suspects.filter((s) => s.status === "prime").forEach(settle);
  order.forEach((n) => pinCheck(n, true));

  // 5. The verdict.
  const prime = c.suspects.find((s) => s.status === "prime");
  if (c.sceptic && prime) {
    papers.push({ id: "sticky", kind: "sticky", text: c.sceptic.strongest_objection, x: 2010, y: 120, w: 290, h: 290, tilt: 4 });
    beat("sticky", [`s:${prime.name}`, "sticky"], c.sceptic.holds ? "The sceptic tried to break the theory and could not." : "The sceptic objects.", 1200);
  }
  const answer = prime ? `s:${prime.name}` : "answer";
  if (c.verdict && !prime) {
    papers.push({ id: "answer", kind: "photo", name: c.verdict.cause, x: 1500, y: 475, w: 420, h: 560, tilt: 1.4 });
    c.saved_tried.filter((t) => t.matched).forEach((t) => threads.push({ id: "t-answer", from: `file${t.id}`, to: "answer", after: "verdict" }));
    c.verdict.proof.map(checkOf).forEach((n) => { pinCheck(n); if (pinned.has(n)) threads.push({ id: `t-proof-${n}`, from: "answer", to: n, low: true, after: "verdict" }); });
  }
  if (c.verdict) beat("verdict", [answer], `${c.verdict.cause}.`, 3400);
  if (c.verdict) beat("whole", [], `${c.verdict.cause}.`, 600);
  if (c.state === "not_sure" || c.state === "needs_person") beat("unsure", [], all.connected.nebius || all.connected.mock ? "Not enough proof to name anyone." : "A person has to decide.", 900);
  if (c.state === "resolved") beat("solved", [], "A new wish got through. Case solved.", 900);
  return { papers, threads, beats };
}

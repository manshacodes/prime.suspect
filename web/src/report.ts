/* Turns a finished case into a one-page report. Fixed rules, no AI: every line comes from the case's own records. */
import type { Case, Detective } from "./api";
import { factNow, plain, yes } from "./facts";
import { BLIND, type SiteCase } from "./website";

export type Report = {
  title: string;
  lede: string;
  facts: [string, string][];
  sections: { title: string; items: string[] }[];
  blanks: string[]; // what only the team knows, left empty for them
  footer: string;
};

const when = (iso: string) => new Date(iso).toLocaleString([], { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZoneName: "short" });
const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour12: false });
function lasted(from: string, to: string) {
  const s = Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 1000));
  return s === 1 ? "1 second" : s < 60 ? `${s} seconds` : `${Math.floor(s / 60)} min ${s % 60} s`;
}
const filled = (sections: Report["sections"]) => sections.filter((s) => s.items.length);

/** A case on the connected website, where Prime Suspect could look inside and fix. */
export function reportOfCase(c: Case, all: Detective): Report {
  const at = (kind: string) => c.timeline.find((t) => t.kind === kind)?.at;
  const recovered = at("recovered"), solved = c.state === "resolved" && c.verdict;
  const mock = c.ai_calls.some((a) => a.mock);
  const fix = c.verdict && all.fixes[c.verdict.fix];
  const how = c.route === "saved" ? "A saved check from an earlier case. No AI was used."
    : c.route === "person" ? "A person, using the checks below."
    : `${mock ? "Mock AI answers (not real AI)" : "AI"}, asked ${c.ai_calls.length} ${c.ai_calls.length === 1 ? "time" : "times"}. Real checks tested every claim.`;
  return {
    title: c.verdict?.cause ?? `${c.symptom}, cause not proved`,
    lede: solved ? `${c.symptom}. The cause was found and fixed.` : c.verdict ? `${c.symptom}. The cause was found. The fix is not confirmed yet.` : `${c.symptom}. The evidence did not prove one cause.`,
    facts: [
      ["Noticed", when(c.opened_at)],
      ...(recovered ? [["Working again", `${when(recovered)}, after ${lasted(c.opened_at, recovered)}`] as [string, string]] : []),
      ["Worked out by", how],
    ],
    sections: filled([
      { title: "Proof", items: (c.verdict?.proof ?? []).map((f) => `${plain(all, f)}: ${yes(factNow(c, f))}`) },
      { title: "Fix", items: fix ? [`${fix.label}. ${fix.does}`, ...(at("approved") ? [`Approved by a person at ${clock(at("approved")!)}.`] : [])] : [] },
      { title: "Ruled out", items: c.suspects.filter((s) => s.status === "cleared").map((s) => `${s.name}${s.evidence_against[0] ? `: ${s.evidence_against[0]}` : ""}`) },
      { title: "Log lines that were false", items: (c.clues ?? []).filter((x) => x.stamp === "does not match").map((x) => x.quote) },
      { title: "Not known", items: c.missing },
    ]),
    blanks: ["Who was affected", "How we stop it happening again"],
    footer: `Prime Suspect, case ${c.id}. Written from the case's own records by fixed rules, not by AI.`,
  };
}

/** A public website, seen from outside. */
export function reportOfSite(c: SiteCase): Report {
  const v = c.verdict!;
  const links = (found: SiteCase["docs"]) => (found?.results ?? []).map((r) => `${r.title}: ${r.url}`);
  return {
    title: c.state === "healthy" || c.state === "warning" ? `${c.host}: ${v.headline.toLowerCase()}` : v.headline,
    lede: `${c.practice ? "Our own practice site, broken on purpose" : c.host}. ${v.meaning}`,
    facts: [
      ["Address", c.url],
      ["Checked", `${when(c.opened_at)}, in ${lasted(c.opened_at, c.closed_at ?? c.opened_at)}`],
      ["How sure", v.certainty === "proved" ? "Proved by the readings below" : v.certainty === "likely" ? "Likely, seen from one place" : c.state === "healthy" ? "Every outside check passed" : "Not sure yet"],
      ...(c.watched ? [["First seen", when(c.watched.first_seen)] as [string, string]] : []),
      ...(c.watched?.recovered_at ? [["Back up", `${when(c.watched.recovered_at)}, after about ${lasted(c.watched.first_seen, c.watched.recovered_at)}`] as [string, string]] : []),
      ...(v.who ? [["Who can fix it", v.who] as [string, string]] : []),
    ],
    sections: filled([
      { title: "Proof", items: v.suspects.filter((s) => s.status === "guilty").map((s) => `${s.name}: ${s.proof}`) },
      { title: "What to do", items: v.steps },
      { title: "Ruled out", items: v.suspects.filter((s) => s.status === "cleared").map((s) => `${s.name}: ${s.proof}`) },
      { title: "Not known", items: [...v.suspects.filter((s) => s.status === "unknown").map((s) => `${s.name}: ${s.proof}`), ...v.missing, BLIND] },
      { title: "How to fix it, found by Tavily", items: links(c.docs) },
      { title: "Live reports, found by Tavily and not checked by us", items: links(c.known_trouble) },
    ]),
    blanks: [],
    footer: `Prime Suspect. Written from real checks by fixed rules, not by AI.`,
  };
}

/** The same report as plain text, for a chat message or an email. */
export function asText(r: Report): string {
  return [
    r.title.toUpperCase(), r.lede, "", ...r.facts.map(([k, v]) => `${k}: ${v}`),
    ...r.sections.flatMap((s) => ["", `${s.title}:`, ...s.items.map((i) => `- ${i}`)]),
    ...(r.blanks.length ? ["", ...r.blanks.map((b) => `${b}: ____`)] : []), "", r.footer,
  ].join("\n");
}

/* The case wall with only what a newcomer needs: what happened, who is suspected, and what proves it.
   Everything else stays in the full case file. Nothing is changed or added, only left out and moved. */
import type { Case } from "../api";
import type { Paper, Story } from "../board/story";

const checkOf = (fact: string) => fact.split(".")[0];

export function plain(story: Story, c: Case): Story {
  const prime = c.suspects.find((s) => s.status === "prime");
  const proof = (c.verdict?.proof ?? prime?.settled_by ?? []).map(checkOf);
  const lied = (c.clues ?? []).some((x) => x.stamp === "does not match");
  const suspects = c.suspects.length;

  const place = (p: Paper): Paper | null => {
    switch (p.kind) {
      case "incident": return { ...p, x: 1500, y: 40 };
      case "file": return p;
      case "news": return !c.search?.results.length ? null : { ...p, x: 2680, y: 50 };
      case "logs": return lied ? { ...p, x: 2140, y: 30, w: 470, h: 460 } : null;
      case "photo": {
        if (!p.suspect) return { ...p, y: 500 };
        const at = c.suspects.indexOf(p.suspect);
        return { ...p, x: 1500 + (at - (suspects - 1) / 2) * Math.min(640, 2700 / suspects), y: 500 + (at % 2) * 24, w: 470, h: 620 };
      }
      case "fact": {
        const at = proof.indexOf(p.id);
        if (at < 0) return null;
        const guilty = c.suspects.findIndex((s) => s === prime);
        // A saved check has only one photo, in the middle, so its proof fits beside it.
        if (!c.suspects.length) return { ...p, x: 2060 + at * 420, y: 620 };
        const x = guilty < 0 ? 1500 : 1500 + (guilty - (suspects - 1) / 2) * Math.min(640, 2700 / suspects);
        return { ...p, x: x + (at - (proof.length - 1) / 2) * 420, y: 1150 };
      }
      default: return null;
    }
  };
  const papers = story.papers.flatMap((p) => place(p) ?? []);
  const kept = new Set(papers.map((p) => p.id));
  const named = new Set([...kept, "verdict", "whole", "unsure", "solved"]);
  const beats = story.beats
    .filter((b) => named.has(b.id.replace(/:(settled|stamp)$/, "")) || (lied && b.id.startsWith("clue")))
    .map((b) => ({ ...b, focus: b.focus.filter((id) => kept.has(id)) }));
  return { papers, beats, threads: story.threads.filter((t) => kept.has(t.from) && kept.has(t.to)) };
}

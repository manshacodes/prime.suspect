/* The same wall as the case file, walked past slowly: the camera goes to every clipping as it goes up,
   and the fix gets its own three steps. Nothing is added to the case, only the pace is different. */
import type { Case, Detective } from "../api";
import type { Beat, Story } from "../board/story";

const FIXING = ["fixing", "verifying", "resolved"];

export function walk(story: Story, c: Case, all: Detective): Story {
  const own = new Set(story.papers.map((p) => p.id));
  const papers = [...story.papers], threads = [...story.threads];
  const beats: Beat[] = story.beats.filter((b) => b.id !== "solved").map((b) => ({
    ...b,
    focus: b.focus.length || !own.has(b.id) ? b.focus : [b.id],
    text: /:settled$/.test(b.id) && b.text.endsWith(" is cleared.") ? `Ruled out: ${b.text.replace(" is cleared.", ".")}` : c.results[b.id] ? `Checking: ${b.text.charAt(0).toLowerCase()}${b.text.slice(1)}` : b.text,
    ms: b.id === "incident" ? 1500 : b.id === "verdict" ? 2400 : /^s:.*:settled$/.test(b.id) ? 1200 : /^s:/.test(b.id) ? 480 : c.results[b.id] ? 1350 : b.ms,
  }));

  if (c.verdict && FIXING.includes(c.state)) {
    const culprit = papers.find((p) => p.kind === "photo" && (!p.suspect || p.suspect.status === "prime"));
    papers.push({ id: "order", kind: "order", x: c.suspects.length ? 2715 : 2130, y: 565, w: 580, h: 500, tilt: 2.2 });
    if (culprit) threads.push({ id: "t-order", from: culprit.id, to: "order", after: "order" });
    beats.push({ id: "order", focus: ["order"], text: `${all.fixes[c.verdict.fix]?.label}.`, ms: 2300 });
    if (c.state !== "fixing") beats.push({ id: "testing", focus: [], text: "Placing a new test call, to see if the fix worked.", ms: 1900 });
    if (c.state === "resolved") beats.push({ id: "solved", focus: [], text: "A new test call got through.", ms: 900 });
  }
  return { papers, threads, beats };
}

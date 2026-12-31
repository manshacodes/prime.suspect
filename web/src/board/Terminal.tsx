import type { Case } from "../api";
import { yes } from "../facts";
import type { Story } from "./story";

type Line = { command: string; output: string; bad?: boolean };

/** The machine's side of the story: the same steps as the board, in raw values. */
export function Terminal({ c, story, done, playing, rows = 8 }: { c: Case; story: Story; done: Set<string>; playing: boolean; rows?: number }) {
  const mock = c.ai_calls.some((a) => a.mock) ? "mock " : "nebius ";
  const lines = story.beats.filter((b) => done.has(b.id)).flatMap((b): Line[] => {
    const result = c.results[b.id];
    if (result) {
      if (!result.ok) return [{ command: `check ${b.id}`, output: "NO DATA", bad: true }];
      const settles = (k: string) => [...c.suspects.flatMap((s) => s.settled_by), ...(c.verdict?.proof ?? [])].includes(`${b.id}.${k}`);
      const known = Object.entries(result.facts), main = known.filter(([k]) => settles(k));
      const facts = (main.length ? main : known).slice(0, 2).map(([k, v]) => `${k}=${yes(v)}`).join(" ");
      return [{ command: `check ${b.id}`, output: facts || "read" }];
    }
    const [id, step] = b.id.split(/:(?=stamp$|settled$|false$)/);
    const tried = c.saved_tried.find((t) => `file${t.id}` === id);
    if (tried) return step
      ? [{ command: `compare saved_check_${tried.id}`, output: tried.matched ? "MATCH" : "REFUSED", bad: !tried.matched }]
      : [{ command: `load saved_check_${tried.id}`, output: "AI not needed" }];
    const suspect = c.suspects.find((s) => `s:${s.name}` === id);
    if (suspect && step) return [{ command: `${suspect.status === "prime" ? "accuse" : "clear"} "${suspect.name}"`, output: suspect.status === "prime" ? "prime suspect" : "ruled out", bad: suspect.status === "prime" }];
    if (step === "false") return [{ command: "verify log_claim", output: "FALSE", bad: true }];
    if (id === "incident") return [{ command: `open case_${String(c.id).padStart(2, "0")}`, output: "calls not connecting", bad: true }];
    if (id === "news") return [{ command: "tavily search", output: c.search?.problem ? "not available" : `${c.search?.results.length} results`, bad: !!c.search?.problem }];
    if (id === "nebius") return [{ command: `ask ${mock}detective`, output: c.suspects.length ? `${c.suspects.length} suspects` : "waiting" }];
    if (id === "sticky") return [{ command: `ask ${mock}sceptic`, output: c.sceptic?.holds ? "theory holds" : "objects", bad: !c.sceptic?.holds }];
    if (id === "verdict") return [{ command: "verdict", output: `proved by ${c.verdict!.proof.length} ${c.verdict!.proof.length === 1 ? "fact" : "facts"}` }];
    if (id === "unsure") return [{ command: "verdict", output: "not enough proof", bad: true }];
    if (id === "order") return [{ command: "approve fix", output: c.verdict?.fix ?? "" }];
    if (id === "testing") return [{ command: "place test_call", output: "ringing" }];
    if (id === "solved") return [{ command: "send test_call", output: "CONNECTED" }];
    return [];
  });
  return (
    <div className="terminal" aria-hidden>
      {lines.slice(-rows).map((l, i) => (
        <p key={`${lines.length - Math.min(rows, lines.length) + i}`} className={l.bad ? "bad" : ""}><i>&gt;</i> {l.command} <i>..</i> <b>{l.output}</b></p>
      ))}
      <p className="prompt"><i>{playing ? "working " : "> "}</i></p>
    </div>
  );
}

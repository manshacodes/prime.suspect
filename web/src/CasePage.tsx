import { type ReactNode, useState } from "react";
import { type Case, type Detective, post, type SavedCheck, useAction, usePoll } from "./api";
import wall from "./art/newsprint.webp";
import { Board, useStory } from "./board/Board";
import "./board/board.css";
import { factNow, plain, yes } from "./facts";
import { headlineOf } from "./looks";
import { link } from "./Masthead";
import { Terminal } from "./board/Terminal";

const STATE: Record<Case["state"], string> = {
  investigating: "Investigating",
  needs_person: "Needs you",
  not_sure: "Not sure yet",
  awaiting_approval: "Cause found, waiting for your approval",
  fixing: "Applying the fix",
  verifying: "Checking that the show really recovered",
  resolved: "Solved",
  closed: "Closed",
};
const WORKING = ["investigating", "fixing", "verifying"];

export function CasePage() {
  const { data, offline, refresh } = usePoll<Detective>("/api/detective");
  const [picked, setPicked] = useState<number | null>(null);
  const { run, error, busy } = useAction(refresh);
  if (!data) return <main>{offline ? "Prime Suspect is not reachable." : "Loading…"}</main>;
  const shown = data.cases.find((c) => c.id === picked) ?? data.cases[0];

  return (
    <main className="case">
      <p className="connections">
        <span>Website <b className={data.show_is_healthy ? "" : "alarm"}>{data.show_is_healthy ? "healthy" : "broken"}</b></span>
        <span>Nebius <b>{data.connected.nebius ? "key added" : data.connected.mock ? "mock answers" : "not connected"}</b></span>
        <span>Tavily <b>{data.connected.tavily ? "key added" : "off"}</b></span>
      </p>
      {error && <p role="alert" className="alert">{error}</p>}
      {shown ? (
        <CaseFile
          key={shown.id} c={shown} all={data} busy={busy}
          act={(path, body) => run(() => post(`/api/detective/cases/${shown.id}/${path}`, body))}
        />
      ) : (
        <section className="stage">
          <div className="board empty"><img src={wall} alt="" /><div className="lamp" /></div>
          <div className="desk"><div><h1>All quiet.</h1><p>The board is empty. A case opens by itself when calls stop connecting.</p></div></div>
        </section>
      )}
      <div className="sheets">
        <section>
          <h2>Solved once, saved</h2>
          {data.saved_checks.map((s) => <Saved key={s.id} s={s} all={data} />)}
          {!data.saved_checks.length && <p>Nothing saved yet. A solved case leaves a check here, so the same fault needs no AI next time.</p>}
          {!!data.saved_checks.length && (
            <button disabled={busy} onClick={() => run(() => post("/api/detective/forget"))}>Forget all saved checks</button>
          )}
        </section>
        <section>
          <h2>All cases</h2>
          <ul className="cases">
            {data.cases.map((c) => (
              <li key={c.id}>
                <button aria-pressed={c.id === shown?.id} onClick={() => { setPicked(c.id === data.cases[0].id ? null : c.id); scrollTo(0, 0); }}>
                  <b>{String(c.id).padStart(2, "0")}</b> <span>{STATE[c.state]}</span>
                  <small>AI asked {c.ai_calls.length}x{c.ai_calls.some((a) => a.mock) && " (mock)"}</small>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}

function Saved({ s, all }: { s: SavedCheck; all: Detective }) {
  return (
    <article>
      <h3>{s.cause}</h3>
      <ul>
        {Object.entries(s.signature).map(([f, want]) => <li key={f}>{plain(all, f)}: <b>{yes(want)}</b></li>)}
      </ul>
      <small>Check {s.id}, from case {s.from_case}, solved by {s.solved_by}. Used {s.uses} {s.uses === 1 ? "time" : "times"} since, with no AI.</small>
    </article>
  );
}

function CaseFile({ c, all, busy, act }: {
  c: Case; all: Detective; busy: boolean; act: (path: string, body?: unknown) => void;
}) {
  const { story, done, now, look, playing, replay, finish } = useStory(c, all);
  const [jump, setJump] = useState<{ to: string[] } | null>(null);
  const mock = c.ai_calls.some((a) => a.mock);
  // The words wait for the board, so the ending is not given away early.
  const told = !playing || (done.has("verdict") && c.state !== "resolved");
  const why = WORKING.includes(c.state) ? undefined : [...c.timeline].reverse().find((t) => ["not_sure", "problem", "closed"].includes(t.kind));
  const verdict = told ? c.verdict : null;

  return (
    <>
      <section className={`stage ${playing ? "playing" : ""}`}>
        <Board c={c} all={all} story={story} done={done} focus={look} jump={jump} />
        <div className="desk" aria-live="polite">
          <div>
            <h1 key={told ? c.state : "open"}>{told ? headlineOf(c) : "Who cut the lines?"}</h1>
            <p>
              {playing && now ? now.text : c.verdict ? <b>{c.verdict.cause}</b> : why?.text ?? `${STATE[c.state]}${WORKING.includes(c.state) ? "…" : ""}`}
            </p>
            <small>
              <b>AI asked {c.ai_calls.length} {c.ai_calls.length === 1 ? "time" : "times"}{mock && " (mock answers)"}</b>
              {c.diagnosis_seconds !== null && `, ${c.diagnosis_seconds < 1 ? "less than a second" : `${c.diagnosis_seconds} seconds`} to work out`}
            </small>
          </div>
          <Sureness c={c} all={all} done={done} told={!!verdict} show={(...to) => setJump({ to })} />
          <Terminal c={c} story={story} done={done} playing={playing} />
          <div>
            {verdict && (
              <>
                <h2>{c.state === "resolved" ? "What fixed it" : "What approving does"}</h2>
                <p><b>{all.fixes[verdict.fix]?.label}.</b> {all.fixes[verdict.fix]?.does}</p>
                {c.state === "awaiting_approval" && <button className="main" disabled={busy} onClick={() => act("approve")}>Approve this fix</button>}
                {WORKING.includes(c.state) && <p className="now">{STATE[c.state]}…</p>}
              </>
            )}
            {told && c.state === "not_sure" && !!c.missing.length && <ul>{c.missing.map((m, i) => <li key={i}>{m}</li>)}</ul>}
            {told && c.state === "resolved" && <a className="go-back" href={link("/party")}>See the calls light up</a>}
            {told && c.state === "resolved" && <a className="quiet" href={link(`/report?case=${c.id}`)}>Case report</a>}{" "}
            <button className="quiet" onClick={playing ? finish : replay}>{playing ? "Skip to the end" : "Play it again"}</button>
          </div>
        </div>
      </section>

      {told && (c.state === "not_sure" || c.state === "needs_person") && <Decide c={c} all={all} busy={busy} act={act} />}

      <div className="sheets">
        {told && !!c.clues?.length && (
          <section>
            <h2>What the logs claim {mock && <mark>mock reading, real checks</mark>}</h2>
            <p>A log line alone cannot convict anyone. Each claim is compared with a real check.</p>
            <ul className="clues">
              {c.clues.map((clue, i) => (
                <li key={i} className={clue.stamp === "does not match" ? "false-clue" : ""}>
                  <q>{clue.quote}</q>{" "}
                  <b>{{ matches: "Matches the facts", "does not match": "Doesn't match the facts", "not checked": "Not checked" }[clue.stamp]}</b>
                  {clue.stamp !== "not checked" && <small> {plain(all, clue.tested_by)}: {yes(factNow(c, clue.tested_by))}</small>}
                </li>
              ))}
            </ul>
          </section>
        )}
        {told && !!c.suspects.length && (
          <section>
            <h2>The suspects {mock && <mark>mock</mark>}</h2>
            {c.suspects.map((s) => (
              <article key={s.name}>
                <h3>{s.name}, {s.status === "prime" ? "prime suspect" : s.status === "cleared" ? "cleared" : "still open"}</h3>
                <ul>
                  {s.evidence_for.map((e, i) => <li key={`f${i}`}>For: {e}</li>)}
                  {s.evidence_against.map((e, i) => <li key={`a${i}`}>Against: {e}</li>)}
                </ul>
              </article>
            ))}
          </section>
        )}
        {told && c.sceptic && (
          <section>
            <h2>The sceptic {c.sceptic.holds ? "could not break it" : "objects"} {mock && <mark>mock</mark>}</h2>
            <p>{c.sceptic.strongest_objection}</p>
          </section>
        )}
        {c.search && (
          <section>
            <h2>Web search by Tavily</h2>
            <p>{c.search.problem ? "Would search for" : "Searched for"}: <q>{c.search.query}</q></p>
            {c.search.problem && <p>{c.search.problem}</p>}
            <ul>{c.search.results.map((r) => <li key={r.url}><a href={r.url} target="_blank" rel="noreferrer">{r.title}</a>{r.official && " (official docs)"}</li>)}</ul>
          </section>
        )}
        <section>
          <h2>Evidence</h2>
          {Object.values(c.results).map((r) => (
            <details key={r.check}>
              <summary>{r.about}{!r.ok && <b className="alarm"> Clue missing</b>}</summary>
              {r.ok ? <pre>{JSON.stringify({ ...r.readings, ...r.facts }, null, 2)}</pre> : <p>{r.missing_because}</p>}
            </details>
          ))}
        </section>
        <section>
          <h2>Timeline</h2>
          <ol className="timeline">
            {c.timeline.map((t, i) => (
              <li key={i} className={t.kind}>
                <time>{new Date(t.at).toLocaleTimeString([], { hour12: false })}</time>
                <span>{t.role && <b>{mock ? "Mock" : "AI"} {t.role}: </b>}{t.text}</span>
              </li>
            ))}
          </ol>
          {c.ai_calls.map((a, i) => (
            <small key={i} className="receipt">AI call {i + 1}: {a.role}, {a.model}, {a.seconds}s, {a.tokens ?? "unknown"} tokens</small>
          ))}
        </section>
      </div>
    </>
  );
}

/** Why the engineer can trust the answer. Every line is counted from the case, nothing is estimated. */
export function Sureness({ c, all, done, told, show }: { c: Case; all: Detective; done: Set<string>; told: boolean; show: (...papers: string[]) => void }) {
  const cleared = c.suspects.filter((s) => s.status === "cleared" && (told || done.has(`s:${s.name}:settled`)));
  const lies = (c.clues ?? []).filter((x, i) => x.stamp === "does not match" && (told || done.has(`clue${i}:false`))).length;
  const checks = Object.values(c.results).filter((r) => r.ok && (told || done.has(r.check))).length;
  return (
    <div className="sure">
      <h2>How sure is it? <small>Click a line to see it on the wall</small></h2>
      <ul>
        <Line name="Checked live" at={Object.keys(c.results)} show={show}>{checks} {checks === 1 ? "part" : "parts"} of the website</Line>
        {(told || !!cleared.length) && !!c.suspects.length && <Line name="Ruled out" at={cleared.map((s) => `s:${s.name}`)} show={show}>{cleared.length} of {c.suspects.length} suspects</Line>}
        {told && c.verdict?.saved_check && <Line name="Seen before" at={[`file${c.verdict.saved_check}`]} show={show}>Matches saved check {c.verdict.saved_check}</Line>}
        {told && c.verdict?.proof.slice(0, 2).map((f) => <Line key={f} name="Proof" at={[f.split(".")[0]]} show={show}>{plain(all, f)}: <b>{yes(factNow(c, f))}</b></Line>)}
        {!!lies && <Line name="False clues" at={["app_logs"]} show={show}>{lies} log {lies === 1 ? "claim" : "claims"} thrown out</Line>}
        {told && c.sceptic && <Line name="Second look" at={["sticky"]} show={show}>{c.ai_calls.some((a) => a.mock) ? "Mock, no real challenge yet" : c.sceptic.holds ? "No better answer found" : "Has an objection"}</Line>}
      </ul>
    </div>
  );
}

function Line({ name, at, show, children }: { name: string; at: string[]; show: (...papers: string[]) => void; children: ReactNode }) {
  return <li><button type="button" onClick={() => show(...at)}><i>{name}</i> <span>{children}</span></button></li>;
}

/** Lets the engineer solve the case by hand. It is saved the same way an AI answer is. */
function Decide({ c, all, busy, act }: {
  c: Case; all: Detective; busy: boolean; act: (path: string, body?: unknown) => void;
}) {
  const [cause, setCause] = useState("");
  const [fix, setFix] = useState("");
  const [proof, setProof] = useState<string[]>([]);
  const facts = Object.values(c.results).flatMap((r) => Object.keys(r.facts).map((f) => `${r.check}.${f}`));
  const toggle = (f: string) => setProof((p) => (p.includes(f) ? p.filter((x) => x !== f) : [...p, f]));

  return (
    <section className="sheet decide">
      <div>
        <h2>Solve it yourself</h2>
        <p>Tick the facts that prove it, name the cause and choose a fix. Your answer is saved like any other.</p>
        <button disabled={busy} onClick={() => act("look-again")}>Investigate again</button>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); act("decide", { cause, fix, proof }); }}>
        <fieldset>
          <legend>Which facts prove it?</legend>
          {facts.map((f) => (
            <label key={f} className="tick">
              <input type="checkbox" checked={proof.includes(f)} onChange={() => toggle(f)} />
              {plain(all, f)}: <b>{yes(factNow(c, f))}</b>
            </label>
          ))}
        </fieldset>
        <label>Cause <input value={cause} onChange={(e) => setCause(e.target.value)} minLength={3} maxLength={200} required /></label>
        <label>Fix
          <select value={fix} onChange={(e) => setFix(e.target.value)} required>
            <option value="">Choose a fix</option>
            {Object.entries(all.fixes).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}
          </select>
        </label>
        <button className="main" disabled={busy || !proof.length}>Approve and run this fix</button>
      </form>
    </section>
  );
}

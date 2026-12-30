import { useState } from "react";
import { type Case, type Detective, post, type SavedCheck, useAction, usePoll } from "./api";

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
const yes = (value: boolean | null) => (value === null ? "could not check" : value ? "yes" : "no");

export function CasePage() {
  const { data, offline, refresh } = usePoll<Detective>("/api/detective");
  const [picked, setPicked] = useState<number | null>(null);
  const { run, error, busy } = useAction(refresh);
  if (!data) return <main>{offline ? "Prime Suspect is not reachable." : "Loading…"}</main>;
  const shown = data.cases.find((c) => c.id === picked) ?? data.cases[0];

  return (
    <main className="wide">
      <p className="connections">
        <span>Show: <b>{data.show_is_healthy ? "wishes are being saved" : "wishes are not being saved"}</b></span>
        <span>Nebius: <b>{data.connected.nebius ? "key added" : data.connected.mock ? "mock answers, not real AI" : "not connected"}</b></span>
        <span>Tavily: <b>{data.connected.tavily ? "key added" : "not connected"}</b></span>
      </p>
      <p role="alert">{error}</p>
      <div className="columns">
        <div>
          {shown ? (
            <CaseFile
              key={shown.id} c={shown} all={data} busy={busy}
              act={(path, body) => run(() => post(`/api/detective/cases/${shown.id}/${path}`, body))}
            />
          ) : (
            <><h1>No cases yet</h1><p>A case opens by itself when wishes stop being saved.</p></>
          )}
        </div>
        <aside>
          <h2>Solved once, saved</h2>
          {data.saved_checks.map((s) => <Saved key={s.id} s={s} all={data} />)}
          {!data.saved_checks.length && <p>Nothing saved yet.</p>}
          {!!data.saved_checks.length && (
            <button disabled={busy} onClick={() => run(() => post("/api/detective/forget"))}>Forget all saved checks</button>
          )}
          <h2>Cases</h2>
          <ul className="cases">
            {data.cases.map((c) => (
              <li key={c.id}>
                <button aria-pressed={c.id === shown?.id} onClick={() => setPicked(c.id === data.cases[0].id ? null : c.id)}>
                  Case {c.id}: {STATE[c.state]}, {c.ai_calls.length} {c.ai_calls.some((a) => a.mock) ? "mock" : "AI"} calls
                </button>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </main>
  );
}

function Saved({ s, all }: { s: SavedCheck; all: Detective }) {
  return (
    <section>
      <b>Check {s.id}: {s.cause}</b>
      <ul>
        {Object.entries(s.signature).map(([f, want]) => <li key={f}>{all.facts[f] ?? f}: {yes(want)}</li>)}
      </ul>
      <small>From case {s.from_case}, by {s.solved_by}. Used {s.uses} {s.uses === 1 ? "time" : "times"} since, with no AI.</small>
    </section>
  );
}

function CaseFile({ c, all, busy, act }: {
  c: Case; all: Detective; busy: boolean; act: (path: string, body?: unknown) => void;
}) {
  const mock = c.ai_calls.some((a) => a.mock);
  return (
    <>
      <h1 className={`state ${c.state}`}>{STATE[c.state]}{WORKING.includes(c.state) && "…"}</h1>
      <p>
        Case {c.id}. {c.symptom}. <b>{c.ai_calls.length} {mock ? "mock" : "AI"} calls</b>{" "}
        {mock && <mark>not real AI</mark>}
        {c.route === "ai" && ` (limit ${all.max_ai_calls} for each look)`}
        {c.diagnosis_seconds !== null && `, ${c.diagnosis_seconds} seconds`}
      </p>

      {c.saved_tried.map((s, i) => (
        <section key={i} className={s.matched ? "good" : "bad"}>
          <h2>{s.matched ? `Saved check ${s.id} fits. No AI needed.` : `Copycat. Saved check ${s.id} refused.`}</h2>
          <p>Saved cause: {s.cause}</p>
          <table>
            <thead><tr><th>Fact</th><th>Last time</th><th>Now</th></tr></thead>
            <tbody>
              {s.compared.map((f) => (
                <tr key={f.fact} className={f.expected === f.seen ? "" : "differs"}>
                  <td>{f.meaning}</td><td>{yes(f.expected)}</td><td>{yes(f.seen)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}

      {c.verdict && (
        <section className="good">
          <h2>{c.verdict.cause}</h2>
          <p>Proof:</p>
          <ul>{c.verdict.proof.map((f) => <li key={f}>{all.facts[f] ?? f}: {yes(factNow(c, f))}</li>)}</ul>
          <p><b>{all.fixes[c.verdict.fix]?.label}.</b> {all.fixes[c.verdict.fix]?.does}</p>
          {c.state === "awaiting_approval" && <button className="main" disabled={busy} onClick={() => act("approve")}>Approve this fix</button>}
        </section>
      )}

      {c.state === "not_sure" && !!c.missing.length && (
        <section>
          <h2>What is missing</h2>
          <ul>{c.missing.map((m, i) => <li key={i}>{m}</li>)}</ul>
        </section>
      )}
      {(c.state === "not_sure" || c.state === "needs_person") && <Decide c={c} all={all} busy={busy} act={act} />}

      {!!c.suspects.length && (
        <>
          <h2>Suspects {mock && <mark>mock</mark>}</h2>
          <div className="suspects">
            {c.suspects.map((s) => (
              <section key={s.name} className={s.status}>
                <b>{s.name}</b> <span>({s.status === "prime" ? "prime suspect" : s.status})</span>
                <ul>
                  {s.evidence_for.map((e, i) => <li key={`f${i}`}>For: {e}</li>)}
                  {s.evidence_against.map((e, i) => <li key={`a${i}`}>Against: {e}</li>)}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}

      {!!c.clues?.length && (
        <section>
          <h2>What the logs claim {mock && <mark>mock reading, real checks</mark>}</h2>
          <p>A log line alone cannot convict anyone. Each claim is compared with a real check.</p>
          <ul className="clues">
            {c.clues.map((clue, i) => (
              <li key={i} className={clue.stamp === "does not match" ? "false-clue" : ""}>
                <q>{clue.quote}</q><br />
                <b>{{ matches: "Matches the facts", "does not match": "Doesn't match the facts", "not checked": "Not checked" }[clue.stamp]}</b>
                {clue.stamp !== "not checked" && ` (${all.facts[clue.tested_by]}: ${yes(factNow(c, clue.tested_by))})`}
              </li>
            ))}
          </ul>
        </section>
      )}

      {c.sceptic && (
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

      <h2>Evidence</h2>
      {Object.values(c.results).map((r) => (
        <details key={r.check}>
          <summary>{r.about}{!r.ok && <b>: clue missing</b>}</summary>
          {r.ok ? <pre>{JSON.stringify({ ...r.readings, ...r.facts }, null, 2)}</pre> : <p>{r.missing_because}</p>}
        </details>
      ))}

      <h2>Timeline</h2>
      <ol className="timeline">
        {c.timeline.map((t, i) => (
          <li key={i} className={t.kind}>
            <time>{new Date(t.at).toLocaleTimeString()}</time> {t.role && <b>{mock ? "Mock" : "AI"} {t.role}: </b>}{t.text}
          </li>
        ))}
      </ol>
      {c.ai_calls.map((a, i) => (
        <small key={i} className="receipt">AI call {i + 1}: {a.role}, {a.model}, {a.seconds}s, {a.tokens ?? "unknown"} tokens</small>
      ))}
    </>
  );
}

function factNow(c: Case, fact: string): boolean | null {
  const [check, name] = fact.split(".");
  return c.results[check]?.facts[name] ?? null;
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
    <section>
      <h2>Solve it yourself</h2>
      <button disabled={busy} onClick={() => act("look-again")}>Investigate again</button>
      <form onSubmit={(e) => { e.preventDefault(); act("decide", { cause, fix, proof }); }}>
        <fieldset>
          <legend>Which facts prove it?</legend>
          {facts.map((f) => (
            <label key={f} className="tick">
              <input type="checkbox" checked={proof.includes(f)} onChange={() => toggle(f)} />
              {all.facts[f]}: <b>{yes(factNow(c, f))}</b>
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

import { useState } from "react";
import { type Case, type Detective, post, type SavedCheck, useAction, usePoll } from "./api";
import { Board } from "./Board";
import { Lines } from "./Lines";
import { ART, headlineOf, pictureOf } from "./looks";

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
    <main className="case">
      <p className="connections">
        <span>Show <b className={data.show_is_healthy ? "" : "alarm"}>{data.show_is_healthy ? "wishes are being saved" : "wishes are not being saved"}</b></span>
        <span>Nebius <b>{data.connected.nebius ? "key added" : data.connected.mock ? "mock answers, not real AI" : "not connected"}</b></span>
        <span>Tavily <b>{data.connected.tavily ? "key added" : "not connected"}</b></span>
      </p>
      {error && <p role="alert" className="alert">{error}</p>}
      {shown ? (
        <CaseFile
          key={shown.id} c={shown} all={data} busy={busy}
          act={(path, body) => run(() => post(`/api/detective/cases/${shown.id}/${path}`, body))}
        />
      ) : (
        <section className="hero">
          <div className="lead">
            <Lines text={["All", "quiet."]} />
            <p className="cause">No cases yet. One opens by itself when wishes stop being saved.</p>
          </div>
          <LineUp people={["", "", ""].map(() => ({ picture: ART.unknown, status: "open" }))} />
        </section>
      )}
      <div className="archive band black">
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
                  <small>{c.ai_calls.length} {c.ai_calls.some((a) => a.mock) ? "mock" : "AI"} calls</small>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}

function LineUp({ people, noAi }: { people: { name?: string; picture: string; status: string }[]; noAi?: boolean }) {
  return (
    <ul className={`lineup of${people.length}`}>
      {people.map((p, i) => (
        <li key={i} className={p.status}>
          <img src={p.picture} alt="" />
          {p.name && <span><b>{String(i + 1).padStart(2, "0")}</b> {p.name}</span>}
        </li>
      ))}
      {noAi && <li className="no-ai"><strong>0</strong>AI calls</li>}
    </ul>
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
  const mock = c.ai_calls.some((a) => a.mock);
  // Why there is no answer: the last note that says so.
  const why = WORKING.includes(c.state) ? undefined : [...c.timeline].reverse().find((t) => ["not_sure", "problem", "closed"].includes(t.kind));
  const people = c.suspects.length
    ? c.suspects.map((s) => ({ name: s.name, picture: pictureOf(s.name), status: s.status }))
    : c.verdict
      ? [{ picture: pictureOf(c.verdict.cause), status: "prime" }]
      : [0, 1, 2].map(() => ({ picture: ART.unknown, status: "open" }));

  return (
    <>
      <section className={`hero ${c.state}`}>
        <div className="lead">
          <Lines text={headlineOf(c)} />
          {!["resolved", "closed", "not_sure"].includes(c.state) && <p className="now">{STATE[c.state]}{WORKING.includes(c.state) && "…"}</p>}
          {!c.verdict && why && <p className="cause">{why.text}</p>}
          {!!c.missing.length && c.state === "not_sure" && (
            <><p>What is missing:</p><ul>{c.missing.map((m, i) => <li key={i}>{m}</li>)}</ul></>
          )}
          {c.verdict && (
            <>
              <p className="cause">{c.verdict.cause}</p>
              <p><b>{all.fixes[c.verdict.fix]?.label}.</b> {all.fixes[c.verdict.fix]?.does}</p>
              {c.state === "awaiting_approval" && <button className="main" disabled={busy} onClick={() => act("approve")}>Approve this fix</button>}
            </>
          )}
        </div>
        <LineUp people={people} noAi={!!c.verdict && !c.ai_calls.length} />
      </section>

      <dl className="facts">
        <div><dt>Case</dt><dd>{String(c.id).padStart(2, "0")}</dd></div>
        <div className="long"><dt>What went wrong</dt><dd>{c.symptom}</dd></div>
        <div>
          <dt>{mock ? "Mock calls, not real AI" : "AI calls"}{c.route === "ai" && `, limit ${all.max_ai_calls} a look`}</dt>
          <dd>{c.ai_calls.length}</dd>
        </div>
        <div><dt>Time to a verdict</dt><dd>{c.diagnosis_seconds === null ? "…" : c.diagnosis_seconds < 1 ? "Under 1s" : `${c.diagnosis_seconds}s`}</dd></div>
      </dl>

      {c.saved_tried.map((s, i) => (
        <section key={i} className={`split compared ${s.matched ? "fits" : "refused"}`}>
          <div>
            <h2>{s.matched ? "It fits. No AI needed." : s.compared.some((f) => f.seen === null) ? "No proof. Old fix refused." : "Copycat. Old fix refused."}</h2>
            <p>Saved check {s.id}: {s.cause}</p>
          </div>
          <table>
            <thead><tr><th>Fact</th><th>Last time</th><th>Now</th></tr></thead>
            <tbody>
              {s.compared.map((f) => (
                <tr key={f.fact} className={f.expected === f.seen ? "" : "differs"}>
                  <td>{capital(f.meaning)}</td><td>{yes(f.expected)}</td><td>{yes(f.seen)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}

      {(c.state === "not_sure" || c.state === "needs_person") && <Decide c={c} all={all} busy={busy} act={act} />}

      {!!c.suspects.length && (
        <section className="band black">
          <h2>The suspects {mock && <mark>mock</mark>}</h2>
          <Board suspects={c.suspects} meaning={(f) => plain(all, f)} answer={(f) => yes(factNow(c, f))} />
        </section>
      )}

      {!!c.clues?.length && (
        <section className="band">
          <h2>What the logs claim {mock && <mark>mock reading, real checks</mark>}</h2>
          <p>A log line alone cannot convict anyone. Each claim is compared with a real check.</p>
          <ul className="clues">
            {c.clues.map((clue, i) => (
              <li key={i} className={clue.stamp === "does not match" ? "false-clue" : ""}>
                <q>{clue.quote}</q>
                <div>
                  <b className="stamp">{{ matches: "Matches the facts", "does not match": "Doesn't match", "not checked": "Not checked" }[clue.stamp]}</b>
                  {clue.stamp !== "not checked" && <small>{plain(all, clue.tested_by)}: {yes(factNow(c, clue.tested_by))}</small>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(c.sceptic || c.search || c.verdict) && (
        <div className="band trio">
          {c.verdict && (
            <section>
              <h2>The proof</h2>
              <ul>{c.verdict.proof.map((f) => <li key={f}>{plain(all, f)}: <b>{yes(factNow(c, f))}</b></li>)}</ul>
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
        </div>
      )}

      <div className="band records">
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

/** What a fact means, in plain words. */
function plain(all: Detective, fact: string): string {
  return capital(all.facts[fact] ?? fact);
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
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
    <section className="split decide">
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

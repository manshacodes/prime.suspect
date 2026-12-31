/* Everything behind the answer, one kind at a time. It opens over the case, so the case itself can stay calm. */
import { useEffect, useRef, useState } from "react";
import type { Case, Detective } from "../api";
import { Terminal } from "../board/Terminal";
import type { Story } from "../board/story";
import { capital, factNow, plain, yes } from "../facts";
import { link } from "../Masthead";
import { Stamp } from "../print";
import { logLines, mainFact, readings } from "./Lineup";

const TABS = ["Checks", "Tavily", "Nebius", "The fix", "Raw log"] as const;

export function Evidence({ c, all, story, done, onClose }: { c: Case; all: Detective; story: Story; done: Set<string>; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Checks");
  useEffect(() => { box.current?.showModal(); }, []);
  const turn = (by: number) => {
    const next = TABS[(TABS.indexOf(tab) + by + TABS.length) % TABS.length];
    setTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  };

  return (
    <dialog className="evidence" ref={box} aria-label="The evidence" onClose={onClose} onClick={(e) => { if (e.target === box.current) box.current.close(); }}>
      <div className="inner">
        <header>
          <div role="tablist" onKeyDown={(e) => { if (e.key === "ArrowRight") turn(1); if (e.key === "ArrowLeft") turn(-1); }}>
            {TABS.map((t) => <button key={t} id={`tab-${t}`} role="tab" type="button" aria-selected={t === tab} aria-controls="evidence-page" tabIndex={t === tab ? 0 : -1} onClick={() => setTab(t)}>{t}</button>)}
          </div>
          <button type="button" className="shut" onClick={() => box.current?.close()}>Close</button>
        </header>
        <div id="evidence-page" role="tabpanel" aria-labelledby={`tab-${tab}`} key={tab} className={tab === "Raw log" ? "raw" : ""}>
          {tab === "Checks" && <Checks c={c} all={all} />}
          {tab === "Tavily" && <Tavily c={c} />}
          {tab === "Nebius" && <Nebius c={c} all={all} />}
          {tab === "The fix" && c.verdict && <><h2>{all.fixes[c.verdict.fix]?.label}.</h2><p>{all.fixes[c.verdict.fix]?.does}</p><p>Nothing is touched until a person approves. Then a new test call decides if it worked.</p></>}
          {tab === "Raw log" && <Terminal c={c} story={story} done={done} playing={false} rows={40} />}
        </div>
        <a className="to-wall" href={link("/case")} target="_blank" rel="noreferrer">Open the full wall</a>
      </div>
    </dialog>
  );
}

function Checks({ c, all }: { c: Case; all: Detective }) {
  const lies = (c.clues ?? []).filter((x) => x.stamp === "does not match").length;
  const live = Object.keys(c.results).filter((n) => n !== "app_logs" && n !== "recent_releases");
  const release = (c.results.recent_releases?.readings.releases as { title: string; changed_from_to: Record<string, [unknown, unknown]> }[] | undefined)?.[0];
  return (
    <>
      <h2>{live.length} live {live.length === 1 ? "check" : "checks"}. No AI in {live.length === 1 ? "it" : "them"}.</h2>
      <table>
        <tbody>
          {live.map((name) => {
            const fact = mainFact(c, name), ok = c.results[name].ok && !!fact;
            const settled = c.suspects.filter((s) => s.settled_by.some((f) => f === fact));
            const proof = !!c.verdict?.proof.includes(fact);
            return (
              <tr key={name} className={proof ? "proves" : ""}>
                <td>{ok ? plain(all, fact) : c.results[name].about}<small>{ok ? readings(c, name).join(", ") : c.results[name].missing_because}</small></td>
                <td><b>{ok ? yes(factNow(c, fact)) : "no data"}</b></td>
                <td>{proof ? "The proof" : settled.filter((s) => s.status === "cleared").map((s) => `Rules out ${s.name}`).join(", ")}</td>
              </tr>
            );
          })}
          {c.results.app_logs?.ok && (
            <tr>
              <td colSpan={2}>Server log{logLines(c).slice(0, 4).map((l, i) => <small key={i}>{l.service}: {l.message}{l.times > 1 && ` (x${l.times})`}</small>)}</td>
              <td>{lies ? `${lies} false ${lies === 1 ? "claim" : "claims"} thrown out` : ""}</td>
            </tr>
          )}
          {release && (
            <tr>
              <td colSpan={2}>Latest release: {release.title}{Object.entries(release.changed_from_to ?? {}).map(([k, [from, to]]) => <small key={k}>{k.replaceAll("_", " ")}: {String(from)} → {String(to)}</small>)}</td>
              <td>What changed just before</td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}

function Tavily({ c }: { c: Case }) {
  if (!c.search) return <><h2>Not needed.</h2><p>{c.route === "saved" ? "A saved check solved this one, so there was nothing to look up." : "The server log held no error message to look up."}</p></>;
  return (
    <>
      <h2>{c.search.problem ? "Not available." : "It searched the web for this error."}</h2>
      <p>{c.search.problem ?? <q>{c.search.query}</q>}</p>
      <ul>{c.search.results.map((r) => <li key={r.url}><a href={r.url} target="_blank" rel="noreferrer">{r.title}</a>{r.official && " (official docs)"}</li>)}</ul>
    </>
  );
}

function Nebius({ c, all }: { c: Case; all: Detective }) {
  const mock = c.ai_calls.some((a) => a.mock);
  if (!c.ai_calls.length) return <><h2>Asked 0 times.</h2><p>{c.route === "saved" ? "A saved check solved this one, so it needed no AI." : "No AI was used in this case."}</p></>;
  const often = c.ai_calls.filter((a) => a.role === "detective").length;
  const named = c.suspects.map((s) => s.name).join(", ");
  return (
    <>
      <h2>{mock ? `${c.ai_calls.length} ${c.ai_calls.length === 1 ? "question" : "questions"}, answered by a mock.` : `Asked ${c.ai_calls.length} of at most ${all.max_ai_calls} times.`}</h2>
      <ol>
        <li><b>Who could have done it?</b> {named && `${capital(named)}.`}{often > 1 && ` Asked ${often} times, as new check results came in.`}</li>
        {c.sceptic && <li><b>Is that really true?</b> {c.sceptic.strongest_objection}</li>}
      </ol>
      {mock ? <><p>There is no Nebius key yet, so these answers were written by hand. Every check is real.</p><Stamp text="Mock" /></>
        : <p>{c.ai_calls.map((a) => `${a.role}: ${a.model}, ${a.seconds} s`).join("; ")}</p>}
    </>
  );
}

import type { ReactNode } from "react";
import type { Case, Detective } from "../api";
import hall from "../art/hall.webp";
import { capital, factNow, plain, yes } from "../facts";
import { pictureOf } from "../looks";
import { CutOut, Marker, Row, Stamp } from "../print";
import type { Paper } from "./story";

/** Which model answered. A mock is stamped, so nobody can take it for AI. */
function Receipt({ c, role }: { c: Case; role: string }) {
  const call = c.ai_calls.find((a) => a.role === role);
  if (!call) return null;
  return call.mock
    ? <><small>No Nebius key yet, so this answer was written by hand.</small><Stamp text="Mock" /></>
    : <small>{call.model.split("/").pop()}, {call.seconds} s</small>;
}

/** What is printed, typed or drawn on each clipping. */
export function PaperFace({ p, c, all, done }: { p: Paper; c: Case; all: Detective; done: Set<string> }) {
  switch (p.kind) {
    case "incident":
      return (
        <>
          <Row left="Late extra" right={new Date(c.opened_at).toLocaleTimeString([], { hour12: false })} />
          <h3 className="splash">{c.symptom}</h3>
          <div className="photo wide"><img src={hall} alt="" draggable={false} /></div>
          <CutOut text={String(c.id)} label={`Case ${c.id}`} />
          {c.state === "resolved" && done.has("solved") && <Stamp text="Solved" />}
        </>
      );

    case "file":
      return (
        <>
          <Row left="From the archive" right={`Saved check ${p.tried.id}`} />
          <div className="box"><h3>{p.tried.cause}</h3></div>
          <table>
            <thead><tr><th /><th>Then</th><th>Now</th></tr></thead>
            <tbody>
              {p.tried.compared.slice(0, 3).map((f) => (
                <tr key={f.fact} className={f.seen === f.expected ? "" : "differs"}>
                  <td>{capital(f.meaning)}</td><td>{yes(f.expected)}</td><td>{f.seen === null ? "?" : yes(f.seen)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {done.has(`${p.id}:stamp`) && <Stamp text={p.tried.matched ? "It fits" : "Refused"} />}
        </>
      );

    case "photo": {
      const number = c.suspects.findIndex((s) => s === p.suspect) + 1;
      const said = [...(p.suspect?.evidence_for ?? []), ...(p.suspect?.evidence_against ?? [])].join(" ");
      return (
        <>
          <Row left={number ? "Suspect" : "Known culprit"} right={number ? `No. ${number}` : ""} />
          <div className="photo"><img src={pictureOf(p.name)} alt="" draggable={false} /></div>
          <h3 style={{ fontSize: Math.min(68, Math.max(33, (p.w - 84) / (p.name.length * 0.46))) }}>{p.name}</h3>
          {said && <p className="column">{said}</p>}
          {!!number && <CutOut text={String(number)} label={`Suspect ${number}`} />}
          <Marker />
        </>
      );
    }

    case "logs": {
      const lines = (p.result.readings.lines ?? []) as { message: string; service: string; times: number }[];
      const lies = (c.clues ?? []).map((clue, i) => (done.has(`clue${i}:false`) && clue.stamp === "does not match" ? clue.quote : ""));
      return (
        <>
          <Row left="Off the wire" right="Server log" />
          <div className="typed">
            {lines.slice(0, 4).map((l, i) => (
              <p key={i} className={lies.some((q) => q && (l.message.includes(q) || q.includes(l.message))) ? "lie" : ""}>
                {l.service}: {l.message}{l.times > 1 && ` (x${l.times})`}
              </p>
            ))}
            {!p.result.ok && <p>{p.result.missing_because}</p>}
          </div>
          {lies.some(Boolean) && <Stamp text="False" />}
        </>
      );
    }

    case "memo": {
      const [last] = (p.result.readings.releases ?? []) as { title: string; changed_from_to: Record<string, [unknown, unknown]> }[];
      return (
        <>
          <Row left="Stop press" right="Latest release" />
          <h3>{last?.title ?? "Unknown"}</h3>
          {!Object.keys(last?.changed_from_to ?? {}).length && <p>No setting was changed in it.</p>}
          <dl>
            {Object.entries(last?.changed_from_to ?? {}).slice(0, 3).map(([key, [from, to]]) => (
              <div key={key}><dt>{key.replaceAll("_", " ")}</dt><dd><s>{String(from)}</s> {String(to)}</dd></div>
            ))}
          </dl>
        </>
      );
    }

    case "fact": {
      const facts = Object.keys(p.result.facts).map((f) => `${p.result.check}.${f}`);
      const settles = (f: string) => c.suspects.some((s) => s.settled_by.includes(f)) || !!c.verdict?.proof.includes(f);
      const main = facts.find(settles) ?? facts[0];
      const readings = Object.entries(p.result.readings).slice(0, 2).map(([k, v]) => `${k.replaceAll("_", " ")}: ${v}`);
      let answer: ReactNode = <strong className="none">Clue missing</strong>;
      if (p.result.ok && main) answer = <strong className={c.verdict?.proof.includes(main) ? "proof" : ""}>{yes(factNow(c, main))}</strong>;
      return (
        <>
          <Row left="Checked" right={p.result.check.replaceAll("_", " ")} />
          <h3>{p.result.ok && main ? plain(all, main) : p.result.about}</h3>
          <small>{readings.join("\n")}</small>
          {answer}
        </>
      );
    }

    case "news":
      return (
        <>
          <Row left="Foreign desk" right="Found by Tavily" />
          <h3>{c.search!.query.replace(/ cause and fix$/, "")}</h3>
          {c.search!.problem && <p>{c.search!.problem}</p>}
          <ul>{c.search!.results.slice(0, 3).map((r) => <li key={r.url}><a href={r.url} target="_blank" rel="noreferrer">{r.title}</a>{r.official && " (official)"}</li>)}</ul>
        </>
      );

    case "nebius":
      return (
        <>
          <Row left="By wire" right="Nebius" />
          <h3>Who could have done it?</h3>
          <p>It gets: the check results and the logs{c.search?.results.length ? ", with what Tavily found" : ""}.</p>
          <p><b>{c.suspects.length ? `Answer: ${c.suspects.length} suspects, and which checks to run.` : "Waiting for the answer..."}</b></p>
          <Receipt c={c} role="detective" />
        </>
      );

    case "order": {
      const fix = all.fixes[c.verdict?.fix ?? ""];
      return (
        <>
          <Row left="Repair order" right={`Case ${c.id}`} />
          <h3>{fix?.label}</h3>
          <p>{fix?.does}</p>
          <Stamp text="Approved" />
        </>
      );
    }

    case "sticky":
      return (
        <>
          <Row left="Second opinion" right="Nebius" />
          <h3>Is that really true?</h3>
          <p>{p.text}</p>
          <Receipt c={c} role="sceptic" />
        </>
      );
  }
}

import type { Case, Detective } from "../api";
import hall from "../art/clock-hall.webp";
import { capital, factNow, plain, yes } from "../facts";
import { pictureOf } from "../looks";
import type { Paper } from "./story";

/** What is printed or written on each paper. */
export function PaperFace({ p, c, all, done }: { p: Paper; c: Case; all: Detective; done: Set<string> }) {
  switch (p.kind) {
    case "incident":
      return (
        <>
          <img src={hall} alt="" draggable={false} />
          <div>
            <small>Case {String(c.id).padStart(2, "0")}, opened {new Date(c.opened_at).toLocaleTimeString([], { hour12: false })}</small>
            <h3>{c.symptom}</h3>
          </div>
          {c.state === "resolved" && done.has("solved") && <Stamp text="Solved" />}
        </>
      );

    case "file":
      return (
        <>
          <small>Saved check {p.tried.id}</small>
          <h3>{p.tried.cause}</h3>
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

    case "photo":
      return (
        <>
          <div className="print"><img src={pictureOf(p.name)} alt="" draggable={false} /></div>
          <h3 className={p.name.length > 18 ? "long" : ""}>{p.name}</h3>
          <svg className="marker" viewBox="0 0 400 540" aria-hidden>
            <path className="cross" pathLength="1" d="M52 62C140 170 250 300 352 432" />
            <path className="cross two" pathLength="1" d="M345 58C262 160 150 300 60 438" />
            <path className="ring" pathLength="1" d="M212 22C70 14 14 130 18 262C22 410 110 474 214 466C340 456 392 350 384 220C376 92 300 20 176 34C150 38 120 50 96 74" />
          </svg>
        </>
      );

    case "logs": {
      const lines = (p.result.readings.lines ?? []) as { message: string; service: string; times: number }[];
      const lies = (c.clues ?? []).map((clue, i) => (done.has(`clue${i}:false`) && clue.stamp === "does not match" ? clue.quote : ""));
      return (
        <>
          <small>Server log</small>
          {lines.slice(0, 5).map((l, i) => (
            <p key={i} className={lies.some((q) => q && (l.message.includes(q) || q.includes(l.message))) ? "lie" : ""}>
              <b>{l.service}</b> {l.message}{l.times > 1 && ` (x${l.times})`}
            </p>
          ))}
          {!p.result.ok && <p>{p.result.missing_because}</p>}
          {lies.some(Boolean) && <Stamp text="False" />}
        </>
      );
    }

    case "memo": {
      const [last] = (p.result.readings.releases ?? []) as { title: string; changed_from_to: Record<string, [unknown, unknown]> }[];
      return (
        <>
          <small>Latest release</small>
          <h3>{last?.title ?? "Unknown"}</h3>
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
      const main = facts.find((f) => c.suspects.some((s) => s.settled_by.includes(f)) || c.verdict?.proof.includes(f)) ?? facts[0];
      return (
        <>
          <small>{Object.entries(p.result.readings).slice(0, 2).map(([k, v]) => `${k.replaceAll("_", " ")}: ${v}`).join("\n")}</small>
          {p.result.ok && main ? <><h3>{plain(all, main)}</h3><strong>{yes(factNow(c, main))}</strong></> : <><h3 className="long">{p.result.about}</h3><strong className="none">Clue missing</strong></>}
        </>
      );
    }

    case "news":
      return (
        <>
          <small>Found on the web by Tavily</small>
          <h3>{c.search!.query}</h3>
          {c.search!.problem && <p>{c.search!.problem}</p>}
          <ul>{c.search!.results.slice(0, 3).map((r) => <li key={r.url}><a href={r.url} target="_blank" rel="noreferrer">{r.title}</a>{r.official && " (official)"}</li>)}</ul>
        </>
      );

    case "sticky":
      return <p>{p.text}</p>;
  }
}

function Stamp({ text }: { text: string }) {
  return <b className="ink">{text}</b>;
}

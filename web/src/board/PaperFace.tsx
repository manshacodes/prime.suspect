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
          <h3 className={p.tried.cause.length > 40 ? "long" : ""}>{p.tried.cause}</h3>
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
            <path className="ring" pathLength="1" d="M236 14C92 -8 2 96 10 250C16 404 96 452 206 446C338 440 402 330 386 196C370 66 262 -6 128 34C70 54 34 98 22 160" />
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
          {p.result.ok && main ? <><h3>{plain(all, main)}</h3><Scrawl yes={factNow(c, main)} seed={p.id.length} /></> : <><h3 className="long">{p.result.about}</h3><strong className="none">Clue missing</strong></>}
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

/** YES or NO as someone would write it with a marker, never twice the same way. */
function Scrawl({ yes, seed }: { yes: boolean | null; seed: number }) {
  if (yes === null) return <strong className="none">?</strong>;
  const ways = yes
    ? ["M8 12C16 30 22 40 32 48M62 6C52 28 38 62 24 96M86 18C82 46 80 66 82 90M84 18C98 14 110 14 124 12M82 50C96 48 104 48 114 46M82 90C98 90 112 86 126 82M184 20C168 6 148 18 150 34C154 54 184 50 184 74C184 94 156 98 144 80",
       "M6 20C14 34 24 44 36 46M58 10C54 40 44 70 20 92M118 14C98 14 88 22 90 34C94 48 104 48 112 48C92 50 84 62 88 78C94 92 112 88 128 78M190 14C166 10 150 24 158 40C166 54 192 56 186 78C180 96 156 92 142 84"]
    : ["M12 92C12 64 14 40 18 12C32 40 48 66 64 88C64 62 66 38 72 8M136 16C104 14 94 48 100 72C108 98 144 96 152 64C158 36 146 14 122 18",
       "M10 88C16 62 18 36 16 14C30 44 46 70 58 92C62 64 64 36 62 10M126 22C98 26 88 60 100 78C116 96 146 84 148 52C150 28 134 14 112 24"];
  return (
    <svg className="scrawl" viewBox="0 0 200 104" role="img" aria-label={yes ? "Yes" : "No"} style={{ rotate: `${(seed * 5) % 13 - 8}deg` }}>
      <path d={ways[seed % 2]} /><path className="twice" d={ways[seed % 2]} />
    </svg>
  );
}

function Stamp({ text }: { text: string }) {
  return <b className="ink">{text}</b>;
}

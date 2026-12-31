import { useState } from "react";
import { type Judge, post, useAction, usePoll } from "./api";
import wall from "./art/newsprint.webp";
import { CutOut, Marker, Row, Stamp } from "./print";
import { ART } from "./looks";
import { link } from "./Masthead";
import "./judge.css";

const FAULTS = [
  { id: "redis_full", label: "Fill up Redis memory", about: "Redis holds new wishes for a moment. Full, it takes no more.", picture: ART.memory },
  { id: "wrong_queue", label: "Send the worker to the wrong queue", about: "The worker is fine. It just waits where nothing arrives.", picture: ART.worker },
  { id: "db_connections", label: "Use up the database connections", about: "Sixty big screens grab every line to the database.", picture: ART.database },
  { id: "stuck_wish", label: "Jam the queue with a broken wish", about: "One wish nobody can read holds up everyone behind it.", picture: ART.letter },
  { id: "surprise", label: "Surprise everyone, even me", about: "One of the four, picked at random. You won't know either.", picture: ART.unknown },
];
const FAKES = [["none", "No fake clue"], ["clock", "Blame the clock"], ["database", "Blame the database"], ["worker", "Say the worker crashed"]];

export function JudgePage() {
  const { data, offline, refresh } = usePoll<Judge>("/api/judge");
  const [hide, setHide] = useState(false);
  const [fake, setFake] = useState("none");
  const [read, setRead] = useState<string | null>(null); // the opened envelope that was put away
  const { run, error, busy } = useAction(refresh);
  if (!data) return <main>{offline ? "The judge service is not reachable." : "Loading…"}</main>;

  const breakIt = (fault: string) => run(() => post("/api/judge/break", { fault, hide_clues: hide, fake_clue: fake }));
  const locked = busy || (data.broken && !data.revealed);
  const secret = !!data.seal && !data.revealed;

  return (
    <main className="judge">
      <img className="behind" src={wall} alt="" />
      <section className="brief paper-1">
        <Row left="For the judge only" right="Look away, engineer" />
        <h1>Break this website.</h1>
        <p>Every choice causes the same trouble: new wishes stop being saved. Only this page knows which one you picked.</p>

        <fieldset disabled={locked}>
          <legend><b>1</b> Set a trap, if you like</legend>
          <div className="chips" role="radiogroup" aria-label="Frame someone innocent with a fake log line">
            {FAKES.map(([id, label]) => (
              <label key={id}><input type="radio" name="fake" value={id} checked={fake === id} onChange={() => setFake(id)} /><span>{label}</span></label>
            ))}
          </div>
          <label className="tick">
            <input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} />
            Hide the best clues, so there is not enough proof
          </label>
        </fieldset>
        <p className="step"><b>2</b> {secret ? "Done. Your choice is sealed." : "Pick what to break"}</p>
        <p className="step"><b>3</b> {secret ? <a href={link("/case")}>Watch the case being solved</a> : "Watch the case being solved"}</p>
        {error && <p role="alert" className="alert">{error}</p>}
        <div className="row">
          <button disabled={busy} onClick={() => run(() => post("/api/judge/reset"))}>Reset the show to 10 minutes before midnight</button>
          <button disabled={busy} onClick={() => run(() => post("/api/judge/clues", { hidden: !data.clues_hidden }))}>
            {data.clues_hidden ? "Give the clues back" : "Hide the best clues"}
          </button>
        </div>
      </section>

      {/* While the envelope is sealed the pages lie face down, so nobody can read the choice off the screen. */}
      <ul className={`choices ${secret ? "down" : ""} ${data.revealed && data.seal !== read ? "told" : ""}`}>
        {FAULTS.map((f, i) => (
          <li key={f.id} className={data.revealed?.fault === f.id && data.seal !== read ? "guilty" : ""}>
            <button disabled={locked} onClick={() => breakIt(f.id)} aria-label={f.label}>
              <span className="front">
                <span className="shot"><img src={f.picture} alt="" /></span>
                <strong>{f.label}</strong>
                <span className="about">{f.about}</span>
                <CutOut text={i === 4 ? "?" : String(i + 1)} label="" />
                <Marker />
              </span>
              <span className="back" aria-hidden><CutOut text="?" label="" /></span>
            </button>
          </li>
        ))}
      </ul>

      {data.seal && data.seal !== read && (
        <section className={`envelope ${secret ? "" : "open"}`} key={data.seal + secret}>
          {data.revealed ? (
            <>
              <Row left="The judge's choice" right="Opened" />
              <h2>{data.revealed.label}</h2>
              {data.revealed.fake_clue && <p>Planted clue: <q>{data.revealed.fake_clue}</q></p>}
              <button className="main" onClick={() => setRead(data.seal)}>Break something else</button>
              <details>
                <summary>Check that it was never changed</summary>
                <p>Take the SHA-256 of this exact text. It gives the code that was shown before the investigation.</p>
                <code>{data.revealed.text}</code><code>{data.seal}</code>
              </details>
            </>
          ) : (
            <>
              <Stamp text="Sealed" />
              <h2>Your choice is in here</h2>
              <p>Open it after the verdict, to see if Prime Suspect got it right.</p>
              <button className="main" disabled={busy} onClick={() => run(() => post("/api/judge/reveal"))}>Open the envelope</button>
              <details><summary>Proof that it can't be swapped</summary><p>This code was made from your choice before the investigation.</p><code>{data.seal}</code></details>
            </>
          )}
        </section>
      )}
    </main>
  );
}

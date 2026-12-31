import { useState } from "react";
import { type Judge, post, useAction, usePoll } from "./api";
import pin from "./art/pin.webp";
import { Lines } from "./Lines";
import { ART } from "./looks";
import "./wall.css";

const FAULTS = [
  { id: "redis_full", label: "Fill up Redis memory", picture: ART.memory },
  { id: "wrong_queue", label: "Send the worker to the wrong queue", picture: ART.worker },
  { id: "db_connections", label: "Use up the database connections", picture: ART.database },
  { id: "stuck_wish", label: "Jam the queue with a broken wish", picture: ART.letter },
  { id: "surprise", label: "Surprise everyone, even me", picture: ART.unknown },
];

export function JudgePage() {
  const { data, offline, refresh } = usePoll<Judge>("/api/judge");
  const [hide, setHide] = useState(false);
  const [fake, setFake] = useState("none");
  const { run, error, busy } = useAction(refresh);
  if (!data) return <main>{offline ? "The judge service is not reachable." : "Loading…"}</main>;

  const breakIt = (fault: string) => run(() => post("/api/judge/break", { fault, hide_clues: hide, fake_clue: fake }));
  const locked = busy || (data.broken && !data.revealed);

  const secret = !!data.seal && !data.revealed;

  return (
    <main className="judge wall">
      <div className="lamp" />
      <section className="card">
        <img className="pin" src={pin} alt="" />
        <Lines text={["Break", "the show."]} />
        <p>Choose any extra trick first, then pick a fault while the engineer looks away. They all make wishes stop. Only this page knows which one you chose.</p>
        <label>
          Frame someone innocent with a fake log line
          <select value={fake} onChange={(e) => setFake(e.target.value)}>
            <option value="none">No fake clue</option>
            <option value="clock">Blame the clock</option>
            <option value="database">Blame the database</option>
            <option value="worker">Say the worker crashed</option>
          </select>
        </label>
        <label className="tick">
          <input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} />
          Hide the best clues, so there is not enough proof
        </label>
        {error && <p role="alert" className="alert">{error}</p>}
        {locked && !busy && <p className="now">The show is broken. Open the envelope or reset to go again.</p>}
        <div className="row">
          <button disabled={busy} onClick={() => run(() => post("/api/judge/clues", { hidden: !data.clues_hidden }))}>
            {data.clues_hidden ? "Give the clues back" : "Hide the best clues"}
          </button>
          <button disabled={busy} onClick={() => run(() => post("/api/judge/reset"))}>
            Reset the show to 10 minutes before midnight
          </button>
        </div>
      </section>

      <div className="table">
        {/* While the envelope is sealed the photos lie face down, so nobody can read the choice off the screen. */}
        <ul className={`prints ${secret ? "down" : ""}`}>
          {FAULTS.map((f) => (
            <li key={f.id} className={data.revealed?.fault === f.id ? "guilty" : ""}>
              <img className="pin" src={pin} alt="" />
              <button disabled={locked} onClick={() => breakIt(f.id)}>
                <span className="front">
                  <span className="print"><img src={f.picture} alt="" /></span>
                  <span className="name">{f.label}</span>
                  <svg className="marker" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
                    <path pathLength="1" vectorEffect="non-scaling-stroke" d="M56 5C24 3 5 22 6 44S30 80 55 78 97 58 94 36 72 6 42 9" />
                  </svg>
                </span>
                <span className="back" aria-hidden>?</span>
              </button>
            </li>
          ))}
        </ul>

        {data.seal && (
          <section className={`envelope ${secret ? "" : "open"}`} key={data.seal}>
            <h2>Sealed envelope</h2>
            {data.revealed ? (
              <div className="letter">
                <strong>{data.revealed.label}</strong>
                {data.revealed.fake_clue && <p>Planted clue: <q>{data.revealed.fake_clue}</q></p>}
                <small>To check it yourself, take the SHA-256 of this exact text:</small>
                <code>{data.revealed.text}</code>
              </div>
            ) : (
              <button className="main" disabled={busy} onClick={() => run(() => post("/api/judge/reveal"))}>Open the envelope</button>
            )}
            <small>This code was made from your choice before the investigation. It cannot be changed afterwards.</small>
            <code>{data.seal}</code>
          </section>
        )}
      </div>
    </main>
  );
}

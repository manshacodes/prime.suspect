import { useState } from "react";
import { type Judge, post, useAction, usePoll } from "./api";

export function JudgePage() {
  const { data, offline, refresh } = usePoll<Judge>("/api/judge");
  const [hide, setHide] = useState(false);
  const [fake, setFake] = useState("none");
  const { run, error, busy } = useAction(refresh);
  if (!data) return <main>{offline ? "The judge service is not reachable." : "Loading…"}</main>;

  const breakIt = (fault: string) => run(() => post("/api/judge/break", { fault, hide_clues: hide, fake_clue: fake }));
  const locked = busy || (data.broken && !data.revealed);

  return (
    <main>
      <h1>Break the show</h1>
      <p>Choose any extra trick first, then pick a fault while the engineer looks away. Both make wishes stop. Only this page knows which one you chose.</p>
      <label>
        Frame someone innocent with a fake log line{" "}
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
      <div className="row">
        <button disabled={locked} onClick={() => breakIt("redis_full")}>Fill up Redis memory</button>
        <button disabled={locked} onClick={() => breakIt("wrong_queue")}>Send the worker to the wrong queue</button>
        <button disabled={locked} onClick={() => breakIt("surprise")}>Surprise everyone, even me</button>
      </div>
      <p role="alert">{error}</p>

      {data.seal && (
        <section>
          <h2>Sealed envelope</h2>
          <p>This code was made from your choice before the investigation. It cannot be changed afterwards.</p>
          <code>{data.seal}</code>
          {data.revealed ? (
            <>
              <p><strong>{data.revealed.label}</strong></p>
              {data.revealed.fake_clue && <p>Planted clue: <q>{data.revealed.fake_clue}</q></p>}
              <p>To check it yourself, take the SHA-256 of this exact text:</p>
              <code>{data.revealed.text}</code>
            </>
          ) : (
            <p><button disabled={busy} onClick={() => run(() => post("/api/judge/reveal"))}>Open the envelope</button></p>
          )}
        </section>
      )}

      <section>
        <h2>Controls</h2>
        <div className="row">
          <button
            disabled={busy}
            onClick={() => run(() => post("/api/judge/clues", { hidden: !data.clues_hidden }))}
          >
            {data.clues_hidden ? "Give the clues back" : "Hide the best clues"}
          </button>
          <button disabled={busy} onClick={() => run(() => post("/api/judge/reset"))}>
            Reset the show to 10 minutes before midnight
          </button>
        </div>
      </section>
    </main>
  );
}

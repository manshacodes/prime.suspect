import { type FormEvent, useEffect, useMemo, useState } from "react";
import { post, type Show, useAction, usePoll } from "./api";
import hall from "./art/clock-hall.webp";
import { Fireworks } from "./Fireworks";
import { Lines } from "./Lines";

export function ShowPage() {
  const { data, offline, refresh } = usePoll<Show>("/api/show", 1500);
  const [now, setNow] = useState(Date.now());
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const { run, error, busy } = useAction(refresh);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);

  // Follow the server's clock, in case this computer's clock is off.
  const skew = useMemo(() => (data ? Date.parse(data.server_time) - Date.now() : 0), [data?.server_time]);

  if (!data) return <main>{offline ? "The show is not reachable." : "Loading the show…"}</main>;

  const left = Math.max(0, Math.ceil((Date.parse(data.midnight_at) - now - skew) / 1000));
  const clock = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;

  const send = (event: FormEvent) => {
    event.preventDefault();
    setSent(false);
    run(async () => {
      await post("/api/show/wishes", { name, message });
      setMessage("");
      setSent(true);
    });
  };

  return (
    <main className="show">
      <section className="hall">
        {/* The picture and the clock hands share one drawing, so the hands stay on the clock at any size. */}
        <svg viewBox="0 0 2400 1800" preserveAspectRatio="xMidYMin slice" aria-hidden>
          <image href={hall} width="2400" height="1800" />
          <defs><linearGradient id="dusk" x2="0" y2="1"><stop stopOpacity="0" /><stop offset="0.16" stopOpacity="0.74" /><stop offset="1" stopOpacity="0.8" /></linearGradient></defs>
          <rect y="1130" width="2400" height="670" fill="url(#dusk)" />
          <path className="hand" d="M1200 555V310" transform={`rotate(${-left / 120} 1200 520)`} strokeWidth="34" />
          <path className="hand" d="M1200 565V175" transform={`rotate(${-left / 10} 1200 520)`} strokeWidth="20" />
        </svg>
        {left === 0 && <Fireworks />}
        <h1 className="floor">
          <span>{left ? "This year ends in" : "Happy new year"}</span>
          <strong>{left ? <>{clock.slice(0, 3)}<em>{clock.slice(3)}</em></> : <>20<em>27</em></>}</strong>
        </h1>
      </section>
      <section className="split wish">
        <div>
          <Lines as="h2" text={twoLines(data.banner)} />
          <form onSubmit={send}>
            <label>Your name <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required /></label>
            <label>Your wish <input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={140} required /></label>
            <button className="main" disabled={busy}>Send wish</button>
          </form>
          <p role="status">{error || (sent && "Sent. It will appear once it is saved.")}</p>
        </div>
        <ul className="wishes">
          {data.wishes.map((w) => (
            <li key={w.id}><q>{w.message}</q> <b>{w.name}</b></li>
          ))}
          {!data.wishes.length && <li>No wishes yet. Be the first.</li>}
        </ul>
      </section>
    </main>
  );
}

/** Splits the banner between two words, so that both lines are about as long. */
function twoLines(text: string): string[] {
  const words = text.split(" ");
  const splits = words.map((_, i) => [words.slice(0, i).join(" "), words.slice(i).join(" ")]);
  const longest = (lines: string[]) => Math.max(...lines.map((l) => l.length));
  return splits.reduce((best, s) => (longest(s) < longest(best) ? s : best)).filter(Boolean);
}

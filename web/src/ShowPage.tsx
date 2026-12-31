import { type CSSProperties, type FormEvent, type PointerEvent, useEffect, useMemo, useState } from "react";
import { post, type Show, useAction, usePoll } from "./api";
import hall from "./art/clock-hall.webp";
import pin from "./art/pin.webp";
import { Lines } from "./Lines";
import { Sky } from "./Sky";
import "./wall.css";

export function ShowPage() {
  const { data, offline, refresh } = usePoll<Show>("/api/show", 1500);
  const [now, setNow] = useState(Date.now());
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const { run, error, busy } = useAction(refresh);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 100);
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
      <section className={`hall ${left ? (left <= 10 ? "last" : "") : "party"}`} onPointerMove={follow}>
        {/* The picture and the clock hands share one drawing, so the hands stay on the clock at any size. */}
        <svg viewBox="0 0 2400 1800" preserveAspectRatio="xMidYMin slice" aria-hidden>
          <image href={hall} width="2400" height="1800" />
          <defs>
            <linearGradient id="dusk" x2="0" y2="1"><stop stopOpacity="0" /><stop offset="0.16" stopOpacity="0.74" /><stop offset="1" stopOpacity="0.8" /></linearGradient>
            <radialGradient id="glow"><stop offset="0.3" stopColor="#fff3d0" stopOpacity="0.75" /><stop offset="1" stopColor="#fff3d0" stopOpacity="0" /></radialGradient>
          </defs>
          <rect y="1130" width="2400" height="670" fill="url(#dusk)" />
          <circle key={left} className="pulse" cx="1200" cy="520" r="760" fill="url(#glow)" />
          <path className="hand" d="M1200 555V310" style={{ rotate: `${-left / 120}deg` }} strokeWidth="34" />
          <path className="hand" d="M1200 565V175" style={{ rotate: `${-left / 10}deg` }} strokeWidth="20" />
          <path className="hand second" d="M1200 610V150" style={{ rotate: `${-left * 6}deg` }} strokeWidth="9" />
          <circle cx="1200" cy="520" r="22" fill="#e30613" />
        </svg>
        <Sky party={left === 0} />
        <h1 className="floor">
          <span>{left ? "This year ends in" : "Happy new year"}</span>
          <strong>
            {(left ? clock : "2027").split("").map((d, i, all) => (
              <i key={`${i}${d}`} className={i >= all.length - 2 ? "red" : ""}>{d}</i>
            ))}
          </strong>
        </h1>
      </section>
      <section className="wall">
        <div className="lamp" />
        <div className="card">
          <img className="pin" src={pin} alt="" />
          <Lines as="h2" text={twoLines(data.banner)} />
          <form onSubmit={send}>
            <label>Your name <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required /></label>
            <label>Your wish <input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={140} required /></label>
            <button className="main" disabled={busy}>Send wish</button>
          </form>
          <p role="status">{error || (sent && "Sent. It will be pinned up once it is saved.")}</p>
        </div>
        <ul className="wishes">
          {data.wishes.map((w) => (
            <li key={w.id} style={{ "--tilt": `${tilt(w.id)}deg` } as CSSProperties}>
              <img className="pin" src={pin} alt="" /><q>{w.message}</q> <b>{w.name}</b>
            </li>
          ))}
          {!data.wishes.length && <li><img className="pin" src={pin} alt="" /><q>No wishes yet. Be the first.</q></li>}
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

/** The same small lean for the same wish every time. */
function tilt(id: string): number {
  return ([...String(id)].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) % 997, 7) * 37 % 90) / 10 - 4.5;
}

/** The hall leans a little towards the mouse, which gives the picture depth. */
function follow(e: PointerEvent<HTMLElement>) {
  const box = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--mx", String((e.clientX - box.left) / box.width - 0.5));
  e.currentTarget.style.setProperty("--my", String((e.clientY - box.top) / box.height - 0.5));
}

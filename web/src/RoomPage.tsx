import { type ReactNode, useEffect, useState } from "react";
import { type Detective, type Show, usePoll } from "./api";
import { cityOf } from "./globe/cities";
import { Globe, type Line } from "./globe/Globe";
import { SAMPLE, link } from "./Masthead";
import { CutOut, Row } from "./print";
import "./room.css";

const ago = (s: number | null | undefined) => (s == null ? "no answer" : s < 1.5 ? "just now" : `${Math.round(s)} s ago`);

/** What the engineer on call looks at: the same calls, as plain facts. In the guided story, onOpen turns to the wall. */
export function RoomPage({ onOpen }: { onOpen?: () => void }) {
  const { data, offline } = usePoll<Detective>("/api/detective");
  const { data: show } = usePoll<Show>("/api/show");
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(timer); }, []);
  if (!data) return <main className="room">{offline ? "Prime Suspect is not reachable." : "Loading…"}</main>;

  const { live } = data;
  const open = data.cases.find((c) => c.state !== "resolved" && c.state !== "closed");
  const down = !data.show_is_healthy || !!open;
  const tests = live?.test_calls ?? [];
  const failed = tests.filter((t) => t.state !== "connected" && t.seconds_ago > 2).length;
  // A test call keeps its line while it moves down the list, so its name comes from when it was made.
  const lines: Line[] = tests.slice(0, 12).filter((t) => t.from_city !== t.to_city).map((t) => ({
    id: `${t.from_city}${t.to_city}${Math.round((now / 1000 - t.seconds_ago) / 4)}`, from: t.from_city, to: t.to_city,
    state: down || t.state === "refused" ? "refused" : t.state,
  }));
  const seen = new Set<string>();
  const left = show ? Math.max(0, Math.ceil((Date.parse(show.midnight_at) - now) / 1000)) : 0;
  const last = tests[0];

  return (
    <main className={`room ${down ? "down" : ""}`}>
      <Globe mood="watch" lines={lines.filter((l) => !seen.has(l.id) && seen.add(l.id))} look={null} midnight={82.5 + left / 240} alarm={down} />
      <header>
        {onOpen && <b className="where">The control room</b>}
        <h1>{down ? "Calls are down." : "All quiet."}</h1>
        <p>{down ? `${failed} of the last ${tests.length} test calls did not connect.` : "Prime Suspect places a test call every 2 seconds. If they stop connecting, it opens a case by itself."}</p>
        {!SAMPLE && !down && !onOpen && (
          <form action="/website">
            <label htmlFor="address">Or investigate any website</label>
            <input id="address" name="address" placeholder="example.com" required autoComplete="off" /> <button>Check it</button>
          </form>
        )}
      </header>

      <section className="parts">
        <h2>The website, right now</h2>
        <Part name="Web server" bad={!!live?.web?.status && live.web.status >= 400} value={live?.web?.status ? `${live.web.status} ${live.web.status < 400 ? "OK" : "refused"}` : null}>Last test call {ago(live?.web?.seconds_ago)}</Part>
        <Part name="Redis memory" value={live?.redis?.used_mb != null ? `${live.redis.used_mb} of ${live.redis.limit_mb} MB` : null} full={live?.redis ? (live.redis.used_mb ?? 0) / (live.redis.limit_mb || 1) : 0} />
        <Part name="Call queue" bad={(live?.queue?.waiting ?? 0) > 5} value={live?.queue?.waiting != null ? `${live.queue.waiting} waiting` : null} />
        <Part name="Worker" value={live?.worker ? ago(live.worker.seconds_ago) : null}>Last sign of life</Part>
        <Part name="Database" value={live?.database?.used != null ? `${live.database.used} of ${live.database.limit}` : null} full={live?.database ? (live.database.used ?? 0) / (live.database.limit || 1) : 0}>Connections in use</Part>
      </section>

      <section className="log">
        <h2>Test calls</h2>
        <ul>
          {tests.slice(0, 5).map((t, i) => (
            <li key={i} className={t.state === "connected" || t === last ? "" : "bad"}>
              <span>{cityOf(t.from_city).name} to {cityOf(t.to_city).name}</span> <b>{t.state === "connected" ? "connected" : t.state === "refused" ? "refused" : t === last && !down ? "calling" : "no answer"}</b>
            </li>
          ))}
        </ul>
        <h2>Solved so far</h2>
        <ul>
          {data.saved_checks.slice(-3).reverse().map((s) => <li key={s.id}>{onOpen ? s.cause : <a href={link("/case")}>{s.cause}</a>}</li>)}
          {!data.saved_checks.length && <li>Nothing yet. A solved case is remembered here.</li>}
        </ul>
      </section>

      {open && (
        <a className="extra" href={link("/case")} key={open.id} onClick={(e) => { if (onOpen) { e.preventDefault(); onOpen(); } }}>
          <Row left="Late extra" right={new Date(open.opened_at).toLocaleTimeString([], { hour12: false })} />
          <strong>{open.symptom}</strong>
          <span className="lead">Prime Suspect is on the case. Every part of the website is a suspect.</span>
          <span className="go">Open the case</span>
          <CutOut text={String(open.id)} label={`Case ${open.id}`} />
        </a>
      )}
    </main>
  );
}

function Part({ name, value, bad, full, children }: { name: string; value: string | null; bad?: boolean; full?: number; children?: ReactNode }) {
  return (
    <div className={`part ${bad || (full ?? 0) >= 1 ? "bad" : ""}`}>
      <b>{name}</b><i>{value ?? "no answer"}</i>
      {full !== undefined && <span className="bar"><s style={{ width: `${Math.min(100, full * 100)}%` }} /></span>}
      {children && <small>{children}</small>}
    </div>
  );
}

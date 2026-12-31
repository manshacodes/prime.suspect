import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { type Call, post, type Show, usePoll } from "./api";
import { Countdown } from "./Countdown";
import { CITIES, cityOf } from "./globe/cities";
import { Globe, type Line } from "./globe/Globe";
import { ROUTE, whereOn } from "./globe/route";
import "./show.css";

/** The name of the public website. Change it here. */
export const SITE = "Ring In";

type Mine = { id: string | null; name: string; to: string; from_city: string; to_city: string; since: number };

export function ShowPage() {
  const { data, offline, refresh } = usePoll<Show>("/api/show", 1000);
  const [now, setNow] = useState(Date.now());
  const [name, setName] = useState("");
  const [to, setTo] = useState("Mum");
  const [from, setFrom] = useState("delhi");
  const [toCity, setToCity] = useState("london");
  const [pick, setPick] = useState<"from" | "to">("to"); // which end a click on the globe fills in
  const [mine, setMine] = useState<Mine | null>(null);
  const [error, setError] = useState("");
  const trying = useRef(false);
  // How far down the page we are, from 0 to 1. The globe reads it on every frame.
  const trip = useRef(0);
  const [stop, setStop] = useState(-1);
  useEffect(() => {
    const scroll = () => {
      const far = document.documentElement.scrollHeight - innerHeight;
      trip.current = far > 0 ? scrollY / far : 0;
      setStop(whereOn(trip.current).stop);
    };
    addEventListener("scroll", scroll, { passive: true });
    return () => removeEventListener("scroll", scroll);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, []);
  // Follow the server's clock, in case this computer's clock is off.
  const skew = useMemo(() => (data ? Date.parse(data.server_time) - Date.now() : 0), [data?.server_time]);

  const connected = !!mine?.id && !!data?.calls.some((c) => c.id === mine.id);
  const waited = mine && !connected ? (now - mine.since) / 1000 : 0;

  const dial = async (call: Mine) => {
    if (trying.current) return;
    trying.current = true;
    try {
      const { id } = await post<{ id: string }>("/api/show/calls", { name: call.name, to: call.to, from_city: call.from_city, to_city: call.to_city });
      setMine((m) => (m && m.since === call.since ? { ...m, id } : m));
      refresh();
    } catch { /* The line is down. The page keeps calling, as a phone would. */ }
    trying.current = false;
  };
  // A refused call was never stored, so it is sent again until it gets through.
  useEffect(() => {
    if (!mine || mine.id) return;
    const timer = setInterval(() => dial(mine), 2500);
    return () => clearInterval(timer);
  }, [mine]);

  if (!data) return <main className="show">{offline ? "The website is not reachable." : "Loading…"}</main>;

  const left = Math.max(0, Math.ceil((Date.parse(data.midnight_at) - now - skew) / 1000));
  const clock = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;

  const call = (event: FormEvent) => {
    event.preventDefault();
    if (from === toCity) return setError("Pick two different cities, so there is a line to light up.");
    setError("");
    const next: Mine = { id: null, name: name.trim(), to: to.trim(), from_city: from, to_city: toCity, since: Date.now() };
    setMine(next);
    if (stop >= 0) scrollTo({ top: 0, behavior: "smooth" });
    dial(next);
  };

  const lines: Line[] = data.calls.filter((c) => c.id !== mine?.id && c.from_city !== c.to_city).slice(0, 14).map((c: Call) => ({ id: c.id, from: c.from_city, to: c.to_city, state: "connected" }));
  if (mine) lines.push({ id: `mine${mine.since}`, from: mine.from_city, to: mine.to_city, state: connected ? "connected" : "calling", mine: true });

  const cities = (value: string, set: (id: string) => void, end: "from" | "to", label: string) => (
    <select aria-label={label} value={value} onFocus={() => setPick(end)} onChange={(e) => set(e.target.value)}>
      {[...CITIES].sort((a, b) => a.name.localeCompare(b.name)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  );

  return (
    <main className={`show ${left ? "" : "party"} ${stop >= 0 && !mine ? "away" : ""}`}>
     <div className="sky">
      <Globe trip={trip}
        mood="party" lines={lines} look={mine ? [mine.from_city, mine.to_city] : null} party={!left}
        midnight={82.5 + left / 240} // the sun of India's clock: one degree every four minutes
        onCity={(c) => { if (mine) return; (pick === "from" ? setFrom : setToCity)(c.id); setPick(pick === "from" ? "to" : "from"); }}
      />
      <h1>
        <span>{left ? "Midnight reaches India in" : "Happy New Year"}</span>
        <Countdown text={left ? clock : "2027"} />
        <span className="unseen">{left ? clock : "2027"}</span>
      </h1>

      {mine ? (
        <section className={`dial ${connected ? "through" : ""}`} aria-live="polite">
          <h2>{connected ? `Happy New Year, ${mine.to}!` : `Calling ${mine.to}...`}</h2>
          <p>
            {connected ? `${cityOf(mine.from_city).name} and ${cityOf(mine.to_city).name} are connected.`
              : waited > 7 ? "This is taking too long. Something is wrong on our side." : `${cityOf(mine.from_city).name} to ${cityOf(mine.to_city).name}`}
          </p>
          <button type="button" onClick={() => setMine(null)}>{connected ? "Call someone else" : "Hang up"}</button>
        </section>
      ) : (
        <form className="dial" onSubmit={call}>
          <p className="say">
            I'm <input aria-label="Your name" placeholder="your name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required size={Math.max(9, name.length)} />
            {" "}in {cities(from, setFrom, "from", "Your city")}, calling{" "}
            <input aria-label="Who you are calling" value={to} onChange={(e) => setTo(e.target.value)} maxLength={40} required size={Math.max(4, to.length)} />
            {" "}in {cities(toCity, setToCity, "to", "Their city")}
          </p>
          <button className="ring">Call home</button>
          <small role="status">{error || "Or tap a city on the globe. This is a demo call, so no real phone rings."}</small>
        </form>
      )}
      <p className="hint" aria-hidden>Scroll to follow midnight around the world</p>
      {stop >= 0 && !mine && <Stop key={stop} at={stop} left={left} call={(id) => { setToCity(id); scrollTo({ top: 0, behavior: "smooth" }); }} />}
      {stop >= 0 && !mine && <ol className="stops" aria-hidden>{ROUTE.map((r, i) => <li key={r.id} className={i <= stop ? "past" : ""} />)}</ol>}
     </div>
    </main>
  );
}

/** One city on the way: what its clock says, compared with the clock in India. */
function Stop({ at, left, call }: { at: number; left: number; call: (id: string) => void }) {
  const { id, hours } = ROUTE[at];
  const city = cityOf(id).name;
  const to = left + (5.5 - hours) * 3600; // seconds until midnight there
  const day = ((86400 - to) % 86400 + 86400) % 86400;
  const span = (s: number) => {
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return h ? `${h} h ${m} min` : `${m} min ${Math.floor(s % 60)} s`;
  };
  return (
    <section className="stop" aria-live="polite">
      <p>{to <= 0 ? "Already 2027" : "Still 2026"}</p>
      <h2>{city}</h2>
      <time>{String(Math.floor(day / 3600)).padStart(2, "0")}:{String(Math.floor((day % 3600) / 60)).padStart(2, "0")}</time>
      <p>{to <= 0 ? `The new year got here ${span(-to)} ago.` : `Midnight gets here in ${span(to)}.`}</p>
      <button type="button" onClick={() => call(id === "delhi" ? "mumbai" : id)}>Call {id === "delhi" ? "someone here" : city}</button>
    </section>
  );
}

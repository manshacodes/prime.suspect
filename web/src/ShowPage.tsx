import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { type Call, post, type Show, usePoll } from "./api";
import { Countdown } from "./Countdown";
import { CITIES, cityOf } from "./globe/cities";
import { Globe, type Line } from "./globe/Globe";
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
    <main className={`show ${left ? "" : "party"}`}>
      <Globe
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
    </main>
  );
}

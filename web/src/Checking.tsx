import { type CSSProperties, useEffect, useState } from "react";
import hall from "./art/hall.webp";
import wall from "./art/newsprint.webp";
import { ART } from "./looks";
import { CutOut, Row, Stamp } from "./print";
import type { SiteCase, SiteStep } from "./website";

type Stop = { id: string; name: string; asks: string; picture: string; steps: string[] };
const STOPS: Stop[] = [
  { id: "domain", name: "Domain", asks: "Is the name still registered?", picture: ART.unknown, steps: ["registration"] },
  { id: "dns", name: "DNS", asks: "Does the name lead anywhere?", picture: ART.worker, steps: ["names"] },
  { id: "server", name: "Server", asks: "Is anyone home?", picture: ART.database, steps: ["servers", "second_look"] },
  { id: "certificate", name: "Certificate", asks: "Can we trust it?", picture: ART.letter, steps: ["certificate"] },
  { id: "site", name: "Page", asks: "Does the page open?", picture: ART.web, steps: ["page", "plain_door"] },
  { id: "speed", name: "Speed", asks: "Is it quick?", picture: ART.clock, steps: ["page"] },
  { id: "press", name: "Tavily", asks: "What does the web know?", picture: hall, steps: ["known_trouble", "docs"] },
];
const LINE = 380, READ = 1000; // milliseconds: one new line, and time to read a finished sheet. A suspect gets longer

/** What one stop has seen so far. Everything comes from the real check; nothing is filled in here. */
function look(c: SiteCase | undefined, stop: Stop) {
  const steps = (c?.steps ?? []).filter((s) => stop.steps.includes(s.id));
  if (stop.id === "speed") {
    const speed = steps.find((s) => s.speed)?.speed;
    return { lines: speed ? [`First answer in ${speed.seconds} s`, "Up to 1.8 s is fine"] : [], mark: speed?.mark ?? null, seconds: null, state: speed ? "done" : gone(c, stop) ? "skipped" : "waiting" };
  }
  const running = steps.some((s) => s.state === "running");
  const marks = steps.map((s) => s.mark);
  return {
    lines: steps.flatMap((s) => (s.state === "missing" ? [...s.lines, "No answer to this check"] : s.lines)),
    mark: marks.includes("bad") ? "bad" as const : marks.includes("clear") ? "clear" as const : null,
    seconds: running || !steps.length ? null : steps.reduce((sum, s) => sum + (s.seconds ?? 0), 0),
    state: !steps.length ? (gone(c, stop) ? "skipped" : "waiting") : running ? "waiting" : "done",
  };
}

/** True once it is certain that this stop is not needed: a later one has started, or the case is closed. */
function gone(c: SiteCase | undefined, stop: Stop) {
  if (!c) return false;
  const later = STOPS.slice(STOPS.indexOf(stop) + 1).flatMap((s) => s.steps).filter((s) => !stop.steps.includes(s));
  const over = c.steps.some((s: SiteStep) => later.includes(s.id) && s.id !== "names");
  return over || !!c.closed_at;
}

/** Follows the real checks, one sheet at a time. A fast check still stays long enough to be read. */
export function Checking({ c, done }: { c?: SiteCase; done: () => void }) {
  const [at, setAt] = useState(0);
  const [shown, setShown] = useState(0);
  const stops = STOPS.map((s) => look(c, s));
  const now = stops[at];
  const told = now.state === "done" && shown >= now.lines.length;

  useEffect(() => {
    if (c?.state === "failed") return done();
    const next = () => { if (at === STOPS.length - 1) done(); else { setAt(at + 1); setShown(0); } };
    const wait = shown < now.lines.length ? LINE : now.state === "done" ? (now.mark === "bad" ? READ * 2.2 : READ) : now.state === "skipped" ? 0 : null;
    if (wait === null) return;
    const timer = setTimeout(shown < now.lines.length ? () => setShown(shown + 1) : next, wait);
    return () => clearTimeout(timer);
  }, [at, shown, now.lines.length, now.state, c?.state]);

  return (
    <main className="checking" style={{ "--at": at } as CSSProperties}>
      <img className="behind" src={wall} alt="" />
      <p className="looking-at"><span>Now investigating</span><b>{c?.host ?? "Opening the case"}</b></p>

      {STOPS.map((stop, i) => {
        const seen = stops[i], here = i === at;
        const finished = here ? told : i < at && seen.state === "done";
        return (
          <article key={stop.id} aria-hidden={!here} style={{ "--i": i } as CSSProperties}
            className={`sheet-now ${here ? "here" : ""} ${finished ? "told" : ""} ${seen.mark ?? ""}`}>
            <div className="shot">
              <img src={stop.picture} alt="" />
              {here && !told && <Lens />}
            </div>
            <div aria-live={here ? "polite" : undefined}>
              <Row left={`Check ${i + 1} of ${STOPS.length}`} right={finished && seen.seconds !== null ? `${seen.seconds.toFixed(1)} s` : ""} />
              <h2>{stop.asks}</h2>
              <ul>
                {(here ? seen.lines.slice(0, shown) : i < at ? seen.lines : []).map((line, n) => <li key={n}>{line}</li>)}
                {here && now.state === "waiting" && shown >= now.lines.length && <li className="looking" />}
              </ul>
            </div>
            <CutOut text={String(i + 1)} label="" />
            {finished && <Stamp text={seen.mark === "clear" ? "Cleared" : seen.mark === "bad" ? "Suspect" : stop.id === "press" ? "Noted" : "Unclear"} />}
          </article>
        );
      })}

      <ol className="trail">
        {STOPS.map((stop, i) => (
          <li key={stop.id} className={i === at ? "now" : i < at ? `seen ${stops[i].mark ?? ""} ${stops[i].state === "skipped" ? "skipped" : ""}` : ""}>{stop.name}</li>
        ))}
      </ol>
      {c?.closed_at && <button className="skip" onClick={done}>Skip to the verdict</button>}
    </main>
  );
}

const Lens = () => (
  <svg className="lens" viewBox="0 0 120 120" aria-hidden>
    <path d="M74 74L112 112" stroke="#f4f0e6" strokeWidth="17" strokeLinecap="round" /><path d="M76 76L111 111" stroke="#e30613" strokeWidth="11" strokeLinecap="round" />
    <circle cx="46" cy="46" r="39" fill="#ffffff3d" stroke="#f4f0e6" strokeWidth="12" /><circle cx="46" cy="46" r="39" fill="none" stroke="#1f1a1c" strokeWidth="6" />
  </svg>
);

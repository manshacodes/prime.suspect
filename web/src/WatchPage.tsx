import { type FormEvent, useEffect, useRef, useState } from "react";
import { post, useAction, usePoll } from "./api";
import wall from "./art/newsprint.webp";
import { ART } from "./looks";
import { link, SAMPLE } from "./Masthead";
import { Row, Stamp } from "./print";
import type { Watched, Watching } from "./watch";
import { LINEUP } from "./WebsitePage";
import type { SiteCase } from "./website";
import "./website.css";
import "./watch.css";

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
const TAPE = 44; // how many looks fit on the paper tape

/** The seconds until or since a moment, on the server's own clock. */
function useServerClock(now: string | undefined) {
  const ahead = useRef(0);
  const [, tick] = useState(0);
  useEffect(() => { if (now) ahead.current = Date.parse(now) - Date.now(); }, [now]);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(t); }, []);
  return (iso: string) => (Date.parse(iso) - Date.now() - ahead.current) / 1000;
}
function long(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s` : `${Math.floor(s / 3600)} h ${Math.floor(s / 60) % 60} min`;
}

export function WatchPage() {
  const { data, offline, refresh } = usePoll<Watching>("/api/website/watched", 700);
  const { run, error, busy } = useAction(refresh);
  const [address, setAddress] = useState("");
  const until = useServerClock(data?.now);
  // Websites that are down come first, then the practice site, then the rest.
  const place = (s: Watched) => (s.practice ? 1 : s.state === "down" ? 0 : 2);
  const sites = [...(data?.sites ?? [])].sort((a, b) => place(a) - place(b));
  const yours = sites.filter((s) => !s.practice);
  const down = sites.filter((s) => s.state === "down");
  const doubt = sites.find((s) => s.hunch && s.hunch !== "up" && s.state !== "down");
  const name = (s: Watched) => (s.practice ? "The practice site" : s.host);

  useEffect(() => {
    const plain = document.title;
    if (down.length) document.title = `DOWN: ${down.map((s) => s.host).join(", ")}`;
    return () => { document.title = plain; };
  }, [down.map((s) => s.host).join()]);

  // For a minute after a recovery the front page says so.
  const back = sites.find((s) => s.state === "up" && s.case?.watched?.recovered_at && until(s.case.watched.recovered_at) > -60);
  const headline = offline && !data ? "The line is dead."
    : down.length > 1 ? `${down.length} sites are down.` : down.length ? `${down[0].practice || down[0].host.length < 14 ? name(down[0]) : "Your site"} is down.`
    : doubt ? "Something is wrong." : back ? "It is back up." : yours.length ? "All quiet." : "Be the first to know.";
  const says = offline && !data ? "Prime Suspect is not reachable, so nothing can be shown."
    : down.length ? "Nobody had to report it. The same trouble showed up twice, so a case opened by itself."
    : doubt ? `One look at ${doubt.practice ? "the practice site" : doubt.host} went wrong. We look again before we call it.`
    : back ? `${name(back)} answers again. Two good looks in a row say so.`
    : yours.length ? "We keep looking. When something breaks, a case opens here by itself."
    : "Give us your website. We look at it every few minutes, and open the case ourselves when it breaks.";

  const add = (e: FormEvent) => {
    e.preventDefault();
    run(async () => { await post("/api/website/watched", { address }); setAddress(""); });
  };
  return (
    <main className="website watch">
      <img className="behind" src={wall} alt="" />
      <section className="front-page">
        <Row left="The watch" right="Day and night" />
        <div aria-live="polite">
          <h1 key={headline} className={/[^ ]{9}|.{17}/.test(headline) ? "long" : ""}>{headline}</h1>
          <p className="meaning">{says}</p>
        </div>
        <form onSubmit={add}>
          <label htmlFor="address">Watch a website</label>
          <div><input id="address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="yourwebsite.com" required autoComplete="off" autoCapitalize="none" spellCheck={false} />
            <button className="main" disabled={busy}>Watch it</button></div>
          {error && <p role="alert" className="alert">{error}</p>}
        </form>
        <ul className="terms">
          <li>One look every {Math.round((data?.every ?? 300) / 60)} minutes, from outside.</li>
          <li>One bad look is no alarm. It must happen twice.</li>
          <li>Fixed checks, no AI. Tavily searches only when a site breaks.</li>
        </ul>
      </section>

      <ol className="wires">
        {sites.map((s) => <Wire key={s.id} s={s} until={until} watching={data!} act={run} busy={busy} />)}
        {data && !yours.length && <li className="slot"><label htmlFor="address"><strong>Your website here</strong><span>Type its address on the left. Up to {data.limit} at once.</span></label></li>}
      </ol>
    </main>
  );
}

type Act = (work: () => Promise<unknown>) => Promise<void>;

/** One watched website: its paper tape of real looks, its log, and its case when it breaks. */
function Wire({ s, until, watching, act, busy }: { s: Watched; until: (iso: string) => number; watching: Watching; act: Act; busy: boolean }) {
  const doubt = s.hunch && s.hunch !== "up" && s.state !== "down";
  const guilty = s.state === "down" ? s.case?.verdict?.suspects.find((x) => x.status === "guilty")?.id : undefined;
  const picture = LINEUP.find((l) => l.id === guilty)?.picture ?? ART.web;
  const word = s.state === "down" ? "Down" : doubt ? "Looking again" : s.state === "first" ? "First look" : s.state === "unsure" ? "Can't tell" : "Up";
  const log = s.events.filter((e) => e.kind !== "warning" && e.kind !== "unsure"); // those two have their own box below
  const back = s.state === "up" && !!s.case?.watched?.recovered_at;
  return (
    <li className={`wire ${s.state} ${doubt ? "doubt" : ""} ${guilty ? "guilty" : ""}`}>
      <div className="top">
        <span className="shot"><img key={picture} src={picture} alt="" />{back && <Stamp text="Back up" />}</span>
        <div className="who-is">
          <h2>{s.practice ? "Practice site" : s.host}</h2>
          <p className="pulse"><b>{word}</b>{" "}
            {s.state === "down" && s.down_since ? `for ${long(-until(s.down_since))}`
              : s.checking || !s.next_at ? "looking now" : `next look in ${long(until(s.next_at))}`}
          </p>
          <Tape s={s} />
        </div>
        <ol className="night-log" aria-label="What happened">
          {log.slice(-3).reverse().map((e) => <li key={e.at + e.kind} className={e.kind}><time>{clock(e.at)}</time> {e.text}</li>)}
        </ol>
      </div>
      {s.warnings.map((w) => <p key={w} className="early"><b>Early warning</b> {w}</p>)}
      {s.unsure && <p className="early"><b>Can't tell</b> {s.unsure}</p>}
      <div className={`unfold ${s.state === "down" ? "open" : ""}`} aria-hidden={s.state !== "down"}><div>{s.case && <Opened c={s.case} />}</div></div>
      {back && <p className="was"><a href={link(`/website?case=${s.case!.id}`)}>Read the last case</a> {s.case!.verdict?.headline}. Back up at {clock(s.case!.watched!.recovered_at!)}.</p>}
      {s.practice ? (
        <div className="break-it">
          <button className="main" disabled={busy || !watching.practice.fault} onClick={() => act(() => post("/api/website/practice", { fault: null }))}>Repair it</button>
          <p><strong>{watching.practice.fault ? "You broke it." : "Go on, break it."}</strong> Our own small server, really broken. We look every {Math.round(s.every)} seconds here, so that you don't have to wait.</p>
          <div>
            {watching.practice.faults.map((f) => (
              <button key={f.id} disabled={busy} aria-pressed={watching.practice.fault === f.id} onClick={() => act(() => post("/api/website/practice", { fault: f.id }))}>{f.label}</button>
            ))}
          </div>
        </div>
      ) : (
        <p className="foot">
          <a href={link(`/website?address=${encodeURIComponent(s.url)}`)}>Check it in full now</a>
          <button onClick={() => act(async () => { const a = await fetch(`/api/website/watched/${s.id}`, { method: "DELETE" }); if (!a.ok) throw new Error("That did not work. Please try again."); })}>Stop watching</button>
        </p>
      )}
    </li>
  );
}

/** Every mark is one look that really happened: its height is how long the answer took. */
function Tape({ s }: { s: Watched }) {
  const shown = s.checks.slice(-TAPE);
  return (
    <div className="tape" role="img" aria-label={`${s.total} looks so far`}>
      <span className="count">{s.total === 1 ? "1 look" : `${s.total} looks`}</span>
      {shown.map((c) => (
        <i key={c.at} className={c.ok === null ? "odd" : c.ok ? "" : "bad"} title={`${clock(c.at)}: ${c.ok === null ? "not settled" : c.ok ? `answered in ${c.seconds} s` : "trouble"}`}
          style={{ height: c.ok === false ? "86%" : `${Math.min(74, 24 + 28 * (c.seconds ?? 0))}%` }} />
      ))}
      <em className={s.checking ? "on" : ""} />
    </div>
  );
}

/** The case that opened by itself: first what it is looking at, then cause, proof and next steps. */
function Opened({ c }: { c: SiteCase }) {
  const v = c.verdict, guilty = v?.suspects.find((x) => x.status === "guilty");
  if (!v) return (
    <div className="opened">
      <Row left="A case is open" right={clock(c.opened_at)} />
      <ol className="live">{c.steps.slice(-4).map((s) => <li key={s.id}>{s.about}: {s.state === "running" ? "looking..." : s.lines.at(-1) ?? "no answer"}</li>)}</ol>
    </div>
  );
  const guides = c.docs?.results ?? [], reports = c.known_trouble?.results ?? [];
  const searching = c.tavily && !c.closed_at;
  return (
    <div className="opened">
      <Row left="This case opened by itself" right={clock(c.opened_at)} />
      <h3>{v.headline}</h3>
      <div className="three">
        <div><h4>{v.certainty === "proved" ? "Cause, proved" : v.certainty === "likely" ? "Cause, likely" : "What we know"}</h4><p>{guilty?.proof ?? v.meaning}</p>{v.who && <p>Who can fix it: <b>{v.who.toLowerCase()}</b>.</p>}</div>
        <div><h4>What to do</h4><ol>{v.steps.slice(0, 3).map((x) => <li key={x}>{x}</li>)}</ol></div>
        <div><h4>Found by Tavily</h4>
          {!c.tavily ? <p>Tavily is not connected, so there was no web search.</p>
            : [...reports, ...guides].length ? <ul>{[...reports, ...guides].slice(0, 3).map((r) => <li key={r.url}><a href={r.url} target="_blank" rel="noreferrer">{r.title}</a></li>)}</ul>
            : <p>{searching ? "Searching the web for the fix..." : "No useful page this time."}</p>}
        </div>
      </div>
      <p className="follow"><a className="go-report" href={link(`/website?case=${c.id}`)}>Open the case</a>{!SAMPLE && c.closed_at && <a href={link(`/report?site=${c.id}`)}>Write the report</a>}</p>
    </div>
  );
}

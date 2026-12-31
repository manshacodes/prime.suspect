import { type FormEvent, useEffect, useState } from "react";
import { usePoll } from "./api";
import wall from "./art/newsprint.webp";
import { ART } from "./looks";
import { link } from "./Masthead";
import { CutOut, Marker, Row, Stamp } from "./print";
import { BLIND, type Found, type SiteCase } from "./website";
import "./website.css";

const LINEUP = [
  { id: "domain", name: "The domain name", asks: "Is it still registered?", picture: ART.unknown },
  { id: "dns", name: "The address book (DNS)", asks: "Does the name lead to a server?", picture: ART.worker },
  { id: "server", name: "The server", asks: "Does anyone open the door?", picture: ART.database },
  { id: "certificate", name: "The security certificate", asks: "Is it valid, and for this name?", picture: ART.letter },
  { id: "site", name: "The website's own program", asks: "Does the page really open?", picture: ART.web },
  { id: "speed", name: "The speed", asks: "How long is the first answer?", picture: ART.clock },
];
// badssl.com is a public site that is broken on purpose, so that tools like this one can be tried.
const BROKEN = ["expired.badssl.com", "wrong.host.badssl.com", "self-signed.badssl.com"];
const STAMPS = { problem: "Found", warning: "Watch out", not_sure: "Not sure", healthy: "All clear", failed: "Failed", investigating: "" };
const LOST = "This case is no longer kept. Please check the website again.";

export function WebsitePage() {
  const asked = new URLSearchParams(location.search);
  const [address, setAddress] = useState(asked.get("address") ?? "");
  const [id, setId] = useState(asked.get("case"));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const check = async (typed: string) => {
    setBusy(true);
    setError("");
    setAddress(typed);
    try {
      const answer = await fetch("/api/website", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address: typed }),
      });
      const body = await answer.json().catch(() => null);
      if (!answer.ok) throw new Error(typeof body?.detail === "string" ? body.detail : "That did not work. Please try again.");
      setId(body.id);
      // Keep the case in the address, so a reload or the back button returns to it instead of checking again.
      history.replaceState(null, "", `/website?case=${body.id}`);
    } catch (e) {
      setId(null);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => { if (address && !id) check(address); }, []); // the control room's door opens /website?address=

  const form = (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); check(address); }}>
      <label htmlFor="address">Website address</label>
      <div><input id="address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="example.com" required autoComplete="off" autoCapitalize="none" spellCheck={false} />
        <button className="main" disabled={busy}>Check it</button></div>
      {error && <p role="alert" className="alert">{error}</p>}
      <p className="try">Broken on purpose: {BROKEN.map((b) => <button type="button" key={b} disabled={busy} onClick={() => check(b)}>{b}</button>)}</p>
    </form>
  );
  return id ? <Investigation key={id} id={id} form={form} /> : <Page form={form} />;
}

function Investigation({ id, form }: { id: string; form: React.ReactNode }) {
  const { data, offline } = usePoll<SiteCase>(`/api/website/${id}`, 700);
  return <Page c={data ?? undefined} form={form} lost={offline && !data} />;
}

function Page({ c, form, lost }: { c?: SiteCase; form: React.ReactNode; lost?: boolean }) {
  const v = c?.verdict;
  const working = c?.state === "investigating";
  const headline = lost ? "Case lost." : c?.state === "failed" ? "We hit a problem." : v ? v.headline : c ? "Who did it?" : "Is it down?";
  return (
    <main className="website">
      <img className="behind" src={wall} alt="" />
      <section className="front-page" aria-live="polite">
        <Row left="Any website" right={v ? "" : "Seen from outside"} />
        <h1 key={headline} className={headline.length > 24 ? "long" : ""}>{headline}</h1>
        {c && <p className="host">{c.host}, {new Date(c.opened_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })}</p>}
        <p className="meaning">
          {lost ? LOST : c?.state === "failed" ? "The checks stopped because of an error on our side. Please try again."
            : v ? v.meaning : c ? "Every part between you and this website is a suspect. We are checking them one by one."
            : "Paste any website. Prime Suspect checks every part of the way to it, and shows you who is guilty, with proof."}
        </p>
        {form}
        {v && <Stamp key={c!.state} text={STAMPS[c!.state]} />}
      </section>

      <ul className={`lineup ${v ? "told" : ""}`}>
        {LINEUP.map((s, i) => {
          const found = v?.suspects.find((x) => x.id === s.id);
          return (
            <li key={s.id} className={found ? { guilty: "guilty", cleared: "cleared", unknown: "unknown" }[found.status] : ""}>
              <span className="shot"><img src={s.picture} alt="" /></span>
              <strong>{s.name}</strong>
              <span className="about">{found && <b>{{ guilty: "Guilty. ", cleared: "Cleared. ", unknown: "Not settled. " }[found.status]}</b>}{found?.proof ?? s.asks}</span>
              <CutOut text={String(i + 1)} label="" />
              <Marker />
            </li>
          );
        })}
      </ul>

      <section className="bottom">
        <div>
          <h2>What we checked</h2>
          {c ? (
            <ol className="steps">
              {c.steps.map((s) => (
                <li key={s.id} className={s.state}><span>{s.about}</span> <b>{s.state === "running" ? "now" : s.state === "missing" ? "no answer" : `${s.seconds} s`}</b></li>
              ))}
            </ol>
          ) : <p>Real checks, made when you press the button: name, server, certificate, page and speed. No AI is used here, and we only look. Private addresses are refused.</p>}
        </div>
        <div>
          <h2>{v?.who ? "Who can fix it" : "How sure is it?"}</h2>
          {v?.who && <p className="who">{v.who}</p>}
          {c && v && !working && <a className="go-report" href={link(`/report?site=${c.id}`)}>Write the report</a>}
          <p>{v?.certainty === "proved" ? "Proved by the readings above." : v?.certainty === "likely" ? "Likely. It fits what we saw, but we saw it from one place." : v ? "" : "It says \"proved\", \"likely\" or \"not sure yet\", and never guesses."}</p>
          {!!v?.missing.length && <p>Still missing: {v.missing.join(" ")}</p>}
          <small>{BLIND}</small>
        </div>
        <div>
          <h2>What to do</h2>
          {v && !v.steps.length ? <p>Check it again in a few minutes.</p> : v ? <ul>{v.steps.map((s) => <li key={s}>{s}</li>)}</ul> : <p>You get clear next steps, and a one-page report to send to whoever can fix it.</p>}
        </div>
        <div>
          <h2>Found by Tavily</h2>
          {!c ? <p>Tavily searches the web for a known outage, and for the official way to fix what we find.</p>
            : !c.tavily ? <p>Tavily is not connected, so there was no web search.</p>
            : working ? <p>Waiting for the verdict…</p>
            : <><Links title="Live reports" found={c.known_trouble} none="No page about an outage at this website this week." /><Links title="How to fix it" found={c.docs} /></>}
        </div>
      </section>
    </main>
  );
}

function Links({ title, found, none }: { title: string; found: Found; none?: string }) {
  if (!found?.results.length) return none ? <p>{found ? none : "The search for a known outage failed."}</p> : null;
  return (
    <p><b>{title}:</b>{found.results.slice(0, 2).map((r) => <a key={r.url} href={r.url} target="_blank" rel="noreferrer">{r.title}{r.official && " (official)"}</a>)}</p>
  );
}

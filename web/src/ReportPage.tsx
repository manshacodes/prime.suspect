import { useState } from "react";
import { type Detective, usePoll } from "./api";
import { Row } from "./print";
import { asText, type Report, reportOfCase, reportOfSite } from "./report";
import type { SiteCase } from "./website";
import "./website.css";

/** /report?case=12 for the connected website, /report?site=ID for any other. */
export function ReportPage() {
  // In the sample version the address lives after a #.
  const asked = new URLSearchParams(location.search || location.hash.split("?")[1]);
  const site = asked.get("site"), id = Number(asked.get("case"));
  return site ? <SiteReport id={site} /> : <CaseReport id={id} />;
}

function SiteReport({ id }: { id: string }) {
  const { data, offline } = usePoll<SiteCase>(`/api/website/${id}`, 3000);
  if (!data) return <Missing text={offline ? "This case is no longer kept. Please check the website again." : "Loading…"} />;
  return data.verdict && data.closed_at ? <Sheet report={reportOfSite(data)} /> : <Missing text="This website is still being checked." />;
}

function CaseReport({ id }: { id: number }) {
  const { data, offline } = usePoll<Detective>("/api/detective", 3000);
  if (!data) return <Missing text={offline ? "Prime Suspect is not reachable." : "Loading…"} />;
  const c = data.cases.find((x) => x.id === id) ?? data.cases[0];
  return c ? <Sheet report={reportOfCase(c, data)} /> : <Missing text="There is no case yet." />;
}

const Missing = ({ text }: { text: string }) => <main className="report-page"><p className="empty-report">{text}</p></main>;

function Sheet({ report: r }: { report: Report }) {
  const [copied, setCopied] = useState("");
  const copy = () => navigator.clipboard.writeText(asText(r)).then(() => setCopied("Copied."), () => setCopied("This browser does not allow copying. Select the text instead."));
  return (
    <main className="report-page">
      <article className="report">
        <Row left="Case report" right="Prime Suspect" />
        <h1>{r.title}</h1>
        <p className="lede">{r.lede}</p>
        <dl>{r.facts.map(([k, v]) => <div key={k} style={{ display: "contents" }}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {r.sections.map((s) => (
          <section key={s.title}><h2>{s.title}</h2><ul>{s.items.map((i, n) => <li key={n}>{i}</li>)}</ul></section>
        ))}
        {r.blanks.map((b) => <section key={b}><h2>{b}</h2><p className="blank" /></section>)}
        <footer>{r.footer}</footer>
      </article>
      <aside className="tools">
        <p>Ready to send to whoever can fix it.</p>
        <button className="main" onClick={copy}>Copy the text</button>
        <button onClick={() => print()}>Print or save as PDF</button>
        <p role="status">{copied}</p>
      </aside>
    </main>
  );
}

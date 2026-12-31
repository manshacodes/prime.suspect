/* The case in the guided story, kept calm: one clipping at a time, then the suspects, then the culprit and the one fact that proves it.
   Nothing here is invented. It shows the same case, in the same order, as the full wall on /case. */
import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import type { Case, Detective } from "../api";
import hall from "../art/hall.webp";
import type { Beat } from "../board/story";
import { factNow, plain, yes } from "../facts";
import { pictureOf } from "../looks";
import { Marker, Stamp } from "../print";

const NARROW = "(max-width: 700px)";
function useNarrow() {
  const [narrow, setNarrow] = useState(() => matchMedia(NARROW).matches);
  useEffect(() => {
    const query = matchMedia(NARROW), change = () => setNarrow(query.matches);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  return narrow;
}

/** The fact that settles a check for this case: the one that proves or clears somebody, if there is one. */
export function mainFact(c: Case, check: string) {
  const facts = Object.keys(c.results[check]?.facts ?? {}).map((f) => `${check}.${f}`);
  return facts.find((f) => c.verdict?.proof.includes(f)) ?? facts.find((f) => c.suspects.some((s) => s.settled_by.includes(f))) ?? facts[0];
}
/** The raw numbers a check read, such as "used mb: 24.1". */
export const readings = (c: Case, check: string) => Object.entries(c.results[check]?.readings ?? {}).filter(([, v]) => v !== null && typeof v !== "object").map(([k, v]) => `${k.replaceAll("_", " ")}: ${v}`);
export const logLines = (c: Case) => (c.results.app_logs?.readings.lines ?? []) as { message: string; service: string; times: number }[];

type Spot = { x: number; y: number; size: number; tilt: number };
const at = ({ x, y, size, tilt }: Spot) => ({ "--x": `${x}rem`, "--y": `${y}rem`, "--size": size, "--tilt": `${tilt}deg` }) as CSSProperties;

/* Where a photo sits, in rem from the middle of the page. A photo is 28 by 36 rem at size 1. */
function inLine(i: number, many: number, narrow: boolean): Spot {
  const tilt = [-2.2, 1.4, -1, 2.4, -1.6][i % 5];
  if (narrow) return { x: many === 1 ? 0 : i % 2 ? 5.7 : -5.7, y: -8 + Math.floor(i / 2) * 14.6, size: 0.385, tilt };
  const size = many > 4 ? 0.58 : many > 3 ? 0.66 : 0.72;
  return { x: (i - (many - 1) / 2) * (28 * size + 1.6), y: 1.5, size, tilt };
}
const caught = (narrow: boolean): Spot => (narrow ? { x: -4.3, y: -12.5, size: 0.47, tilt: -2 } : { x: 11.4, y: -1, size: 1, tilt: -1.8 });
/** Nobody is caught yet, so they all wait on the right, next to the words. */
const open = (i: number, many: number, narrow: boolean): Spot =>
  narrow ? { x: (i - (many - 1) / 2) * 5.8, y: -10, size: 0.19, tilt: [-2, 1.4, -1, 2.4][i % 4] }
    : { x: i % 2 ? 32 : 13.5, y: many < 3 ? 0 : i < 2 ? -11.8 : 11.8, size: 0.6, tilt: [-2, 1.4, -1, 2.4][i % 4] };
const aside = (i: number, many: number, narrow: boolean): Spot =>
  narrow ? { x: 6.9 + (i - (many - 1) / 2) * 3.5, y: -5.4, size: 0.12, tilt: [-3, 2, -2, 3][i % 4] }
    : { x: 33.4 + (i - (many - 1) / 2) * 7.9, y: 14, size: 0.27, tilt: [-3, 2, -2, 3][i % 4] };

export function Lineup({ c, all, done, now, told }: { c: Case; all: Detective; done: Set<string>; now?: Beat; told: boolean }) {
  const narrow = useNarrow();
  const up = c.suspects.filter((s) => done.has(`s:${s.name}`));
  const prime = told && !!c.verdict;
  const known = prime && !c.suspects.some((s) => s.status === "prime"); // a saved check solved it, so there never was a line-up
  const proof = prime ? c.verdict!.proof.map((f) => f.split(".")[0]).find((n) => c.results[n]) : undefined;
  const rest = c.suspects.filter((s) => s.status !== "prime");

  // One clipping at a time. The new one lands on the one before it.
  const played = [...done].filter((id) => clipping(id, c, all));
  const lie = !!now && /^clue\d/.test(now.id);
  const paperOf = (id: string) => id.replace(/:(stamp|false)$/, "");
  const pile = told || (up.length && !lie) ? [] : lie ? [now!.id] : played.filter((id, i) => paperOf(played[i + 1] ?? "") !== id).slice(-2);

  return (
    <div className="parade">
      <div className="middle">
        {up.map((s, i) => {
          const guilty = prime && s.status === "prime";
          const cleared = s.status === "cleared" && (told || done.has(`s:${s.name}:settled`));
          const spot = told && !prime ? open(i, c.suspects.length, narrow) : !prime || known ? inLine(i, c.suspects.length, narrow) : guilty ? caught(narrow) : aside(rest.indexOf(s), rest.length, narrow);
          return (
            <Photo key={s.name} name={s.name} spot={spot} state={guilty ? "prime" : cleared ? "cleared" : ""}>
              {guilty && done.has("order") && <Stamp text="Approved" />}
            </Photo>
          );
        })}
        {known && <Photo name="Known culprit" picture={pictureOf(c.verdict!.cause)} spot={caught(narrow)} state="prime">{done.has("order") && <Stamp text="Approved" />}</Photo>}
        {proof && (
          <article className="proof" style={at(narrow ? { x: 6.6, y: -15.8, size: 0.5, tilt: 3 } : { x: 33.6, y: -9.4, size: 1, tilt: 2.6 })}>
            <Fact c={c} all={all} check={proof} label="The proof" />
          </article>
        )}
        {pile.map((id, i) => <article key={paperOf(id)} className={`clue ${i < pile.length - 1 ? "under" : ""}`} style={at({ x: 0, y: narrow ? -3 : 1, size: narrow ? 0.62 : 1, tilt: [-2, 1.6, -0.8, 2.4][paperOf(id).length % 4] })}>{clipping(id, c, all, lie && now!.id.endsWith(":false"))}</article>)}
      </div>
    </div>
  );
}

/** The biggest letters that fit the name: a short one on one line, a long one on two. */
function sizeOf(name: string) {
  const longest = Math.max(...name.split(" ").map((w) => w.length));
  return name.length > 13 ? Math.min(3.5, 50 / Math.max(longest, name.length / 2 + 1)) : Math.min(5.4, 50 / name.length);
}

function Photo({ name, picture = pictureOf(name), spot, state, children }: { name: string; picture?: string; spot: Spot; state: string; children?: ReactNode }) {
  return (
    <article className={`face ${state}`} style={at(spot)}>
      <div className="sheet-of">
        <div className="shot"><img src={picture} alt="" /></div>
        <h3 style={{ fontSize: `${sizeOf(name)}rem` }}>{name}</h3>
        <Marker />
        {children}
      </div>
    </article>
  );
}

function Fact({ c, all, check, label }: { c: Case; all: Detective; check: string; label: string }) {
  const result = c.results[check], fact = mainFact(c, check);
  const known = result.ok && !!fact;
  return (
    <>
      <i>{label}</i>
      <h3>{known ? plain(all, fact) : result.about}</h3>
      {label === "The proof" && <small>{readings(c, check).slice(0, 2).join("\n")}</small>}
      <strong>{known ? yes(factNow(c, fact)) : "No data"}</strong>
    </>
  );
}

/** What one step of the case looks like on paper. Steps with nothing to show give nothing. */
function clipping(id: string, c: Case, all: Detective, lied = false): ReactNode {
  if (id === "incident") return <><div className="shot"><img src={hall} alt="" /></div><h3>{c.symptom}</h3></>;
  if (id === "news") {
    const found = c.search?.results ?? [];
    return <><i>Tavily, web search</i><h3>{c.search?.problem ? "Not available" : `${found.length} ${found.length === 1 ? "page" : "pages"} found`}</h3><p>{(found.find((r) => r.official) ?? found[0])?.title}</p></>;
  }
  if (id === "nebius") {
    const mock = c.ai_calls.length ? c.ai_calls.some((a) => a.mock) : all.connected.mock;
    return <><i>Nebius, AI</i><h3>{c.suspects.length ? `${c.suspects.length} suspects` : "Who could have done it?"}</h3>{mock && <Stamp text="Mock" />}</>;
  }
  const clue = /^clue(\d+)/.exec(id);
  if (clue) return <><i>Server log</i><p className={`typed ${lied ? "lie" : ""}`}>{c.clues?.[+clue[1]]?.quote}</p>{lied && <Stamp text="False" />}</>;
  if (id === "app_logs" && c.results[id]?.ok) return <><i>Server log</i><p className="typed">{logLines(c)[0]?.message ?? "No errors."}</p></>;
  if (id === "recent_releases" && c.results[id]?.ok) return <><i>Latest release</i><h3>{(c.results[id].readings.releases as { title: string }[] | undefined)?.[0]?.title ?? "None"}</h3></>;
  if (c.results[id]) return <Fact c={c} all={all} check={id} label="Live check" />;
  const tried = c.saved_tried.find((t) => id === `file${t.id}` || id === `file${t.id}:stamp`);
  if (tried) return <><i>Saved check {tried.id}</i><h3>{tried.cause}</h3>{id.endsWith(":stamp") && <Stamp text={tried.matched ? "It fits" : "Refused"} />}</>;
  return null;
}

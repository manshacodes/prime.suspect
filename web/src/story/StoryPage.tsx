/* The first thing anybody sees: one story, one sentence and one button at a time.
   Every step runs on the real app. The menu appears only at the end. */
import { type ReactNode, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { type Case, type Detective, type Judge, post, useAction, usePoll } from "../api";
import wall from "../art/newsprint.webp";
import { Board, useStory } from "../board/Board";
import "../board/board.css";
import { factNow, plain as inWords, yes } from "../facts";
import "../judge.css";
import { ART } from "../looks";
import { link, SAMPLE } from "../Masthead";
import { CutOut, Marker, Stamp } from "../print";
import { Cord, usePhone } from "./Phone";
import { plain } from "./plain";
import "./story.css";

const FAULTS = [
  { id: "redis_full", label: "Fill its memory", about: "There is no room to hold a new call.", picture: ART.memory, fix: "clear_firework_cache" },
  { id: "wrong_queue", label: "Hide the calls", about: "The part that connects them waits in the wrong place.", picture: ART.worker, fix: "restore_worker_queue" },
  { id: "db_connections", label: "Choke the database", about: "Big screens grab every connection it has.", picture: ART.database, fix: "free_database_connections" },
  { id: "stuck_call", label: "Jam the line", about: "One broken call blocks everyone behind it.", picture: ART.letter, fix: "set_broken_call_aside" },
  { id: "surprise", label: "Surprise me", about: "One of these four. Even you won't know which.", picture: ART.unknown, fix: "" },
];
type Step = "start" | "call" | "break" | "outage" | "case" | "solved" | "next";
type Round = { fault: string; before: number; framed: boolean };
const FINISHED = ["resolved", "closed"];
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

export function StoryPage() {
  const detective = usePoll<Detective>("/api/detective", 700);
  const judge = usePoll<Judge>("/api/judge");
  const phone = usePhone();
  const { run, error, busy } = useAction(judge.refresh);
  const [step, setStep] = useState<Step>("start");
  const [round, setRound] = useState<Round | null>(null);
  const [frame, setFrame] = useState(false);
  const [sealed, setSealed] = useState(false);

  /** Turns to the next page. The browser slides the new one over the old one. */
  const go = (next: Step) => {
    const turn = () => flushSync(() => setStep(next));
    if (document.startViewTransition) document.startViewTransition(turn); else turn();
  };

  const all = detective.data;
  const newest = all?.cases[0];
  const c = round ? all?.cases.find((x) => x.id > round.before) : undefined;
  const ready = !!all?.show_is_healthy && (!newest || FINISHED.includes(newest.state));

  const start = () => run(async () => {
    if (!ready || (judge.data?.broken && !judge.data.revealed)) await post("/api/judge/reset"); // somebody left it broken
    go("call");
  });
  const breakIt = (fault: string) => run(async () => {
    await post("/api/judge/reset"); // clears the logs of the last round, so old errors cannot confuse this one
    await wait(1200);
    const before = newest?.id ?? 0;
    await post("/api/judge/break", { fault, hide_clues: false, fake_clue: frame ? "clock" : "none" });
    setRound({ fault, before, framed: frame });
    setSealed(true);
    await wait(1900);
    phone.call();
    go("outage");
    setSealed(false);
  });

  // Some faults need a second to bite. If this call still slipped through, dial again until one gets stuck.
  useEffect(() => { if (step === "outage" && phone.connected) phone.call(); }, [step, phone.connected]);
  // The alarm turns the page by itself, once the stuck call has been seen.
  useEffect(() => {
    if (step !== "outage" || !c) return;
    const timer = setTimeout(() => go("case"), 2600);
    return () => clearTimeout(timer);
  }, [step, c?.id]);
  useEffect(() => {
    if (step !== "case" || c?.state !== "resolved") return;
    const timer = setTimeout(() => go("solved"), 2200);
    return () => clearTimeout(timer);
  }, [step, c?.state]);

  if (!all || !judge.data) return <main className="tale"><p className="hold">{detective.offline || judge.offline ? "The app is not reachable. Is it still starting?" : ""}</p></main>;

  const told = judge.data.revealed;
  const chosen = FAULTS.find((f) => f.id === told?.fault);
  const right = !!chosen && c?.verdict?.fix === chosen.fix;

  return (
    <main className={`tale ${step}`}>
      {step !== "case" && <img className="behind" src={wall} alt="" />}
      <header>
        {step !== "start" && <strong>Prime Suspect</strong>}
        {SAMPLE && <span>Preview with recorded cases</span>}
        {step !== "next" && <a href={link("/case")}>Skip the story</a>}
      </header>
      {error && <p role="alert" className="alert">{error}</p>}

      {step === "start" && (
        <section className="hero">
          <ul className="lineup-photos" aria-hidden>
            {[ART.memory, ART.worker, ART.letter].map((picture, i) => (
              <li key={picture} className={i === 1 ? "caught" : ""}><span className="shot"><img src={picture} alt="" /></span><Marker /></li>
            ))}
          </ul>
          <div className="masthead-sheet">
            <h1><span>Prime</span> <span>Suspect</span></h1>
            <p>When a website goes down, it finds out why. And proves it.</p>
            <button className="press" disabled={busy} onClick={start}>Start the story</button>
          </div>
        </section>
      )}

      {step === "call" && (
        <Sheet>
          <h1>{phone.connected ? "Mum picked up." : phone.dialled ? "Calling Mum..." : "It's almost midnight."}</h1>
          <Cord state={phone.connected ? "connected" : phone.dialled ? "calling" : "idle"} />
          <p>{phone.connected ? "Every call tonight goes through one small website. Now you get to break it." : "New Year's Eve. You promised you would call home."}</p>
          {phone.connected ? <button className="press" onClick={() => go("break")}>Break it</button>
            : <button className="press" disabled={phone.dialled} onClick={phone.call}>Call Mum</button>}
          <small>This is a demo call. No real phone rings.</small>
        </Sheet>
      )}

      {step === "break" && (
        <section className="pick">
          <h1>{sealed ? "Sealed." : frame ? "Frame someone." : "Now break it."}</h1>
          <p>
            {sealed ? "Your crime is locked in an envelope. Prime Suspect can't see it."
              : !ready ? "Getting the lines ready..."
              : frame ? "Pick your crime. We will also plant a fake clue that blames the clock."
              : "Tonight you are the culprit. Pick your crime. Prime Suspect won't be told."}
          </p>
          <ul className={`choices ${sealed ? "down" : ""}`}>
            {FAULTS.map((f) => (
              <li key={f.id}>
                <button disabled={busy || !ready} onClick={() => breakIt(f.id)}>
                  <span className="front">
                    <span className="shot"><img src={f.picture} alt="" /></span>
                    <strong>{f.label}</strong>
                    <span className="about">{f.about}</span>
                  </span>
                  <span className="back" aria-hidden><CutOut text="?" label="" /></span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {step === "outage" && (
        <Sheet>
          <h1>Calling Mum...</h1>
          <Cord state={phone.stuck || c ? "stuck" : "calling"} />
          <p aria-live="polite">{c ? "Nobody asked for help. Prime Suspect was already watching." : "Almost midnight, and nobody can get through."}</p>
          {c ? <Stamp text="Alarm" /> : <small>Its test calls are failing too. The alarm goes off in a few seconds.</small>}
        </Sheet>
      )}

      {step === "case" && c && <CaseStep key={c.id} c={c} all={all} busy={busy} approve={() => run(() => post(`/api/detective/cases/${c.id}/approve`))} />}

      {step === "solved" && (
        <Sheet>
          {told ? (
            <>
              <h1>{right ? "It was right." : "It was wrong."}</h1>
              <p>Your crime: {chosen?.label ?? told.label}.<br />Its answer: {c?.verdict?.cause}.</p>
              {told.fake_clue && <p>The fake clue didn't {right ? "fool it" : "help"}: <q>{told.fake_clue}</q></p>}
              <button className="press" onClick={() => go("next")}>What next?</button>
              <details>
                <summary>How do I know the envelope wasn't swapped?</summary>
                <p>Its code was made from your choice before the investigation. The SHA-256 of this text gives the same code.</p>
                <code>{told.text}</code><code>{judge.data.seal}</code>
              </details>
            </>
          ) : (
            <>
              <h1>{phone.connected ? "Mum picked up." : "Calling Mum..."}</h1>
              <Cord state={phone.connected ? "connected" : "calling"} />
              <p>The lines are back. But did it really catch you?</p>
              <button className="press" disabled={busy} onClick={() => run(() => post("/api/judge/reveal"))}>Open the envelope</button>
            </>
          )}
        </Sheet>
      )}

      {step === "next" && round && (
        <section className="after">
          <h1>Try to beat it.</h1>
          <p className="voice">You have seen one case. Now make it harder.</p>
          <div className="ways">
            <button disabled={busy || !ready} onClick={() => { setFrame(false); breakIt(told?.fault ?? round.fault); }}>
              <strong>Break it the same way</strong><span>It remembers. This time it needs no AI.</span>
            </button>
            <button onClick={() => { setFrame(true); go("break"); }}>
              <strong>Plant a fake clue</strong><span>Blame someone innocent and see if it falls for it.</span>
            </button>
            <button onClick={() => { setFrame(false); go("break"); }}>
              <strong>Break something else</strong><span>Same trouble. Different culprit.</span>
            </button>
          </div>
          <form className="yours" action="/website" onSubmit={(e) => SAMPLE && e.preventDefault()}>
            <label htmlFor="yours">Now try a real website.</label>
            <input id="yours" name="address" placeholder="yourwebsite.com" required disabled={SAMPLE} autoComplete="off" autoCapitalize="none" spellCheck={false} />
            <button className="press" disabled={SAMPLE}>Investigate</button>
            <small>{SAMPLE ? "This part needs the real app, so it is off in this preview." : "It looks from the outside, so it can only say what the outside shows."}</small>
          </form>
          {sealed && <p className="hold">Sealed. Breaking it the same way.</p>}
          <nav className="more" aria-label="All pages">
            <span>Or look around</span>
            {[["/case", "Case file"], ["/room", "Control room"], ["/judge", "Judge"], ["/party", "The party"]].map(([to, name]) => <a key={to} href={link(to)}>{name}</a>)}
          </nav>
        </section>
      )}
    </main>
  );
}

function Sheet({ children }: { children: ReactNode }) {
  return <section className="sheet-one">{children}</section>;
}

/** The wall plays the case, then one sentence says who did it and one button fixes it. */
function CaseStep({ c, all, busy, approve }: { c: Case; all: Detective; busy: boolean; approve: () => void }) {
  const { story, done, now, look, playing, finish } = useStory(c, all, plain);
  const [open, setOpen] = useState(false);
  const drawer = useRef<HTMLElement>(null);
  useEffect(() => { if (open) drawer.current?.focus(); }, [open]);
  const mock = c.ai_calls.some((a) => a.mock);
  const working = ["fixing", "verifying", "resolved"].includes(c.state);
  const told = working || (!playing && c.state !== "investigating") || (done.has("verdict") && !!c.verdict);
  const lost = c.state === "not_sure" || c.state === "needs_person";
  const proof = c.verdict?.proof[0];
  // A phone is too narrow for the whole wall, so it ends on the culprit.
  const prime = c.suspects.find((s) => s.status === "prime");
  const focus = told && prime && matchMedia("(max-width: 700px)").matches ? { id: "culprit", focus: [`s:${prime.name}`] } : look;

  return (
    <section className="solve">
      <Board c={c} all={all} story={story} done={done} focus={focus} jump={null} />
      <div className="line" aria-live="polite">
        {!told ? (
          <><h1>Who did it?</h1><p>{now?.text ?? "Looking for clues..."}</p><button className="quiet" onClick={finish}>Skip ahead</button></>
        ) : lost || !c.verdict ? (
          <><h1>Not sure yet.</h1><p>There isn't enough proof, so it won't guess.</p><a className="press" href={link("/case")}>See what is missing</a></>
        ) : (
          <>
            <h1>{c.state === "resolved" ? "Fixed." : c.state === "verifying" ? "Did it work?" : c.state === "fixing" ? "Fixing it..." : c.route === "saved" ? "We know this one." : "Got them."}</h1>
            <p><b>{c.verdict.cause}.</b>{proof && !working && <> Proof: "{inWords(all, proof)}" came back {yes(factNow(c, proof))}.</>}</p>
            {!working && <button className="press" disabled={busy} onClick={approve}>Approve the fix</button>}
          </>
        )}
        <small>
          {c.route === "saved" ? "AI asked 0 times. A saved check solved it." : mock ? <><mark>Mock AI</mark> Real checks, hand-written AI answers.</> : `AI asked ${c.ai_calls.length} times.`}
          {told && c.state === "awaiting_approval" && " Nothing is touched until you approve."}
          {told && <button className="quiet" onClick={() => setOpen(true)}>Show me the proof</button>}
        </small>
      </div>

      {open && (
        <aside ref={drawer} tabIndex={-1} aria-label="The proof" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
          <button className="quiet" onClick={() => setOpen(false)}>Close</button>
          <h2>What it checked</h2>
          <ul>
            {Object.values(c.results).flatMap((r) => Object.keys(r.facts).map((f) => `${r.check}.${f}`)).map((f) => (
              <li key={f} className={c.verdict?.proof.includes(f) ? "key" : ""}><span>{inWords(all, f)}</span> <b>{yes(factNow(c, f))}</b></li>
            ))}
          </ul>
          {c.verdict && <><h2>What the fix does</h2><p>{all.fixes[c.verdict.fix]?.label}. {all.fixes[c.verdict.fix]?.does}</p></>}
          {!!c.search?.results.length && <><h2>What Tavily found</h2><ul>{c.search.results.map((r) => <li key={r.url}><a href={r.url} target="_blank" rel="noreferrer">{r.title}</a></li>)}</ul></>}
          <p><a href={link("/case")}>Open the full case file</a></p>
        </aside>
      )}
    </section>
  );
}

/* The first thing anybody sees: one story, one sentence and one button at a time.
   Every step runs on the real app. The menu appears only at the end. */
import { type ReactNode, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { type Case, type Detective, type Judge, post, type Show, useAction, usePoll } from "../api";
import wall from "../art/newsprint.webp";
import { Board, useStory } from "../board/Board";
import "../board/board.css";
import { Terminal } from "../board/Terminal";
import { Sureness } from "../CasePage";
import "../judge.css";
import { ART } from "../looks";
import { link, SAMPLE } from "../Masthead";
import { CutOut, Marker } from "../print";
import { Copycat, refusedIn } from "../moments/Copycat";
import { Stopped } from "../moments/Stopped";
import { clockOf, NewYear, warmUp } from "../newyear/NewYear";
import { RoomPage } from "../RoomPage";
import { usePhone } from "./Phone";
import "./story.css";
import { walk } from "./walk";

const FAULTS = [
  { id: "redis_full", label: "Fill its memory", about: "There is no room to hold a new call.", picture: ART.memory, fix: "clear_firework_cache" },
  { id: "wrong_queue", label: "Hide the calls", about: "The part that connects them waits in the wrong place.", picture: ART.worker, fix: "restore_worker_queue" },
  { id: "db_connections", label: "Choke the database", about: "Big screens grab every connection it has.", picture: ART.database, fix: "free_database_connections" },
  { id: "stuck_call", label: "Jam the line", about: "One broken call blocks everyone behind it.", picture: ART.letter, fix: "set_broken_call_aside" },
  { id: "surprise", label: "Surprise me", about: "One of these four. Even you won't know which.", picture: ART.unknown, fix: "" },
];
type Step = "start" | "call" | "break" | "outage" | "calls-stopped" | "room" | "old-fix" | "case" | "solved" | "next";
type Round = { fault: string; before: number; framed: boolean };
const FINISHED = ["resolved", "closed"];
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

export function StoryPage() {
  const detective = usePoll<Detective>("/api/detective", 700);
  const judge = usePoll<Judge>("/api/judge");
  const phone = usePhone();
  const show = usePoll<Show>("/api/show", 5000).data;
  const clock = show ? clockOf(show.midnight_at, show.server_time) : undefined;
  useEffect(() => { warmUp().catch(() => {}); }, []); // build the city while people read the first page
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
  // The alarm turns the page by itself, once the city has gone dark.
  useEffect(() => {
    if (step !== "outage" || !c) return;
    const timer = setTimeout(() => go("calls-stopped"), 4200);
    return () => clearTimeout(timer);
  }, [step, c?.id]);

  if (!all || !judge.data) return <main className="tale"><p className="hold">{detective.offline || judge.offline ? "The app is not reachable. Is it still starting?" : ""}</p></main>;

  if (step === "room") return <div className="tale-room"><RoomPage onOpen={() => go(refusedIn(c) ? "old-fix" : "case")} /></div>;

  const told = judge.data.revealed;
  const chosen = FAULTS.find((f) => f.id === told?.fault);
  const right = !!chosen && c?.verdict?.fix === chosen.fix;

  return (
    <main className={`tale ${step} ${["call", "outage"].includes(step) || (step === "solved" && !told) ? "tonight" : ""}`}>
      {!["calls-stopped", "old-fix", "case"].includes(step) && <img className="behind" src={wall} alt="" />}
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
        <NewYear state={phone.connected ? "connected" : phone.dialled ? "calling" : "ready"} clock={clock}
          say={phone.connected ? <>Mum picked up.<br />Now break it.</> : undefined}
          note={phone.connected ? "Every call tonight goes through one small website. You get to take it down." : undefined}
          button={phone.connected ? "Break it" : undefined} onPress={phone.connected ? () => go("break") : phone.call} />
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
        <NewYear state={phone.stuck || c ? "broken" : "calling"} clock={clock}
          note={phone.stuck || c ? "Every call goes through one small website, and it just broke." : undefined} />
      )}
      {step === "calls-stopped" && <Stopped clock={clock} waiting={all.live?.queue?.waiting ?? null} onNext={() => go("room")} />}
      {step === "old-fix" && c && <Copycat c={c} all={all} onNext={() => go("case")} />}

      {step === "case" && c && <CaseStep key={c.id} c={c} all={all} busy={busy} approve={() => run(() => post(`/api/detective/cases/${c.id}/approve`))} onFixed={() => go("solved")} />}

      {step === "solved" && !told && (
        <NewYear state={phone.connected ? "connected" : "calling"} clock={clock}
          say={phone.connected ? <>Mum picked up.<br />But did it really catch you?</> : undefined}
          button={phone.connected ? "Open the envelope" : null} disabled={busy} onPress={() => run(() => post("/api/judge/reveal"))} />
      )}
      {step === "solved" && told && (
        <Sheet>
          <h1>{right ? "It was right." : "It was wrong."}</h1>
          <p>Your crime: {chosen?.label ?? told.label}.<br />Its answer: {c?.verdict?.cause}.</p>
          {told.fake_clue && <p>The fake clue didn't {right ? "fool it" : "help"}: <q>{told.fake_clue}</q></p>}
          <button className="press" onClick={() => go("next")}>What next?</button>
          <details>
            <summary>How do I know the envelope wasn't swapped?</summary>
            <p>Its code was made from your choice before the investigation. The SHA-256 of this text gives the same code.</p>
            <code>{told.text}</code><code>{judge.data.seal}</code>
          </details>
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
          <form className="yours" action="/website" onSubmit={(e) => {
            if (!SAMPLE) return; // the browser opens /website?address=... by itself
            e.preventDefault();
            location.hash = `website?address=${new FormData(e.currentTarget).get("address")}`;
          }}>
            <label htmlFor="yours">Now try a real website.</label>
            <input id="yours" name="address" placeholder="yourwebsite.com" defaultValue={SAMPLE ? "expired.example" : ""} required autoComplete="off" autoCapitalize="none" spellCheck={false} />
            <button className="press">Investigate</button>
            <small>{SAMPLE ? "This preview only knows practice websites. The real app checks real ones." : "It looks from the outside, so it can only say what the outside shows."}</small>
            <a className="or-watch" href={link("/watch")}>Or let it keep watch, and open the case by itself</a>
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

const FIXING = ["fixing", "verifying", "resolved"];

/** The whole wall plays the case, clipping by clipping, with the machine's own list under it. One button fixes it. */
function CaseStep({ c, all, busy, approve, onFixed }: { c: Case; all: Detective; busy: boolean; approve: () => void; onFixed: () => void }) {
  const { story, done, now, look, playing, finish } = useStory(c, all, walk, true);
  const [jump, setJump] = useState<{ to: string[] } | null>(null);
  const mock = c.ai_calls.some((a) => a.mock);
  const working = FIXING.includes(c.state);
  const told = working || (!playing && c.state !== "investigating") || (done.has("verdict") && !!c.verdict);
  const lost = c.state === "not_sure" || c.state === "needs_person";
  const fixed = done.has("solved");
  // A phone is too narrow for the whole wall, so it ends on the culprit.
  const prime = c.suspects.find((s) => s.status === "prime");
  const focus = told && !working && prime && matchMedia("(max-width: 700px)").matches ? { id: "culprit", focus: [`s:${prime.name}`] } : look;

  const leave = useRef(onFixed);
  leave.current = onFixed;
  useEffect(() => {
    if (!fixed) return;
    const timer = setTimeout(() => leave.current(), 3000);
    return () => clearTimeout(timer);
  }, [fixed]);

  return (
    <section className={`solve ${told ? "told" : "playing"}`}>
      <Board c={c} all={all} story={story} done={done} focus={focus} jump={jump} near={2.1} />
      {done.has("testing") && working && <TestCall through={fixed} />}
      <div className="desk" aria-live="polite">
        <div className="line">
          <h1>{!told ? "Who did it?" : lost || !c.verdict ? "Not sure yet." : fixed ? "Fixed." : done.has("testing") ? "Did it work?" : working ? "Fixing it..." : c.route === "saved" ? "Seen before." : "Got them."}</h1>
          <p>{!told || working ? now?.text ?? "Looking for clues..." : lost || !c.verdict ? "There isn't enough proof, so it won't guess." : <b>{c.verdict.cause}.</b>}</p>
          <small>{c.route === "saved" ? "Nebius asked 0 times. A saved check solved it." : mock ? <><mark>Mock AI</mark> Real checks, hand-written AI answers.</> : `Nebius asked ${c.ai_calls.length} times.`}</small>
        </div>
        <Sureness c={c} all={all} done={done} told={told && !!c.verdict} show={(...to) => setJump({ to })} />
        <Terminal c={c} story={story} done={done} playing={playing} />
        <div>
          {!told ? <><Helpers c={c} all={all} done={done} now={now?.id} /><button className="quiet" onClick={finish}>Skip ahead</button></>
            : lost || !c.verdict ? <a className="press" href={link("/case")}>See what is missing</a>
            : <>
                <h2>What the fix does</h2>
                <p><b>{all.fixes[c.verdict.fix]?.label}.</b> {all.fixes[c.verdict.fix]?.does}</p>
                {!working && <button className="press" disabled={busy} onClick={approve}>Approve the fix</button>}
                {c.state === "awaiting_approval" && <small className="calm">Nothing is touched until you approve.</small>}
              </>}
        </div>
      </div>
    </section>
  );
}

/** Who did what so far: our own checks, Tavily and Nebius. Counted from the case as it plays. */
function Helpers({ c, all, done, now }: { c: Case; all: Detective; done: Set<string>; now?: string }) {
  const checks = Object.keys(c.results).filter((n) => done.has(n)).length;
  const prime = c.suspects.find((s) => s.status === "prime");
  const asked = done.has("sticky") ? c.ai_calls.length : prime && done.has(`s:${prime.name}:settled`) ? c.ai_calls.filter((a) => a.role === "detective").length : done.has("nebius") ? 1 : 0;
  const rows = [
    { name: "Its own checks", does: "Look at the website, no AI", count: `${checks} run`, on: !!now && !!c.results[now] },
    { name: "Tavily", does: "Searches the web for the error", count: !done.has("news") ? "not yet" : c.search?.problem ? "not available" : `${c.search?.results.length} found`, on: now === "news" },
    { name: "Nebius", does: "Names suspects, then doubts the answer", count: c.route === "saved" ? "not needed" : `${asked} of ${all.max_ai_calls} calls${c.ai_calls.some((a) => a.mock) ? ", mock" : ""}`, on: now === "nebius" || now === "sticky" },
  ];
  return (
    <>
      <h2>Who is helping</h2>
      <ul className="helpers">{rows.map((r) => <li key={r.name} className={r.on ? "on" : ""}><b>{r.name}</b> <i>{r.count}</i><span>{r.does}</span></li>)}</ul>
    </>
  );
}

/** The test call that decides whether the fix worked. It rings until the real one connects. */
function TestCall({ through }: { through: boolean }) {
  return (
    <div className={`test-call ${through ? "through" : ""}`}>
      <span>New test call</span>
      <i aria-hidden />
      <b>{through ? "Connected" : "Ringing"}</b>
    </div>
  );
}

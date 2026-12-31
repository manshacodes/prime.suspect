/* New Year's Eve in the city. Every call lights a window, and when the website breaks the city goes dark.
   One sentence and one button. The page that uses it does the calling and passes the state in. */
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { City, Mood } from "./city";
import still from "./city.webp";
import "./newyear.css";

type Props = {
  state: Mood;
  to?: string;
  /** What the big clock shows, such as "11:52". See clockOf. */
  clock?: string;
  /** Leave these out for the usual words. */
  say?: ReactNode; note?: ReactNode; button?: string | null;
  disabled?: boolean;
  onPress?: () => void;
};

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
let made: Promise<City> | undefined;
/** Builds the city early, so that it is ready when the page opens. It is built once and kept. */
export const warmUp = () => (made ??= import("./city").then(({ buildCity }) => buildCity(calm())));

/** The wall clock at the New Year show, from the time it has left. */
export function clockOf(midnight: string, serverNow: string) {
  const left = Math.ceil((Date.parse(midnight) - Date.parse(serverNow)) / 60000);
  return left <= 0 ? "2027" : left <= 720 ? `${11 - Math.floor((left - 1) / 60) || 12}:${String((60 - (left % 60)) % 60).padStart(2, "0")}` : "11:52";
}

export function NewYear({ state, to = "Mum", clock = "11:52", say, note, button, disabled, onPress }: Props) {
  const stage = useRef<HTMLDivElement>(null), label = useRef<HTMLSpanElement>(null);
  const [city, setCity] = useState<City | null>(null), [flat, setFlat] = useState(false);
  const late = useRef({ state, clock }); late.current = { state, clock };

  useEffect(() => {
    let gone = false, stop = () => {};
    warmUp().then((c) => { if (gone) return; c.clock(late.current.clock); stop = c.show(stage.current!, label.current); setCity(c); }, () => setFlat(true)); // no 3D here: use the picture
    return () => { gone = true; stop(); };
  }, []);
  useEffect(() => { city?.mood(state); }, [city, state]);
  useEffect(() => { city?.clock(clock); }, [city, clock]);

  const words = {
    ready: <>It's almost midnight.<br />Call home.</>, calling: <>Calling {to}...</>,
    connected: <>{to} picked up.<br />Happy New Year.</>, broken: <>The city went dark.<br />Nobody can call home.</>,
  }[state];
  const press = button === undefined ? (state === "ready" ? `Call ${to}` : null) : button;

  return (
    <section className={`newyear ${state} ${city ? "live" : ""}`}>
      <i hidden className={`cord ${state === "broken" ? "stuck" : state}`} />{/* for the browser check */}
      <div className="stage3d" ref={stage} aria-hidden>
        {flat && <img src={still} alt="" />}
        <span className="mums" ref={label}><b>{to}</b></span>
      </div>
      <div className="ask">
        <div aria-live="polite"><h1 key={state}>{say ?? words}</h1>{note !== null && <p>{note ?? "This is a demo call. No real phone rings."}</p>}</div>
        {press && <button type="button" className="press" disabled={disabled} onClick={onPress}>{press}</button>}
      </div>
    </section>
  );
}

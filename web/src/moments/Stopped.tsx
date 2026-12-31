/* The moment the calls stop: a crowd from above walks in as the hands of the clock, and stands still. */
import { useEffect, useRef } from "react";
import marks from "./art/marks.webp";
import { crowd } from "./crowd";
import "./moments.css";

export function Stopped({ clock, waiting, onNext }: { clock?: string; waiting: number | null; onNext: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), face = useRef<HTMLImageElement>(null);
  const people = useRef<ReturnType<typeof crowd> | null>(null);
  useEffect(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // The clock face is 45 metres wide in its picture, and CSS centres it on its own left and top.
    const place = () => { const f = face.current!; return { x: f.offsetLeft, y: f.offsetTop, perMetre: f.offsetWidth / 45 }; };
    people.current = crowd(canvas.current!, clock, place, still);
    return () => people.current?.stop();
  }, []);
  useEffect(() => people.current?.waiting(waiting ?? 0), [waiting]);

  return (
    <section className="stopped">
      <img ref={face} className="dial" src={marks} alt="" />
      <h1><span>The</span> <span>calls</span> <span>stopped</span></h1>
      <canvas ref={canvas} aria-hidden />
      <div className="foot">
        <p>{waiting ? <><b>{waiting}</b> {waiting === 1 ? "call is" : "calls are"} waiting in line. None are getting through.</> : "New calls are not getting through."}</p>
        <button className="press" onClick={onNext}>Open the control room</button>
        <small>Nobody asked for help. Prime Suspect was already watching.</small>
      </div>
    </section>
  );
}

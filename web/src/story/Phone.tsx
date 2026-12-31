/* One demo call, seen three times in the story: it connects, it gets stuck, it connects again.
   A new New Year scene can replace the drawing here. usePhone does the real work. */
import { useEffect, useRef, useState } from "react";
import { post, type Show, usePoll } from "../api";

export const CALL = { name: "You", to: "Mum", from_city: "delhi", to_city: "london" };

/** Places a real demo call. A refused call was never stored, so it is dialled again until it gets through. */
export function usePhone() {
  const { data, offline } = usePoll<Show>("/api/show", 1000);
  const [dialled, setDialled] = useState(0); // when this call was placed, 0 if it was not
  const [id, setId] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const newest = useRef(0);

  useEffect(() => {
    if (!dialled || id) return;
    let trying = false;
    const dial = async () => {
      if (trying) return;
      trying = true;
      try {
        const got = await post<{ id: string }>("/api/show/calls", CALL);
        if (newest.current === dialled) setId(got.id);
      } catch { /* The line is down. Keep calling, as a phone would. */ }
      trying = false;
    };
    dial();
    const timer = setInterval(dial, 2500);
    return () => clearInterval(timer);
  }, [dialled, id]);
  useEffect(() => {
    setSlow(false);
    const timer = setTimeout(() => setSlow(!!dialled), 5000);
    return () => clearTimeout(timer);
  }, [dialled]);

  const connected = !!id && !!data?.calls.some((c) => c.id === id);
  return {
    offline: offline && !data, connected, dialled: !!dialled, stuck: slow && !connected,
    call: () => { newest.current = Date.now(); setId(null); setDialled(newest.current); },
  };
}

/** Two cities and the phone cord between them. */
export function Cord({ state }: { state: "idle" | "calling" | "stuck" | "connected" }) {
  const loops = Array.from({ length: 15 }, (_, i) => `c22 -34 44 -34 44 0s-28 34 -${i === 14 ? 14 : 16} 0`).join("");
  return (
    <div className={`cord ${state}`}>
      <b>Delhi</b>
      <svg viewBox="8 0 546 90" preserveAspectRatio="none" aria-hidden>
        <path pathLength="1" d={`M10 48c30 0 40 0 60 0${loops}c20 0 40 0 60 0`} className="wire" />
        <path pathLength="1" d={`M10 48c30 0 40 0 60 0${loops}c20 0 40 0 60 0`} className="spark" />
      </svg>
      <b>London</b>
    </div>
  );
}

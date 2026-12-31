/* One demo call, seen three times in the story: it connects, it gets stuck, it connects again.
   newyear/NewYear.tsx draws it. */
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

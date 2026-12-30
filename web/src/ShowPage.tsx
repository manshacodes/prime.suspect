import { type FormEvent, useEffect, useMemo, useState } from "react";
import { post, type Show, useAction, usePoll } from "./api";
import { Fireworks } from "./Fireworks";

export function ShowPage() {
  const { data, offline, refresh } = usePoll<Show>("/api/show", 1500);
  const [now, setNow] = useState(Date.now());
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const { run, error, busy } = useAction(refresh);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);

  // Follow the server's clock, in case this computer's clock is off.
  const skew = useMemo(() => (data ? Date.parse(data.server_time) - Date.now() : 0), [data?.server_time]);

  if (!data) return <main>{offline ? "The show is not reachable." : "Loading the show…"}</main>;

  const left = Math.max(0, Math.ceil((Date.parse(data.midnight_at) - now - skew) / 1000));
  const clock = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;

  const send = (event: FormEvent) => {
    event.preventDefault();
    setSent(false);
    run(async () => {
      await post("/api/show/wishes", { name, message });
      setMessage("");
      setSent(true);
    });
  };

  return (
    <main className="show">
      {left === 0 && <Fireworks />}
      <h1 className="countdown">{left ? clock : "Happy 2027!"}</h1>
      <p>{data.banner}</p>
      <form onSubmit={send}>
        <label>Your name <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required /></label>
        <label>Your wish <input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={140} required /></label>
        <button disabled={busy}>Send wish</button>
      </form>
      <p role="status">{error || (sent && "Sent. It will appear below once it is saved.")}</p>
      <ul className="wishes">
        {data.wishes.map((w) => (
          <li key={w.id}><q>{w.message}</q> <b>{w.name}</b></li>
        ))}
      </ul>
      {!data.wishes.length && <p>No wishes yet. Be the first.</p>}
    </main>
  );
}

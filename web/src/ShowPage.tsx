import { type Show, usePoll } from "./api";
import { clockOf, NewYear } from "./newyear/NewYear";
import "./show.css";
import { usePhone } from "./story/Phone";

/** The public New Year website: one demo call home. */
export function ShowPage() {
  const show = usePoll<Show>("/api/show", 5000).data;
  const phone = usePhone();
  return (
    <main className="show" style={{ padding: 0 }}>
      <NewYear state={phone.connected ? "connected" : phone.stuck ? "broken" : phone.dialled ? "calling" : "ready"} clock={show ? clockOf(show.midnight_at, show.server_time) : undefined}
        button={phone.connected ? "Call again" : undefined} onPress={phone.call} />
    </main>
  );
}

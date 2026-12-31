/* "Any website" in the sample version: three practice websites, recorded from a test run of the real checks.
   Each recording is a list of [milliseconds, what the server answered at that moment]. */
import recorded from "./sites.json";

const films = recorded as unknown as Record<string, [number, { id: string }][]>;
const opened = new Map<string, { host: string; at: number }>();

export function openSite(typed: string) {
  const host = typed.trim().replace(/^https?:\/\//, "").split("/")[0].toLowerCase();
  if (!films[host]) return Response.json({ detail: "This preview cannot visit real websites. Pick a practice website below." }, { status: 422 });
  const id = `${host}~${opened.size}`;
  opened.set(id, { host, at: Date.now() });
  return Response.json({ id }, { status: 202 });
}

export function readSite(id: string) {
  const host = id.split("~")[0], film = films[host];
  if (!film) return Response.json({}, { status: 404 });
  // After a reload the start is forgotten, so the end is shown.
  const passed = Date.now() - (opened.get(id)?.at ?? 0);
  const frame = film.filter(([at]) => at <= passed).pop() ?? film[0];
  return Response.json({ ...frame[1], id });
}

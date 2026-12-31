import type { SiteCase } from "./website";

/** What /api/website/watched answers, see backend/inspector/watch.py. */
export type Watched = {
  id: string; host: string; url: string; practice: boolean;
  state: "first" | "up" | "down" | "unsure";
  trouble: string | null; // the name of a confirmed trouble
  hunch: string | null; // "up" or a trouble that one check saw, and that is being checked again
  unsure: string | null; slow: string | null; warnings: string[]; certificate_until: string | null;
  down_since: string | null; added_at: string; checked_at: string | null; next_at: string | null;
  checking: boolean; every: number; total: number;
  checks: { at: string; ok: boolean | null; seconds: number | null }[];
  events: { at: string; kind: string; text: string; case: string | null }[];
  case: SiteCase | null;
};
export type Watching = {
  now: string; every: number; limit: number; tavily: boolean; sites: Watched[];
  practice: { fault: string | null; faults: { id: string; label: string }[] };
};

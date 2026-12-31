/** What /api/website answers, see backend/inspector/app.py. */
export type SiteSuspect = { id: string; name: string; status: "guilty" | "cleared" | "unknown"; proof: string };
export type Found = { query: string; results: { title: string; url: string; official: boolean }[] } | null;
/** One check: what it saw, line by line, and a first impression. The verdict comes later. */
export type SiteStep = {
  id: string; about: string; at: string; state: "running" | "done" | "missing"; seconds: number | null;
  lines: string[]; mark: "clear" | "bad" | null; speed?: { seconds: number; mark: "clear" | "bad" | null };
};
export type SiteCase = {
  id: string;
  host: string;
  url: string;
  state: "investigating" | "failed" | "problem" | "warning" | "not_sure" | "healthy";
  opened_at: string;
  closed_at: string | null;
  steps: SiteStep[];
  verdict: {
    headline: string; meaning: string; certainty: "proved" | "likely" | null; who: string | null;
    steps: string[]; missing: string[]; warnings: string[]; suspects: SiteSuspect[];
  } | null;
  known_trouble: Found;
  docs: Found;
  tavily: boolean;
  practice?: boolean; // our own practice site, see backend/inspector/practice.py
  watched?: { first_seen: string; recovered_at: string | null } | null; // opened by the watcher
};

/** What nobody can see from outside. Said on every page and in every report. */
export const BLIND = "We looked from one place, from outside. We cannot see the website's logs, database or code.";

import { useCallback, useEffect, useState } from "react";

export type CheckResult = {
  check: string;
  about: string;
  at: string;
  ok: boolean;
  missing_because?: string;
  readings: Record<string, unknown>;
  facts: Record<string, boolean>;
};
export type Suspect = {
  name: string;
  status: "open" | "cleared" | "prime";
  evidence_for: string[];
  evidence_against: string[];
  settled_by: string[];
};
export type Clue = { quote: string; says: string; tested_by: string; stamp: "matches" | "does not match" | "not checked" };
export type Compared = { fact: string; meaning: string; expected: boolean; seen: boolean | null };
export type Verdict = { cause: string; fix: string; proof: string[]; saved_check?: number };
export type Case = {
  id: number;
  opened_at: string;
  state:
    | "investigating" | "needs_person" | "not_sure" | "awaiting_approval"
    | "fixing" | "verifying" | "resolved" | "closed";
  symptom: string;
  route: "saved" | "ai" | "person" | null;
  timeline: { at: string; kind: string; text: string; role?: string; check?: string }[];
  results: Record<string, CheckResult>;
  suspects: Suspect[];
  clues?: Clue[];
  missing: string[];
  verdict: Verdict | null;
  sceptic: { holds: boolean; strongest_objection: string; other_explanation: string } | null;
  search: { query: string; problem?: string; results: { title: string; url: string; official?: boolean }[] } | null;
  ai_calls: { role: string; model: string; seconds: number; tokens: number | null; mock?: boolean }[];
  saved_tried: { id: number; cause: string; matched: boolean; compared: Compared[] }[];
  saved_as: number | null;
  diagnosis_seconds: number | null;
};
export type SavedCheck = {
  id: number;
  cause: string;
  fix: string;
  signature: Record<string, boolean>;
  from_case: number;
  solved_by: string;
  uses: number;
};
export type Detective = {
  show_is_healthy: boolean;
  connected: { nebius: boolean; tavily: boolean; mock: boolean };
  max_ai_calls: number;
  cases: Case[];
  saved_checks: SavedCheck[];
  fixes: Record<string, { label: string; does: string }>;
  facts: Record<string, string>;
};
export type Judge = {
  broken: boolean;
  clues_hidden: boolean;
  seal: string | null;
  revealed: { fault?: string; label: string; fake_clue: string | null; text: string } | null;
};
export type Show = {
  midnight_at: string;
  server_time: string;
  banner: string;
  wishes: { id: string; name: string; message: string }[];
};

export async function post(path: string, body?: unknown): Promise<void> {
  const answer = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!answer.ok) {
    const detail = (await answer.json().catch(() => null))?.detail;
    throw new Error(typeof detail === "string" ? detail : "That did not work. Please try again.");
  }
}

/** Fetches a path again and again, and lets the caller ask for a refresh. */
export function usePoll<T>(path: string, everyMs = 1000) {
  const [data, setData] = useState<T | null>(null);
  const [offline, setOffline] = useState(false);
  const refresh = useCallback(async () => {
    try {
      const answer = await fetch(path);
      if (!answer.ok) throw new Error();
      setData(await answer.json());
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, [path]);
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, everyMs);
    return () => clearInterval(timer);
  }, [refresh, everyMs]);
  return { data, offline, refresh };
}

/** Runs an action and keeps its error message, so buttons can show it. */
export function useAction(after?: () => void) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await work();
      after?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { run, error, busy };
}

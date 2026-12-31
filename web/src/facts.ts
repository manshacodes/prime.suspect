import type { Case, Detective } from "./api";

export const yes = (value: boolean | null) => (value === null ? "could not check" : value ? "yes" : "no");
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** What a fact means, in plain words. */
export const plain = (all: Detective, fact: string) => capital(all.facts[fact] ?? fact);

/** What the check saw in this case. */
export function factNow(c: Case, fact: string): boolean | null {
  const [check, name] = fact.split(".");
  return c.results[check]?.facts[name] ?? null;
}

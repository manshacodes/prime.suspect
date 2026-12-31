/* The big words and pictures. Change the wording or swap an image here. */
import type { Case } from "./api";
import clock from "./art/clock.webp";
import database from "./art/database.webp";
import letter from "./art/letter.webp";
import memory from "./art/memory.webp";
import unknown from "./art/unknown.webp";
import web from "./art/web.webp";
import worker from "./art/worker.webp";

export const ART = { clock, database, letter, memory, unknown, web, worker };

/** Finds the picture for a suspect from the words in its name. The first match wins. */
export function pictureOf(name: string): string {
  const words: [RegExp, string][] = [
    [/stuck|broken wish|unreadable/i, letter],
    [/queue|worker|consumer/i, worker],
    [/database|postgres|connection/i, database],
    [/memory|redis|cache/i, memory],
    [/clock|time ?zone/i, clock],
    [/web|server|api|network|release|deploy/i, web],
  ];
  return words.find(([pattern]) => pattern.test(name))?.[1] ?? unknown;
}

/** The headline of a case. */
export function headlineOf(c: Case): string {
  switch (c.state) {
    case "investigating": return "Who stopped the wishes?";
    case "awaiting_approval":
      if (c.route === "saved") return "We know this one.";
      if (c.saved_tried.length) return "Same crime. New culprit.";
      return "We have a prime suspect.";
    case "not_sure": return "Not sure yet.";
    case "needs_person": return "Your call.";
    case "fixing": return "Fixing it.";
    case "verifying": return "Did it work?";
    case "resolved": return "Case solved.";
    case "closed": return "Case closed.";
  }
}

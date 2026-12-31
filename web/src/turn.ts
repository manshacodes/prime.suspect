import { flushSync } from "react-dom";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Changes what is on screen by sliding the old sheet of paper up and away. */
export function turnSheet(change: () => void) {
  if (!document.startViewTransition || calm() || document.hidden) return change();
  document.startViewTransition(() => flushSync(change)).finished.catch(() => {});
}

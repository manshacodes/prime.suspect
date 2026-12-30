import { createElement, useLayoutEffect, useRef } from "react";

/** A headline set as a block. Short lines get wide letters, long lines narrow ones,
 *  and the longest line fills the space it has. */
export function Lines({ text, as = "h1" }: { text: string[]; as?: "h1" | "h2" }) {
  const box = useRef<HTMLHeadingElement>(null);
  const longest = Math.max(...text.map((t) => t.length));

  useLayoutEffect(() => {
    const title = box.current!;
    const fit = () => {
      const size = parseFloat(getComputedStyle(title).fontSize);
      const widest = Math.max(...[...title.children].map((line) => (line as HTMLElement).scrollWidth));
      const wanted = Math.min(176, (size * title.clientWidth * 0.98) / widest);
      if (Math.abs(wanted - size) > 0.5) title.style.fontSize = `${wanted}px`;
    };
    fit();
    document.fonts.ready.then(fit);
    const watcher = new ResizeObserver(fit);
    watcher.observe(title);
    return () => watcher.disconnect();
  }, [text.join()]);

  // Archivo can be set from 62% to 125% wide.
  return createElement(as, { className: "lines", ref: box }, text.map((t, i) => (
    <span key={i} style={{ fontStretch: `${Math.max(74, Math.min(125, (longest / t.length) * 78))}%` }}>{t} </span>
  )));
}

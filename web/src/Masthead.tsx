import { Snow } from "./Snow";

/** In the sample version there is no server to ask for each page, so the address lives after a #. */
export const SAMPLE = import.meta.env.MODE === "sample";
export const link = (path: string) => (SAMPLE ? `#${path.slice(1) || "show"}` : path);
export const pathNow = () => (SAMPLE ? `/${location.hash.slice(1) || "judge"}` : location.pathname);

const TABS = [["/", "The show"], ["/judge", "Judge"], ["/case", "Case file"]];

/** The menu: the name of the paper and three scraps you can pull on. */
export function Masthead({ path }: { path: string }) {
  return (
    <nav className="masthead">
      <a className="title" href={link("/case")}>
        <strong>Prime Suspect</strong>
        <span>Finds what broke your website, and proves it.{SAMPLE && <b> Prototype with sample data.</b>}</span>
      </a>
      {TABS.map(([to, name]) => (
        <a key={to} className="scrap" href={link(to)} aria-current={path === to || (to === "/" && path === "/show") ? "page" : undefined}>
          <span>{name}</span>
          <svg viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden><path pathLength="1" d="M8 34C6 10 60 4 110 5S196 14 192 32 140 57 92 55 14 50 11 28" /></svg>
        </a>
      ))}
      {(path === "/" || path === "/show") && <Snow />}
    </nav>
  );
}

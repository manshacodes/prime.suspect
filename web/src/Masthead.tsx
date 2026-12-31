
/** The name of the public New Year website. Change it here. */
export const SITE = "Midnight Calls";

/** In the sample version there is no server to ask for each page, so the address lives after a #. */
export const SAMPLE = import.meta.env.MODE === "sample";
export const link = (path: string) => (SAMPLE ? `#${path.slice(1) || "story"}` : path);
export const pathNow = () => (SAMPLE ? `/${location.hash.slice(1).split("?")[0] || "story"}` : location.pathname);

// The sample version has no server, so it cannot check real websites.
const TABS = [["/party", "The party"], ["/room", "Control room"], ["/case", "Case file"], ...(SAMPLE ? [] : [["/website", "Any website"]]), ["/judge", "Judge"]];

/** The menu: the name of the paper and three scraps you can pull on. */
export function Masthead({ path }: { path: string }) {
  if (path === "/party") return (
    <nav className="masthead festive">
      <a className="title" href={link("/party")}>{SITE}</a>
      {TABS.slice(1).map(([to, name]) => <a key={to} className="plain" href={link(to)}>{name}</a>)}
    </nav>
  );
  return (
    <nav className="masthead">
      <a className="title" href={link("/")}>
        <strong>Prime Suspect</strong>
        <span>Finds what broke your website, and proves it.{SAMPLE && <b> Prototype with sample data.</b>}</span>
      </a>
      {TABS.map(([to, name]) => (
        <a key={to} className="scrap" href={link(to)} aria-current={path === to ? "page" : undefined}>
          <span>{name}</span>
          <svg viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden><path pathLength="1" d="M8 34C6 10 60 4 110 5S196 14 192 32 140 57 92 55 14 50 11 28" /></svg>
        </a>
      ))}
    </nav>
  );
}

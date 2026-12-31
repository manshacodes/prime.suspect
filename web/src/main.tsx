import { createRoot } from "react-dom/client";
import { CasePage } from "./CasePage";
import { JudgePage } from "./JudgePage";
import { ShowPage } from "./ShowPage";
import { Snow } from "./Snow";
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/600.css";
import "./style.css";

const pages = { "/": ShowPage, "/judge": JudgePage, "/case": CasePage };
const Page = pages[location.pathname as keyof typeof pages] ?? ShowPage;

createRoot(document.getElementById("root")!).render(
  <>
    {/* Ink that did not take evenly, used by the stamps and the marker. */}
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden>
      <filter id="worn-ink" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="4" seed="4" result="n" />
        <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -9 6.3" result="holes" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale="5" result="rough" />
        <feComposite in="rough" in2="holes" operator="in" />
      </filter>
      <filter id="scissors" x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="3" seed="5" result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale="13" />
      </filter>
      <filter id="marker" x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="2" seed="8" result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale="5" />
      </filter>
    </svg>
    <nav>
      <strong>Prime Suspect</strong>
      <a href="/" aria-current={Page === ShowPage ? "page" : undefined}>The show</a>
      <a href="/judge" aria-current={Page === JudgePage ? "page" : undefined}>Judge</a>
      <a href="/case" aria-current={Page === CasePage ? "page" : undefined}>Case file</a>
      {Page === ShowPage && <Snow />}
    </nav>
    <Page />
  </>,
);

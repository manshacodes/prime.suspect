import { createRoot } from "react-dom/client";
import { CasePage } from "./CasePage";
import { useEffect, useState } from "react";
import { InkTrail } from "./InkTrail";
import { JudgePage } from "./JudgePage";
import { Masthead, pathNow, SAMPLE } from "./Masthead";
import { ReportPage } from "./ReportPage";
import { RoomPage } from "./RoomPage";
import { ShowPage } from "./ShowPage";
import { StoryPage } from "./story/StoryPage";
import { WatchPage } from "./WatchPage";
import { WebsitePage } from "./WebsitePage";
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/600.css";
import "./style.css";

const pages = { "/": StoryPage, "/party": ShowPage, "/room": RoomPage, "/judge": JudgePage, "/case": CasePage, "/website": WebsitePage, "/watch": WatchPage, "/report": ReportPage };

function App() {
  const [path, setPath] = useState(pathNow);
  useEffect(() => {
    const turn = () => { setPath(pathNow()); scrollTo(0, 0); };
    addEventListener("hashchange", turn);
    return () => removeEventListener("hashchange", turn);
  }, []);
  const Page = pages[path as keyof typeof pages] ?? pages["/"];
  // The story guides people by itself. The menu comes with every other page.
  return <>{Page !== StoryPage && <Masthead path={path} />}<Page />{Page !== ShowPage && <InkTrail />}</>;
}

// The sample version answers every request inside the browser, with cases recorded from a test run.
if (SAMPLE) await import("./sample/server");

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
    <App />
  </>,
);

import { createRoot } from "react-dom/client";
import { CasePage } from "./CasePage";
import { JudgePage } from "./JudgePage";
import { ShowPage } from "./ShowPage";
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/600.css";
import "./style.css";

const pages = { "/": ShowPage, "/judge": JudgePage, "/case": CasePage };
const Page = pages[location.pathname as keyof typeof pages] ?? ShowPage;

createRoot(document.getElementById("root")!).render(
  <>
    <nav>
      <strong>Prime Suspect</strong>
      <a href="/" aria-current={Page === ShowPage ? "page" : undefined}>The show</a>
      <a href="/judge" aria-current={Page === JudgePage ? "page" : undefined}>Judge</a>
      <a href="/case" aria-current={Page === CasePage ? "page" : undefined}>Case file</a>
    </nav>
    <Page />
  </>,
);

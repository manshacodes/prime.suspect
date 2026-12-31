/* Lays out the wall of old newspapers behind the case, and saves it as web/src/art/newsprint.webp.
   Needs Playwright's Chromium and ImageMagick:  node scripts/backdrop.mjs
   Every headline and every line of text here is ours. None of it is evidence. */
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const web = new URL("../web/", import.meta.url).href;

let seed = 11;
const rnd = (a = 0, b = 1) => a + (b - a) * ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = (list) => list[Math.floor(rnd(0, list.length))];

const text = [
  "Crowds began to gather before dark. By ten the square was full, and every screen showed the same clock. Nobody could say when the first wish failed to arrive.",
  "The organisers have asked for patience. The show goes on, they said, and the clock is correct. The question of the missing wishes was not answered.",
  "A woman near the front had written hers twice. It was a short one, she said, and she would send it again. The page thanked her both times.",
  "Engineers on the night shift were called at eleven. One of them had not yet taken off a coat. The coffee, a witness reports, was already cold.",
  "Similar trouble was seen last winter in another town. It was put down to the weather. Nobody has looked at the records since.",
  "The fireworks are stacked behind the old station. They will be lit on time, with or without the wishes, the captain said.",
];
const body = (n) => `<div class="cols">${Array.from({ length: n }, () => `<p>${pick(text)}</p>`).join("")}</div>`;
const photo = (at) => `<div class="photo" style="background-image:url(${web}src/art/${pick(["hall", "hall", "clock", "database", "web", "memory"])}.webp);background-position:${at}"></div>`;
const row = () => `<div class="row"><span>${pick(["City", "Metro late", "Courts", "Comment", "Weather", "Politics"])}</span><span>${pick(["Page", "Section"])} ${Math.ceil(rnd(1, 14))}</span></div>`;
const kinds = [
  () => ["sheet1", 720, 500, `${row()}<h1>${pick(["Midnight<br>nears", "Wishes<br>go missing", "Clock<br>strikes soon", "Lights stay<br>on"])}</h1><h4>${pick(["Screens lit before dark", "Nobody can say when it began", "Square full by ten"])}</h4>${body(2)}`],
  () => ["sheet2", 800, 420, `${row()}${photo("50% 40%")}<h2>${pick(["City holds its breath", "The night shift is called", "Queues grow at the gate", "Crowd waits for word"])}</h2>${body(3)}`],
  () => ["sheet4", 520, 480, `${row()}<div class="box"><h2>${pick(["Answers delayed", "Wishes delayed", "No comment"])}</h2><small>${pick(["Full report — page 10", "Our letters — page 6"])}</small></div>${body(1)}${body(1)}`],
  () => ["sheet3", 480, 600, `${row()}<h2>${pick(["The cost of waiting", "Cold coffee, long night", "Who has the wishes?"])}</h2><h4>${pick(["Winter comes early to the square", "One engineer, one lamp"])}</h4>${photo("50% 60%")}${body(1)}`],
  () => ["sheet4", 500, 480, `${row()}<div class="leader">Leader</div><h3>${pick(["The Long<br>Queue", "A Short<br>Wish", "The Last<br>Minute"])}</h3><h4>${pick(["Six minutes without an answer", "What we send, and who reads it"])}</h4>${body(1)}`],
];
const clips = [];
for (const [cols, rows, grow] of [[7, 5, 1], [6, 4, 1.05]]) {
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const [sheet, w, h, inner] = kinds[(r * 3 + c * 2 + Math.floor(rnd(0, 2))) % kinds.length]();
    const x = ((c + 0.5) / cols) * 3200 - 100 + rnd(-70, 70), y = ((r + 0.5) / rows) * 1800 - 100 + rnd(-60, 60);
    const far = Math.hypot((x - 1500) / 1500, (y - 800) / 800);
    clips.push(`<div class="clip" style="left:${x - w / 2}px;top:${y - h / 2}px;width:${w}px;height:${h}px;rotate:${rnd(-9, 9)}deg;scale:${grow * rnd(0.86, 1.08)};filter:blur(${Math.max(1.1, (far - 0.45) * 7)}px) drop-shadow(5px 9px 9px #0005)"><i style="background-image:url(${web}src/art/${sheet}.webp)"></i><div class="in">${inner}</div></div>`);
  }
}
const font = (name, file, weight = 400) => `@font-face{font-family:${name};font-weight:${weight};src:url(${web}node_modules/@fontsource/${file}.woff2)}`;
writeFileSync("/tmp/backdrop.html", `<meta charset="utf8"><style>
${font("Anton", "anton/files/anton-latin-400-normal")}${font("Oswald", "oswald/files/oswald-latin-500-normal")}${font("Tinos", "tinos/files/tinos-latin-400-normal")}${font("Tinos", "tinos/files/tinos-latin-700-normal", 700)}
*{margin:0;box-sizing:border-box}body{width:3000px;height:1600px;overflow:hidden;position:relative;background:#cfc9bb;color:#1f1a1c}
.clip{position:absolute}.clip>i{position:absolute;inset:0;background-size:100% 100%}.in{position:relative;padding:54px 50px;height:100%;overflow:hidden;-webkit-mask:url(data:image/webp;base64,${readFileSync(new URL("src/art/specks.webp", web)).toString("base64")})}
.row{display:flex;justify-content:space-between;font:15px Oswald;letter-spacing:.09em;text-transform:uppercase;margin-bottom:9px}
h1{font:108px/1.02 Anton;text-transform:uppercase;letter-spacing:.01em}h2{font:52px/1.08 Anton;text-transform:uppercase}h3{font:700 66px/.98 Tinos;text-align:center}h4{font:700 25px/1.25 Tinos;border-bottom:2px solid;padding-bottom:5px;margin:7px 0 9px}
.cols{columns:2;column-gap:20px;column-rule:1px solid #1f1a1c99;font:14.5px/1.2 Tinos;margin-top:8px}.box{background:#1f1a1c;color:#ece7db;padding:8px 14px;text-align:right}.box small{font:16px Oswald;text-transform:uppercase}
.photo{height:150px;background-size:cover;margin:4px 0 9px;filter:contrast(1.1)}.leader{text-align:center;font:19px Oswald;text-transform:uppercase;width:max-content;margin:4px auto 9px;border-block:2px solid;padding:1px 3px}
.fade{position:absolute;inset:0;background:radial-gradient(ellipse 72% 75% at 50% 48%,#e9e4d886 30%,#cfc9bc55 78%,#8d867888)}</style>${clips.join("")}<div class="fade"></div>`);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 3000, height: 1600 } });
await page.goto("file:///tmp/backdrop.html");
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: "/tmp/backdrop.png" });
await browser.close();
execFileSync("convert", ["/tmp/backdrop.png", "-quality", "72", new URL("src/art/newsprint.webp", web).pathname]);

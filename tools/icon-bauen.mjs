/* App-Icon „Doktorhut“ (seit Version 55): zeichnet alle Größen neu.   node tools/icon-bauen.mjs
   Aussehen hier ändern, nie die fertigen PNG-Dateien. Danach Version erhöhen, sonst behalten die Geräte das alte Icon.
   Die großen Icons sind randlos und ohne runde Ecken: Das Handy rundet selbst ab. MASKE hat mehr Rand für runde Android-Icons,
   KLEIN ist vereinfacht und kräftiger für den Browser-Tab. */
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
const L = (id, x1, y1, x2, y2, ...s) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${s.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a != null ? ` stop-opacity="${a}"` : ""}/>`).join("")}</linearGradient>`;
const R = (id, cx, cy, r, ...s) => `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${r}">${s.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a != null ? ` stop-opacity="${a}"` : ""}/>`).join("")}</radialGradient>`;
const DEF = L("b", 0, 0, 200, 1024, [0, "#13205F"], [1, "#070B2A"]) + R("n", 512, 520, 540, [0, "#4474FF", .85], [1, "#3C6BFF", 0])
 + L("t", 210, 300, 820, 560, [0, "#FFFFFF"], [.55, "#EAF1FF"], [1, "#BCD0FF"]) + L("k", 134, 0, 890, 0, [0, "#A9BFF6"], [.5, "#7F9DEE"], [1, "#6485E2"]) + L("u", 300, 0, 724, 0, [0, "#86A9FF"], [.45, "#5B86F8"], [1, "#2F55DB"]) + L("us", 0, 520, 0, 700, [0, "#0B1550", .6], [1, "#0B1550", 0]) + L("q", 0, 440, 0, 850, [0, "#FFD66E"], [.55, "#FFB02E"], [1, "#FF8A2B"])
 + `<filter id="sh" x="-30%" y="-30%" width="160%" height="180%"><feDropShadow dx="0" dy="26" stdDeviation="26" flood-color="#02051C" flood-opacity=".5"/></filter><filter id="s2" x="-60%" y="-20%" width="220%" height="150%"><feDropShadow dx="0" dy="10" stdDeviation="9" flood-color="#0A1140" flood-opacity=".4"/></filter>`;
const brett = dy => `M512 ${262 + dy}Q525 ${262 + dy} 538 ${268 + dy}L878 ${414 + dy}Q904 ${428 + dy} 878 ${442 + dy}L538 ${588 + dy}Q512 ${598 + dy} 486 ${588 + dy}L146 ${442 + dy}Q120 ${428 + dy} 146 ${414 + dy}L486 ${268 + dy}Q499 ${262 + dy} 512 ${262 + dy}Z`;
// f = Strichstärke der Quaste, k = Kantenhöhe
const hut = (f = 32, k = 24, fein = true) => `<g filter="url(#sh)"><path d="M300 500V684C300 768 724 768 724 684V500L512 600Z" fill="url(#u)"/>${fein ? `<path d="M300 500V684C300 768 724 768 724 684V500L512 600Z" fill="url(#us)"/>` : ""}</g>
 <g filter="url(#sh)"><path d="${brett(k)}" fill="url(#k)"/><path d="M133.2 428H890.8V${428 + k}H133.2Z" fill="url(#k)"/><path d="${brett(0)}" fill="url(#t)"/></g>
 <g filter="url(#s2)"><path d="M512 428L806 474V${690}" fill="none" stroke="url(#q)" stroke-width="${f}" stroke-linecap="round" stroke-linejoin="round"/><path d="M806 676C${842 + f / 3} 716 ${850 + f / 3} 780 ${842 + f / 3} 830Q806 846 ${770 - f / 3} 830C${762 - f / 3} 780 ${770 - f / 3} 716 806 676Z" fill="url(#q)"/>${fein ? `<path d="M790 740L786 822M822 740L826 822" stroke="#E8741C" stroke-opacity=".45" stroke-width="9" stroke-linecap="round"/>` : ""}<circle cx="806" cy="690" r="${f * (fein ? .72 : .56)}" fill="#FFC94F"/><ellipse cx="512" cy="428" rx="${f * (fein ? 1.05 : .8)}" ry="${f * (fein ? .8 : .6)}" fill="#FFC94F"/></g>`;
const S = b => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><defs>${DEF}</defs><rect width="1024" height="1024" fill="url(#b)"/><rect width="1024" height="1024" fill="url(#n)"/>${b}</svg>`;
const gr = (s, b) => `<g transform="translate(512 512) scale(${s}) translate(-512 -544)">${b}</g>`;
const HUT = S(gr(1.07, hut())), KLEIN = S(gr(1.2, hut(54, 30, false))), MASKE = S(gr(.9, hut()));
const DATEIEN = [["apple-touch-icon.png", 180, HUT], ["icon-192.png", 192, HUT], ["icon-512.png", 512, HUT], ["icon-maskable-512.png", 512, MASKE], ["favicon-64.png", 64, KLEIN, 14]];
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}), page = await browser.newPage();
for (const [name, px, bild, rund = 0] of DATEIEN) {
  await page.setViewportSize({ width: px, height: px });
  await page.setContent(`<style>*{margin:0}body{background:transparent}img{display:block;width:${px}px;height:${px}px;border-radius:${rund}px}</style><img src="data:image/svg+xml;base64,${Buffer.from(bild).toString("base64")}">`);
  await page.evaluate(() => document.querySelector("img").decode());
  await page.screenshot({ path: fileURLToPath(new URL("../" + name, import.meta.url)), omitBackground: rund > 0 });
  console.log(name, px + " px");
}
await browser.close();

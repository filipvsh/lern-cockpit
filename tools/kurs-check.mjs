// Prüft eine Kurs-Datei (Format: docs/KURS-FORMAT.md), bevor sie in die Datenbank kommt.
// Aufruf: node tools/kurs-check.mjs <kurs.json> [--heute JJJJ-MM-TT]
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const KD = require("../js/kurs-db.js"), MK = require("../js/mathekurs.js"), TR = require("../js/kurs-training.js");
const file = process.argv[2]; if (!file) { console.error("Aufruf: node tools/kurs-check.mjs <kurs.json>"); process.exit(2); }
let raw; try { raw = JSON.parse(readFileSync(file, "utf8")); } catch (e) { console.error("Kein gültiges JSON: " + e.message); process.exit(1); }
const errs = KD.validate(raw);
const warn = [];
if (!errs.length) {
  const c = KD.build(raw); const r = KD.seeded(1);
  // jede Aufgabe mehrfach erzeugen und die eigene Lösung prüfen lassen
  for (const k of Object.keys(c.G)) for (let i = 0; i < 20; i++) { const t = MK.make(k, i % 3, r, []); const sol = t.kind === "chip" ? t.answer : t.kind === "word" ? t.answer[0] : String(t.answer).replace(".", ","); if (!MK.check(t, sol)) errs.push("Aufgabe " + k + " akzeptiert die eigene Lösung nicht"); }
  if (raw.training) errs.push(...TR.validate(raw.training, c));
  const hi = process.argv.indexOf("--heute"); const today = hi > 0 ? process.argv[hi + 1] : new Date().toISOString().slice(0, 10);
  if (c.datum && c.datum >= today && c.plan[0].d > today) warn.push("Lernplan startet erst am " + c.plan[0].d + " – er soll sofort beginnen (" + today + ")");
  if (c.chapters.some(ch => !ch.vids.length)) warn.push("Kapitel ohne Video: " + c.chapters.filter(ch => !ch.vids.length).map(ch => ch.id).join(", "));
  if (!c.chapters.some(ch => ch.sec.some(s => s.gfx))) warn.push("Keine einzige Grafik (flow/bars/plot/svg)");
  if (!errs.length) console.log("OK: „" + c.title + "“ (" + c.fach + ") · " + c.chapters.length + " Kapitel · " + c.chapters.reduce((a, ch) => a + ch.terms.length, 0) + " Begriffe · " + Object.keys(c.G).length + " Aufgabentypen · " + c.plan.length + " Plantage · " + c.chapters.reduce((a, ch) => a + ch.vids.length, 0) + " Videos · " + (TR.has(c) ? TR.all(c).length + " Trainingsaufgaben · " : "") + Math.round(JSON.stringify(raw).length / 1024) + " kB");
}
warn.forEach(w => console.log("Hinweis: " + w));
if (errs.length) { errs.forEach(e => console.error("FEHLER: " + e)); process.exit(1); }

// Trägt einen geprüften Kurs in die Datenbank ein (einstellungen."kursdb_<id>") und legt – falls der Kurs
// "items" und "klausur_id" hat und es noch keine gibt – die Checkliste zum Abhaken an. Nur INSERT/UPDATE, kein DELETE.
// Aufruf: node tools/kurs-hochladen.mjs <kurs.json> [--nur-pruefen]
// Zugang: URL und anon-Schlüssel stehen in index.html (dieselben wie in der App).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
const require = createRequire(import.meta.url);
const KD = require("../js/kurs-db.js"), TR = require("../js/kurs-training.js");
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const html = readFileSync(path.join(root, "index.html"), "utf8");
const URL_ = (html.match(/const SB_URL="([^"]+)"/) || [])[1], KEY = (html.match(/const SB_KEY="([^"]+)"/) || [])[1];
const file = process.argv[2]; const dry = process.argv.includes("--nur-pruefen");
if (!file || !URL_ || !KEY) { console.error("Aufruf: node tools/kurs-hochladen.mjs <kurs.json> [--nur-pruefen]"); process.exit(2); }
const raw = JSON.parse(readFileSync(file, "utf8"));
const errs = KD.validate(raw); if (errs.length) { errs.forEach(e => console.error("FEHLER: " + e)); process.exit(1); }
const course = KD.build(raw);
if (raw.training) { const te = TR.validate(raw.training, course); if (te.length) { te.forEach(e => console.error("FEHLER: " + e)); process.exit(1); } }
const H = { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json" };
const api = async (method, q, body, prefer) => { const r = await fetch(URL_ + "/rest/v1/" + q, { method, headers: Object.assign({}, H, prefer ? { Prefer: prefer } : {}), body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); if (!r.ok) throw new Error(method + " " + q.split("?")[0] + " → " + r.status + " " + t.slice(0, 200)); return t ? JSON.parse(t) : null; };
const upsert = (key, value) => api("POST", "einstellungen?on_conflict=key", { key, value, updated: new Date().toISOString() }, "return=representation,resolution=merge-duplicates");

// Klausur prüfen: gibt es sie, passen Fach und Datum?
if (raw.klausur_id) { const k = (await api("GET", "klausuren?select=id,fach,datum&id=eq." + encodeURIComponent(raw.klausur_id)))[0];
  if (!k) { console.error("FEHLER: klausur_id gibt es nicht in der Tabelle klausuren"); process.exit(1); }
  if (k.fach !== raw.fach) { console.error("FEHLER: Fach passt nicht – Klausur: " + k.fach + ", Kurs: " + raw.fach); process.exit(1); }
  if (raw.datum !== k.datum) { console.error("FEHLER: Datum passt nicht – Klausur: " + k.datum + ", Kurs: " + raw.datum); process.exit(1); } }
else console.log("Hinweis: keine klausur_id – der Kurs gilt für die nächste Klausur im Fach " + raw.fach);

const key = KD.PREFIX + raw.id;
const old = (await api("GET", "einstellungen?select=key,updated&key=eq." + encodeURIComponent(key)))[0];
if (dry) { console.log("Nur geprüft – nichts geschrieben. " + (old ? "Kurs existiert schon (Stand " + old.updated + ") und würde ersetzt." : "Kurs wäre neu.")); process.exit(0); }
await upsert(key, raw);
const back = (await api("GET", "einstellungen?select=value&key=eq." + encodeURIComponent(key)))[0];
// jsonb sortiert die Schlüssel um – deshalb mit sortierten Schlüsseln vergleichen
const canon = x => JSON.stringify(x, (k, v) => v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(q => [q, v[q]])) : v);
if (!back || canon(back.value) !== canon(raw)) { console.error("FEHLER: Kurs steht nicht wie gesendet in der Datenbank"); process.exit(1); }
console.log((old ? "Ersetzt" : "Neu eingetragen") + ": " + key + " · " + course.chapters.length + " Kapitel");

// Checkliste zum Abhaken (nur wenn noch keine da ist – Filips Haken werden nie überschrieben)
if (raw.klausur_id && course.items) {
  const all = ((await api("GET", "einstellungen?select=value&key=eq.checklisten"))[0] || {}).value || {};
  if (all[raw.klausur_id]) console.log("Checkliste gibt es schon – unverändert gelassen.");
  else { const items = course.items.map(it => { const chs = course.chapters.filter(ch => (ch.nrs || []).map(String).includes(String(it.nr)));
      return { nr: String(it.nr), area: it.area || "", short: it.short || (it.title.length > 44 ? it.title.slice(0, 42) + "…" : it.title), title: it.title, book: it.book || [], paper: it.paper || [], keys: [...new Set(chs.flatMap(ch => ch.keys))],
        learn: chs.length ? [{ h: "Im Lernkurs", t: chs.map(ch => "**" + ch.title + "** – " + ch.goal).join("\n"), f: "", ex: [] }] : [] }; });
    all[raw.klausur_id] = { title: raw.title, fach: raw.fach, src: "text", items, st: {} }; await upsert("checklisten", all); console.log("Checkliste angelegt: " + items.length + " Punkte"); } }
console.log("Ansehen: https://filipvsh.github.io/lern-cockpit/#/kurs/" + raw.id);

/* =====================================================================
   LERN-COCKPIT · FEHLERHEFT
   Alles, was in Mathe-Übungen, Grammatik-Drill und Probe-Klausuren/-Arbeiten
   falsch war, an einem Ort – mit „Fehler üben“. Eine Aufgabe verschwindet,
   sobald sie im Fehler-Üben richtig gelöst wurde (oder per „Kann ich jetzt“).
   Gespeichert in einstellungen.fehlerheft = [{ id, src, key, topic, fach,
   prompt, answer, given, d, n }]  (src: "mathe" | "drill")
   #/fehler[?fach=…]
   ===================================================================== */
const FEHLER_MAX = 150;
const fehlerAll = () => (setting("fehlerheft", []) || []).filter(e => e && e.key);
const fehlerOf = f => fehlerAll().filter(e => e.fach === f);
const fehlerStore = list => setSetting("fehlerheft", list.slice(-FEHLER_MAX), 1500);
const fehlerFlush = () => spJetzt();
/** Begriffe und Quizfragen teilen sich je Kapitel einen Schlüssel (beg_, def_, quiz_). Damit jeder Begriff für sich zählt, gehört dort die Lösung zur id. */
const FE_SAMMEL = /(^|:)(beg|def|quiz)_/;
const feKurz = a => String(a == null ? "" : a).slice(0, 120);
const fehlerId = (src, key, answer) => src + ":" + key + (src === "mathe" && FE_SAMMEL.test(key) ? "|" + feKurz(answer) : "");
/** Fehler merken (gleiche Aufgabe → Zähler hoch, neueste Form behalten) */
function fehlerAdd(e) {
  const list = fehlerAll(), answer = feKurz(e.answer), id = fehlerId(e.src, e.key, answer);
  const alt = x => x.id === id || (x.id === e.src + ":" + e.key && x.answer === answer);   // auch Einträge von früher (ohne Lösung in der id)
  const old = list.find(alt);
  const row = Object.assign({}, e, { id, d: todayISO(), n: old ? (old.n || 1) + 1 : 1, given: String(e.given == null ? "" : e.given).slice(0, 80), prompt: String(e.prompt || "").slice(0, 200), answer });
  fehlerStore(list.filter(x => !alt(x)).concat([row]));
}
/** Richtig gelöst → genau diesen Eintrag streichen */
function fehlerResolve(src, key, answer) {
  const sammel = src === "mathe" && FE_SAMMEL.test(key), id = fehlerId(src, key, answer), weg = x => x.id === id || (x.id === src + ":" + key && (!sammel || x.answer === feKurz(answer)));
  const list = fehlerAll(); if (list.some(weg)) fehlerStore(list.filter(x => !weg(x)));
}
/** Aufgabe zu einem Eintrag: bei Begriffen und Quizfragen genau dieselbe, bei Rechenaufgaben dieselbe Art mit neuen Zahlen. null = gibt es im Kurs nicht mehr */
function fehlerAufgabe(e, lvl) {
  if (e.src !== "mathe" || !(MK.GEN[e.key] || e.key === "graph:pick")) return null;
  if (!FE_SAMMEL.test(e.key)) return MK.make(e.key, lvl, Math.random, GRAPH_FUNCS);
  for (let i = 0; i < 400; i++) { const t = MK.make(e.key, lvl); if (feKurz(MK.answerText(t)) === e.answer) return t; }
  return null;
}
/** Runde „Fehler üben“: neueste zuerst, höchstens 10. Gibt es nur wenige Rechenaufgaben, kommen sie mit neuen Zahlen öfter. */
function fehlerAufgaben(fach, lvl) {
  const es = fehlerAll().filter(e => e.src === "mathe" && (e.fach || "Mathe") === fach).slice().reverse();
  const out = []; es.forEach(e => { if (out.length < 10) { const t = fehlerAufgabe(e, lvl); if (t) out.push(t); } });
  const zahl = out.filter(t => !FE_SAMMEL.test(t.key)).map(t => t.key);
  for (let i = 0; zahl.length && out.length < 5; i++) out.push(MK.make(zahl[i % zahl.length], lvl, Math.random, GRAPH_FUNCS));
  return out;
}
/** Anzeige-Name einer Gruppe */
function fehlerGroupName(e) {
  if (e.src === "drill") { const t = DRILL.TOPICS.find(x => x.id === e.topic); return "Grammatik · " + (t ? t.short : e.topic); }
  if (typeof LERNKURSE === "function") { for (const c of LERNKURSE()) { if (c.id === "physik") continue; const ch = c.chapters.find(x => chKeys(c, x).includes(e.key)); if (ch) return c.title + " · " + ch.short; } }
  if (typeof PHYS !== "undefined" && e.key.startsWith("ph:")) { const p = PHYS.ITEMS.find(i => i.keys.includes(e.key)); return "Kinematik · " + (p ? p.short : "Physik"); }
  const it = typeof MC !== "undefined" && MC.ITEMS.find(i => i.keys.includes(e.key)); if (it) return "Checkliste " + it.nr + " · " + it.short;
  const t = MK.TOPICS.find(x => e.key.startsWith(x.id + ":")); return t ? t.title : "Mathe";
}
const fehlerGroupKey = e => e.src === "drill" ? "drill:" + e.topic : e.fach && e.fach !== "Mathe" ? "mathe:" + e.fach : "mathe";
const givenText = g => g === "none" ? "keine Lösung" : Array.isArray(g) ? g.filter(x => String(x || "").trim()).join(" | ") : g == null ? "" : String(g);

V.fehler = () => {
  if (typeof LERNKURSE === "function") LERNKURSE();   // meldet die Aufgaben der Datenbank-Kurse an
  const f = ROUTE.query.fach || ""; const list = fehlerAll().filter(e => !f || e.fach === f).slice().reverse();
  const head = pageHead("📕 Fehlerheft" + (f ? " · " + esc(f) : ""), { back: f ? ["#/fach/" + encodeURIComponent(f), f] : ["#/faecher", "Fächer"], sub: "Hier landet alles, was du falsch hattest. Tippe eine Aufgabe an, um die Lösung zu sehen. Richtig geübt, verschwindet sie." });
  if (!list.length) return head + '<div class="card">' + emptyState("check", "Keine offenen Fehler", "Super! Sobald du in Mathe-Übungen, im Grammatik-Drill oder in Probe-Klausuren etwas falsch hast, steht es hier.") + '</div>';
  const groups = {}; list.forEach(e => { const g = fehlerGroupKey(e); (groups[g] = groups[g] || []).push(e); });
  return head + '<div class="fe-sum card"><b>' + plural(list.length, "offener Fehler", "offene Fehler") + '</b>' + (f ? "" : " in " + plural([...new Set(list.map(e => e.fach))].length, "Fach", "Fächern")) + '</div>' +
    Object.entries(groups).map(([g, es]) => {
      const byName = {}; es.forEach(e => { const n = fehlerGroupName(e); (byName[n] = byName[n] || []).push(e); });
      const ub = es.filter(e => e.src === "drill" || MK.GEN[e.key] || e.key === "graph:pick").length;
      return '<div class="card fe-group"><div class="km-row-h"><h2 style="margin:0">' + esc(es[0].fach) + (g.startsWith("drill:") ? " · Grammatik" : "") + '</h2>' + (ub ? '<button class="btn primary sm" data-fepractice="' + esc(g) + '">' + ICO.play + 'Fehler üben (' + ub + ')</button>' : '') + '</div>' + (ub < es.length ? '<p class="t-sub fe-hin">' + (ub ? (es.length - ub === 1 ? "Zu einer Aufgabe" : "Zu " + (es.length - ub) + " Aufgaben") : "Hier") + ' gibt es keine Übung mehr. Sieh dir die Lösung an und tipp auf ✓, wenn du es kannst.</p>' : '') +
        Object.entries(byName).map(([n, xs]) => '<div class="fe-sub">' + esc(n) + '</div>' + xs.slice(0, 12).map(e => '<div class="fe-row"><details class="fe-d"><summary class="fe-q">' + esc(e.prompt) + (e.n > 1 ? ' <span class="fe-n">' + e.n + '× falsch</span>' : '') + '</summary><div class="fe-a">Richtig: <b>' + esc(e.answer) + '</b>' + (e.given ? ' · du: <s>' + esc(e.given) + '</s>' : '') + '</div></details><button class="fe-ok" data-feok="' + esc(e.id) + '" title="Kann ich jetzt" aria-label="Kann ich jetzt">✓</button></div>').join("") + (xs.length > 12 ? '<div class="t-sub fe-mehr">und ' + (xs.length - 12) + ' weitere</div>' : '')).join("") + '</div>';
    }).join("");
};
function bindFehler() {
  document.querySelectorAll("[data-feok]").forEach(b => b.onclick = async () => { const list = fehlerAll().filter(x => x.id !== b.dataset.feok); fehlerStore(list); await fehlerFlush(); route(); });
  document.querySelectorAll("[data-fepractice]").forEach(b => b.onclick = () => {
    const g = b.dataset.fepractice; const es = fehlerAll().filter(e => fehlerGroupKey(e) === g);
    if (g === "mathe") mkStart("fehler"); else if (g.startsWith("mathe:")) mkStart("fehler:" + g.slice(6)); else drillStart(g.slice(6), es.map(e => e.key));
  });
}

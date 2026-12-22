/* =====================================================================
   LERN-COCKPIT · KLAUSURTRAINING – Rechenteil (ohne Anzeige, getestet in tests/engine.test.js)
   Ein Kurs kann ein Training mitbringen: wenige, ausgewählte Aufgaben in Blöcken (Daten: docs/KURS-FORMAT.md).
   - fmt(s)            Text mit Formelzeichen → HTML: \f{a}{b} Bruch · \w{…} Wurzel · ^{…} · _{…} · **fett** · `GeoGebra`
   - num / lists / points / term   lesen, was Filip eintippt („−1,5“, „1/2“, „2π“, „7:30“, „0; 4; −4“, „(2 | 0)“, „2(x−3)⁴−1,5“)
   - check(feld, eingabe, teil)    { ok, msg } – mit einer Rückmeldung, die zum Fehler passt
   - validate(training, kurs)      Liste der Fehler in den Daten (tools/kurs-check.mjs)
   Anzeige: js/views-training.js
   ===================================================================== */
(function (root, factory) {
  const isNode = typeof module === "object" && module.exports;
  const K = factory(isNode ? require("./kurs-db.js") : root.KD, isNode ? require("./kurs-buch.js") : root.BK);
  if (isNode) module.exports = K; else root.TR = K;
})(typeof self !== "undefined" ? self : this, function (KD, BK) {
  const esc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  /* ---------- Formeltext → HTML ---------- */
  const WURZEL = '<svg viewBox="0 0 10 20" preserveAspectRatio="none" aria-hidden="true"><path d="M.4 12.2 2.6 10.8 5.4 18.8 9.6.7" fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>';
  const NB = "\u00a0";
  /** Rechnungen nicht mitten im Rechenschritt umbrechen: Kurzes bleibt ganz zusammen, Längeres trennt nur VOR dem Rechenzeichen (nie in `Befehlen`) */
  const zusammen = s => s.split("`").map((t, i) => i % 2 ? t : t
    .replace(/\(([^()\n]{1,24})\)/g, (m, a) => / [=+−·|:] /.test(a) && !/[a-zäöüß]{3,}/i.test(a) ? "(" + a.replace(/ /g, NB) + ")" : m)
    .replace(/ ([=+−·≈≤≥±]) (?=\S)/g, " $1" + NB)
    .replace(/[^\s(„]{1,12}(?: [=+−·≈≤≥±]\u00a0[^\s]{1,12}){1,3}/g, m => m.length <= 18 ? m.replace(/ /g, NB) : m)).join("`");
  function fmt(src) {
    const s = zusammen(String(src == null ? "" : src)).replace(/([:=(]\s?)([+−]) (?=\d)/g, "$1$2\u00a0").replace(/\(([^()|\n]{1,16}) \| ([^()|\n]{1,16})\)/g, (m, a, b) => "(" + a.replace(/ /g, "\u00a0") + "\u00a0|\u00a0" + b.replace(/ /g, "\u00a0") + ")"); let i = 0;   // „: + 1,5“ nicht trennen
    // „(\f{a}{b})“: Klammern um einen einzelnen Bruch werden so hoch wie der Bruch
    const bruchEnde = j => { for (let g = 0; g < 2; g++) { if (s[j] !== "{") return -1; let d = 0; do { if (s[j] === "{") d++; else if (s[j] === "}") d--; j++; } while (d && j < s.length); } return j; };
    const group = () => { if (s[i] !== "{") return ""; i++; const o = parse("}"); i++; return o; };
    function parse(end) {
      let out = "";
      while (i < s.length && !(end && s.startsWith(end, i))) {
        if (s.startsWith("(\\f{", i) && s[bruchEnde(i + 3)] === ")") { i += 3; const a = group(), b = group(); i++; out += '<span class="mp">(</span><span class="mf"><span>' + a + '</span><span>' + b + '</span></span><span class="mp">)</span>'; }
        else if (s.startsWith("\\f{", i)) { i += 2; const a = group(), b = group(); out += '<span class="mf"><span>' + a + '</span><span>' + b + '</span></span>'; }
        else if (s.startsWith("\\w{", i)) { i += 2; out += '<span class="mw">' + WURZEL + '<span>' + group() + '</span></span>'; }
        else if (s.startsWith("^{", i)) { i++; out += "<sup>" + group() + "</sup>"; }
        else if (s.startsWith("_{", i)) { i++; out += "<sub>" + group() + "</sub>"; }
        else if (s.startsWith("**", i)) { i += 2; const o = parse("**"); i += 2; out += "<b>" + o + "</b>"; }
        else if (s[i] === "`") { const j = s.indexOf("`", i + 1), e = j < 0 ? s.length : j; out += "<code>" + esc(s.slice(i + 1, e)) + "</code>"; i = e + 1; }
        else if (s[i] === "\n") { out += "<br>"; i++; }
        else { out += esc(s[i]); i++; }
      }
      return out;
    }
    return parse("");
  }
  /** Zahl für Rückmeldungen: 0.5 → „0,5“, −1 → „−1“ */
  const zeig = v => String(Math.round(v * 100) / 100).replace(".", ",").replace("-", "−");
  const zeigListe = a => a.map(zeig).join(a.length === 2 ? " und " : "; ");

  /* ---------- Eingaben lesen ---------- */
  const clean = s => String(s == null ? "" : s).replace(/[−–—‒]/g, "-").replace(/[\u00a0\u2009\u202f]/g, " ").trim();
  const HOCH = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁻": "-", "⁺": "+" };
  const BRUCH = { "½": "(1/2)", "¼": "(1/4)", "¾": "(3/4)", "⅓": "(1/3)", "⅔": "(2/3)", "⅙": "(1/6)", "⅛": "(1/8)", "⅕": "(1/5)" };
  const EINHEIT = /\s*(°\s*c|mm\s*(\/|pro)\s*tag|mm|cm|dm|meter|metern|m|sekunden|sekunde|sek\.?|s|stunden|stunde|std\.?|h|uhr|tagen|tage|tag|flächeneinheiten|fe|einheiten|einheit)\s*\.?$/i;
  /** gemeinsame Schreibweise für den Rechenausdruck (KD.expr) */
  function ausdruck(s) {
    return clean(s).toLowerCase().replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+/g, m => "^(" + [...m].map(c => HOCH[c]).join("") + ")").replace(/[½¼¾⅓⅔⅙⅛⅕]/g, c => BRUCH[c])
      .replace(/[·×•∙⋅]/g, "*").replace(/:/g, "/").replace(/[[{]/g, "(").replace(/[\]}]/g, ")").replace(/(\d)\s*,\s*(\d)/g, "$1.$2").replace(/\s+/g, "")
      .replace(/π/g, "pi").replace(/√\(/g, "sqrt(").replace(/√([\d.]+|pi|x)/g, "sqrt($1)").replace(/pi(?=[a-z(])/g, "pi*").replace(/x(?=(sin|cos|pi|sqrt))/g, "x*");
  }
  /** eine Zahl: „−1,5“ · „1/2“ · „2π“ · „7:30“ (Uhrzeit → 7,5) · „1 1/2“ · Einheiten und „x =“ werden überlesen */
  function num(raw) {
    let s = clean(raw).replace(/^[^=]*=\s*/, "").replace(/^(≈|~|ca\.?|etwa|rund)\s*/i, "");
    let m = s.match(/^(\d{1,2})\s*:\s*(\d{2})\s*(uhr|h)?$/i) || s.match(/^(\d{1,2})\.(\d{2})\s*uhr$/i); if (m) return +m[1] + m[2] / 60;
    s = s.replace(EINHEIT, ""); if (!s) return NaN;
    m = s.match(/^(-?)\s*(\d+)\s+(\d+)\s*\/\s*(\d+)$/); if (m) return (m[1] ? -1 : 1) * (+m[2] + m[3] / m[4]);
    const e = ausdruck(s); if (!/^[-+*/^().\dpisqrt]+$/.test(e)) return NaN;
    try { const v = KD.expr(e); return typeof v === "number" && isFinite(v) ? v : NaN; } catch (x) { return NaN; }
  }
  /** mehrere Zahlen: mögliche Lesarten (das Komma kann Dezimalkomma oder Trenner sein) */
  function lists(raw) {
    let s = clean(raw).replace(/(\d{1,2}:\d{2})\s*(?:uhr)?\s*-\s*(?=\d)/gi, "$1;").replace(/\b(von|zwischen|ab|etwa|ungefähr|circa|ca\.?)(?![a-zäöüß])/gi, " ").replace(/[{}]/g, " ").replace(/\b[LN]\s*=/g, " ").replace(/[a-zA-Z][\s_]*[₀-₉\d]*(\s*[,/]\s*[₀-₉\d]+)*\s*=\s*/g, ";").replace(/\b(und|oder|sowie|bis)\b|[∧∨&\n|]/gi, ";");
    const tok = re => s.split(re).map(x => x.trim().replace(/^[,;.\s]+|[,;\s]+$/g, "")).filter(Boolean)
      .flatMap(x => { const p = x.match(/^(.*?)(±|\+\s*\/\s*-|\+-)(.+)$/); return p ? [(p[1].trim() || "0") + "+(" + p[3] + ")", (p[1].trim() || "0") + "-(" + p[3] + ")"] : [x]; }).map(num);
    const c = [tok(/;|,\s+/)]; if (!/;/.test(s) && /,/.test(s)) c.push(tok(/,/)); if (!/[;,]/.test(s) && /\s/.test(s.trim())) c.push(tok(/\s+/));
    return c.filter(a => a.length && a.every(v => !isNaN(v))).map(a => a.filter((v, i) => a.findIndex(w => Math.abs(w - v) < 1e-9) === i));
  }
  /** Punkte „(0 | 0) und N₂(2|0)“ → [[0,0],[2,0]]; null, wenn keine Klammerpaare da sind */
  function points(raw) {
    const g = clean(raw).match(/\(([^()]*)\)/g); if (!g) return null;
    const out = g.map(x => { const t = x.slice(1, -1); let p = t.split("|"); if (p.length !== 2) p = t.split(";"); if (p.length !== 2 && (t.match(/\//g) || []).length === 1) p = t.split("/"); if (p.length !== 2) p = t.split(/,\s+/); if (p.length !== 2) p = t.split(",");
      return p.length === 2 ? p.map(num) : [NaN, NaN]; });
    return out.every(p => !isNaN(p[0]) && !isNaN(p[1])) ? out : null;
  }
  /** Funktionsterm in x → Ausdruck für KD.expr; null, wenn er nicht lesbar ist */
  function term(raw) {
    const e = ausdruck(clean(raw).replace(/^[a-zA-Z]\s*[₀-₉\d]*\s*\(\s*[a-zA-Z]\s*\)\s*=\s*/, "").replace(/^y\s*=\s*/i, ""));
    if (!e) return null;
    try { const v = KD.expr(e, { x: 1.2345 }); return typeof v === "number" ? e : null; } catch (x) { return null; }
  }
  const XS = [-2.3, -1.7, -1.1, -0.4, 0.3, 0.7, 1.6, 2.9, 3.4];
  function sameTerm(a, b, tol) {
    let n = 0; for (const x of XS) { let p, q; try { p = KD.expr(a, { x }); q = KD.expr(b, { x }); } catch (e) { return false; } if (!isFinite(p) || !isFinite(q)) continue; n++; if (Math.abs(p - q) > (tol || 0) + 1e-7 * (1 + Math.abs(q))) return false; }
    return n >= 5;
  }

  /* ---------- Vergleichen ---------- */
  const nah = (a, b, tol) => Math.abs(a - b) <= (tol || 0) + 1e-7 * (1 + Math.abs(b));
  const setEq = (a, b, eq) => a.length === b.length && a.every(x => b.some(y => eq(x, y))) && b.every(y => a.some(x => eq(x, y)));
  const N = n => n === 1 ? "eine Lösung" : n + " Lösungen";

  function checkZahlen(f, raw) {
    const eq = (x, y) => nah(x, y, f.tol), pt = points(raw);
    if (pt) { const xs = pt.map(p => p[0]); if (pt.every(p => p[1] === 0) && setEq(xs, f.a, eq)) return { ok: true, msg: "Richtig. Nullstellen sind x-Werte: Schreib lieber x₁ = " + zeig(f.a[0]) + " als (" + zeig(f.a[0]) + " | 0)." };
      return { ok: false, msg: "Hier sind Zahlen gefragt, keine Punkte." }; }
    const cs = (f.zeit ? lists(String(raw).replace(/(\d{1,2})[.,]([0-5]\d)(?!\d)/g, "$1:$2")) : []).concat(lists(raw)); if (!cs.length) return { ok: false, unlesbar: true, msg: "Das kann ich nicht lesen. Schreib die " + (f.zeit ? "Uhrzeiten mit Strichpunkt dazwischen, zum Beispiel 8:15; 9:40." : "Zahlen mit Strichpunkt dazwischen, zum Beispiel −1; 0; 2,5.") };
    if (cs.some(c => setEq(c, f.a, eq))) return { ok: true, msg: "Richtig!" };
    for (const [w, m] of f.fehler || []) if (cs.some(c => setEq(c, w, eq))) return { ok: false, msg: m };
    const c = cs.slice().sort((p, q) => q.filter(v => f.a.some(y => eq(v, y))).length - p.filter(v => f.a.some(y => eq(v, y))).length)[0];
    const gut = c.filter(v => f.a.some(y => eq(v, y))), schlecht = c.filter(v => !f.a.some(y => eq(v, y))), fehlt = f.a.filter(y => !c.some(v => eq(v, y)));
    if (!schlecht.length) return { ok: false, msg: "Das stimmt so weit. Es " + (fehlt.length === 1 ? "fehlt" : "fehlen") + " aber noch " + N(fehlt.length) + "." + (fehlt.length === 1 && fehlt[0] === 0 ? " Auch die 0 kann eine Nullstelle sein." : "") };
    const vz = schlecht.filter(v => v !== 0 && fehlt.some(y => eq(-v, y))); if (vz.length) return { ok: false, msg: "Prüf das Vorzeichen bei " + zeigListe(vz) + "." };
    if (gut.length) return { ok: false, msg: zeigListe(gut) + (gut.length === 1 ? " stimmt, " : " stimmen, ") + zeigListe(schlecht) + (schlecht.length === 1 ? " noch nicht." : " noch nicht.") };
    return { ok: false, msg: "" };
  }
  /** „6.50“ oder „6,50“ bei einer Uhrzeit: Stunde und Minuten. Zählt nur, wenn es passt – 7,5 bleibt eine Zahl */
  const punktZeit = raw => { const m = clean(raw).match(/^(\d{1,2})\s*[.,]\s*([0-5]\d)$/); return m ? +m[1] + m[2] / 60 : NaN; };
  function checkZahl(f, raw) {
    const uhr = f.zeit ? punktZeit(raw) : NaN; if (!isNaN(uhr)) { if (nah(uhr, f.a, f.tol)) return { ok: true, msg: "Richtig!" }; for (const [w, m] of f.fehler || []) if (nah(uhr, w, 0.006)) return { ok: false, msg: m }; }
    const v = num(raw); if (isNaN(v)) { const l = lists(raw); if (l.some(c => c.length > 1)) return { ok: false, msg: "Hier ist nur eine Zahl gefragt." }; return { ok: false, unlesbar: true, msg: "Das kann ich nicht lesen. Schreib nur die Zahl, zum Beispiel " + (f.zeit ? "8:15" : "−1,5") + "." }; }
    if (nah(v, f.a, f.tol)) { const t = clean(raw); if (f.zeit && !/:|uhr/i.test(t) && Math.abs(f.a - Math.round(f.a)) > 0.02) return { ok: false, msg: "Die Zahl stimmt. Schreib sie noch als Uhrzeit: Die Nachkommastellen mal 60 sind die Minuten." }; return { ok: true, msg: "Richtig!" }; }
    for (const [w, m] of f.fehler || []) if (nah(v, w, Math.max(f.tol || 0, 0.006))) return { ok: false, msg: m };
    if (f.a !== 0 && nah(-v, f.a, f.tol)) return { ok: false, msg: "Die Zahl stimmt, aber das Vorzeichen nicht." };
    return { ok: false, msg: "" };
  }
  function checkPunkte(f, raw) {
    const ex = (x, y) => nah(x, y, f.tol), eq = (p, q) => ex(p[0], q[0]) && ex(p[1], q[1]), viele = f.a.length > 1; const p = points(raw);
    if (!p) { const l = lists(raw); if (l.some(c => setEq(c, [...new Set(f.a.map(q => q[0]))], ex))) return { ok: false, msg: viele ? "Die x-Werte stimmen. Gefragt sind aber Punkte. Schreib sie so: (x | y)." : "Der x-Wert stimmt. Gefragt ist aber ein Punkt: (x | y)." };
      return { ok: false, unlesbar: true, msg: "Schreib " + (viele ? "die Punkte" : "den Punkt") + " so: (1 | 3)" + (viele ? "; (2 | 5)" : "") + "." }; }
    if (setEq(p, f.a, eq)) return { ok: true, msg: "Richtig!" };
    for (const [w, m] of f.fehler || []) if (setEq(p, w, eq)) return { ok: false, msg: m };
    if (setEq(p.map(q => [q[1], q[0]]), f.a, eq)) return { ok: false, msg: "Vorn steht der x-Wert, hinten der y-Wert. Du hast sie vertauscht." };
    const gut = p.filter(q => f.a.some(r => eq(q, r))).length; if (gut === p.length) return { ok: false, msg: (gut === 1 ? "Der Punkt stimmt." : "Die Punkte stimmen.") + " Es fehlt aber noch " + (f.a.length - gut === 1 ? "einer." : f.a.length - gut + ".") };
    if (setEq(p.map(q => q[0]), f.a.map(q => q[0]), ex)) return { ok: false, msg: (viele ? "Die x-Werte stimmen" : "Der x-Wert stimmt") + ", beim y-Wert ist noch ein Fehler." };
    return { ok: false, msg: gut ? "Ein Teil stimmt schon, aber nicht alles." : "" };
  }
  function checkTerm(f, raw) {
    const t = term(raw); if (!t) return { ok: false, unlesbar: true, msg: /(sin|cos)\s*[^(\s]/i.test(clean(raw)) ? "Schreib den Sinus mit Klammer: sin(x)." : "Das kann ich nicht lesen. Prüf die Klammern. Hochzahlen tippst du mit den Tasten darunter." };
    if (sameTerm(t, f.a, f.tol)) return { ok: true, msg: "Richtig!" };
    for (const [w, m] of f.fehler || []) if (sameTerm(t, w, f.tol)) return { ok: false, msg: m };
    return { ok: false, msg: "" };
  }
  /** ein Feld prüfen. raw: Text bzw. bei Auswahl der Index (oder null) */
  function check(f, raw, teil) {
    if (f.typ === "wahl") { if (raw == null || raw === "") return { ok: false, leer: true, msg: "Wähl erst etwas aus." }; return +raw === f.a ? { ok: true, msg: "Richtig!" } : { ok: false, msg: (f.nein || {})[String(raw)] || f.tipp || (teil && teil.tipp) || "" }; }
    if (!clean(raw)) return { ok: false, leer: true, msg: "Trag erst dein Ergebnis ein." };
    return { zahlen: checkZahlen, zahl: checkZahl, punkte: checkPunkte, term: checkTerm }[f.typ](f, raw);
  }

  /* ---------- Aufbau ---------- */
  const has = c => !!(c && c.training && Array.isArray(c.training.bloecke) && c.training.bloecke.length);
  /** alle Aufgaben in Reihenfolge: [{ a, b, bi, nr }] */
  const all = c => { let nr = 0; return has(c) ? c.training.bloecke.flatMap((b, bi) => b.aufgaben.map(a => ({ a, b, bi, nr: ++nr }))) : []; };
  /** Wohin als Nächstes? zuerst Offenes (in Reihenfolge), dann „Nochmal üben“. state(a) → "" | "an" | "ok" | "nochmal" */
  const next = (c, state, nach) => { const l = all(c), i = nach ? l.findIndex(x => x.a.id === nach) : -1, rot = l.slice(i + 1).concat(l.slice(0, i + 1)).filter(x => x.a.id !== nach); const offen = x => ["", "an"].includes(state(x.a)); return rot.find(offen) || rot.find(x => state(x.a) === "nochmal") || null; };

  /** Welche Aufgabe bringt am meisten? Je Punkt der Checkliste zählt, wie viele seiner Aufgaben noch nicht sitzen: Deckt eine Aufgabe
      mehrere solcher Punkte ab, steht sie weiter vorn. → [{ x, w, punkt: { nr, ok, n } }], das Wichtigste zuerst, bei Gleichstand
      der Reihe nach. punkt.auch = weitere Punkte dieser Aufgabe mit genau derselben Lücke. spaeter(a) = true schiebt eine Aufgabe
      ans Ende (z. B. heute schon auf „Nochmal üben“ gesetzt). */
  function wichtig(c, state, spaeter) {
    const je = {}; const l = all(c), st = l.map(x => state(x.a));
    l.forEach((x, i) => (x.a.punkte || []).forEach(p => { const s = je[p] = je[p] || { nr: String(p), ok: 0, n: 0 }; s.n++; if (st[i] === "ok") s.ok++; }));
    const luecke = p => 1 - je[p].ok / je[p].n;
    return l.filter((x, i) => st[i] !== "ok").map(x => { const ps = (x.a.punkte || []).slice().sort((p, q) => luecke(q) - luecke(p) || je[q].n - je[p].n);
      return { x, w: Math.round(ps.reduce((s, p) => s + luecke(p), 0) * 1000) / 1000, punkt: ps.length ? Object.assign({ auch: ps.slice(1).filter(p => je[p].ok === je[ps[0]].ok && je[p].n === je[ps[0]].n).map(String) }, je[ps[0]]) : null, spaeter: !!(spaeter && spaeter(x.a)) }; })
      .sort((a, b) => a.spaeter - b.spaeter || b.w - a.w || a.x.nr - b.x.nr);
  }
  /** Runde für die Zeit, die gerade da ist: von vorn nehmen, was noch hineinpasst (10 % darüber ist in Ordnung), sonst die kürzeste Aufgabe */
  function runde(liste, min) {
    let rest = min * 1.1; const out = [];
    liste.forEach(e => { if (e.x.a.min <= rest) { out.push(e); rest -= e.x.a.min; } });
    return out.length || !liste.length ? out : [liste.slice().sort((a, b) => a.x.a.min - b.x.a.min)[0]];
  }

  /* ---------- Operatoren (Bestimmen Sie …) ---------- */
  const TEILBAR = { angeben: ["geben", "an"], nachweisen: ["weisen", "nach"] };   // „Geben Sie … an“
  /** Operatoren-Tabelle des Kurses (Kopf: Operator | Bedeutung | …) → [{ namen, bedeutung, schreiben }] */
  function operatoren(c) {
    for (const ch of (c && c.chapters) || []) for (const s of ch.sec || []) if (s.tbl && s.tbl[0] && s.tbl[0][0] === "Operator" && s.tbl[0].length >= 3)
      return s.tbl.slice(1).map(r => ({ namen: String(r[0]).toLowerCase().split(/,\s*/), bedeutung: r[1], schreiben: r[2] }));
    return [];
  }
  /** Welche Operatoren stehen in einem Aufgabentext? → [{ von, bis, op }] (Stelle des Verbs im Text). Es zählt nur die Aufforderung „… Sie“ */
  function findeOperatoren(text, ops) {
    const out = []; const s = String(text || "");
    ops.forEach((op, i) => op.namen.forEach(n => { const [verb, rest] = TEILBAR[n] || [n]; if (!/^[a-zäöü]+$/.test(verb)) return;
      const re = new RegExp("(^|[^a-zäöüß])(" + verb + ")(?=\\s+Sie(?![a-zäöüß]))", "gi"); let m;
      while ((m = re.exec(s))) { const von = m.index + m[1].length, satz = s.slice(von).split(/[.!?](?:\s|$)/)[0]; if (!rest || new RegExp("\\s" + rest + "(?![a-zäöüß])", "i").test(satz)) out.push({ von, bis: von + verb.length, op: i }); } }));
    return out.sort((a, b) => a.von - b.von);
  }

  /* ---------- Prüfen der Daten ---------- */
  const isStr = x => typeof x === "string" && x.trim().length > 0;
  function validate(t, kurs) {
    const err = [], E = m => err.push("training: " + m); if (!t || !Array.isArray(t.bloecke) || !t.bloecke.length) return ["training: bloecke fehlt"];
    const ids = new Set(), bids = new Set(), chs = kurs ? kurs.chapters : null, keys = kurs && BK ? new Set(BK.allTasks(kurs).map(x => x.key)) : null, nrs = kurs && kurs.items ? new Set(kurs.items.map(i => String(i.nr))) : null;
    const vids = chs ? new Set(chs.flatMap(c => (c.vids || []).map(v => v.id))) : null;
    const plot = (p, w) => { try { if (!p || !Array.isArray(p.x) || !(p.x[0] < p.x[1]) || !Array.isArray(p.fns) || !p.fns.length) throw new Error("braucht fns[] und x:[von, bis]"); KD.plot(p); } catch (e) { E(w + "Bild: " + e.message); } };
    const klammern = (s, w) => { let d = 0; for (const c of String(s || "")) { if (c === "{") d++; else if (c === "}") d--; if (d < 0) break; } if (d) E(w + "geschweifte Klammern gehen nicht auf: " + String(s).slice(0, 60)); if ((String(s || "").match(/\*\*/g) || []).length % 2) E(w + "** nicht geschlossen: " + String(s).slice(0, 60)); };
    t.bloecke.forEach((b, bi) => { const wb = "Block " + (bi + 1) + ": "; if (!/^[a-z0-9]{1,12}$/.test(b.id || "") || bids.has(b.id)) E(wb + "id fehlt oder doppelt"); bids.add(b.id); if (!isStr(b.titel)) E(wb + "titel fehlt"); if (b.tag && !/^\d{4}-\d\d-\d\d$/.test(b.tag)) E(wb + "tag muss JJJJ-MM-TT sein"); if (!Array.isArray(b.aufgaben) || !b.aufgaben.length) return E(wb + "aufgaben fehlen");
      b.aufgaben.forEach(a => { const w = "Aufgabe " + a.id + ": "; if (!/^[a-z0-9]{1,12}$/.test(a.id || "") || ids.has(a.id)) E(w + "id fehlt oder doppelt"); ids.add(a.id);
        ["titel", "quelle"].forEach(k => { if (!isStr(a[k])) E(w + k + " fehlt"); }); if (!(a.min > 0)) E(w + "min (Minuten) fehlt");
        if (chs && a.kap && !chs.some(c => c.id === a.kap)) E(w + "Kapitel „" + a.kap + "“ gibt es nicht"); (a.buch || []).forEach(k => { if (keys && !keys.has(k)) E(w + "Aufgabe im Buch nicht gefunden: " + k); }); (a.vids || []).forEach(v => { if (vids && !vids.has(v)) E(w + "Video " + v + " steht in keinem Kapitel"); }); (a.punkte || []).forEach(p => { if (nrs && !nrs.has(String(p))) E(w + "Punkt " + p + " steht nicht auf der Checkliste"); });
        if (a.plot) plot(a.plot, w); (a.bilder || []).forEach(p => plot(p, w)); klammern(a.text, w);
        if (a.merke) { if (a.merke.svg && !KD.cleanSvg(a.merke.svg)) E(w + "merke.svg nicht erlaubt"); [a.merke.t, a.merke.t2, a.merke.f].concat((a.merke.tbl || []).flat()).forEach(s => klammern(s, w)); }
        if (!Array.isArray(a.teile) || !a.teile.length) return E(w + "teile fehlen"); const ns = new Set();
        a.teile.forEach(p => { const wp = w + p.n + ") "; if (!isStr(p.n) || ns.has(p.n)) E(wp + "n fehlt oder doppelt"); ns.add(p.n); if (!isStr(p.q) && !isStr(p.fx)) E(wp + "q oder fx fehlt"); klammern(p.q, wp); klammern(p.fx, wp); klammern(p.auch, wp); (p.hilfe || []).forEach(s => klammern(s, wp));
          if (!Array.isArray(p.weg) || !p.weg.length) E(wp + "weg (Musteraufschrieb) fehlt"); (p.weg || []).forEach(z => z.forEach(s => klammern(s, wp))); if (p.plot) plot(p.plot, wp);
          const fs = p.felder || []; if (!fs.length && !(p.kriterien || []).length) E(wp + "braucht felder oder kriterien");
          fs.forEach(f => { const wf = wp + (f.l || f.typ) + ": "; if (!["zahlen", "zahl", "punkte", "term", "wahl"].includes(f.typ)) return E(wf + "typ unbekannt");
            if (f.typ === "wahl") { if (!Array.isArray(f.o) || f.o.length < 2 || !(f.a >= 0 && f.a < f.o.length)) E(wf + "o[] und a (Index) nötig"); return; }
            if (f.typ === "zahl" && typeof f.a !== "number") E(wf + "a muss eine Zahl sein"); if (f.typ === "zahlen" && !(Array.isArray(f.a) && f.a.length && f.a.every(x => typeof x === "number"))) E(wf + "a muss eine Liste von Zahlen sein"); if (f.typ === "punkte" && !(Array.isArray(f.a) && f.a.length && f.a.every(q => Array.isArray(q) && q.length === 2))) E(wf + "a muss eine Liste von Punkten sein"); if (f.typ === "term" && !term(f.a)) E(wf + "Term nicht lesbar");
            // Die richtige Antwort muss als richtig erkannt werden, jede angegebene falsche als falsch – mit genau ihrer Rückmeldung
            const als = v => f.typ === "zahl" ? (f.zeit ? Math.floor(v + 1e-9) + ":" + String(Math.round((v % 1) * 60)).padStart(2, "0") : String(v)) : f.typ === "zahlen" ? v.join("; ") : f.typ === "punkte" ? v.map(q => "(" + q.join(" | ") + ")").join(" und ") : v;
            try { if (!check(f, als(f.a)).ok) E(wf + "richtige Antwort wird nicht erkannt: " + als(f.a)); (f.fehler || []).forEach(([v, m]) => { const r = check(f, f.typ === "zahl" ? String(v) : als(v)); if (r.ok || r.msg !== m) E(wf + "falsche Antwort " + (Array.isArray(v) ? als(v) : v) + " bekommt die falsche Rückmeldung (" + (r.ok ? "richtig" : r.msg) + ")"); }); } catch (e) { E(wf + e.message); } }); }); }); });
    return err;
  }
  return { fmt, num, lists, points, term, sameTerm, check, has, all, next, wichtig, runde, operatoren, findeOperatoren, validate, zeig };
});

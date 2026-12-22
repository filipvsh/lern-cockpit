/* =====================================================================
   LERN-COCKPIT · GEMERKTE AUFGABEN – Rechenteil (ohne Anzeige, getestet in tests/engine.test.js)
   Aufgaben merken, die noch nicht klar sind. Daraus entsteht ein Text zum Kopieren und Einfügen im Chat.
   Stand: einstellungen.kurs_merk = { "<Kurs-ID>:t:<Aufgabe>:<Teil>": { d, a?, n? }, "<Kurs-ID>:b:<Aufgaben-Schlüssel im Buch>": { d, n? } }
     d Tag · a eingetippte Antwort beim Merken · n eigene Notiz („Was verstehst du nicht?“)
   - plain(s)           Text mit Formelzeichen (\f{}{} \w{} ^{} _{} ** `) → normaler Text: „π/2“, „√(x + 1)“, „x²“
   - info(kurs, key)    alles zu einer gemerkten Aufgabe (null, wenn es sie im Kurs nicht mehr gibt)
   - list(kurs, map)    gemerkte Aufgaben eines Kurses in Kurs-Reihenfolge · gruppen(liste) nach Themenbereich
   - antwort(teil, v)   was eingetippt ist, als Text · text(kurs, liste) der Text zum Kopieren
   Anzeige: js/views-merken.js
   ===================================================================== */
(function (root, factory) {
  const isNode = typeof module === "object" && module.exports;
  const M = factory(isNode ? require("./kurs-training.js") : root.TR, isNode ? require("./kurs-buch.js") : root.BK);
  if (isNode) module.exports = M; else root.MR = M;
})(typeof self !== "undefined" ? self : this, function (TR, BK) {
  const HOCH = { 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹", "−": "⁻", "-": "⁻", "+": "⁺" };
  const TIEF = { 0: "₀", 1: "₁", 2: "₂", 3: "₃", 4: "₄", 5: "₅", 6: "₆", 7: "₇", 8: "₈", 9: "₉", ",": "," };
  const alle = (g, m) => g && [...g].every(c => m[c]) ? [...g].map(c => m[c]).join("") : null;
  function plain(src) {
    const s = String(src == null ? "" : src); let i = 0;
    const group = () => { if (s[i] !== "{") return ""; i++; const o = parse("}"); i++; return o; };
    const kl = t => /^([\wπ.,²³⁴⁵⁶]+|√\([^()]*\))$/.test(t) ? t : "(" + t + ")";   // Klammern um Zähler/Nenner nur, wenn nötig
    function parse(end) {
      let out = "";
      while (i < s.length && !(end && s.startsWith(end, i))) {
        if (s.startsWith("\\f{", i)) { i += 2; const a = group(), b = group(), q = kl(a) + "/" + kl(b); out += /[\wπ(\\]/.test(s[i] || "") ? "(" + q + ")" : q; }   // „(1/2)x“ statt „1/2x“
        else if (s.startsWith("\\w{", i)) { i += 2; out += "√(" + group() + ")"; }
        else if (s.startsWith("^{", i)) { i++; const g = group(); out += alle(g, HOCH) || "^(" + g + ")"; }
        else if (s.startsWith("_{", i)) { i++; const g = group(); out += alle(g, TIEF) || "_" + g; }
        else if (s.startsWith("**", i)) i += 2;
        else if (s[i] === "`") { const j = s.indexOf("`", i + 1), e = j < 0 ? s.length : j; out += s.slice(i + 1, e); i = e + 1; }
        else { out += s[i]; i++; }
      }
      return out;
    }
    return parse("").replace(/[ \t]{3,}/g, "   ").trim();
  }

  /** Was ist gezeichnet? (im Text gibt es keine Bilder, deshalb stehen die Terme dabei) */
  const kurz = t => String(t).replace(/1\.5707\d*/g, "pi/2").replace(/0\.7854\d*/g, "pi/4");
  const gezeichnet = ps => [...new Set(ps.filter(Boolean).flatMap(p => (p.fns || []).map(f => typeof f === "string" ? { f } : f).map(f => f.label && /=/.test(f.label) ? "Linie " + f.label : (f.label || p.title || "Graph") + ": " + kurz(f.f))))];

  const keyT = (kursId, aufgabe, teil) => kursId + ":t:" + aufgabe + ":" + teil;
  const keyB = (kursId, key) => kursId + ":b:" + key;

  function info(c, key) {
    const p = String(key).split(":"); if (!c || p[0] !== c.id) return null;
    const kap = id => (c.chapters || []).find(x => x.id === id);
    if (p[1] === "t") {
      const x = TR.all(c).find(y => y.a.id === p[2]), n = p.slice(3).join(":"), t = x && x.a.teile.find(y => String(y.n) === n); if (!t) return null;
      const ch = kap(x.a.kap);
      return { key, art: "t", ord: [0, x.nr, x.a.teile.indexOf(t)], bereich: x.a.bereich || (ch ? ch.short : x.b.titel), thema: t.thema || x.a.titel, aufgabe: x.a.titel, nr: x.nr, teil: String(t.n), quelle: x.a.quelle, punkte: (x.a.punkte || []).map(String),
        text: plain(x.a.text), frage: [plain(t.q), plain(t.fx)].filter(Boolean).join("\n"), loesung: t.weg.map(z => plain(z[0]) + (z[2] ? "   | " + plain(z[2]) : "") + (z[1] ? "   (" + plain(z[1]) + ")" : "")).join("\n"),
        bild: gezeichnet([x.a.plot].concat(x.a.bilder || [], t.plot)), ort: "#/training/" + c.id + "?a=" + x.a.id + "&t=" + encodeURIComponent(t.n), kennung: c.id + ", Klausurtraining " + x.a.id + ", Teil " + t.n };
    }
    if (p[1] === "b") {
      const k = p.slice(2).join(":"), l = BK.allTasks(c), i = l.findIndex(y => y.key === k); if (i < 0) return null;
      const t = l[i], ch = kap(t.ch), e = t.s.ex || {};
      return { key, art: "b", ord: [1, i, 0], bereich: ch ? ch.short : t.ch, thema: t.s.thema || (ch ? ch.short : t.s.h), aufgabe: t.s.h, quelle: t.s.h, punkte: t.points || [], text: plain(t.s.t), frage: plain(e.q), loesung: plain(e.a), bild: [],
        ort: "#/buch/" + c.id + "?p=" + encodeURIComponent("a:" + t.ch), kennung: c.id + ", Buch, " + t.s.h };
    }
    return null;
  }
  const list = (c, map) => Object.keys(map || {}).map(k => { const x = info(c, k); return x ? Object.assign(x, { d: map[k].d, a: map[k].a || "", n: map[k].n || "" }) : null; }).filter(Boolean)
    .sort((a, b) => a.ord[0] - b.ord[0] || a.ord[1] - b.ord[1] || a.ord[2] - b.ord[2]);
  const gruppen = l => { const g = []; l.forEach(x => { const h = g.find(y => y.bereich === x.bereich); if (h) h.l.push(x); else g.push({ bereich: x.bereich, l: [x] }); }); return g; };
  /** Eingaben einer Teilaufgabe als Text; v(i) liefert den Wert von Feld i (bei Auswahl den Index) */
  const antwort = (t, v) => (t.felder || []).map((f, i) => { const x = v(i); return x == null || String(x).trim() === "" ? "" : (f.l ? f.l.replace(/[:=?\s]+$/, "") + ": " : "") + (f.typ === "wahl" ? f.o[+x] : String(x).trim()); }).filter(Boolean).join("; ").slice(0, 300);

  const wo = x => x.art === "t" ? "„" + x.aufgabe + "“, Teil " + x.teil : "„" + x.aufgabe + "“";
  function block(x) {
    const z = ["Themenbereich: " + x.bereich, "Thema: " + x.thema + (x.punkte.length ? " (Punkt " + x.punkte.join(" und ") + " auf dem Zettel)" : ""), "Aufgabe: " + wo(x)];
    if (x.art === "t") z.push("Quelle: " + x.quelle);
    if (x.text) z.push("", "Aufgabentext:", x.text);
    if (x.frage) z.push("", x.art === "t" ? "Teil " + x.teil + ":" : "Aufgabentext:", x.frage);
    if (x.bild.length) z.push("", "Gezeichnet ist:", x.bild.join("\n"));
    if (x.a) z.push("", "Das habe ich eingetippt: " + x.a);
    if (x.n) z.push("", "Das verstehe ich nicht: " + x.n);
    if (x.loesung) z.push("", "Lösung aus dem Lern-Cockpit:", x.loesung);
    z.push("", "(" + x.kennung + ")"); return z.join("\n");
  }
  function text(c, l, datum) {
    if (!l.length) return ""; const eins = l.length === 1, f = c.fach;
    const kopf = (eins ? "Hilf mir bitte bei dieser Aufgabe (" + f + "). Ich verstehe sie noch nicht. " : "Hilf mir bitte bei diesen " + l.length + " Aufgaben (" + f + "). Ich verstehe sie noch nicht. Fang mit der ersten an. ") +
      "Erklär es mir Schritt für Schritt in einfachen Worten, am besten mit einem Bild." + (datum ? " Die Klausur ist am " + datum + "." : "");
    return kopf + "\n\n" + (eins ? block(l[0]) : l.map((x, i) => "=== Aufgabe " + (i + 1) + " von " + l.length + " ===\n" + block(x)).join("\n\n")) + "\n";
  }
  return { plain, keyT, keyB, info, list, gruppen, antwort, text };
});

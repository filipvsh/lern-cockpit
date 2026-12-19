/* =====================================================================
   LERN-COCKPIT · LERNBUCH – Rechenteil (ohne Anzeige, getestet in tests/engine.test.js)
   Aus den Kapiteln eines Datenbank-Kurses (docs/KURS-FORMAT.md) wird ein Buch:
   - kindOf(sec)      ordnet jeden Abschnitt ein: Erklärung · Beispiel · Aufgabe
   - splitChapter(ch) trennt ein Kapitel in Erklärteil und Aufgabenteil (Reihenfolge bleibt)
   - taskInfo(sec)    liest aus der Überschrift Quelle, Stufe und Nummer („Trainingsblatt … Level 1 · Nr. 2“)
   - paginate(h, H)   teilt Blöcke mit gemessener Höhe auf Seiten der Höhe H auf
   - layout(parts, H, opts) legt alle Teile des Buchs hintereinander (Kapitelanfang auf linker Seite)
   Alles ist optional im Kurs: Ein Abschnitt kann mit "art": "erklaerung" | "beispiel" | "aufgabe"
   selbst festlegen, was er ist; sonst entscheidet die Überschrift.
   ===================================================================== */
(function (root, factory) {
  const K = factory();
  if (typeof module === "object" && module.exports) module.exports = K; else root.BK = K;
})(typeof self !== "undefined" ? self : this, function () {
  const AUFGABE = /^(Trainingsblatt|Lerntheke|Dein Gruppenblatt|Gruppenblatt|Aufgabe)\b/i;
  const ZUGEHOERIG = /^(Kontrolle zu|Kontrolle zur|Bild zu|Aus Trainingsblatt)/i;
  const ARTEN = ["erklaerung", "beispiel", "aufgabe"];

  /** Was ist dieser Abschnitt? */
  function kindOf(s) {
    if (s && ARTEN.includes(s.art)) return s.art;
    const h = String((s && s.h) || "");
    if (AUFGABE.test(h) || ZUGEHOERIG.test(h)) return "aufgabe";
    if (s && s.ex) return "beispiel";
    return "erklaerung";
  }
  /** Reine Bild-Abschnitte, die zu einer Aufgabe gehören („Kontrolle zu …“, „Bild zu …“) */
  const isFigureOnly = s => !s.ex && !s.t && !s.f && !s.tbl && !!(s.plot || s.svg || s.flow || s.bars || s.gfx) && ZUGEHOERIG.test(String(s.h || ""));

  /** Kapitel → { erkl: Abschnitte (Erklärung + Beispiele), aufg: Aufgaben } – je mit Index im Kapitel */
  function splitChapter(ch) {
    const erkl = [], aufg = [];
    (ch.sec || []).forEach((s, i) => { const k = kindOf(s); (k === "aufgabe" ? aufg : erkl).push({ s, i, kind: k }); });
    return { erkl, aufg };
  }

  /** „Trainingsblatt Transformationen Level 1 · Nr. 2“ → { src, stufe, nr, extra } */
  function taskInfo(s) {
    const h = String(s.h || ""); const parts = h.split(/\s+·\s+/);
    let nr = "", extra = "", rest = parts.slice();
    const last = parts[parts.length - 1] || "";
    const m = last.match(/^(.*?)\bNr\.?\s*([0-9]+(?:\s*[a-z](?![a-zäöü]))?)\s*(.*)$/i);
    if (m) { nr = m[2].replace(/\s+/g, " ").trim(); extra = (m[3] || "").replace(/^[–-]\s*/, "").trim(); rest[rest.length - 1] = m[1].trim(); }
    rest = rest.filter(Boolean);
    if (extra === ")") extra = "";
    let src = rest[0] || h, stufe = rest.slice(1).join(" · ");
    const lv = src.match(/^(.*?)\s+(Level\s*\d)\s*$/i); if (lv) { src = lv[1]; stufe = stufe ? lv[2] + " · " + stufe : lv[2]; }
    if (!nr) { const d = src.split(/\s+[–-]\s+/); if (d.length > 1) { src = d[0]; extra = d.slice(1).join(" – "); } }
    return { src, stufe, nr, extra };
  }

  /** Beispiel-Überschrift: „Muster 1 – Nullstellen …“ → { label: "Muster 1", title: "Nullstellen …" } */
  function exampleHead(h) {
    const m = String(h || "").match(/^(Muster(?:\s*\d+)?|Aus dem Unterricht|Aus Trainingsblatt)\s*[–-]\s*(.+)$/i);
    return m ? { label: m[1], title: m[2] } : { label: "", title: String(h || "") };
  }

  /** heights[i] = Höhe von Block i → Seiten als Listen von Blockindizes. Zu hohe Blöcke stehen allein (die Seite scrollt). */
  function paginate(heights, H) {
    const pages = []; let cur = [], used = 0;
    heights.forEach((h, i) => { if (cur.length && used + h > H) { pages.push(cur); cur = []; used = 0; } cur.push(i); used += h; });
    if (cur.length) pages.push(cur);
    return pages;
  }

  /**
   * parts: [{ id, opener?: true, heights: [..] }] in Buchreihenfolge. Die ersten pageOffset Seiten sind vorbelegt
   * (Titelseite + Inhaltsverzeichnis). opts.parity: Kapitelanfänge (opener) stehen auf linken (ungeraden) Seiten –
   * dafür kommt bei Bedarf eine Leerseite („Platz für Notizen“) davor.
   * Ergebnis: { pages: [{ part, blocks, blank? }], start: { partId: Seitennummer (1-basiert) } }
   */
  function layout(parts, H, opts) {
    opts = opts || {}; const off = opts.pageOffset || 0;
    const pages = []; for (let i = 0; i < off; i++) pages.push({ part: null, blocks: [], fixed: true });
    const start = {};
    parts.forEach((p, pi) => {
      if (opts.parity && p.opener && pages.length % 2 === 1) pages.push({ part: null, blocks: [], blank: true });
      start[p.id] = pages.length + 1;
      const pg = paginate(p.heights, H);
      (pg.length ? pg : [[]]).forEach(b => pages.push({ part: pi, blocks: b }));
    });
    return { pages, start };
  }

  /** Seitennummer (1-basiert) → welche Seitenpaare gezeigt werden (Doppelseite = Seite 2k+1 und 2k+2; Einzelseite = jede) */
  function spreadOf(page, n, cols) { return cols === 2 ? Math.floor((Math.max(1, Math.min(page, n)) - 1) / 2) : Math.max(1, Math.min(page, n)) - 1; }
  const spreadCount = (n, cols) => cols === 2 ? Math.ceil(n / 2) : n;

  /** Wohin gehört ein Bild-Abschnitt? "loesung" = erscheint erst in der Lösung („Kontrolle …“, oder s.bild = "loesung"), sonst "aufgabe" */
  const figRole = s => (s && (s.bild === "loesung" || s.bild === "aufgabe")) ? s.bild : (/^Kontrolle/i.test(String((s && s.h) || "")) ? "loesung" : "aufgabe");

  /** Aufgabenliste (aus splitChapter) → Aufgaben mit ihren Bildern: Bild-Abschnitte hängen an der Aufgabe davor
      (stehen sie vor der ersten Aufgabe, an der ersten). Ohne Aufgabe bleiben sie "orphans". */
  function groupTasks(aufg, chId) {
    const tasks = []; let lead = []; const seen = {};
    (aufg || []).forEach(x => {
      if (isFigureOnly(x.s)) { const f = { s: x.s, i: x.i, role: figRole(x.s) }; if (tasks.length) tasks[tasks.length - 1].figs.push(f); else lead.push(f); }
      else { const base = (chId || "") + "|" + String(x.s.h || x.i).trim(); seen[base] = (seen[base] || 0) + 1;
        tasks.push({ s: x.s, i: x.i, figs: tasks.length ? [] : lead.splice(0), key: seen[base] > 1 ? base + "#" + seen[base] : base, points: pointsOf(x.s) }); }
    });
    return { tasks, orphans: lead };
  }

  /** Zu welchen Zettel-/Checklisten-Punkten (Nr.) gehört eine Aufgabe? s.punkt = "6" oder ["7","8"] */
  const pointsOf = s => { const p = s && s.punkt; return (Array.isArray(p) ? p : p == null || p === "" ? [] : [p]).map(String); };

  /** Alle Aufgaben eines Kurses (Kapitel-Reihenfolge) mit ihrem Haken-Schlüssel */
  function allTasks(c) {
    const out = [];
    (c.chapters || []).forEach(ch => groupTasks(splitChapter(ch).aufg, ch.id).tasks.forEach(t => out.push({ key: t.key, ch: ch.id, s: t.s, points: t.points })));
    return out;
  }
  /** Aufgaben-Haken: Schlüssel in einstellungen.kurs_aufgaben = "<Kurs-ID>:<Aufgaben-Schlüssel>" */
  const doneKey = (courseId, key) => courseId + ":" + key;
  /** Punkt-Nr. → Aufgaben-Schlüssel (nur Aufgaben mit Punkt-Zuordnung) */
  function tasksByPoint(c) {
    const m = {}; allTasks(c).forEach(t => t.points.forEach(p => (m[p] = m[p] || []).push(t.key))); return m;
  }
  /** Sind alle Aufgaben dieses Punkts abgehakt? (ohne Aufgaben: null = nicht entscheidbar) */
  function pointDone(c, nr, done) {
    const ks = tasksByPoint(c)[String(nr)] || []; if (!ks.length) return null;
    return ks.every(k => !!(done || {})[doneKey(c.id, k)]);
  }

  /** Operatoren aus dem Aufgabentext (bis zu 3, in Reihenfolge des Auftretens) mit dem, was auf das Blatt gehört
      (Wortlaut wie im Kapitel „Operatoren“ des Kurses). */
  const OPERATOREN = [
    ["angeben, nennen", /\b(gib|geben sie|nenne|nennen sie)\b/i, "nur das Ergebnis, sauber notiert"],
    ["entscheiden", /\b(entscheide|entscheiden sie)\b/i, "nur die Entscheidung hinschreiben"],
    ["berechnen", /\b(berechne|berechnen sie)\b/i, "Ansatz, alle Rechenschritte, Ergebnis"],
    ["bestimmen, ermitteln", /\b(bestimme|bestimmen sie|ermittle|ermitteln sie)\b/i, "Ansatz + Rechnung oder Ansatz + GeoGebra-Befehl + Ergebnis"],
    ["untersuchen", /\b(untersuche|untersuchen sie)\b/i, "wie bestimmen – und am Ende ein Ergebnis-Satz"],
    ["begründen, nachweisen, zeigen", /\b(begründe|begründen sie|zeige|zeigen sie|weise|weisen sie)\b/i, "Rechnung oder Argument mit Fachbegriffen, dann „Also gilt …“"],
    ["beschreiben", /\b(beschreibe|beschreiben sie)\b/i, "ganze Sätze mit Fachbegriffen, keine Begründung"],
    ["erläutern", /\b(erläutere|erläutern sie)\b/i, "Sätze: was wurde gemacht und warum"],
    ["deuten, interpretieren", /\b(deute|deuten sie|interpretiere|interpretieren sie)\b/i, "ein Satz mit Zahl + Einheit"],
    ["beurteilen", /\b(beurteile|beurteilen sie)\b/i, "Urteil mit Begründung: „… stimmt (nicht), weil …“"],
    ["skizzieren", /\b(skizziere|skizzieren sie)\b/i, "Achsen, Nullstellen, Verlauf – nicht jeder Punkt genau"],
    ["zeichnen", /\b(zeichne|zeichnen sie)\b/i, "Wertetabelle, Punkte eintragen, sauber verbinden"]
  ];
  function operatorsIn(q) {
    const t = String(q || ""), hits = [];
    OPERATOREN.forEach(([name, re, write]) => { const m = re.exec(t); if (m) hits.push({ name, write, at: m.index }); });
    return hits.sort((a, b) => a.at - b.at).slice(0, 3).map(({ name, write }) => ({ name, write }));
  }

  return { figRole, groupTasks, pointsOf, allTasks, doneKey, tasksByPoint, pointDone, operatorsIn, kindOf, isFigureOnly, splitChapter, taskInfo, exampleHead, paginate, layout, spreadOf, spreadCount, ARTEN };
});

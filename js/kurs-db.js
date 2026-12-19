/* =====================================================================
   LERN-COCKPIT · LERNKURSE AUS DER DATENBANK
   Ein Kurs ist reine Daten (JSON) in einstellungen."kursdb_<id>" – kein
   Code, kein Deploy je Klausur. Dieses Modul prüft die Daten, baut daraus
   ein Kurs-Objekt wie EK.COURSE (js/erdkunde.js) und meldet die Aufgaben
   bei MK.GEN an. Anzeige: js/views-kurs.js (unverändert für alle Kurse).
   Format und Beispiel: docs/KURS-FORMAT.md, tests/kurs-beispiel.json.
   Prüfen vor dem Eintragen: node tools/kurs-check.mjs <datei.json>
   Getestet in tests/engine.test.js.
   ===================================================================== */
(function (root, factory) {
  const isNode = typeof module === "object" && module.exports;
  const K = factory(isNode ? require("./mathekurs.js") : root.MK, isNode ? require("./erdkunde.js") : root.EK, isNode ? require("./physik-kurs.js") : root.PK);
  if (isNode) module.exports = K;
  else root.KD = K;
})(typeof self !== "undefined" ? self : this, function (MK, EK, PK) {
  const PREFIX = "kursdb_";
  const RESERVED = ["physik", "erdkunde", "englisch", "mathe"];
  const RES_CH = ["all", "begriffe", "merkblatt", "videos", "crash"];
  const pick = (a, r) => a[Math.floor(r() * a.length) % a.length];
  const shuffle = (a, r) => a.map(x => [r(), x]).sort((p, q) => p[0] - q[0]).map(x => x[1]);
  const esc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const isStr = x => typeof x === "string" && x.trim().length > 0;
  const isISO = x => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) && !isNaN(Date.parse(x));

  /* ---------- Rechenausdruck (sicher, ohne eval): + − · : ^ ( ) sqrt abs round min max, 2x = 2·x ---------- */
  const FN = { sqrt: Math.sqrt, abs: Math.abs, round: Math.round, min: Math.min, max: Math.max, sin: Math.sin, cos: Math.cos, floor: Math.floor, ceil: Math.ceil };
  function expr(src, vars) {
    const tk = String(src).match(/\d+\.?\d*|\.\d+|[A-Za-z_]\w*|[-+*/^(),]|\S/g) || []; let i = 0; const v = vars || {};
    const peek = () => tk[i], next = () => tk[i++];
    const starts = t => t != null && (/^[\d.]/.test(t) || /^[A-Za-z_]/.test(t) || t === "(");
    const E = () => { let x = T(); while (peek() === "+" || peek() === "-") x = next() === "+" ? x + T() : x - T(); return x; };
    const T = () => { let x = U(); for (;;) { if (peek() === "*") { next(); x *= U(); } else if (peek() === "/") { next(); x /= U(); } else if (starts(peek())) x *= P(); else return x; } };
    const U = () => peek() === "-" ? (next(), -U()) : peek() === "+" ? (next(), U()) : P();
    const P = () => { const b = A(); return peek() === "^" ? (next(), Math.pow(b, U())) : b; };
    const A = () => { const t = next();
      if (t == null) throw new Error("Ausdruck endet zu früh: " + src);
      if (/^[\d.]/.test(t)) return +t;
      if (t === "(") { const x = E(); if (next() !== ")") throw new Error("Klammer fehlt: " + src); return x; }
      if (/^[A-Za-z_]/.test(t)) {
        if (peek() === "(" && FN[t]) { next(); const args = [E()]; while (peek() === ",") { next(); args.push(E()); } if (next() !== ")") throw new Error("Klammer fehlt: " + src); return FN[t].apply(null, args); }
        if (t === "pi") return Math.PI;
        if (Object.prototype.hasOwnProperty.call(v, t)) return v[t];
        throw new Error("Unbekannt „" + t + "“ in: " + src); }
      throw new Error("Unerwartet „" + t + "“ in: " + src); };
    const out = E(); if (i < tk.length) throw new Error("Unerwartet „" + tk[i] + "“ in: " + src); return out;
  }
  const rnd6 = x => Math.round(x * 1e6) / 1e6;
  /** „{a}“ und „{a*b}“ im Text durch Zahlen ersetzen */
  const fill = (s, vals) => String(s == null ? "" : s).replace(/\{([^{}]+)\}/g, (_, e) => MK.fmt(rnd6(expr(e, vals))));
  function draw(vars, r) { const out = {};
    Object.keys(vars || {}).forEach(k => { const s = vars[k];
      if (Array.isArray(s)) { const st = s[2] || 1, n = Math.round((s[1] - s[0]) / st); out[k] = rnd6(s[0] + st * Math.floor(r() * (n + 1))); }
      else if (s && Array.isArray(s.pick)) out[k] = pick(s.pick, r);
      else out[k] = +s; });
    return out; }

  /* ---------- Grafiken aus Daten ---------- */
  const wrap = (s, n) => { const out = []; let line = ""; String(s).split(/\s+/).forEach(w => { if (line && (line + " " + w).length > n) { out.push(line); line = w; } else line = line ? line + " " + w : w; }); if (line) out.push(line); return out; };
  /** Fließdiagramm / Wirkungskette: Kästen untereinander mit Pfeilen. step = "Text" oder ["Titel", "Zusatz"] */
  function flow(steps) {
    const W = 420, bw = 360, x = (W - bw) / 2; let y = 8, g = "";
    steps.forEach((s, i) => { const [t, sub] = Array.isArray(s) ? s : [s, ""]; const l1 = wrap(t, 40), l2 = sub ? wrap(sub, 52) : []; const h = 16 + l1.length * 17 + l2.length * 14;
      g += '<rect x="' + x + '" y="' + y + '" width="' + bw + '" height="' + h + '" rx="10" class="e-b' + (i % 3 + 1) + '"/>';
      l1.forEach((l, j) => { g += '<text x="' + W / 2 + '" y="' + (y + 21 + j * 17) + '" text-anchor="middle" class="e-t">' + esc(l) + '</text>'; });
      l2.forEach((l, j) => { g += '<text x="' + W / 2 + '" y="' + (y + 20 + l1.length * 17 + j * 14) + '" text-anchor="middle" class="e-s">' + esc(l) + '</text>'; });
      y += h;
      if (i < steps.length - 1) { g += '<line x1="' + W / 2 + '" y1="' + (y + 2) + '" x2="' + W / 2 + '" y2="' + (y + 18) + '" class="e-ar"/><path d="M' + (W / 2 - 6) + ' ' + (y + 16) + 'h12l-6 9z" class="e-arh"/>'; y += 28; } });
    return '<svg class="eks" viewBox="0 0 ' + W + ' ' + (y + 8) + '" role="img" aria-label="Fließdiagramm">' + g + '</svg>';
  }
  /** Balkendiagramm: rows = [["Name", Zahl, "Anzeige (optional)"]] */
  function bars(rows, title) {
    const W = 420, lw = 130, max = Math.max.apply(null, rows.map(r => Math.abs(+r[1]) || 0)) || 1; let y = title ? 30 : 10, g = title ? '<text x="' + W / 2 + '" y="18" text-anchor="middle" class="e-h">' + esc(title) + '</text>' : "";
    rows.forEach((r, i) => { const w = Math.max(2, Math.abs(+r[1]) / max * (W - lw - 80));
      g += '<text x="' + (lw - 8) + '" y="' + (y + 15) + '" text-anchor="end" class="e-s">' + esc(String(r[0]).slice(0, 22)) + '</text><rect x="' + lw + '" y="' + y + '" width="' + rnd6(w).toFixed(1) + '" height="20" rx="4" class="e-b' + (i % 3 + 1) + '"/><text x="' + (lw + w + 6).toFixed(1) + '" y="' + (y + 15) + '" class="e-t">' + esc(r[2] != null ? r[2] : MK.fmt(+r[1])) + '</text>'; y += 28; });
    return '<svg class="eks" viewBox="0 0 ' + W + ' ' + (y + 4) + '" role="img" aria-label="' + esc(title || "Balkendiagramm") + '">' + g + '</svg>';
  }
  /** Funktionsgraph: { fns:["x^2", {f:"2x+1", label:"g"}], x:[-3,3], y:[-1,9], xl, yl, title, marks:[{x,y,label}] } */
  function plot(p) {
    const [x0, x1] = p.x; const fns = p.fns.map(f => typeof f === "string" ? { f } : f);
    const pts = fns.map(f => PK.curve(x => { try { return expr(f.f, { x }); } catch (e) { return NaN; } }, x0, x1, 120));
    let y0, y1; if (p.y) [y0, y1] = p.y; else { const ys = pts.flat().map(q => q[1]).filter(isFinite); y0 = Math.min(0, Math.min.apply(null, ys)); y1 = Math.max(0, Math.max.apply(null, ys)); }
    const lines = []; pts.forEach((ps, k) => { let seg = []; const push = () => { if (seg.length > 1) lines.push({ pts: seg, c: k % 4 + 1, label: lines.some(l => l.k === k) ? null : fns[k].label, k }); seg = []; };
      ps.forEach(q => { if (!isFinite(q[1]) || q[1] < y0 - (y1 - y0) || q[1] > y1 + (y1 - y0)) push(); else seg.push(q); }); push(); });
    return PK.svg({ w: p.w || 360, h: p.h || 260, x: PK.axis(x0, x1, 6), y: PK.axis(y0, y1, 5), xl: p.xl || "x", yl: p.yl || "y", title: p.title, lines, marks: p.marks || [] });
  }
  /** Eigene Skizze: nur harmlose SVG-Elemente, keine Skripte/Links/Ereignisse */
  const SVG_TAGS = ["svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "text", "tspan", "defs", "marker", "title"];
  function cleanSvg(s) {
    s = String(s || "").trim();
    if (!/^<svg[\s>]/i.test(s) || /<\s*(script|foreignObject|a|image|use|style|iframe|animate|set)\b|\bon\w+\s*=|javascript:|url\s*\(\s*["']?\s*(?!#)|<!|&#/i.test(s)) return "";
    const tags = s.match(/<\/?\s*([A-Za-z][\w:-]*)/g) || []; if (tags.some(t => !SVG_TAGS.includes(t.replace(/[<\/\s]/g, "")))) return "";
    if (/\b(xlink:)?href\s*=/i.test(s)) return "";
    return s.replace(/^<svg\b(?![^>]*\bclass=)/i, '<svg class="eks"').replace(/^<svg\b([^>]*)\bclass="([^"]*)"/i, (m, a, c) => '<svg' + a + 'class="' + (/\beks\b/.test(c) ? c : "eks " + c) + '"');
  }
  /** Grafik eines Abschnitts als HTML (leer, wenn keine) */
  function gfx(s) {
    let h = "", svgs = [];
    if (Array.isArray(s.flow) && s.flow.length) svgs.push(flow(s.flow));
    if (Array.isArray(s.bars) && s.bars.length) svgs.push(bars(s.bars, s.barsTitle));
    if (s.svg) { const c = cleanSvg(s.svg); if (c) svgs.push(c); }
    h += svgs.map(x => '<div class="ku-fig ku-ill">' + x + '</div>').join("");
    if (s.plot && PK) h += '<div class="ku-fig">' + plot(s.plot) + '</div>';
    return { html: h, svgs };
  }

  /* ---------- Prüfen ---------- */
  function validate(raw) {
    const err = []; const E = m => err.push(m);
    if (!raw || typeof raw !== "object") return ["Kein Kurs-Objekt"];
    if (!/^[a-z0-9][a-z0-9-]{1,29}$/.test(raw.id || "") || RESERVED.includes(raw.id)) E("id: 2–30 Zeichen a–z, 0–9, Bindestrich; nicht " + RESERVED.join("/"));
    ["fach", "title", "sub"].forEach(k => { if (!isStr(raw[k])) E(k + " fehlt"); });
    if (raw.datum != null && !isISO(raw.datum)) E("datum muss JJJJ-MM-TT sein");
    const chs = Array.isArray(raw.chapters) ? raw.chapters : []; if (chs.length < 2 || chs.length > 10) E("chapters: 2–10 Kapitel nötig");
    const ids = new Set();
    chs.forEach((ch, n) => { const w = "Kapitel " + (n + 1) + (ch && ch.id ? " (" + ch.id + ")" : "") + ": "; if (!ch || typeof ch !== "object") return E(w + "kein Objekt");
      if (!/^[a-z0-9]{1,20}$/.test(ch.id || "") || RES_CH.includes(ch.id)) E(w + "id nur a–z/0–9, nicht " + RES_CH.join("/")); if (ids.has(ch.id)) E(w + "id doppelt"); ids.add(ch.id);
      ["ico", "title", "short", "goal"].forEach(k => { if (!isStr(ch[k])) E(w + k + " fehlt"); });
      if (!Array.isArray(ch.sec) || ch.sec.length < 2) E(w + "mindestens 2 Abschnitte (sec)");
      (ch.sec || []).forEach((s, j) => { const ws = w + "Abschnitt " + (j + 1) + ": "; if (!s || !isStr(s.h)) return E(ws + "Überschrift h fehlt");
        if (!(s.t || s.f || s.tbl || s.flow || s.bars || s.plot || s.svg || s.ex || s.drill || s.frage || s.ordnen || s.paare)) E(ws + "ohne Inhalt");
        if (s.ordnen !== undefined && !(s.ordnen && isStr(s.ordnen.q) && Array.isArray(s.ordnen.items) && s.ordnen.items.length >= 3 && s.ordnen.items.every(isStr))) E(ws + "ordnen: { q, items: [mind. 3, richtige Reihenfolge] }");
        if (s.paare !== undefined && !(s.paare && Array.isArray(s.paare.items) && s.paare.items.length >= 2 && s.paare.items.length <= 6 && s.paare.items.every(p => Array.isArray(p) && p.length === 2 && p.every(isStr)))) E(ws + "paare: { q?, items: [[links, rechts], …] } mit 2–6 Paaren");
        if (s.frage !== undefined && ![].concat(s.frage).every(x => x && isStr(x.q) && (Array.isArray(x.a) ? x.a.length && x.a.every(isStr) : isStr(x.a) && Array.isArray(x.wrong) && x.wrong.length && x.wrong.every(isStr)))) E(ws + "frage: { q, a, wrong[] } (Auswahl) oder { q, a: [..] } (eintippen)");
        if (s.drill !== undefined && !(s.drill === true || (Number.isInteger(s.drill) && s.drill > 0) || (Array.isArray(s.drill) && s.drill.length && s.drill.every(n => isStr(n) && (ch.terms || []).some(t => Array.isArray(t) && t[0] === n))))) E(ws + "drill: true, Anzahl oder Liste von Begriffen dieses Kapitels");
        if (s.tbl && !(Array.isArray(s.tbl) && s.tbl.length >= 2 && s.tbl.every(r => Array.isArray(r) && r.length === s.tbl[0].length))) E(ws + "tbl: Zeilen gleich lang, erste Zeile = Kopf");
        if (s.ex && !(isStr(s.ex.q) && Array.isArray(s.ex.steps) && s.ex.steps.length && isStr(s.ex.a))) E(ws + "ex braucht q, steps[], a");
        if (s.flow && !(Array.isArray(s.flow) && s.flow.length >= 2)) E(ws + "flow: mindestens 2 Schritte");
        if (s.bars && !(Array.isArray(s.bars) && s.bars.every(r => Array.isArray(r) && isStr(String(r[0])) && isFinite(+r[1])))) E(ws + "bars: [[Name, Zahl]]");
        if (s.svg && !cleanSvg(s.svg)) E(ws + "svg nicht erlaubt (nur einfache Formen und Text, keine Links/Skripte)");
        if (s.plot) { try { if (!(Array.isArray(s.plot.x) && s.plot.x[0] < s.plot.x[1] && Array.isArray(s.plot.fns) && s.plot.fns.length)) throw new Error("plot braucht fns[] und x:[von,bis]"); s.plot.fns.forEach(f => { const v = expr(typeof f === "string" ? f : f.f, { x: (s.plot.x[0] + s.plot.x[1]) / 2 + 0.123 }); if (typeof v !== "number") throw new Error("kein Zahlenwert"); }); } catch (e) { E(ws + "plot: " + e.message); } } });
      if (!Array.isArray(ch.terms) || ch.terms.length < 4 || !ch.terms.every(t => Array.isArray(t) && t.length >= 2 && t.every(isStr))) E(w + "terms: mindestens 4 × [Begriff, Erklärung, …Alternativen]");
      if (!Array.isArray(ch.quiz) || ch.quiz.length < 3 || !ch.quiz.every(q => Array.isArray(q) && isStr(q[0]) && isStr(q[1]) && Array.isArray(q[2]) && q[2].length >= 2 && q[2].every(isStr) && !q[2].includes(q[1]))) E(w + "quiz: mindestens 3 × [Frage, richtig, [mind. 2 falsche], Begründung]");
      if (!Array.isArray(ch.pit) || ch.pit.length < 2 || !ch.pit.every(isStr)) E(w + "pit: mindestens 2 typische Fehler");
      if (!Array.isArray(ch.vids) || !ch.vids.every(v => v && /^[\w-]{11}$/.test(v.id || "") && isStr(v.t))) E(w + "vids: [{id: 11-stellige YouTube-ID, t: Titel}] (Liste darf leer sein)");
      (ch.tasks || []).forEach((t, j) => { const wt = w + "Aufgabe " + (j + 1) + ": ";
        if (!t || !["num", "word", "chip"].includes(t.type) || !isStr(t.q) || t.a == null) return E(wt + "braucht type (num/word/chip), q, a");
        if (t.type === "chip" && !(Array.isArray(t.wrong) && t.wrong.length >= 2)) E(wt + "chip braucht wrong[] mit mind. 2 falschen Antworten");
        try { const r = seeded(7 + j); for (let k = 0; k < 6; k++) { const o = taskGen(ch, t)(r, 1); if (o.kind === "num" && !isFinite(o.answer)) throw new Error("Ergebnis ist keine Zahl"); if (/\{|\}|NaN|undefined/.test(o.prompt + o.steps.join(" "))) throw new Error("Platzhalter nicht aufgelöst"); } } catch (e) { E(wt + e.message); } }); });
    const sheet = Array.isArray(raw.sheet) ? raw.sheet : []; if (!sheet.length) E("sheet (Merkblatt) fehlt");
    sheet.forEach((b, n) => { if (!b || !isStr(b.h) || !Array.isArray(b.rows) || !b.rows.length || !b.rows.every(r => Array.isArray(r) && r.length === 2 && r.every(isStr))) E("sheet " + (n + 1) + ": braucht h und rows [[links, rechts]]"); else if (b.ch != null && !ids.has(b.ch)) E("sheet " + (n + 1) + ": ch „" + b.ch + "“ gibt es nicht"); });
    chs.forEach(ch => { if (ch && ch.id && !sheet.some(b => b && b.ch === ch.id)) E("sheet: kein Block mit ch „" + ch.id + "“ (für die Merke-Karte im Crashkurs)"); });
    const plan = Array.isArray(raw.plan) ? raw.plan : []; if (plan.length < 2) E("plan: Lernplan Tag für Tag fehlt");
    plan.forEach((p, n) => { const w = "plan Tag " + (n + 1) + ": "; if (!p || !isISO(p.d) || !isStr(p.title) || !Array.isArray(p.tasks) || !p.tasks.length) return E(w + "braucht d (JJJJ-MM-TT), title, tasks[]");
      if (n && plan[n - 1] && p.d <= plan[n - 1].d) E(w + "Tage müssen aufsteigend sein");
      p.tasks.forEach(t => { if (!t || !isStr(t.t)) return E(w + "Aufgabe ohne Text t"); if (t.crash && raw.crash === false) E(w + "crash-Aufgabe, obwohl der Crashkurs abgeschaltet ist"); const ref = t.ch || t.unit || (t.lernen === true ? "" : t.lernen); if (ref && !ids.has(String(ref).replace(/^beg-/, ""))) E(w + "verweist auf unbekanntes Kapitel „" + ref + "“"); }); });
    if (raw.datum && plan.length && isISO(raw.datum) && plan[plan.length - 1] && plan[plan.length - 1].d !== raw.datum) E("plan: letzter Tag muss der Klausurtag (" + raw.datum + ") sein");
    if (raw.crash !== false && raw.datum && plan.length > 2 && !plan.some(p => (p.tasks || []).some(t => t && t.crash))) E("plan: Crashkurs am Vorabend fehlt (Aufgabe mit crash: true)");
    (raw.items || []).forEach((it, n) => { if (!it || !isStr(String(it.nr)) || !isStr(it.title)) E("items " + (n + 1) + ": braucht nr und title"); });
    return err;
  }
  function seeded(s) { let a = s >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  /* ---------- Eigene Aufgaben ---------- */
  function taskGen(ch, t) {
    return (r, l) => { const vals = draw(t.vars, r); const f = s => fill(s, vals); const rule = f(t.rule || ch.title); const steps = (t.steps || []).map(f);
      if (t.type === "num") { const answer = rnd6(typeof t.a === "number" ? t.a : expr(String(t.a), vals)); return { kind: "num", prompt: f(t.q), ask: f(t.ask || "Ergebnis"), answer, tol: t.tol, rule, steps: steps.length ? steps : [MK.fmt(answer)] }; }
      if (t.type === "word") { const answer = [].concat(t.a).map(f); return { kind: "word", prompt: f(t.q), ask: l === 0 ? f(t.ask || "Antwort") + " – beginnt mit „" + answer[0][0] + "…“" : f(t.ask || "Antwort"), answer, rule, steps: steps.length ? steps : [answer[0]] }; }
      const right = f(t.a), opts = shuffle([right].concat(t.wrong.map(f)), r); return { kind: "chip", prompt: f(t.q), opts, answer: opts.indexOf(right), rule, steps: steps.length ? steps : [right] }; };
  }

  /* ---------- Kurs bauen ---------- */
  function build(raw) {
    const errs = validate(raw); if (errs.length) throw new Error("Kurs „" + (raw && raw.id) + "“ ungültig: " + errs.join(" · "));
    const id = raw.id, px = "kd." + id + ":"; const G = {}; const figs = [];
    const chapters = raw.chapters.map(c => { const ch = Object.assign({ nrs: [] }, c, { termQ: c.termQ || raw.termQ, termAsk: c.termAsk || raw.termAsk, termRule: c.termRule || raw.termRule, defQ: c.defQ || raw.defQ });
      ch.sec = c.sec.map(s => { const o = Object.assign({}, s); const g = gfx(s); delete o.svg; delete o.fig; delete o.figs; delete o.lab; delete o.matrix; if (g.html) o.gfx = g.html; if (s.merk) figs.push(...g.svgs);
        if (s.drill) o.drill = (Array.isArray(s.drill) ? s.drill.map(n => c.terms.find(t => t[0] === n)) : s.drill === true ? c.terms : c.terms.slice(0, s.drill)).map(t => ({ d: t[1], a: [t[0]].concat(t.slice(2)) }));
        if (s.frage) o.frage = [].concat(s.frage).map(x => Array.isArray(x.a) ? { q: x.q, a: x.a.slice(), why: x.why } : { q: x.q, a: x.a, wrong: x.wrong.slice(), why: x.why });
        return o; });
      EK.chapterGens(px, ch, G);
      const tk = (c.tasks || []).map((t, j) => { const k = px + "t_" + ch.id + "_" + (t.id || j); G[k] = taskGen(ch, t); return k; });
      ch.keys = [px + "beg_" + ch.id, px + "def_" + ch.id, px + "quiz_" + ch.id].concat(tk); ch.taskKeys = tk; ch.chipKeys = tk.filter((k, j) => c.tasks[j].type === "chip");
      return ch; });
    Object.assign(MK.GEN, G);
    const examKeys = chapters.map(ch => [px + "quiz_" + ch.id]).concat(chapters.map(ch => [px + "beg_" + ch.id]), chapters.filter(ch => ch.taskKeys.length).map(ch => ch.taskKeys), chapters.map(ch => [px + "def_" + ch.id])).slice(0, 16);
    const crSheet = {}; chapters.forEach(ch => { crSheet[ch.id] = raw.sheet.map((b, i) => b.ch === ch.id ? i : -1).filter(i => i >= 0); });
    const names = chapters.map(ch => ch.short).join(", ");
    return { id, db: true, buch: raw.buch === true, noCrash: raw.crash === false, bauplan: isStr(raw.bauplan) && chapters.some(ch => ch.id === raw.bauplan) ? raw.bauplan : undefined, fach: raw.fach, title: raw.title, sub: raw.sub, datum: raw.datum || null, klausur_id: raw.klausur_id || null, chapters, sheet: raw.sheet, plan: raw.plan, items: raw.items && raw.items.length ? raw.items : undefined,
      qf: id, examKeys, blitzKeys: chapters.flatMap(ch => [px + "quiz_" + ch.id, px + "def_" + ch.id].concat(ch.chipKeys)), testsKey: "kd_tests_" + id, blitzRec: "lc_kd_blitz_" + id,
      examDesc: Math.min(16, examKeys.reduce((a, g) => a + Math.min(2, g.length), 0)) + " Aufgaben quer durch alle Kapitel: " + names, blitzDesc: names + ".", crSheet, terms: true, termLabel: raw.termLabel || undefined, sheetFigs: figs.length ? figs : undefined,
      exam: "#/mathe/test?f=" + id, blitz: "#/mathe/blitz?f=" + id, unit: x => "ku:" + id + ":" + x, all: "ku:" + id + ":all", termKey: x => px + "beg_" + x, G };
  }

  /* ---------- Alle Kurse aus den Einstellungen (gemerkt, solange sich die Daten nicht ändern) ---------- */
  const CACHE = {};
  function fromSettings(settings) {
    const out = [];
    Object.keys(settings || {}).filter(k => k.indexOf(PREFIX) === 0).sort().forEach(k => { const raw = settings[k]; if (!raw || raw.aus) return;
      let c = CACHE[k]; if (!c || c.raw !== raw) { c = CACHE[k] = { raw, course: null }; try { c.course = build(raw); } catch (e) { if (typeof console !== "undefined") console.warn(e.message); } }
      if (c.course) out.push(c.course); });
    return out;
  }
  /** Kurs passend zum Fach: zuerst der mit der nächsten Klausur, dann fest eingebaute, dann der letzte vergangene */
  function choose(list, fach, today, klausurId) {
    let cs = list.filter(c => c.fach === fach); if (klausurId) { const m = cs.find(c => c.klausur_id === klausurId); if (m) return m; cs = cs.filter(c => !c.klausur_id); }
    const up = cs.filter(c => c.datum && c.datum >= today).sort((a, b) => a.datum < b.datum ? -1 : 1)[0];
    return up || cs.find(c => !c.datum) || cs.filter(c => c.datum).sort((a, b) => a.datum < b.datum ? 1 : -1)[0] || null;
  }
  return { PREFIX, validate, build, fromSettings, choose, expr, fill, flow, bars, plot, cleanSvg, taskGen, seeded };
});

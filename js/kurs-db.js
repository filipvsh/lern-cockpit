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
    const W = 330, bw = 318, x = 6; let y = 6, g = "";   // so breit wie die Spalte am Handy → Schrift bleibt 16/14 px groß
    steps.forEach((s, i) => { const [t, sub] = Array.isArray(s) ? s : [s, ""]; const l1 = wrap(t, 33), l2 = sub ? wrap(sub, 42) : []; const h = 18 + l1.length * 20 + l2.length * 18;
      g += '<rect x="' + x + '" y="' + y + '" width="' + bw + '" height="' + h + '" rx="10" class="e-b' + (i % 3 + 1) + '"/>';
      l1.forEach((l, j) => { g += '<text x="' + W / 2 + '" y="' + (y + 24 + j * 20) + '" text-anchor="middle" class="e-t" style="font-size:16px">' + esc(l) + '</text>'; });
      l2.forEach((l, j) => { g += '<text x="' + W / 2 + '" y="' + (y + 23 + l1.length * 20 + j * 18) + '" text-anchor="middle" class="e-s" style="font-size:14px">' + esc(l) + '</text>'; });
      y += h;
      if (i < steps.length - 1) { g += '<line x1="' + W / 2 + '" y1="' + (y + 2) + '" x2="' + W / 2 + '" y2="' + (y + 16) + '" class="e-ar"/><path d="M' + (W / 2 - 6) + ' ' + (y + 14) + 'h12l-6 9z" class="e-arh"/>'; y += 26; } });
    return '<svg class="eks" style="max-width:460px;margin:0 auto" viewBox="0 0 ' + W + ' ' + (y + 6) + '" role="img" aria-label="Fließdiagramm">' + g + '</svg>';
  }
  /** Balkendiagramm: rows = [["Name", Zahl, "Anzeige (optional)"]] */
  function bars(rows, title) {
    const W = 420, lw = 130, max = Math.max.apply(null, rows.map(r => Math.abs(+r[1]) || 0)) || 1; let y = title ? 30 : 10, g = title ? '<text x="' + W / 2 + '" y="18" text-anchor="middle" class="e-h">' + esc(title) + '</text>' : "";
    rows.forEach((r, i) => { const w = Math.max(2, Math.abs(+r[1]) / max * (W - lw - 80));
      g += '<text x="' + (lw - 8) + '" y="' + (y + 15) + '" text-anchor="end" class="e-s">' + esc(String(r[0]).slice(0, 22)) + '</text><rect x="' + lw + '" y="' + y + '" width="' + rnd6(w).toFixed(1) + '" height="20" rx="4" class="e-b' + (i % 3 + 1) + '"/><text x="' + (lw + w + 6).toFixed(1) + '" y="' + (y + 15) + '" class="e-t">' + esc(r[2] != null ? r[2] : MK.fmt(+r[1])) + '</text>'; y += 28; });
    return '<svg class="eks" viewBox="0 0 ' + W + ' ' + (y + 4) + '" role="img" aria-label="' + esc(title || "Balkendiagramm") + '">' + g + '</svg>';
  }
  /** Funktionsgraph (Mathe): { fns:["x^2", {f:"2x+1", label:"g"}], x:[-3,3], y:[-1,9], xl, yl, title, xpi, marks:[{x,y,label}], xs, ys, sub, flaechen:[{x:[a,b], y:[c,d]}], w }
      Kurven werden am Rand sauber abgeschnitten (nicht flachgedrückt), Achsen laufen durch den Ursprung,
      Beschriftungen weichen Kurven und einander aus. xpi:true → Strichmarken bei Vielfachen von π/2. */
  function plot(p) {
    const W = p.w || (typeof window !== "undefined" && window.innerWidth && window.innerWidth < 600 ? 340 : 440), N = 320, PI = Math.PI;
    const [x0, x1] = p.x; const fns = p.fns.map(f => typeof f === "string" ? { f } : f);
    const samp = fns.map(f => { const o = []; for (let i = 0; i <= N; i++) { const x = x0 + (x1 - x0) * i / N; let y; try { y = expr(f.f, { x }); } catch (e) { y = NaN; } o.push([x, typeof y === "number" ? y : NaN]); } return o; });
    let y0, y1;
    if (p.y) { y0 = +p.y[0]; y1 = +p.y[1]; } else { const ys = samp.reduce((a, s) => a.concat(s.map(q => q[1]).filter(isFinite)), []); y0 = Math.min(0, Math.min.apply(null, ys)); y1 = Math.max(0, Math.max.apply(null, ys)); const pad = (y1 - y0) * 0.08 || 1; y0 -= pad; y1 += pad; }
    const nice = (range, n) => { const raw = Math.abs(range) / n || 1, pw = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / pw; return (m <= 1.5 ? 1 : m <= 3 ? 2 : m <= 7 ? 5 : 10) * pw; };
    const fmt = v => String(Math.round(v * 100) / 100).replace(".", ",").replace("-", "−");
    const piLab = k => { if (k === 0) return "0"; const s = k < 0 ? "−" : "", a = Math.abs(k); if (a % 2 === 0) return s + (a === 2 ? "" : a / 2) + "π"; return s + (a === 1 ? "" : a) + "π/2"; };
    // Titel (bei Bedarf zweizeilig)
    let tl = []; if (p.title) { const maxc = Math.floor((W - 16) / 7.8); String(p.title).split(" ").forEach(w => { const cur = tl.length ? tl[tl.length - 1] : null; if (cur !== null && (cur + " " + w).length <= maxc) tl[tl.length - 1] = cur + " " + w; else tl.push(w); }); }
    // Legende bei langen Namen, sonst Beschriftung direkt an der Kurve
    const legend = fns.some(f => f.label && String(f.label).length > 9);
    const legItems = legend ? fns.map((f, k) => f.label ? { k, label: String(f.label), w: 36 + String(f.label).length * 7.6 } : null).filter(Boolean) : [];
    const L = 42, R = 30;
    const legRows = []; { let row = [], used = 0; legItems.forEach(it => { if (row.length && used + it.w > W - L - 8) { legRows.push(row); row = []; used = 0; } row.push(it); used += it.w; }); if (row.length) legRows.push(row); }
    const Tp = (tl.length ? 10 + tl.length * 18 : 8) + 26, B = 30 + legRows.length * 22 + (legRows.length ? 4 : 0);
    const pw = W - L - R, ph = Math.max(200, Math.min(290, Math.round(pw * 0.62))), H = Tp + ph + B;
    const sx = x => L + (x - x0) / (x1 - x0) * pw, sy = y => Tp + ph - (y - y0) / (y1 - y0) * ph;
    const n = v => (Math.round(v * 10) / 10);
    const axX = x0 <= 0 && x1 >= 0 ? sx(0) : sx(x0), axY = y0 <= 0 && y1 >= 0 ? sy(0) : (y0 > 0 ? sy(y0) : sy(y1));
    let g = '<rect class="bg" x="' + L + '" y="' + Tp + '" width="' + pw + '" height="' + ph + '"/>';
    // Teilstriche
    const xs = p.xpi ? PI / 2 : (+p.xs || nice(x1 - x0, 7)), ys = +p.ys || nice(y1 - y0, 6);
    const xt = [], yt = []; for (let k = Math.ceil(x0 / xs - 1e-9); k * xs <= x1 + 1e-9; k++) xt.push(k); for (let k = Math.ceil(y0 / ys - 1e-9); k * ys <= y1 + 1e-9; k++) yt.push(k);
    // Hilfslinien zwischen den Teilstrichen (sub: 2 = halbe Kästchen) und Flächen unter den Linien
    (p.flaechen || []).forEach(f => { const xa = sx(Math.max(x0, f.x[0])), xb = sx(Math.min(x1, f.x[1])), ya = sy(Math.min(y1, f.y[1])), yb = sy(Math.max(y0, f.y[0])); g += '<rect class="fl" x="' + n(xa) + '" y="' + n(ya) + '" width="' + n(xb - xa) + '" height="' + n(yb - ya) + '"/>'; });
    if (p.sub > 1) { for (let k = Math.ceil(x0 / xs * p.sub - 1e-9); k * xs / p.sub <= x1 + 1e-9; k++) if (k % p.sub) g += '<line class="gr s" x1="' + n(sx(k * xs / p.sub)) + '" y1="' + n(sy(y0)) + '" x2="' + n(sx(k * xs / p.sub)) + '" y2="' + n(sy(y1)) + '"/>';
      for (let k = Math.ceil(y0 / ys * p.sub - 1e-9); k * ys / p.sub <= y1 + 1e-9; k++) if (k % p.sub) g += '<line class="gr s" x1="' + n(sx(x0)) + '" y1="' + n(sy(k * ys / p.sub)) + '" x2="' + n(sx(x1)) + '" y2="' + n(sy(k * ys / p.sub)) + '"/>'; }
    xt.forEach(k => { const x = k * xs; g += '<line class="gr" x1="' + n(sx(x)) + '" y1="' + n(sy(y0)) + '" x2="' + n(sx(x)) + '" y2="' + n(sy(y1)) + '"/>'; });
    yt.forEach(k => { const y = k * ys; g += '<line class="gr" x1="' + n(sx(x0)) + '" y1="' + n(sy(y)) + '" x2="' + n(sx(x1)) + '" y2="' + n(sy(y)) + '"/>'; });
    // Achsen mit Pfeilen
    g += '<line class="ax" x1="' + n(sx(x0)) + '" y1="' + n(axY) + '" x2="' + n(sx(x1) + 8) + '" y2="' + n(axY) + '"/><path class="ah" d="M' + n(sx(x1) + 14) + ' ' + n(axY) + 'l-9 -4.5v9z"/>';
    g += '<line class="ax" x1="' + n(axX) + '" y1="' + n(sy(y0)) + '" x2="' + n(axX) + '" y2="' + n(sy(y1) - 8) + '"/><path class="ah" d="M' + n(axX) + ' ' + n(sy(y1) - 14) + 'l-4.5 9h9z"/>';
    let tg = ""; const both0 = x0 < 0 && x1 > 0 && y0 < 0 && y1 > 0;
    const skX0 = x0 === 0 && y0 < 0 && y1 > 0, skY0 = y0 === 0 && x0 <= 0 && x1 > 0;   // die „0“ steht nur einmal am Ursprung
    xt.forEach(k => { if (k === 0 && both0) return; const x = k * xs; tg += '<line class="tc" x1="' + n(sx(x)) + '" y1="' + n(axY - 3.5) + '" x2="' + n(sx(x)) + '" y2="' + n(axY + 3.5) + '"/>'; });
    yt.forEach(k => { if (k === 0 && both0) return; const y = k * ys; tg += '<line class="tc" x1="' + n(axX - 3.5) + '" y1="' + n(sy(y)) + '" x2="' + n(axX + 3.5) + '" y2="' + n(sy(y)) + '"/>'; });
    // Achsenbeschriftung
    const xl = String(p.xl || "x"), yl = String(p.yl || "y");
    if (xl.length <= 2) g += '<text class="al" x="' + n(sx(x1) + 20) + '" y="' + n(axY + 5) + '">' + esc(xl) + '</text>';
    g += '<text class="al" x="' + n(axX + 9) + '" y="' + n(Tp - 12) + '"' + (axX + 9 + yl.length * 7.5 > W - 6 ? ' text-anchor="end"' : "") + '>' + esc(yl) + '</text>';
    // Kurven (sauber am Rand abgeschnitten, Pole werden nicht verbunden)
    const clip = ps => { const segs = []; let cur = null; const end = () => { if (cur && cur.length > 1) segs.push(cur); cur = null; }; const add = q => { (cur || (cur = [])).push(q); };
      for (let i = 0; i < ps.length; i++) { const [xa, ya] = ps[i], inA = isFinite(ya) && ya >= y0 && ya <= y1;
        if (i === 0) { if (inA) add([xa, ya]); continue; }
        const [xp, yp] = ps[i - 1]; if (!isFinite(yp) || !isFinite(ya)) { end(); if (inA) add([xa, ya]); continue; }
        const inP = yp >= y0 && yp <= y1;
        if ((yp > y1 && ya < y0) || (yp < y0 && ya > y1)) { end(); continue; }
        if (inP && inA) { add([xa, ya]); continue; }
        const cross = yy => [xp + (xa - xp) * (yy - yp) / (ya - yp), yy];
        if (inP) { add(cross(ya > y1 ? y1 : y0)); end(); } else if (inA) { end(); add(cross(yp > y1 ? y1 : y0)); add([xa, ya]); } else end(); }
      end(); return segs; };
    const dots = []; const curves = [];
    samp.forEach((ps, k) => { const segs = clip(ps), c = k % 4 + 1; segs.forEach(sg => { const px = sg.map(q => [n(sx(q[0])), n(sy(q[1]))]); px.forEach(q => dots.push(q)); g += '<polyline class="ln c' + c + '" points="' + px.map(q => q.join(",")).join(" ") + '"/>'; }); curves.push({ segs, c, f: fns[k] }); });
    // Beschriftungen platzieren: weicht Kurven und anderen Beschriftungen aus
    const xlabW = k => (p.xpi ? piLab(k) : fmt(k * xs)).length * 7 + 4;
    let cB = 0, cA = 0; xt.forEach(k => { if (k === 0 && (both0 || skX0)) return; const X = sx(k * xs), w = xlabW(k); dots.forEach(q => { if (q[0] >= X - w / 2 && q[0] <= X + w / 2) { if (q[1] >= axY + 5 && q[1] <= axY + 22) cB++; else if (q[1] >= axY - 22 && q[1] <= axY - 5) cA++; } }); });
    const side = cB <= cA ? 1 : -1, xdy = side > 0 ? 18 : -9, bx0 = side > 0 ? axY + 5 : axY - 22;
    // lange Beschriftung: über der Achse – stehen dort schon die Zahlen, dann unter dem Bild
    if (xl.length > 2) tg += '<text class="al" x="' + n(sx(x1)) + '" y="' + n(side > 0 ? axY - 9 : Tp + ph + 18) + '" text-anchor="end">' + esc(xl) + '</text>';
    xt.forEach(k => { if (k === 0 && (both0 || skX0)) return; tg += '<text class="tk" x="' + n(sx(k * xs)) + '" y="' + n(axY + xdy) + '" text-anchor="middle">' + (p.xpi ? piLab(k) : fmt(k * xs)) + '</text>'; });
    yt.forEach(k => { if (k === 0 && (both0 || skY0)) return; const y = k * ys; tg += '<text class="tk" x="' + n(axX - 8) + '" y="' + n(sy(y) + 4.5) + '" text-anchor="end">' + fmt(y) + '</text>'; });
    if (both0) tg += '<text class="tk" x="' + n(axX + 9) + '" y="' + n(axY + xdy) + '">0</text>';
    for (let X = sx(x0); X <= sx(x1) + 10; X += 3) dots.push([X, axY]); for (let Y = sy(y0); Y >= sy(y1) - 10; Y -= 3) dots.push([axX, Y]);
    const occ = []; const boxOf = (x, y, w, a) => { const x1_ = a === "end" ? x - w : a === "middle" ? x - w / 2 : x; return [x1_ - 2, y - 13, x1_ + w + 2, y + 4]; };
    const score = b => { let s = 0; dots.forEach(q => { if (q[0] >= b[0] && q[0] <= b[2] && q[1] >= b[1] && q[1] <= b[3]) s++; }); occ.forEach(o => { if (b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]) s += 40; }); if (b[0] < L + 2 || b[2] > W - 4 || b[1] < Tp + 2 || b[3] > Tp + ph - 2) s += 60; return s; };
    const put = (text, cands, cls) => { const w = text.length * 7.2 + 2; let best = null; cands.forEach(c => { const b = boxOf(c[0], c[1], w, c[2]), s = score(b); if (!best || s < best.s) best = { s, c, b }; }); occ.push(best.b); return '<text class="' + cls + '" x="' + n(best.c[0]) + '" y="' + n(best.c[1]) + '" text-anchor="' + best.c[2] + '">' + esc(text) + '</text>'; };
    xt.forEach(k => { if (k === 0 && (both0 || skX0)) return; const w = xlabW(k); occ.push([sx(k * xs) - w / 2, bx0, sx(k * xs) + w / 2, bx0 + 17]); });
    yt.forEach(k => { if (k === 0 && (both0 || skY0)) return; const y = k * ys, w = fmt(y).length * 7 + 4; occ.push([axX - 8 - w, sy(y) - 9, axX - 6, sy(y) + 7]); });
    if (both0) occ.push([axX + 7, bx0, axX + 20, bx0 + 17]);
    let lab = "";
    (p.marks || []).forEach(m => { const X = sx(m.x), Y = sy(m.y); occ.push([X - 7, Y - 7, X + 7, Y + 7]); });
    (p.marks || []).forEach(m => { if (!m.label) return; const X = sx(m.x), Y = sy(m.y); lab += put(String(m.label), [[X + 9, Y - 9, "start"], [X - 9, Y - 9, "end"], [X + 9, Y + 19, "start"], [X - 9, Y + 19, "end"], [X, Y - 14, "middle"], [X, Y + 22, "middle"]], "ml"); });
    if (!legend) curves.forEach(cv => { if (!cv.f.label || !cv.segs.length) return; const sg = cv.segs[cv.segs.length - 1], cands = []; [1, 0.92, 0.84, 0.74].forEach(fr => { const q = sg[Math.min(sg.length - 1, Math.floor((sg.length - 1) * fr))], X = sx(q[0]), Y = sy(q[1]); cands.push([X - 8, Y - 10, "end"], [X - 8, Y + 19, "end"], [X + 8, Y - 10, "start"], [X + 8, Y + 19, "start"]); }); lab += put(String(cv.f.label), cands, "lb c" + cv.c); });
    g += tg + lab.replace(/class="lb c(\d)"/g, 'class="lb lc$1"').replace(/class="ml"/g, 'class="ml"');
    (p.marks || []).forEach(m => { g += '<circle class="mk" cx="' + n(sx(m.x)) + '" cy="' + n(sy(m.y)) + '" r="5"/>'; });
    // Legende
    legRows.forEach((row, ri) => { let x = L; const y = Tp + ph + 38 + ri * 22; row.forEach(it => { g += '<line class="lk c' + (it.k % 4 + 1) + '" x1="' + x + '" y1="' + (y - 4) + '" x2="' + (x + 22) + '" y2="' + (y - 4) + '"/><text class="lg" x="' + (x + 28) + '" y="' + y + '">' + esc(it.label) + '</text>'; x += it.w; }); });
    if (tl.length) g = tl.map((t, i) => '<text class="tt" x="' + W / 2 + '" y="' + (22 + i * 18) + '" text-anchor="middle">' + esc(t) + '</text>').join("") + g;
    return '<svg class="mpl" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc((p.title || "Funktionsgraph") + (fns.length ? ": " + fns.map(f => f.label || f.f).join(", ") : "")) + '">' + g + '</svg>';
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
    if (s.plot) h += '<div class="ku-fig">' + plot(s.plot) + '</div>';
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
    return (r, l) => { const vals = draw(t.vars, r); const f = s => fill(s, vals); const rule = f(t.rule || ch.title); const steps = (t.steps || []).map(f), weg = steps.length ? {} : { ohneWeg: true };
      if (t.type === "num") { const answer = rnd6(typeof t.a === "number" ? t.a : expr(String(t.a), vals)); return { kind: "num", prompt: f(t.q), ask: f(t.ask || "Ergebnis"), answer, tol: t.tol, rule, steps: steps.length ? steps : [MK.fmt(answer)], ...weg }; }
      if (t.type === "word") { const answer = [].concat(t.a).map(f); return { kind: "word", prompt: f(t.q), ask: l === 0 ? f(t.ask || "Antwort") + " – beginnt mit „" + answer[0][0] + "…“" : f(t.ask || "Antwort"), answer, rule, steps: steps.length ? steps : [answer[0]], ...weg }; }
      const right = f(t.a), opts = shuffle([right].concat(t.wrong.map(f)), r); return { kind: "chip", prompt: f(t.q), opts, answer: opts.indexOf(right), rule, steps: steps.length ? steps : [right], ...weg }; };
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
    // Wo bisher nur die Kapitel-Überschrift als Tipp stand: die Zeilen vom Merkblatt und die typischen Fehler des Kapitels mitgeben
    chapters.forEach(ch => { const merk = raw.sheet.filter(b => b.ch === ch.id).flatMap(b => b.rows);
      ch.keys.forEach(k => { const g = G[k]; G[k] = (r, l) => { const o = g(r, l); if (o.rule === ch.title && merk.length) o.merk = merk; o.pit = ch.pit; o.kapitel = ch.short; return o; }; }); });
    Object.assign(MK.GEN, G);
    const examKeys = chapters.map(ch => [px + "quiz_" + ch.id]).concat(chapters.map(ch => [px + "beg_" + ch.id]), chapters.filter(ch => ch.taskKeys.length).map(ch => ch.taskKeys), chapters.map(ch => [px + "def_" + ch.id])).slice(0, 16);
    const crSheet = {}; chapters.forEach(ch => { crSheet[ch.id] = raw.sheet.map((b, i) => b.ch === ch.id ? i : -1).filter(i => i >= 0); });
    const names = chapters.map(ch => ch.short).join(", ");
    return { id, db: true, buch: raw.buch === true, training: raw.training && Array.isArray(raw.training.bloecke) && raw.training.bloecke.length ? raw.training : undefined, noCrash: raw.crash === false, bauplan: isStr(raw.bauplan) && chapters.some(ch => ch.id === raw.bauplan) ? raw.bauplan : undefined, fach: raw.fach, title: raw.title, sub: raw.sub, datum: raw.datum || null, klausur_id: raw.klausur_id || null, chapters, sheet: raw.sheet, plan: raw.plan, items: raw.items && raw.items.length ? raw.items : undefined,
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

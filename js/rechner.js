/* Lern-Cockpit · Taschenrechner
   Schwebender Knopf auf Mathe-/Physik-/Kurs-/Übungsseiten, öffnet einen Rechner als Blatt von unten.
   Rechnet selbst (kein eval): + − × ÷ ^ ( ) √ x² π sin cos tan, Komma oder Punkt, „Ans“ = letztes Ergebnis.
   RECHNER.calc(text, { deg, ans }) ist rein und wird in tests/engine.test.js geprüft. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RECHNER = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ---------- Rechnen ---------- */
  const FUNCS = ["sin", "cos", "tan", "sqrt"];
  function tokenize(src) {
    const s = String(src).replace(/\s+/g, "").replace(/×|·|\*/g, "*").replace(/÷|:/g, "/").replace(/−|–/g, "-").replace(/√/g, "sqrt").replace(/π/g, "pi").replace(/²/g, "^2").replace(/³/g, "^3");
    const out = []; let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/[0-9.,]/.test(c)) {
        let j = i; while (j < s.length && /[0-9.,]/.test(s[j])) j++;
        const raw = s.slice(i, j).replace(/,/g, ".");
        if (!/^(\d+\.?\d*|\.\d+)$/.test(raw)) throw new Error("Zahl prüfen");
        out.push({ t: "num", v: parseFloat(raw) }); i = j; continue;
      }
      if (/[a-zA-Z]/.test(c)) {
        let j = i; while (j < s.length && /[a-zA-Z]/.test(s[j])) j++;
        const w = s.slice(i, j).toLowerCase();
        if (FUNCS.includes(w)) out.push({ t: "fn", v: w });
        else if (w === "pi") out.push({ t: "num", v: Math.PI });
        else if (w === "ans") out.push({ t: "ans" });
        else throw new Error("„" + s.slice(i, j) + "“ kenne ich nicht");
        i = j; continue;
      }
      if ("+-*/^()".includes(c)) { out.push({ t: c }); i++; continue; }
      throw new Error("Zeichen „" + c + "“ geht nicht");
    }
    return out;
  }
  function calc(src, opt) {
    opt = opt || {};
    const tk = tokenize(src); let p = 0;
    if (!tk.length) throw new Error("leer");
    const peek = () => tk[p], next = () => tk[p++];
    const startsValue = t => t && (t.t === "num" || t.t === "fn" || t.t === "(" || t.t === "ans");
    const toRad = x => opt.deg ? x * Math.PI / 180 : x;
    const clean = x => Math.abs(x) < 1e-12 ? 0 : x;
    function sum() { let v = prod(); while (peek() && (peek().t === "+" || peek().t === "-")) { const o = next().t; const r = prod(); v = o === "+" ? v + r : v - r; } return v; }
    function prod() {
      let v = unary();
      for (;;) {
        const t = peek();
        if (t && (t.t === "*" || t.t === "/")) { next(); const r = unary(); if (t.t === "/" && r === 0) throw new Error("durch 0 geht nicht"); v = t.t === "*" ? v * r : v / r; }
        else if (startsValue(t)) v = v * unary();           // 2π, 2(3+1), (1+2)(3+4)
        else return v;
      }
    }
    function unary() { if (peek() && peek().t === "-") { next(); return -unary(); } if (peek() && peek().t === "+") { next(); return unary(); } return power(); }
    function power() { const b = atom(); if (peek() && peek().t === "^") { next(); const e = unary(); const r = Math.pow(b, e); if (isNaN(r)) throw new Error("geht nicht (Wurzel aus negativer Zahl?)"); return r; } return b; }
    function atom() {
      const t = next();
      if (!t) throw new Error("unvollständig");
      if (t.t === "num") return t.v;
      if (t.t === "ans") { if (opt.ans == null) throw new Error("noch kein Ergebnis"); return opt.ans; }
      if (t.t === "(") { const v = sum(); if (!peek() || next().t !== ")") throw new Error("Klammer zu fehlt"); return v; }
      if (t.t === "fn") {
        let a;
        if (peek() && peek().t === "(") { next(); a = sum(); if (!peek() || next().t !== ")") throw new Error("Klammer zu fehlt"); }
        else a = unary();
        if (t.v === "sqrt") { if (a < 0) throw new Error("Wurzel aus negativer Zahl"); return Math.sqrt(a); }
        if (t.v === "sin") return clean(Math.sin(toRad(a)));
        if (t.v === "cos") return clean(Math.cos(toRad(a)));
        if (t.v === "tan") { if (Math.abs(Math.cos(toRad(a))) < 1e-12) throw new Error("tan ist hier nicht definiert"); return clean(Math.tan(toRad(a))); }
      }
      throw new Error("so nicht lesbar");
    }
    const v = sum();
    if (p < tk.length) throw new Error(tk[p].t === ")" ? "Klammer auf fehlt" : "so nicht lesbar");
    if (!isFinite(v)) throw new Error("Ergebnis zu groß");
    return v;
  }
  // Anzeige: deutsches Komma, höchstens 10 gültige Stellen, keine Rundungsreste wie 0,30000000000000004
  function fmt(v) {
    if (!isFinite(v)) return "–";
    const r = parseFloat(v.toPrecision(10));
    if (r !== 0 && (Math.abs(r) >= 1e12 || Math.abs(r) < 1e-6)) return r.toExponential(6).replace(".", ",").replace("e", " · 10^").replace("^+", "^");
    return String(r).replace(".", ",").replace("-", "−");
  }

  /* ---------- Oberfläche (nur im Browser) ---------- */
  /** Nur dort, wo gerechnet wird – nie beim Vokabelüben und nicht auf reinen Übersichten */
  const RECHNEN = /Mathe|Physik/;
  function braucht() {
    if (typeof ROUTE === "undefined" || document.getElementById("mbg")) return false;
    const n = ROUTE.name, q = ROUTE.query || {}, s = ROUTE.sub;
    if (n === "mathe") {
      if (s === "test") { const c = mkCo(); return !!MKT && !MKT.done && RECHNEN.test(c ? c.fach : "Mathe"); }
      const u = s && s !== "blitz" && q.run && MKR && !MKR.done && mkUnit(s); return !!u && RECHNEN.test(u.fach || "Mathe");
    }
    if (n === "kurs") { const c = typeof kursById === "function" && kursById(s); return !!c && RECHNEN.test(c.fach) && !!c.chapters.some(x => x.id === q.k); }
    if (n === "training") { const c = kursById(s), x = c && q.a && TR.all(c).find(y => y.a.id === q.a); return !!(x && x.a.mit); }
    if (n === "trainer") { const k = typeof TS !== "undefined" && TS && s === "session" && typeof klById === "function" && klById((TS.scope || {}).exam_id); return !!k && RECHNEN.test(k.fach); }
    return false;
  }
  const KEYS = [
    ["sin", "sin("], ["cos", "cos("], ["tan", "tan("], ["√", "√("], ["x²", "²"],
    ["(", "("], [")", ")"], ["xʸ", "^"], ["π", "π"], ["⌫", "back"],
    ["7", "7"], ["8", "8"], ["9", "9"], ["÷", "÷"], ["C", "clear"],
    ["4", "4"], ["5", "5"], ["6", "6"], ["×", "×"], ["Ans", "Ans"],
    ["1", "1"], ["2", "2"], ["3", "3"], ["−", "−"], ["+", "+"],
    ["0", "0"], [",", ","], ["(−)", "neg"], ["=", "eq"]
  ];
  const CSS = ".rk-fab{position:fixed;right:14px;bottom:calc(var(--nav-h,58px) + 84px + env(safe-area-inset-bottom));z-index:130;width:48px;height:48px;border-radius:50%;border:1px solid var(--sep,#e5e5ea);background:var(--surface,#fff);box-shadow:0 6px 18px rgba(0,0,0,.14);font-size:22px;line-height:1;cursor:pointer;display:none;align-items:center;justify-content:center}" +
    ".rk-fab.on{display:flex}@media(max-width:899px){body.rk-da:not(.focus) .main{padding-bottom:calc(var(--nav-h,58px) + 148px + env(safe-area-inset-bottom))}body.rk-da .les-body{padding-bottom:calc(var(--fuss,82px) + 112px)}}body:has(.les-foot.ok) .rk-fab.on,body:has(.les-foot.bad) .rk-fab.on{display:none}@media(min-width:900px){.rk-fab{bottom:24px;right:24px}}" +
    ".rk{position:fixed;left:0;right:0;bottom:0;z-index:260;background:var(--surface,#fff);border-radius:22px 22px 0 0;box-shadow:0 -10px 40px rgba(0,0,0,.18);padding:10px 12px calc(12px + env(safe-area-inset-bottom));max-width:460px;margin:0 auto;display:none;font-family:inherit}" +
    ".rk.on{display:block}@media(min-width:900px){.rk{left:auto;right:24px;bottom:24px;border-radius:22px;width:380px}}" +
    ".rk-top{display:flex;align-items:center;gap:8px;margin-bottom:6px}.rk-top b{flex:1;font-size:14px}" +
    ".rk-mode{border:1px solid var(--sep,#e5e5ea);background:var(--surface-2,#fafafc);border-radius:999px;padding:5px 11px;font-size:12px;font-weight:600;cursor:pointer;color:var(--text,#1d1d1f)}" +
    ".rk-x{border:0;background:transparent;font-size:22px;line-height:1;padding:4px 8px;cursor:pointer;color:var(--text-2,#6e6e73)}" +
    ".rk-disp{background:var(--surface-2,#fafafc);border:1px solid var(--sep,#e5e5ea);border-radius:14px;padding:8px 12px;margin-bottom:8px;min-height:74px}" +
    ".rk-in{width:100%;border:0;background:transparent;font:inherit;font-size:19px;color:var(--text,#1d1d1f);outline:none;padding:0;font-variant-numeric:tabular-nums}" +
    ".rk-out{font-size:26px;font-weight:700;text-align:right;min-height:34px;font-variant-numeric:tabular-nums;word-break:break-all}.rk-out.err{font-size:14px;font-weight:500;color:var(--red,#d70015)}" +
    ".rk-hist{display:flex;gap:6px;overflow-x:auto;margin-bottom:8px;min-height:26px}.rk-hist button{flex:none;border:1px solid var(--sep,#e5e5ea);background:transparent;border-radius:999px;padding:3px 10px;font-size:12px;color:var(--text-2,#6e6e73);cursor:pointer;white-space:nowrap}" +
    ".rk-keys{display:grid;grid-template-columns:repeat(5,1fr);gap:6px}" +
    ".rk-keys button{height:44px;border-radius:12px;border:1px solid var(--sep,#e5e5ea);background:var(--surface,#fff);font:inherit;font-size:17px;font-weight:500;color:var(--text,#1d1d1f);cursor:pointer;touch-action:manipulation}" +
    ".rk-keys button:active{background:var(--accent-weak-2,rgba(45,91,215,.16))}.rk-keys .fn{font-size:14px;background:var(--surface-2,#fafafc)}.rk-keys .op{background:var(--accent-weak,rgba(45,91,215,.08));font-weight:600}" +
    ".rk-keys .eq{grid-column:span 2;background:var(--accent,#2d5bd7);color:#fff;border-color:transparent;font-weight:700}" +
    ".rk-use{width:100%;margin-top:8px;height:40px;border-radius:12px;border:1px solid var(--accent,#2d5bd7);background:transparent;color:var(--accent,#2d5bd7);font:inherit;font-size:14px;font-weight:600;cursor:pointer;display:none}.rk-use.on{display:block}";

  const ST = { deg: false, ans: null, hist: [], target: null, el: null, fab: null };
  const $ = (sel) => ST.el.querySelector(sel);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function build() {
    const st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
    const fab = document.createElement("button"); fab.className = "rk-fab"; fab.type = "button"; fab.setAttribute("aria-label", "Taschenrechner öffnen"); fab.textContent = "🧮";
    const el = document.createElement("div"); el.className = "rk"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Taschenrechner");
    el.innerHTML = '<div class="rk-top"><b>Taschenrechner</b><button type="button" class="rk-mode" data-rk="mode"></button><button type="button" class="rk-x" data-rk="close" aria-label="Schließen">×</button></div>' +
      '<div class="rk-disp"><input class="rk-in" inputmode="none" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="z. B. 3 ± √(9 − 8)" aria-label="Rechnung"><div class="rk-out" aria-live="polite"></div></div>' +
      '<div class="rk-hist"></div><div class="rk-keys">' +
      KEYS.map(([lab, act]) => '<button type="button" data-k="' + esc(act) + '" class="' + (act === "eq" ? "eq" : /^(sin|cos|tan|√|\^|²|π|\(|\)|Ans|neg)/.test(act) || act === "back" || act === "clear" ? "fn" : /[÷×−+]/.test(act) ? "op" : "") + '">' + esc(lab) + '</button>').join("") +
      '</div><button type="button" class="rk-use" data-rk="use">Ergebnis ins Antwortfeld einsetzen</button>';
    document.body.appendChild(fab); document.body.appendChild(el);
    ST.el = el; ST.fab = fab;
    fab.addEventListener("click", open);
    el.addEventListener("click", e => {
      const k = e.target.closest("[data-k]"); if (k) { press(k.dataset.k); if (window.matchMedia("(min-width:900px) and (pointer:fine)").matches) $(".rk-in").focus(); return; }   // am Mac danach mit der Tastatur weiterrechnen
      const a = e.target.closest("[data-rk]"); if (!a) return;
      if (a.dataset.rk === "close") close();
      if (a.dataset.rk === "mode") { ST.deg = !ST.deg; paintMode(); live(); }
      if (a.dataset.rk === "use") use();
      const h = e.target.closest("[data-h]"); if (h) insert(h.dataset.h);
    });
    $(".rk-hist").addEventListener("click", e => { const h = e.target.closest("[data-h]"); if (h) insert(h.dataset.h); });
    $(".rk-in").addEventListener("input", live);
    el.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Enter" && !(e.target.closest && e.target.closest(".rk-top,.rk-hist,.rk-use"))) { e.preventDefault(); press("eq"); } if (e.key === "Escape") close(); });   // Tasten im Rechner gehen die Seite dahinter nichts an
    // Antwortfeld merken, in das das Ergebnis später eingesetzt werden kann
    document.addEventListener("focusin", e => { const t = e.target; if (t && t.tagName === "INPUT" && !t.classList.contains("rk-in") && /^(text|number|tel|search|)$/.test(t.type || "")) ST.target = t; });
    window.addEventListener("hashchange", sync); sync(); paintMode();
  }
  function sync() { const on = braucht(); ST.fab.classList.toggle("on", on && !ST.el.classList.contains("on")); document.body.classList.toggle("rk-da", on); if (!on) ST.el.classList.remove("on"); }
  function paintMode() { $("[data-rk=mode]").textContent = ST.deg ? "Winkel: Grad (°)" : "Winkel: Bogenmaß (π)"; }
  function open() { ST.el.classList.add("on"); ST.fab.classList.remove("on"); $(".rk-use").classList.toggle("on", !!(ST.target && document.body.contains(ST.target))); if (window.matchMedia("(min-width:900px)").matches) $(".rk-in").focus(); live(); }
  function close() { if (!ST.el) return; ST.el.classList.remove("on"); sync(); }
  function insert(txt) { const i = $(".rk-in"); const a = i.selectionStart == null ? i.value.length : i.selectionStart, b = i.selectionEnd == null ? a : i.selectionEnd; i.value = i.value.slice(0, a) + txt + i.value.slice(b); const pos = a + txt.length; try { i.setSelectionRange(pos, pos); } catch (e) {} live(); }
  function press(k) {
    const i = $(".rk-in");
    if (k === "clear") { i.value = ""; $(".rk-out").textContent = ""; $(".rk-out").classList.remove("err"); return; }
    if (k === "back") { const a = i.selectionStart == null ? i.value.length : i.selectionStart, b = i.selectionEnd == null ? a : i.selectionEnd; if (a !== b) i.value = i.value.slice(0, a) + i.value.slice(b); else if (a > 0) { const m = /(sin\(|cos\(|tan\(|√\(|Ans)$/.exec(i.value.slice(0, a)); const n = m ? m[0].length : 1; i.value = i.value.slice(0, a - n) + i.value.slice(a); try { i.setSelectionRange(a - n, a - n); } catch (e) {} } return live(); }
    if (k === "neg") return insert("(−");
    if (k === "eq") return equals();
    // Nach einem Ergebnis mit einem Rechenzeichen weiterrechnen: „Ans“ davorsetzen
    if (!i.value && ST.ans != null && /^[÷×−+^²]$/.test(k)) insert("Ans");
    insert(k);
  }
  function live() {
    const o = $(".rk-out"), v = $(".rk-in").value; o.classList.remove("err");
    if (!v.trim()) { o.textContent = ""; return; }
    try { o.textContent = "= " + fmt(calc(v, ST)); } catch (e) { o.textContent = ""; }
  }
  function equals() {
    const i = $(".rk-in"), o = $(".rk-out"), v = i.value; if (!v.trim()) return;
    try {
      const r = calc(v, ST); ST.ans = r; o.classList.remove("err"); o.textContent = "= " + fmt(r);
      ST.hist.unshift({ q: v, r }); ST.hist = ST.hist.slice(0, 6);
      $(".rk-hist").innerHTML = ST.hist.map(h => '<button type="button" data-h="' + esc(fmt(h.r).replace("−", "-")) + '" title="einsetzen">' + esc(h.q) + " = " + esc(fmt(h.r)) + "</button>").join("");
      i.value = "";
    } catch (e) { o.classList.add("err"); o.textContent = e.message; }
  }
  function use() {
    const t = ST.target; if (!t || !document.body.contains(t)) return;
    // Steht noch eine Rechnung im Feld, erst ausrechnen – bei einem Fehler nichts einsetzen
    if ($(".rk-in").value.trim()) { equals(); if ($(".rk-out").classList.contains("err")) return; }
    if (ST.ans == null) return;
    const txt = fmt(ST.ans).replace("−", "-");
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(t, txt);
    t.dispatchEvent(new Event("input", { bubbles: true })); close(); t.focus();
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build); else build();
  }
  return { calc, fmt, open: () => ST.el && open(), close, sync: () => ST.el && sync() };
});

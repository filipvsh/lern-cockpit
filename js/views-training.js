/* =====================================================================
   LERN-COCKPIT · KLAUSURTRAINING (Anzeige)
   #/training/<kursId>              Übersicht: Blöcke nach Tagen, Fortschritt, „Nochmal üben“
   #/training/<kursId>?a=<Aufgabe>  eine Aufgabe auf ihrer eigenen Seite
   Ablauf je Teilaufgabe: auf Papier rechnen → Ergebnis eintippen → prüfen → eigenen Aufschrieb mit dem Muster vergleichen.
   Stand: einstellungen.kurs_training = { "<Kurs-ID>:<Aufgabe>": { s: "ok" | "nochmal", d: "JJJJ-MM-TT" } }.
   „Kann ich“ hakt dieselbe Aufgabe im Buch ab (kurs_aufgaben) und zieht die Checkliste nach. Angefangenes (Eingaben,
   gezeigte Hinweise) liegt nur auf dem Gerät: localStorage lc_tr_<Kurs-ID>.
   Rechenteil (Eingaben lesen und prüfen): js/kurs-training.js (TR). Datenformat: docs/KURS-FORMAT.md.
   ===================================================================== */
const trMap = () => setting("kurs_training", {}) || {};
const trKey = (c, id) => c.id + ":" + id;
const trLoc = c => { try { return JSON.parse(localStorage.getItem("lc_tr_" + c.id)) || {}; } catch (e) { return {}; } };
const trLocSet = (c, id, v) => { const m = trLoc(c); if (v) m[id] = v; else delete m[id]; try { localStorage.setItem("lc_tr_" + c.id, JSON.stringify(m)); } catch (e) { } };
/** Stand einer Aufgabe: "ok" (auch, wenn sie im Buch schon abgehakt ist) · "nochmal" · "an" (angefangen) · "" */
function trState(c, a) {
  const r = trMap()[trKey(c, a.id)]; if (r && r.s) return r.s;
  const td = kursTasks(); if ((a.buch || []).length && a.buch.every(k => td[BK.doneKey(c.id, k)])) return "ok";
  return trLoc(c)[a.id] ? "an" : "";
}
const trStat = c => { const l = TR.all(c), st = l.map(x => trState(c, x.a)); return { n: l.length, ok: st.filter(s => s === "ok").length, nochmal: st.filter(s => s === "nochmal").length, min: l.reduce((s, x, i) => s + (st[i] === "ok" ? 0 : x.a.min), 0), total: l.reduce((s, x) => s + x.a.min, 0) }; };
/** Dauer zum Lesen: „25 Minuten“, „1¾ Stunden“ (auf Viertelstunden gerundet) */
const trDauer = m => { if (m < 53) return m + " Minuten"; const q = Math.round(m / 15), h = Math.floor(q / 4), r = ["", "¼", "½", "¾"][q % 4]; return (h || "") + r + (q > 4 ? " Stunden" : " Stunde"); };
const trHref = (c, id) => "#/training/" + c.id + (id ? "?a=" + id : "");
const trTag = iso => { const d = daysUntil(iso); return d === 0 ? "Heute" : d === 1 ? "Morgen" : d === -1 ? "Gestern" : ""; };
const trWochentag = iso => fmtDL(iso);

/* ---------- Karte auf der Klausur-Seite („Was möchte ich üben?“) ---------- */
function trCard(c) {
  if (!TR.has(c)) return "";
  const s = trStat(c), nx = TR.next(c, a => trState(c, a)), pc = Math.round(s.ok / s.n * 100), neu = !s.ok && !s.nochmal;
  return '<div class="card tr-card"><div class="tr-card-t"><span class="tr-card-ic">✏️</span><div><h2>' + esc(c.training.titel) + '</h2><p>' + (nx ? (neu ? s.n + " ausgewählte Aufgaben zum Selberrechnen, jede auf ihrer eigenen Seite. Zusammen etwa " + trDauer(s.total) + "." : s.ok + " von " + s.n + " sitzen" + (s.nochmal ? ", " + s.nochmal + " zum Wiederholen" : "") + ". Noch etwa " + trDauer(s.min) + ".") : "Alle " + s.n + " Aufgaben sitzen. Stark!") + '</p></div></div>' +
    progBar(pc, pc === 100 ? "g" : "") + '<div class="tr-card-a">' + (nx ? '<a class="btn primary lg" href="' + trHref(c, nx.a.id) + '">' + ICO.play + (neu ? "Mit Aufgabe 1 anfangen" : "Weiter mit Aufgabe " + nx.nr) + '</a>' : '') + '<a class="btn lg" href="' + trHref(c) + '">Alle Aufgaben ansehen</a>' + (mrAll(c).length ? '<a class="btn lg" href="' + mrHref(c) + '">🔖 Gemerkt (' + mrAll(c).length + ')</a>' : '') + '</div></div>';
}

V.training = () => {
  if (!STATE.loaded) return pageHead("Klausurtraining");
  const c = kursById(ROUTE.sub || ""); if (!c || !TR.has(c)) { location.hash = c ? "#/kurs/" + c.id : "#/faecher"; return ""; }
  const x = ROUTE.query.a && TR.all(c).find(y => y.a.id === ROUTE.query.a);
  return x ? trTask(c, x) : trHome(c);
};

/* =====================================================================
   Übersicht
   ===================================================================== */
function trRing(ok, n) {
  const r = 42, u = 2 * Math.PI * r, p = n ? ok / n : 0;
  return '<svg class="tr-ring" viewBox="0 0 100 100" role="img" aria-label="' + ok + ' von ' + n + ' Aufgaben sitzen"><circle cx="50" cy="50" r="' + r + '" class="b"/><circle cx="50" cy="50" r="' + r + '" class="f" stroke-dasharray="' + (u * p).toFixed(1) + ' ' + u.toFixed(1) + '" transform="rotate(-90 50 50)"/><text x="50" y="50" class="z">' + ok + '</text><text x="50" y="67" class="n">von ' + n + '</text></svg>';
}
const trDot = (st, nr) => '<span class="tr-dot ' + (st || "offen") + '">' + (st === "ok" ? "✓" : st === "nochmal" ? "↻" : nr) + '</span>';
function trRow(c, x) {
  const st = trState(c, x.a), t = { ok: "sitzt", nochmal: "nochmal üben", an: "angefangen" }[st] || x.a.min + " Min.";
  return '<a class="tr-row ' + st + '" href="' + trHref(c, x.a.id) + '">' + trDot(st, x.nr) + '<span class="tx"><b>' + esc(x.a.titel) + '</b><small>' + esc(x.a.quelle) + '</small></span><span class="st">' + t + '</span><span class="chev">' + ICO.chev + '</span></a>';
}
function trHome(c) {
  const all = TR.all(c), s = trStat(c), nx = TR.next(c, a => trState(c, a)), kl = c.klausur_id ? klById(c.klausur_id) : null, d = c.datum ? daysUntil(c.datum) : null;
  const neu = !s.ok && !s.nochmal && !all.some(x => trState(c, x.a) === "an");
  const back = kl ? "#/klausur/" + esc(kl.id) : "#/kurs/" + c.id;
  let h = '<a class="backlink" href="' + back + '">' + ICO.back + esc(c.fach) + '</a>' +
    '<div class="tr-hero"><div class="l"><div class="eyebrow">' + esc(c.fach) + (d != null && d >= 0 ? ' · Klausur ' + (d === 0 ? "heute" : d === 1 ? "morgen" : "in " + d + " Tagen") : '') + '</div><h1 class="t-large">' + esc(c.training.titel) + '</h1><p>' + (neu ? s.n + " " + esc(c.training.sub || "Aufgaben") + ", zusammen etwa " + trDauer(s.total) + "." : s.ok + " von " + s.n + (s.ok === 1 ? " sitzt. " : " sitzen. ") + (s.min ? "Noch etwa " + trDauer(s.min) + "." : "Alles geschafft.")) + '</p>' +
    (nx ? '<a class="btn primary lg" href="' + trHref(c, nx.a.id) + '">' + ICO.play + (neu ? "Mit Aufgabe 1 anfangen" : trState(c, nx.a) === "nochmal" ? "Aufgabe " + nx.nr + " wiederholen" : "Weiter mit Aufgabe " + nx.nr) + '</a>' : '<a class="btn primary lg" href="#/kurs/' + c.id + '?k=merkblatt">📋 Merkblatt ansehen</a>') + '</div>' + trRing(s.ok, s.n) + '</div>';
  h += mrLink(c);
  if (neu) h += '<ol class="tr-how"><li><b>Rechne auf Papier</b><span>so, wie du es in der Klausur aufschreibst</span></li><li><b>Tipp dein Ergebnis ein</b><span>du siehst sofort, ob es stimmt</span></li><li><b>Vergleiche deinen Aufschrieb</b><span>Zeile für Zeile mit dem Muster</span></li></ol>';
  if (!nx) h += '<div class="card tr-fertig"><h2>Alle ' + s.n + ' Aufgaben sitzen</h2><p>Du hast zu jedem Punkt auf dem Zettel mindestens eine Aufgabe geschafft. Lies am Abend vor der Klausur noch das Merkblatt und pack deine Sachen ein.</p></div>';
  const wdh = all.filter(x => trState(c, x.a) === "nochmal");
  if (wdh.length) h += '<h2 class="tr-day">Nochmal üben</h2><div class="card tr-block wdh">' + wdh.map(x => trRow(c, x)).join("") + '</div>';
  // nach Tagen
  const tage = [...new Set(c.training.bloecke.map(b => b.tag || ""))];
  tage.forEach(t => { const bl = c.training.bloecke.filter(b => (b.tag || "") === t), l = all.filter(x => bl.includes(x.b)), off = l.filter(x => trState(c, x.a) !== "ok"), m = off.reduce((a, x) => a + x.a.min, 0);
    if (t) h += '<h2 class="tr-day">' + (trTag(t) ? trTag(t) + ', ' : '') + esc(trWochentag(t)) + '<span>' + (m ? "etwa " + trDauer(m) : "geschafft ✓") + '</span></h2>';
    bl.forEach(b => { const xs = l.filter(x => x.b === b), ok = xs.filter(x => trState(c, x.a) === "ok").length, mit = xs.some(x => x.a.mit);
      h += '<section class="card tr-block" id="tr_' + esc(b.id) + '"><header><h3>' + esc(b.titel) + '</h3><span class="t-sub">' + (b.sub ? esc(b.sub) + ' ' : '') + (mit ? (xs.every(x => x.a.mit) ? "Mit GeoGebra" : "Teils mit GeoGebra") : "Ohne Hilfsmittel") + ' · ' + trDauer(xs.reduce((a, x) => a + x.a.min, 0)) + '</span><span class="cnt' + (ok === xs.length ? " g" : "") + '">' + ok + '/' + xs.length + '</span></header>' + xs.map(x => trRow(c, x)).join("") + '</section>'; }); });
  // Warum genau diese Aufgaben?
  if (c.items) { const rows = c.items.filter(i => String(i.nr) !== "10").map(i => { const xs = all.filter(x => (x.a.punkte || []).includes(String(i.nr))); return '<tr><th>' + esc(i.nr) + '</th><td>' + esc(i.title) + '</td><td>' + (xs.length ? xs.map(x => '<a class="tr-dot ' + (trState(c, x.a) || "offen") + '" href="' + trHref(c, x.a.id) + '" title="' + esc(x.a.titel) + '">' + x.nr + '</a>').join("") : "–") + '</td></tr>'; }).join("");
    const o = c.training.offen, v = o && o.vid && c.chapters.flatMap(ch => ch.vids).find(y => y.id === o.vid);
    h += '<details class="card tr-warum"><summary><b>Warum genau diese Aufgaben?</b><span class="t-sub">So decken sie ' + (c.training.lehrkraft ? 'den Zettel von ' + esc(c.training.lehrkraft) : 'die Checkliste') + ' ab</span></summary><p>Zu jedem Punkt der Checkliste ist mindestens eine Aufgabe dabei. Wie die Klausur genau aussieht, weiß vorher niemand, deshalb ist das keine Garantie für eine Note. Wenn aber alle Aufgaben sitzen, hast du zu jedem Punkt etwas selbst gelöst und richtig aufgeschrieben.</p><div class="ku-tw"><table class="tr-ab">' + rows + '</table></div>' +
      (o ? '<p>' + TR.fmt(o.t) + (v ? ' <a href="https://www.youtube.com/watch?v=' + esc(v.id) + '" target="_blank" rel="noopener">▶ ' + esc(v.t) + '</a>' : '') + '</p>' : '') + '<p>Punkt 10 (Operatoren) steckt in jeder Aufgabe. Mehr Aufgaben zu jedem Thema stehen im <a href="#/buch/' + c.id + '?p=papier">Buch</a>.</p></details>'; }
  return h;
}

/* =====================================================================
   Eine Aufgabe = eine Seite
   ===================================================================== */
const trPlot = (p, cls) => '<div class="tr-fig' + (cls ? " " + cls : "") + '">' + KD.plot(p) + '</div>';
function trMerke(c, a) {
  const m = a.merke, ch = c.chapters.find(x => x.id === a.kap), vs = (a.vids || []).map(id => c.chapters.flatMap(x => x.vids).find(v => v.id === id)).filter(Boolean);
  if (!m && !ch) return "";
  return '<details class="tr-merke"><summary><span class="i">💡</span><b>Kurz erklärt</b><span class="t-sub">nur aufklappen, wenn du nicht weiterweißt</span></summary><div class="in">' +
    (m ? (m.t ? '<p>' + TR.fmt(m.t) + '</p>' : '') + (m.f ? '<div class="f">' + TR.fmt(m.f) + '</div>' : '') + (m.svg ? '<div class="sv">' + KD.cleanSvg(m.svg) + '</div>' : '') +
      (m.tbl ? '<div class="ku-tw"><table class="tr-tb"><tr>' + m.tbl[0].map(x => '<th>' + TR.fmt(x) + '</th>').join("") + '</tr>' + m.tbl.slice(1).map(r => '<tr>' + r.map(x => '<td>' + TR.fmt(x) + '</td>').join("") + '</tr>').join("") + '</table></div>' : '') + (m.t2 ? '<p>' + TR.fmt(m.t2) + '</p>' : '') : '') +
    '<div class="lk">' + (ch ? '<a class="btn sm" href="#/buch/' + c.id + '?p=' + encodeURIComponent("k:" + ch.id) + '&z=' + a.id + '">📖 Im Buch nachlesen</a>' : '') + vs.map(v => '<a class="btn sm" href="https://www.youtube.com/watch?v=' + esc(v.id) + '" target="_blank" rel="noopener">▶ ' + esc(v.t) + '</a>').join("") + '</div></div></details>';
}
/** Tasten für Zeichen, die auf dem iPad schwer zu finden sind */
function trTasten(f) {
  if (f.typ === "punkte") return [["( | )", "( | )", 1]];
  if (f.typ === "term") return /sin|cos/.test(f.a) ? [["sin( )", "sin()", 4], ["π", "π"], ["(", "("], [")", ")"]] : [["x²", "²"], ["x³", "³"], ["x⁴", "⁴"], ["(", "("], [")", ")"]];
  return f.pi ? [["π", "π"]] : [];
}
function trFeld(f, pn, i) {
  const key = pn + "." + i;
  if (f.typ === "wahl") return '<div class="tr-feld w" data-f="' + i + '">' + (f.l ? '<span class="lb">' + esc(f.l) + '</span>' : '') + '<div class="tr-opts n' + f.o.length + '" role="radiogroup">' + f.o.map((o, j) => '<button type="button" role="radio" aria-checked="false" data-o="' + j + '">' + esc(o) + '</button>').join("") + '</div></div>';
  const ph = f.ph || { zahlen: "z. B. −3; 1; 5", zahl: "", punkte: "z. B. (1 | 5)", term: "" }[f.typ], t = trTasten(f);
  return '<div class="tr-feld ' + f.typ + '" data-f="' + i + '"><label class="lb" for="trf_' + key + '">' + esc(f.l) + '</label><div class="in"><input id="trf_' + key + '" type="text" placeholder="' + esc(ph) + '" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go"><span class="mk" aria-hidden="true"></span></div>' + (t.length ? '<div class="tr-keys">' + t.map(k => '<button type="button" tabindex="-1" data-ins="' + esc(k[1]) + '"' + (k[2] ? ' data-pos="' + k[2] + '"' : '') + '>' + esc(k[0]) + '</button>').join("") + '</div>' : '') + '</div>';
}
/** Musteraufschrieb: links das Blatt, rechts der Rand mit Anmerkungen */
const trHeft = p => '<div class="tr-heft"><div class="tr-hh"><span>So sieht es auf deinem Blatt aus</span></div>' + p.weg.map(z => '<div class="tr-hz"><div class="l">' + TR.fmt(z[0]) + (z[2] ? '<span class="op">| ' + TR.fmt(z[2]) + '</span>' : '') + '</div><div class="r">' + (z[1] ? TR.fmt(z[1]) : '') + '</div></div>').join("") + '</div>' +
  (p.plot ? trPlot(p.plot) : '') + (p.auch ? '<div class="tr-auch">' + TR.fmt(p.auch) + '</div>' : '');
function trTeil(p, c, a) {
  const fs = p.felder || [], nurWahl = fs.every(f => f.typ === "wahl"), kr = p.kriterien;
  const q = '<div class="tr-q"><span class="tr-n">' + (p.schritt ? esc(p.n) : esc(p.n) + ')') + '</span><div class="tr-qt">' + (p.pkt ? '<span class="tr-pkt">' + p.pkt + ' Punkte</span>' : '') + (p.q ? '<div>' + (p.schritt ? '<b>' + TR.fmt(p.q) + '</b>' : TR.fmt(p.q)) + '</div>' : '') + (p.fx ? '<div class="tr-fx">' + TR.fmt(p.fx) + '</div>' : '') + '</div></div>';
  const felder = fs.length ? '<form class="tr-f' + (fs.length > 1 ? " m" : "") + (fs.length === 4 ? " v" : "") + '" novalidate>' + fs.map((f, i) => trFeld(f, p.n, i)).join("") + (nurWahl ? '' : '<button type="submit" class="btn primary tr-pr">Prüfen</button>') + '</form>' : '';
  const mk = MR.keyT(c.id, a.id, p.n);
  return '<section class="tr-teil' + (p.kompakt ? " kompakt" : "") + (p.kompakt2 ? " halb" : "") + '" data-t="' + esc(p.n) + '">' + (p.kompakt || p.kompakt2 ? '<div class="tr-kp">' + q + felder + '</div>' : q + felder) + '<div class="tr-fb" aria-live="polite"></div><div class="tr-hl"></div>' +
    '<div class="tr-fuss"><div class="tr-acts">' + ((p.hilfe || []).length ? '<button type="button" data-hilfe>Hinweis zeigen</button>' : '') + '<button type="button" data-loes>' + (kr ? "Mit der Lösung vergleichen" : "Lösung zeigen") + '</button></div>' + mrBtn(mk) + '</div>' + mrWrap(c, mk) +
    '<div class="tr-loes" hidden>' + trHeft(p) + (kr ? '<div class="tr-kr"><b>Hak ab, was bei dir auf dem Blatt steht:</b>' + kr.map((k, i) => '<label><input type="checkbox" data-kr="' + i + '"><span>' + TR.fmt(k) + '</span></label>').join("") + '</div>' : '') + '</div></section>';
}
function trTask(c, x) {
  const a = x.a, n = TR.all(c).length, all = TR.all(c), i = all.findIndex(y => y.a.id === a.id), pv = all[i - 1], nx = all[i + 1], s = trStat(c), st = trState(c, a);
  return '<div class="tr" id="tr" data-id="' + c.id + '" data-a="' + a.id + '">' +
    '<div class="tr-top"><a class="tr-x" href="' + trHref(c) + '" aria-label="Zur Übersicht">' + ICO.x + '</a><div class="tr-prog" role="progressbar" aria-valuemin="0" aria-valuemax="' + n + '" aria-valuenow="' + s.ok + '"><i style="width:' + (s.ok / n * 100).toFixed(1) + '%"></i></div><span class="tr-cnt">Aufgabe ' + x.nr + ' von ' + n + '</span></div>' +
    '<main class="tr-sheet"><header class="tr-kopf"><div class="tr-chips"><span class="tr-chip' + (a.mit ? " mit" : "") + '">' + (a.mit ? "GeoGebra erlaubt" : "Ohne Hilfsmittel") + '</span><span class="tr-chip z">' + a.min + ' Min.</span>' + (st === "ok" ? '<span class="tr-chip ok">✓ sitzt</span>' : st === "nochmal" ? '<span class="tr-chip no">↻ nochmal</span>' : '') + '</div><h1>' + esc(a.titel) + '</h1><p class="tr-src">' + esc(a.quelle) + '</p></header>' +
    (a.text ? '<div class="tr-text">' + TR.fmt(a.text) + '</div>' : '') + (a.plot ? trPlot(a.plot) : '') + (a.bilder ? '<div class="tr-figs' + (a.bilder.some(p => (p.w || 0) > 300) ? " breit" : "") + '">' + a.bilder.map(p => trPlot(p, "k")).join("") + '</div>' : '') + trMerke(c, a) +
    a.teile.map(p => trTeil(p, c, a)).join("") +
    '<section class="tr-end"><h2>Aufschrieb vergleichen</h2>' + ((a.achten || []).length ? '<p>Schau auf dein Blatt und hak ab, was dasteht:</p><div class="tr-acht">' + a.achten.map(t => '<label><input type="checkbox"><span>' + TR.fmt(t) + '</span></label>').join("") + '</div>' : '') +
    '<div class="tr-fazit" id="tr_fazit"></div><div class="tr-btns"><button type="button" class="btn lg" data-fertig="ok">✓ Kann ich</button><button type="button" class="btn lg" data-fertig="nochmal">↻ Nochmal üben</button></div></section></main>' +
    '<nav class="tr-nav">' + (pv ? '<a href="' + trHref(c, pv.a.id) + '">‹ Aufgabe ' + pv.nr + '</a>' : '<span></span>') + '<a href="' + trHref(c) + '">Alle Aufgaben</a>' + (nx ? '<a href="' + trHref(c, nx.a.id) + '">Aufgabe ' + nx.nr + ' ›</a>' : '<span></span>') + '</nav></div>';
}

/* ---------- Bedienung ---------- */
function bindTraining() {
  const root = document.getElementById("tr");
  if (!root) { const b = ROUTE.query.b && document.getElementById("tr_" + ROUTE.query.b); if (b) b.scrollIntoView({ block: "start" }); else window.scrollTo(0, 0); return; }
  document.body.classList.add("focus"); window.scrollTo(0, 0);
  const c = kursById(root.dataset.id), x = TR.all(c).find(y => y.a.id === root.dataset.a), a = x.a;
  // Angefangenes wiederherstellen: v Eingaben · ok gelöst · lo Lösung gezeigt · hi Zahl der Hinweise · kr Häkchen
  const S = Object.assign({ v: {}, ok: {}, lo: {}, hi: {}, kr: {} }, trLoc(c)[a.id] || {}); const save = () => trLocSet(c, a.id, S);
  const teile = {}; root.querySelectorAll(".tr-teil").forEach(el => teile[el.dataset.t] = el);
  const fertig = p => S.ok[p.n] || S.lo[p.n];
  const name = p => (p.schritt ? "Schritt " + p.n : p.n + ")");

  function fazit() {
    const offen = a.teile.filter(p => !fertig(p)), hilf = a.teile.filter(p => fertig(p) && !S.ok[p.n]); const box = root.querySelector("#tr_fazit"), alle = !offen.length;
    root.querySelector(".tr-end").classList.toggle("bereit", alle);
    box.innerHTML = !alle ? 'Noch offen: ' + offen.map(name).join(", ") : hilf.length ? '<b>Bei ' + hilf.map(name).join(", ") + ' hast du die Lösung gebraucht.</b> Nimm die Aufgabe später noch einmal dran. Dann merkst du, ob es sitzt.' : '<b>Alles selbst gelöst.</b> Stimmt auch dein Aufschrieb? Dann sitzt die Aufgabe.';
    const [k, w] = ["ok", "nochmal"].map(v => root.querySelector('[data-fertig="' + v + '"]')); k.classList.toggle("primary", alle && !hilf.length); w.classList.toggle("primary", alle && !!hilf.length);
  }
  function zeigeLoesung(p) { const el = teile[p.n]; el.querySelector(".tr-loes").hidden = false; const ac = el.querySelector(".tr-acts"); if (ac) ac.hidden = true; }
  function geloest(p, neu) {
    const el = teile[p.n]; S.ok[p.n] = 1; el.classList.add("ok"); el.querySelectorAll("input[type=text]").forEach(i => i.readOnly = true); el.querySelectorAll("[data-o],[data-ins]").forEach(b => b.disabled = true); const pr = el.querySelector(".tr-pr"); if (pr) pr.hidden = true; el.querySelector(".tr-hl").innerHTML = "";
    zeigeLoesung(p); if (neu) { save(); fazit(); }
  }
  const meld = (p, cls, t) => { teile[p.n].querySelector(".tr-fb").innerHTML = t ? '<div class="' + cls + '">' + (cls === "ok" ? "✓ " : "") + esc(t) + '</div>' : ""; };
  function hinweise(p) { const el = teile[p.n], n = S.hi[p.n] || 0, hs = p.hilfe || []; el.querySelector(".tr-hl").innerHTML = hs.slice(0, n).map((h, i) => '<div class="tr-hw"><b>Hinweis' + (hs.length > 1 ? " " + (i + 1) : "") + '</b> ' + TR.fmt(h) + '</div>').join(""); const b = el.querySelector("[data-hilfe]"); if (b) { b.hidden = n >= hs.length; b.textContent = n ? "Nächster Hinweis" : "Hinweis zeigen"; } }

  a.teile.forEach(p => {
    const el = teile[p.n], fs = p.felder || [], form = el.querySelector("form"), fel = [...el.querySelectorAll(".tr-feld")]; let versuche = 0;
    const roh = i => fs[i].typ === "wahl" ? (S.v[p.n + "." + i] == null ? null : S.v[p.n + "." + i]) : fel[i].querySelector("input").value;
    const mark = (i, st) => { fel[i].classList.remove("ok", "no"); if (st) fel[i].classList.add(st); };
    // Wiederherstellen
    fs.forEach((f, i) => { const v = S.v[p.n + "." + i]; if (v == null) return; if (f.typ === "wahl") fel[i].querySelectorAll("[data-o]").forEach(b => { const on = b.dataset.o === String(v); b.classList.toggle("on", on); b.setAttribute("aria-checked", on); }); else fel[i].querySelector("input").value = v; });
    hinweise(p); if (S.ok[p.n]) { fs.forEach((f, i) => mark(i, "ok")); geloest(p); } else if (S.lo[p.n]) zeigeLoesung(p);
    const pruefen = () => {
      const rs = fs.map((f, i) => TR.check(f, roh(i), p)); if (rs.every(r => r.leer)) { meld(p, "no", rs[0].msg); return; }
      rs.forEach((r, i) => mark(i, r.ok ? "ok" : r.leer ? "" : "no")); versuche++;
      if (rs.every(r => r.ok)) { const bes = rs.find(r => r.msg && r.msg !== "Richtig!"); meld(p, "ok", bes ? bes.msg : versuche === 1 && !S.hi[p.n] && !S.lo[p.n] ? "Richtig, gleich beim ersten Mal." : "Richtig!"); if (S.lo[p.n]) { fs.forEach((f, i) => mark(i, "ok")); } else geloest(p, true); return; }
      const f1 = rs.findIndex(r => !r.ok && !r.leer), f2 = rs.findIndex(r => r.leer), r = f1 >= 0 ? rs[f1] : rs[f2], lb = fs.length > 1 && f1 >= 0 && fs[f1].l && !(p.tipp && r.msg === p.tipp) ? fs[f1].l.replace(/[:=?]\s*$/, "").trim() + ": " : "";
      const rest = (p.hilfe || []).length > (S.hi[p.n] || 0);
      meld(p, "no", f1 < 0 ? "Das stimmt so weit. Füll noch das leere Feld aus." : r.msg ? lb + r.msg : lb + "Noch nicht richtig. " + (rest ? "Schau dir den Hinweis an und versuch es noch einmal." : versuche > 1 ? "Schau dir die Lösung an und rechne sie einmal nach." : "Rechne es noch einmal nach."));
    };
    fel.forEach((fe, i) => {
      const f = fs[i];
      if (f.typ === "wahl") fe.querySelectorAll("[data-o]").forEach(b => b.onclick = () => { if (S.ok[p.n]) return; S.v[p.n + "." + i] = b.dataset.o; fe.querySelectorAll("[data-o]").forEach(y => { y.classList.toggle("on", y === b); y.setAttribute("aria-checked", y === b); }); mark(i, ""); save(); if (fs.length === 1 || fs.every((g, j) => g.typ === "wahl" && roh(j) != null)) pruefen(); else meld(p, "", ""); });
      else { const inp = fe.querySelector("input"); inp.oninput = () => { S.v[p.n + "." + i] = inp.value; mark(i, ""); save(); };
        fe.querySelectorAll("[data-ins]").forEach(b => { b.onpointerdown = e => e.preventDefault(); b.onclick = () => { if (inp.readOnly) return; const s = inp.selectionStart == null ? inp.value.length : inp.selectionStart, e = inp.selectionEnd == null ? s : inp.selectionEnd, t = b.dataset.ins, vor = f.typ === "punkte" && s > 0 && !/[\s;]$/.test(inp.value.slice(0, s)) ? "; " : ""; inp.focus({ preventScroll: true }); inp.setRangeText(vor + t, s, e, "end"); if (b.dataset.pos) { const k = s + vor.length + (+b.dataset.pos); inp.setSelectionRange(k, k); } inp.oninput(); }; }); }
    });
    if (form) form.onsubmit = e => { e.preventDefault(); if (document.activeElement && document.activeElement.blur && "ontouchstart" in window) document.activeElement.blur(); pruefen(); };
    const hb = el.querySelector("[data-hilfe]"); if (hb) hb.onclick = () => { S.hi[p.n] = (S.hi[p.n] || 0) + 1; hinweise(p); save(); };
    el.querySelector("[data-loes]").onclick = () => { S.lo[p.n] = 1; zeigeLoesung(p); if (!(p.kriterien || []).length) meld(p, "", ""); save(); fazit(); };
    const ks = [...el.querySelectorAll("[data-kr]")]; ks.forEach(k => { const key = p.n + "." + k.dataset.kr; k.checked = !!S.kr[key]; k.onchange = () => { if (k.checked) S.kr[key] = 1; else delete S.kr[key]; const voll = ks.every(y => y.checked); if (voll) S.ok[p.n] = 1; else delete S.ok[p.n]; el.classList.toggle("ok", voll); save(); fazit(); }; });
  });
  fazit();
  mrBind(root, c, key => { const p = a.teile.find(y => MR.keyT(c.id, a.id, y.n) === key); return p ? MR.antwort(p, i => S.v[p.n + "." + i]) : ""; });

  let laeuft = false;
  root.querySelectorAll("[data-fertig]").forEach(b => b.onclick = async () => {
    if (laeuft) return; laeuft = true; const s = b.dataset.fertig, vorher = trMap()[trKey(c, a.id)], m = Object.assign({}, trMap()); m[trKey(c, a.id)] = { s, d: todayISO() }; trLocSet(c, a.id, null);
    await setSetting("kurs_training", m);
    if (s === "ok") { // dieselbe Aufgabe im Buch abhaken, Checkliste nachziehen
      const td = Object.assign({}, kursTasks()), neu = (a.buch || []).filter(k => !td[BK.doneKey(c.id, k)]);
      if (neu.length) { neu.forEach(k => td[BK.doneKey(c.id, k)] = todayISO()); await setSetting("kurs_aufgaben", td); const pts = new Set(); BK.allTasks(c).filter(t => neu.includes(t.key)).forEach(t => t.points.forEach(q => pts.add(q))); await kaSyncChecklist(c, [...pts], td, true); }
      if (!vorher) addXP(10);
    }
    const st = y => trState(c, y), block = TR.all(c).filter(y => y.b === x.b), blockOffen = block.find(y => ["", "an"].includes(st(y.a))), nx = TR.next(c, st, a.id);
    if (!blockOffen && block.every(y => st(y.a) === "ok")) toast("🎉 Block „" + x.b.titel + "“ geschafft. Mach eine kurze Pause."); else toast(s === "ok" ? "✓ Aufgabe " + x.nr + " sitzt" : "↻ Aufgabe " + x.nr + " kommt später noch einmal");
    location.hash = blockOffen ? trHref(c, blockOffen.a.id) : nx && vorher && vorher.s === "nochmal" && st(nx.a) === "nochmal" ? trHref(c, nx.a.id) : trHref(c);
  });
}

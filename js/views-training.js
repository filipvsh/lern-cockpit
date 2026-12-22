/* =====================================================================
   LERN-COCKPIT · KLAUSURTRAINING (Anzeige)
   #/training/<kursId>              Übersicht: was als Nächstes dran ist, Zeitwahl, Offenes, Geschafftes (?b=<Block> zeigt einen Block oben)
   #/training/<kursId>?a=<Aufgabe>  eine Aufgabe auf ihrer eigenen Seite
   Ablauf je Teilaufgabe: auf Papier rechnen → Ergebnis eintippen → prüfen → eigenen Aufschrieb mit dem Muster vergleichen.
   Stand: einstellungen.kurs_training = { "<Kurs-ID>:<Aufgabe>": { s: "ok" | "nochmal", d: "JJJJ-MM-TT" } }.
   „Kann ich“ hakt dieselbe Aufgabe im Buch ab (kurs_aufgaben) und zieht die Checkliste nach. Angefangenes (Eingaben,
   gezeigte Hinweise) liegt nur auf dem Gerät: localStorage lc_tr_<Kurs-ID>.
   Runde („Ich habe 25 Minuten“): lc_tr_runde. Lernzeit je Aufgabe: lc_tr_zeit, beim Abschluss ins Lernprotokoll (Art „fokus“).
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

/* ---------- Was ist als Nächstes dran? ---------- */
/** Offene Aufgaben in der Reihenfolge, in der sie dran sind: heute Angefangenes, dann was bis heute geplant war, dann Späteres. In den
    letzten 3 Tagen vor der Klausur zählt dabei, was am meisten bringt (TR.wichtig), vorher die Reihenfolge im Training. Heute schon
    auf „Nochmal üben“ gesetzte Aufgaben (spaeter) kommen zuletzt. */
function trListe(c) {
  const dat = kursDatum(c), d = dat ? daysUntil(dat) : 99, t = todayISO(), map = trMap(), loc = trLoc(c), st = a => trState(c, a);
  const l = TR.wichtig(c, st, a => { const r = map[trKey(c, a.id)]; return !!r && r.s === "nochmal" && r.d === t; });
  const rang = e => { const an = loc[e.x.a.id]; return e.spaeter ? 3 : an && an.t && isoLocal(new Date(an.t)) === t ? 0 : d > 1 && kursTag(c, e.x.b.tag) > t ? 2 : 1; };
  if (d > 3) l.sort((x, y) => (st(x.x.a) === "nochmal") - (st(y.x.a) === "nochmal") || x.x.nr - y.x.nr);
  return l.map((e, i) => ({ e, i, r: rang(e) })).sort((x, y) => x.r - y.r || x.i - y.i).map(x => x.e);
}
/** Stand je Checklisten-Punkt: { "6": { ok, n, x: [Aufgaben] } } */
const trPunktStand = c => { const je = {}; TR.all(c).forEach(x => (x.a.punkte || []).forEach(p => { const s = je[p] = je[p] || { ok: 0, n: 0, x: [] }; s.n++; s.x.push(x); if (trState(c, x.a) === "ok") s.ok++; })); return je; };
const trPunkte = (c, nrs) => { const ks = nrs.map(nr => ((c.items || []).find(x => String(x.nr) === String(nr)) || {}).short); return ks.every(Boolean) ? ks.map(k => "„" + k + "“").join(" und ") : "Punkt " + nrs.join(" und ") + " vom Zettel"; };
/** Ein Satz, warum gerade diese Aufgabe – nur kurz vor der Klausur, wenn nach Wichtigkeit sortiert ist */
function trWarum(c, e) {
  const dat = kursDatum(c); if (!e.punkt || !e.w || !dat || daysUntil(dat) > 3) return "";
  const { nr, ok, n, auch } = e.punkt; return "Übt " + trPunkte(c, [nr].concat(auch || []).slice(0, 2)) + ". Davon " + (ok === 0 ? "sitzt noch keine Aufgabe." : ok === 1 ? "sitzt erst 1 von " + n + " Aufgaben." : "sitzen erst " + ok + " von " + n + " Aufgaben.");
}
const trWeiter = (c, e) => { const st = trState(c, e.x.a); return (st === "nochmal" ? "Aufgabe " + e.x.nr + " wiederholen" : st === "an" ? "Aufgabe " + e.x.nr + " weitermachen" : "Weiter mit Aufgabe " + e.x.nr); };

/* ---------- Runde: „Ich habe 10, 25 oder 45 Minuten“ ----------
   { c: Kurs, ids: [Aufgaben], min, t: Beginn, st: { Aufgabe: "ok" | "nochmal" }, ende } – gilt nur auf diesem Gerät, und zwar am selben
   Tag. Wer spät abends anfängt, darf auch nach Mitternacht noch fertig werden. */
const trRunde = c => { const r = lsGet("lc_tr_runde", null); return r && r.c === c.id && Array.isArray(r.ids) && (isoLocal(new Date(r.t || 0)) === todayISO() || Date.now() - (r.t || 0) < 3 * 36e5) ? r : null; };
const trRundeOffen = c => { const r = trRunde(c); return r && !r.ende && r.ids.some(id => !r.st[id]) ? r : null; };
function trRunden(c) {
  const l = trListe(c).filter(e => !e.spaeter), out = [];
  [10, 25, 45].forEach(min => { const es = TR.runde(l, min), ids = es.map(e => e.x.a.id); if (es.length && !out.some(r => String(r.ids) === String(ids))) out.push({ min, ids, zeit: es.reduce((s, e) => s + e.x.a.min, 0) }); });
  return out;
}
/** Zeitwahl als drei Knöpfe. Bindung: trRundeBind */
function trZeitwahl(c, titel) {
  const rs = trRunden(c); if (rs.length < 2) return "";
  return '<div class="tr-zeit"><span class="t-sub">' + titel + '</span><div>' + rs.map(r => '<button type="button" data-runde="' + r.min + '" data-kurs="' + c.id + '"><b>' + r.min + ' Min.</b><small>' + plural(r.ids.length, "Aufgabe", "Aufgaben") + '</small></button>').join("") + '</div></div>';
}
function trRundeStart(c, min) {
  const r = trRunden(c).find(x => x.min === min); if (!r) return;
  lsSet("lc_tr_runde", { c: c.id, ids: r.ids, min, t: Date.now(), st: {} }); location.hash = trHref(c, r.ids[0]);
}
const trRundeBind = () => document.querySelectorAll("[data-runde]").forEach(b => b.onclick = () => { const c = kursById(b.dataset.kurs); if (c) trRundeStart(c, +b.dataset.runde); });

/* ---------- Lernzeit ----------
   Gezählt wird vom Öffnen bis „Kann ich“ / „Nochmal üben“. Gerechnet wird auf Papier oder in Goodnotes, deshalb zählt auch die Zeit, in
   der die Seite im Hintergrund ist – je Besuch aber höchstens doppelt so lang, wie die Aufgabe geplant ist. */
let TR_UHR = null;   // { key, id, max, t }
function trUhrStopp() {
  if (!TR_UHR) return 0; const { key, max, t } = TR_UHR, m = lsGet("lc_tr_zeit", {}) || {}; TR_UHR = null;
  m[key] = (m[key] || 0) + Math.min(max, Date.now() - t); lsSet("lc_tr_zeit", m); return m[key];
}
function trUhrStart(c, a) { const key = trKey(c, a.id); if (TR_UHR && TR_UHR.key === key) return; trUhrStopp(); TR_UHR = { key, id: a.id, max: a.min * 2 * 60000, t: Date.now() }; }
/** Aufgabe fertig → Minuten ins Lernprotokoll (unter einer halben Minute wurde sie nur abgehakt) */
function trUhrFertig(c, a) {
  const key = trKey(c, a.id), ms = TR_UHR && TR_UHR.key === key ? trUhrStopp() : (lsGet("lc_tr_zeit", {}) || {})[key] || 0, m = lsGet("lc_tr_zeit", {}) || {}; delete m[key]; lsSet("lc_tr_zeit", m);
  if (ms < 30000) return 0; const min = Math.max(1, Math.min(60, Math.round(ms / 60000))); logAdd("fokus", 1, min, c.klausur_id || c.fach); return min;
}
window.addEventListener("hashchange", () => { if (TR_UHR && location.hash.indexOf("?a=" + TR_UHR.id) < 0) trUhrStopp(); });

/* ---------- Karte auf der Klausur-Seite („Was möchte ich üben?“) ---------- */
function trCard(c) {
  if (!TR.has(c)) return "";
  const s = trStat(c), nx = trListe(c)[0], pc = Math.round(s.ok / s.n * 100), neu = !s.ok && !s.nochmal, warum = nx && !neu ? trWarum(c, nx) : "";
  return '<div class="card tr-card"><div class="tr-card-t"><span class="tr-card-ic">✏️</span><div><h2>' + esc(c.training.titel) + '</h2><p>' + (nx ? (neu ? s.n + " ausgewählte Aufgaben zum Selberrechnen, jede auf ihrer eigenen Seite. Zusammen etwa " + trDauer(s.total) + "." : s.ok + " von " + s.n + " sitzen" + (s.nochmal ? ", " + s.nochmal + " zum Wiederholen" : "") + ". Noch etwa " + trDauer(s.min) + ".") : "Alle " + s.n + " Aufgaben sitzen. Stark!") + '</p></div></div>' +
    progBar(pc, pc === 100 ? "g" : "") + (warum ? '<p class="tr-warumsatz"><b>Als Nächstes: ' + esc(nx.x.a.titel) + '.</b> ' + esc(warum) + '</p>' : '') +
    '<div class="tr-card-a">' + (nx ? '<a class="btn primary lg" href="' + trHref(c, nx.x.a.id) + '">' + ICO.play + (neu ? "Mit Aufgabe " + nx.x.nr + " anfangen" : trWeiter(c, nx)) + '</a>' : '') + '<a class="btn lg" href="' + trHref(c) + '">Alle Aufgaben</a>' + (mrAll(c).length ? '<a class="btn lg" href="' + mrHref(c) + '">🔖 Gemerkt (' + mrAll(c).length + ')</a>' : '') + '</div>' + (nx ? trZeitwahl(c, "Oder nach Zeit:") : "") + '</div>';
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
const trBlock = (c, b, xs, all) => { const alle = all.filter(x => x.b === b), ok = alle.filter(x => trState(c, x.a) === "ok").length;
  return '<section class="card tr-block" id="tr_' + esc(b.id) + '"><header><h3>' + esc(b.titel) + '</h3><span class="t-sub">' + (b.sub ? esc(b.sub) + ' ' : '') + (alle.some(x => x.a.mit) ? (alle.every(x => x.a.mit) ? "Mit GeoGebra" : "Teils mit GeoGebra") : "Ohne Hilfsmittel") + '</span><span class="cnt' + (ok === alle.length ? " g" : "") + '">' + ok + '/' + alle.length + '</span></header>' + xs.map(x => trRow(c, x)).join("") + '</section>'; };
function trHome(c) {
  const all = TR.all(c), s = trStat(c), l = trListe(c), nx = l[0], kl = c.klausur_id ? klById(c.klausur_id) : null, dat = kursDatum(c), d = dat ? daysUntil(dat) : null, t = todayISO();
  const neu = !s.ok && !s.nochmal && !all.some(x => trState(c, x.a) === "an"), min = xs => xs.reduce((a, x) => a + x.a.min, 0);
  const back = kl ? "#/klausur/" + esc(kl.id) : "#/kurs/" + c.id, runde = trRundeOffen(c), rn = runde && runde.ids.find(id => !runde.st[id]), warum = nx && !neu && !runde ? trWarum(c, nx) : "";
  let h = '<a class="backlink" href="' + back + '">' + ICO.back + esc(c.fach) + '</a>' + trRundeEnde(c) +
    '<div class="tr-hero"><div class="l"><div class="eyebrow">' + esc(c.fach) + (d != null && d >= 0 ? ' · Klausur ' + (d === 0 ? "heute" : d === 1 ? "morgen" : "in " + d + " Tagen") : '') + '</div><h1 class="t-large">' + esc(c.training.titel) + '</h1><p>' + (neu ? s.n + " " + esc(c.training.sub || "Aufgaben") + ", zusammen etwa " + trDauer(s.total) + "." : s.ok + " von " + s.n + (s.ok === 1 ? " sitzt. " : " sitzen. ") + (s.min ? "Noch etwa " + trDauer(s.min) + "." : "Alles geschafft.")) + '</p>' +
    '<div class="tr-hero-a">' + (runde ? '<a class="btn primary lg" href="' + trHref(c, rn) + '">' + ICO.play + 'Runde weitermachen (' + (runde.ids.indexOf(rn) + 1) + ' von ' + runde.ids.length + ')</a>' : nx ? '<a class="btn primary lg" href="' + trHref(c, nx.x.a.id) + '">' + ICO.play + (neu ? "Mit Aufgabe " + nx.x.nr + " anfangen" : trWeiter(c, nx)) + '</a>' : '<a class="btn primary lg" href="#/kurs/' + c.id + '?k=merkblatt">📋 Merkblatt ansehen</a>') +
    (nx && d != null && d <= 3 && (c.sheet || []).length ? '<a class="btn lg" href="#/kurs/' + c.id + '?k=merkblatt">📋 Merkblatt</a>' : '') + '</div>' +
    (warum ? '<p class="tr-warumsatz"><b>' + esc(nx.x.a.titel) + '.</b> ' + esc(warum) + '</p>' : '') + '</div>' + trRing(s.ok, s.n) + (nx && !runde ? trZeitwahl(c, "Wie viel Zeit hast du?") : "") + '</div>';
  h += mrLink(c);
  if (neu) h += '<ol class="tr-how"><li><b>Rechne auf Papier</b><span>so, wie du es in der Klausur aufschreibst</span></li><li><b>Tipp dein Ergebnis ein</b><span>du siehst sofort, ob es stimmt</span></li><li><b>Vergleiche deinen Aufschrieb</b><span>Zeile für Zeile mit dem Muster</span></li></ol>';
  if (!nx) h += '<div class="card tr-fertig"><h2>Alle ' + s.n + ' Aufgaben sitzen</h2><p>Du hast zu jedem Punkt auf dem Zettel mindestens eine Aufgabe geschafft. Lies am Abend vor der Klausur noch das Merkblatt und pack deine Sachen ein.</p></div>';
  // Aus dem Lernplan geöffnet: der Block ganz oben, mit allen seinen Aufgaben
  const fb = ROUTE.query.b && c.training.bloecke.find(b => b.id === ROUTE.query.b); if (fb) h += trBlock(c, fb, all.filter(x => x.b === fb), all);
  // Offenes: kurz vor der Klausur eine Liste (Wichtiges zuerst), vorher nach Tagen und Blöcken
  const offen = l.map(e => e.x).filter(x => x.b !== fb), tagVon = x => kursTag(c, x.b.tag) || "", kopf = (titel, xs, zus) => '<h2 class="tr-day">' + titel + '<span>' + (zus ? zus + " · " : "") + 'etwa ' + trDauer(min(xs)) + '</span></h2>';
  if (d != null && d <= 3) {
    const jetzt = offen.filter(x => d <= 1 || tagVon(x) <= t), dann = offen.filter(x => !jetzt.includes(x));
    if (jetzt.length) h += kopf("Noch offen", jetzt, "das Wichtigste zuerst") + '<div class="card tr-block">' + jetzt.map(x => trRow(c, x)).join("") + '</div>';
    [...new Set(dann.map(tagVon))].sort().forEach(tag => { const xs = dann.filter(x => tagVon(x) === tag); h += kopf((trTag(tag) ? trTag(tag) + ", " : "") + esc(trWochentag(tag)), xs) + '<div class="card tr-block">' + xs.map(x => trRow(c, x)).join("") + '</div>'; });
  } else {
    const wdh = offen.filter(x => trState(c, x.a) === "nochmal"), rest = offen.filter(x => !wdh.includes(x)).sort((x, y) => x.nr - y.nr);
    if (wdh.length) h += kopf("Nochmal üben", wdh) + '<div class="card tr-block wdh">' + wdh.map(x => trRow(c, x)).join("") + '</div>';
    const ab = x => tagVon(x) > t ? tagVon(x) : ""; [...new Set(rest.map(ab))].sort().forEach(tag => { const xs = rest.filter(x => ab(x) === tag);
      h += kopf(tag ? (trTag(tag) ? trTag(tag) + ", " : "") + esc(trWochentag(tag)) : c.training.bloecke.some(b => b.tag) ? "Heute dran" : "Noch offen", xs) + [...new Set(xs.map(x => x.b))].map(b => trBlock(c, b, xs.filter(x => x.b === b), all)).join(""); });
  }
  // Geschafftes: zugeklappt, zum Nachschlagen
  const ok = all.filter(x => trState(c, x.a) === "ok");
  if (ok.length) h += '<details class="card tr-warum tr-geschafft"><summary><b>✓ Geschafft: ' + plural(ok.length, "Aufgabe", "Aufgaben") + '</b><span class="t-sub">Zum Nachschlagen oder noch einmal Rechnen</span></summary>' + [...new Set(ok.map(x => x.b))].map(b => '<h3>' + esc(b.titel) + '</h3>' + ok.filter(x => x.b === b).map(x => trRow(c, x)).join("")).join("") + '</details>';
  // Warum genau diese Aufgaben?
  if (c.items) { const rows = c.items.filter(i => String(i.nr) !== "10").map(i => { const xs = all.filter(x => (x.a.punkte || []).includes(String(i.nr))); return '<tr><th>' + esc(i.nr) + '</th><td>' + esc(i.title) + '</td><td>' + (xs.length ? xs.map(x => '<a class="tr-dot ' + (trState(c, x.a) || "offen") + '" href="' + trHref(c, x.a.id) + '" title="' + esc(x.a.titel) + '">' + x.nr + '</a>').join("") : "–") + '</td></tr>'; }).join("");
    const o = c.training.offen, v = o && o.vid && c.chapters.flatMap(ch => ch.vids).find(y => y.id === o.vid);
    h += '<details class="card tr-warum"><summary><b>Warum genau diese Aufgaben?</b><span class="t-sub">So decken sie ' + (c.training.lehrkraft ? 'den Zettel von ' + esc(c.training.lehrkraft) : 'die Checkliste') + ' ab</span></summary><p>Zu jedem Punkt der Checkliste ist mindestens eine Aufgabe dabei. Wie die Klausur genau aussieht, weiß vorher niemand, deshalb ist das keine Garantie für eine Note. Wenn aber alle Aufgaben sitzen, hast du zu jedem Punkt etwas selbst gelöst und richtig aufgeschrieben.</p><div class="ku-tw"><table class="tr-ab">' + rows + '</table></div>' +
      (o ? '<p>' + TR.fmt(o.t) + (v ? ' <a href="https://www.youtube.com/watch?v=' + esc(v.id) + '" target="_blank" rel="noopener">▶ ' + esc(v.t) + '</a>' : '') + '</p>' : '') + '<p>Punkt 10 (Operatoren) steckt in jeder Aufgabe. Mehr Aufgaben zu jedem Thema stehen im <a href="#/buch/' + c.id + '?p=papier">Buch</a>.</p></details>'; }
  return h;
}
/** Direkt nach einer Runde: was geschafft ist, und eine Pause vorschlagen */
function trRundeEnde(c) {
  const r = trRunde(c); if (!r || !r.ende || Date.now() - r.ende > 20 * 60000) return "";
  const ok = r.ids.filter(id => r.st[id] === "ok").length, no = r.ids.length - ok;
  return '<div class="card tr-rende"><span class="i">🎉</span><div><h2>Runde geschafft</h2><p>' + (ok ? plural(ok, "Aufgabe sitzt", "Aufgaben sitzen") : "") + (ok && no ? ", " : "") + (no ? plural(no, "kommt", "kommen") + " noch einmal dran" : "") + (r.zeit ? " · " + plural(r.zeit, "Minute", "Minuten") : "") + '. Mach kurz Pause: aufstehen, etwas trinken.</p></div><a class="btn" href="#/dashboard">Zur Startseite</a></div>';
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
/** GeoGebra-Hilfe aus dem Kurs: was gesucht ist → was aufs Blatt gehört → welcher Befehl */
function trGgb(c) {
  const secs = c.chapters.flatMap(ch => ch.sec || []), tb = secs.find(s => s.tbl && s.tbl[0] && s.tbl[0][0] === "Gesucht" && s.tbl[0].length === 3), fl = secs.find(s => s.flow && s.flow.some(x => /Befehl/.test(String(x[0])))); if (!tb) return "";
  const z = x => kuMd(String(x == null ? "" : x)), bef = x => String(x == null ? "" : x).split(/ (oder|statt) /).map((t, i) => i % 2 ? ' ' + t + ' ' : '<code>' + kuMd(t) + '</code>').join("");   // „Löse(…) oder Nullstelle(f)“: nur die Befehle in Befehlsschrift
  return '<details class="tr-merke ggb"><summary><span class="i">🧮</span><b>Hilfe zu GeoGebra</b><span class="t-sub">welcher Befehl, und was aufs Blatt gehört</span></summary><div class="in">' + (tb.t ? '<p>' + z(tb.t) + '</p>' : '') +
    '<div class="ku-tw"><table class="tr-tb"><tr>' + tb.tbl[0].map(x => '<th>' + z(x) + '</th>').join("") + '</tr>' + tb.tbl.slice(1).map(r => '<tr>' + r.map((x, i) => '<td data-l="' + esc(tb.tbl[0][i]) + '">' + (i === 2 ? bef(x) : z(x)) + '</td>').join("") + '</tr>').join("") + '</table></div>' +
    (fl ? '<p><b>So steht es auf deinem Blatt:</b></p><ol class="tr-4z">' + fl.flow.map(x => '<li><b>' + z(String(x[0]).replace(/^\d\s*/, "")) + '</b><span>' + z(x[1]) + '</span></li>').join("") + '</ol>' : '') + '</div></details>';
}
/** Operatoren im Aufgabentext („Bestimmen Sie …“) antippbar machen: Was heißt das, was gehört aufs Blatt? */
function trOperatoren(root, c, a) {
  const ops = TR.operatoren(c); if (!ops.length) return;
  root.querySelectorAll(".tr-text,.tr-qt").forEach(el => {
    const ns = [], w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let s = "", n; while ((n = w.nextNode())) { ns.push([s.length, n]); s += n.nodeValue; }
    const da = TR.findeOperatoren(s, ops); if (da.length && !lsGet("lc_optipp", 0) && !root.querySelector(".tr-optipp")) { const p = document.createElement("p"); p.className = "tr-optipp"; p.textContent = "Tippe auf ein gepunktet unterstrichenes Wort. Dann siehst du, was es verlangt."; el.appendChild(p); }
    da.reverse().forEach(t => { const [von, node] = ns.filter(x => x[0] <= t.von).pop(); if (t.bis - von > node.nodeValue.length) return;
      const wort = node.splitText(t.von - von); wort.splitText(t.bis - t.von); const b = document.createElement("button"); b.type = "button"; b.className = "tr-op"; b.textContent = wort.nodeValue; b.setAttribute("aria-expanded", "false"); wort.replaceWith(b);
      b.onclick = () => { const auf = b.getAttribute("aria-expanded") !== "true"; lsSet("lc_optipp", 1); root.querySelectorAll(".tr-optipp").forEach(y => y.remove()); el.querySelectorAll(".tr-op").forEach(y => y.setAttribute("aria-expanded", "false")); el.querySelectorAll(".tr-opx").forEach(y => y.remove()); if (!auf) return; b.setAttribute("aria-expanded", "true");
        const o = ops[t.op], x = document.createElement("div"); x.className = "tr-opx"; x.innerHTML = '<p><b>„' + esc(o.namen.join(", ")) + '“ heißt:</b> ' + kuMd(o.bedeutung) + '.</p><p><b>Aufs Blatt:</b> ' + kuMd(a && !a.mit ? o.schreiben.replace(/\s*\*\*oder\*\*[^.]*GeoGebra[^.]*/, "") : o.schreiben) + '</p>'; el.appendChild(x); }; }); });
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
/** Kopfzeile: ein Strich je Aufgabe – grün sitzt, orange nochmal, umrandet = diese hier */
const trStriche = (xs, jetzt, st) => '<div class="tr-prog" role="img" aria-label="' + xs.filter(a => st(a) === "ok").length + ' von ' + xs.length + ' Aufgaben sitzen">' + xs.map(a => '<i class="' + (st(a) || "") + (a.id === jetzt ? " jetzt" : "") + '"></i>').join("") + '</div>';
function trTask(c, x) {
  const a = x.a, n = TR.all(c).length, all = TR.all(c), i = all.findIndex(y => y.a.id === a.id), pv = all[i - 1], nx = all[i + 1], st = trState(c, a), ru = trRundeOffen(c), r = ru && ru.ids.includes(a.id) ? ru : null;
  const xs = r ? r.ids.map(id => all.find(y => y.a.id === id)).filter(Boolean).map(y => y.a) : all.map(y => y.a);
  return '<div class="tr" id="tr" data-id="' + c.id + '" data-a="' + a.id + '">' +
    '<div class="tr-top"><a class="tr-x" href="' + trHref(c) + '" aria-label="Zur Übersicht">' + ICO.x + '</a>' + trStriche(xs, a.id, r ? y => r.st[y.id] : y => trState(c, y)) + '<span class="tr-cnt">' + (r ? 'Runde: ' + (r.ids.indexOf(a.id) + 1) + ' von ' + r.ids.length : 'Aufgabe ' + x.nr + ' von ' + n) + '</span></div>' +
    '<main class="tr-sheet"><header class="tr-kopf"><div class="tr-chips"><span class="tr-chip' + (a.mit ? " mit" : "") + '">' + (a.mit ? "GeoGebra erlaubt" : "Ohne Hilfsmittel") + '</span><span class="tr-chip z">' + a.min + ' Min.</span>' + (st === "ok" ? '<span class="tr-chip ok">✓ sitzt</span>' : st === "nochmal" ? '<span class="tr-chip no">↻ nochmal</span>' : '') + '</div><h1>' + esc(a.titel) + '</h1><p class="tr-src">' + esc(a.quelle) + '</p></header>' +
    (a.text ? '<div class="tr-text">' + TR.fmt(a.text) + '</div>' : '') + (a.plot ? trPlot(a.plot) : '') + (a.bilder ? '<div class="tr-figs' + (a.bilder.some(p => (p.w || 0) > 300) ? " breit" : "") + '">' + a.bilder.map(p => trPlot(p, "k")).join("") + '</div>' : '') + trMerke(c, a) + (a.mit ? trGgb(c) : '') +
    a.teile.map(p => trTeil(p, c, a)).join("") +
    '<section class="tr-end"><h2>Aufschrieb vergleichen</h2>' + ((a.achten || []).length ? '<p>Schau auf dein Blatt und hak ab, was dasteht:</p><div class="tr-acht">' + a.achten.map(t => '<label><input type="checkbox"><span>' + TR.fmt(t) + '</span></label>').join("") + '</div>' : '') +
    '<div class="tr-fazit" id="tr_fazit"></div><div class="tr-btns"><button type="button" class="btn lg" data-fertig="ok">✓ Kann ich</button><button type="button" class="btn lg" data-fertig="nochmal">↻ Nochmal üben</button></div></section></main>' +
    '<nav class="tr-nav">' + (pv ? '<a href="' + trHref(c, pv.a.id) + '">‹ Aufgabe ' + pv.nr + '</a>' : '<span></span>') + '<a href="' + trHref(c) + '">Alle Aufgaben</a>' + (nx ? '<a href="' + trHref(c, nx.a.id) + '">Aufgabe ' + nx.nr + ' ›</a>' : '<span></span>') + '</nav></div>';
}

/* ---------- Bedienung ---------- */
let TR_FB = { key: "", m: {} };   // Rückmeldungen der offenen Aufgabe: bleiben stehen, wenn die Seite nach einem Abgleich neu gezeichnet wird
function bindTraining() {
  const root = document.getElementById("tr");
  if (!root) { trRundeBind(); return; }
  document.body.classList.add("focus");
  const c = kursById(root.dataset.id), x = TR.all(c).find(y => y.a.id === root.dataset.a), a = x.a;
  if (ROUTE.neu || TR_FB.key !== trKey(c, a.id)) TR_FB = { key: trKey(c, a.id), m: {} };
  // Angefangenes wiederherstellen: v Eingaben · ok gelöst · lo Lösung gezeigt · hi Zahl der Hinweise · kr Häkchen
  const S = Object.assign({ v: {}, ok: {}, lo: {}, hi: {}, kr: {} }, trLoc(c)[a.id] || {}); const save = () => { S.t = Date.now(); trLocSet(c, a.id, S); };
  trUhrStart(c, a); trOperatoren(root, c, a);
  document.onkeydown = e => { if (e.key === "Escape" && tasteFrei(e)) location.hash = trHref(c); };
  const teile = {}; root.querySelectorAll(".tr-teil").forEach(el => teile[el.dataset.t] = el);
  const fertig = p => S.ok[p.n] || S.lo[p.n];
  const name = p => (p.schritt ? "Schritt " + p.n : p.n + ")");

  function fazit() {
    const kr = p => (p.kriterien || []).length, offen = a.teile.filter(p => !fertig(p)), rest = a.teile.filter(p => fertig(p) && !S.ok[p.n]), hilf = rest.filter(p => !kr(p)), begr = rest.filter(kr); const box = root.querySelector("#tr_fazit"), alle = !offen.length;
    root.querySelector(".tr-end").classList.toggle("bereit", alle);
    box.innerHTML = !alle ? 'Noch offen: ' + offen.map(name).join(", ") : hilf.length ? '<b>Bei ' + hilf.map(name).join(", ") + ' hast du die Lösung gebraucht.</b> Nimm die Aufgabe später noch einmal dran. Dann merkst du, ob es sitzt.' : begr.length ? begr.map(p => { const da = p.kriterien.filter((_, i) => S.kr[p.n + "." + i]).length; return '<b>Bei ' + name(p) + ' ' + (da === 1 ? 'steht 1' : 'stehen ' + (da || "noch keine")) + ' von ' + p.kriterien.length + ' Punkten auf deinem Blatt.</b>'; }).join(" ") + ' Ergänze, was fehlt, und hak es ab.' : '<b>Alles selbst gelöst.</b> Stimmt auch dein Aufschrieb? Dann sitzt die Aufgabe.';
    const [k, w] = ["ok", "nochmal"].map(v => root.querySelector('[data-fertig="' + v + '"]')); k.classList.toggle("primary", alle && !rest.length); if (k.dataset.sicher) { delete k.dataset.sicher; k.textContent = "✓ Kann ich"; } w.classList.toggle("primary", alle && !!hilf.length);
  }
  function zeigeLoesung(p) { const el = teile[p.n]; el.querySelector(".tr-loes").hidden = false; const ac = el.querySelector(".tr-acts"); if (ac) ac.hidden = true; }
  function geloest(p, neu) {
    const el = teile[p.n]; S.ok[p.n] = 1; el.classList.add("ok"); el.querySelectorAll("input[type=text]").forEach(i => i.readOnly = true); el.querySelectorAll("[data-o],[data-ins]").forEach(b => b.disabled = true); const pr = el.querySelector(".tr-pr"); if (pr) pr.hidden = true; el.querySelector(".tr-hl").innerHTML = "";
    zeigeLoesung(p); if (neu) { save(); fazit(); }
  }
  const fbVon = p => TR_FB.m[p.n] = TR_FB.m[p.n] || { cls: "", t: "", mk: {}, n: 0 };
  const meld = (p, cls, t) => { Object.assign(fbVon(p), { cls, t }); teile[p.n].querySelector(".tr-fb").innerHTML = t ? '<div class="' + cls + '">' + (cls === "ok" ? "✓ " : "") + esc(t) + '</div>' : ""; };
  function hinweise(p) { const el = teile[p.n], n = S.hi[p.n] || 0, hs = p.hilfe || []; el.querySelector(".tr-hl").innerHTML = hs.slice(0, n).map((h, i) => '<div class="tr-hw"><b>Hinweis' + (hs.length > 1 ? " " + (i + 1) : "") + '</b> ' + TR.fmt(h) + '</div>').join(""); const b = el.querySelector("[data-hilfe]"); if (b) { b.hidden = n >= hs.length; b.textContent = n ? "Nächster Hinweis" : "Hinweis zeigen"; } }

  a.teile.forEach(p => {
    const el = teile[p.n], fs = p.felder || [], form = el.querySelector("form"), fel = [...el.querySelectorAll(".tr-feld")];
    const roh = i => fs[i].typ === "wahl" ? (S.v[p.n + "." + i] == null ? null : S.v[p.n + "." + i]) : fel[i].querySelector("input").value;
    const mark = (i, st) => { fbVon(p).mk[i] = st; fel[i].classList.remove("ok", "no"); if (st) fel[i].classList.add(st); };
    // Wiederherstellen
    fs.forEach((f, i) => { const v = S.v[p.n + "." + i]; if (v == null) return; if (f.typ === "wahl") fel[i].querySelectorAll("[data-o]").forEach(b => { const on = b.dataset.o === String(v); b.classList.toggle("on", on); b.setAttribute("aria-checked", on); }); else fel[i].querySelector("input").value = v; });
    const fb = TR_FB.m[p.n]; if (fb) { Object.keys(fb.mk).forEach(i => { if (fel[i]) mark(i, fb.mk[i]); }); if (fb.t) meld(p, fb.cls, fb.t); }
    hinweise(p); if (S.ok[p.n]) { fs.forEach((f, i) => mark(i, "ok")); geloest(p); } else if (S.lo[p.n]) zeigeLoesung(p);
    const pruefen = () => {
      const rs = fs.map((f, i) => TR.check(f, roh(i), p)); if (rs.every(r => r.leer)) { meld(p, "no", rs[0].msg); return; }
      rs.forEach((r, i) => mark(i, r.ok ? "ok" : r.leer ? "" : "no")); const versuche = ++fbVon(p).n;
      if (rs.every(r => r.ok)) { const bes = rs.find(r => r.msg && r.msg !== "Richtig!"); meld(p, "ok", bes ? bes.msg : versuche === 1 && !S.hi[p.n] && !S.lo[p.n] ? "Richtig, gleich beim ersten Mal." : "Richtig!"); if (S.lo[p.n]) { fs.forEach((f, i) => mark(i, "ok")); } else geloest(p, true); return; }
      const f1 = rs.findIndex(r => !r.ok && !r.leer), f2 = rs.findIndex(r => r.leer), r = f1 >= 0 ? rs[f1] : rs[f2], lb = fs.length > 1 && f1 >= 0 && fs[f1].l && !(p.tipp && r.msg === p.tipp) ? fs[f1].l.replace(/[:=?]\s*$/, "").trim() + ": " : "";
      const rest = (p.hilfe || []).length > (S.hi[p.n] || 0);
      meld(p, "no", f1 < 0 ? "Das stimmt so weit. Füll noch das leere Feld aus." : r.msg ? lb + r.msg : lb + "Noch nicht richtig. " + (rest ? "Schau dir den Hinweis an und versuch es noch einmal." : versuche > 1 ? "Schau dir die Lösung an und rechne sie einmal nach." : "Rechne es noch einmal nach."));
    };
    fel.forEach((fe, i) => {
      const f = fs[i];
      if (f.typ === "wahl") fe.querySelectorAll("[data-o]").forEach(b => b.onclick = () => { if (S.ok[p.n]) return; S.v[p.n + "." + i] = b.dataset.o; fe.querySelectorAll("[data-o]").forEach(y => { y.classList.toggle("on", y === b); y.setAttribute("aria-checked", y === b); }); mark(i, ""); save(); if (fs.length === 1 || fs.every((g, j) => g.typ === "wahl" && roh(j) != null)) pruefen(); else meld(p, "", ""); });
      else { const inp = fe.querySelector("input"); inp.oninput = () => { S.v[p.n + "." + i] = inp.value; mark(i, ""); save(); };
        fe.querySelectorAll("[data-ins]").forEach(b => { b.onpointerdown = e => e.preventDefault(); b.onclick = () => { if (inp.readOnly) return; const s = inp.selectionStart == null ? inp.value.length : inp.selectionStart, e = inp.selectionEnd == null ? s : inp.selectionEnd, links = inp.value.slice(0, s);
          if (f.typ === "punkte" && links.lastIndexOf("(") > links.lastIndexOf(")")) {   // schon in einer Klammer: erst hinter den Strich, dann hinter die Klammer springen
            const r = inp.value.slice(s), st = links.indexOf("|", links.lastIndexOf("(")) < 0 ? r.indexOf("|") : -1, zu = r.indexOf(")"), k = st >= 0 ? s + st + (r[st + 1] === " " ? 2 : 1) : zu >= 0 ? s + zu + 1 : inp.value.length; inp.focus({ preventScroll: true }); inp.setSelectionRange(k, k); return; }
          const t = /^[²³⁴]$/.test(b.dataset.ins) && !/[a-zπ)]$/i.test(links) ? "x" + b.dataset.ins : b.dataset.ins, vor = f.typ === "punkte" && s > 0 && !/[\s;]$/.test(inp.value.slice(0, s)) ? "; " : ""; inp.focus({ preventScroll: true }); inp.setRangeText(vor + t, s, e, "end"); if (b.dataset.pos) { const k = s + vor.length + (+b.dataset.pos); inp.setSelectionRange(k, k); } inp.oninput(); }; }); }
    });
    if (form) form.onsubmit = e => { e.preventDefault(); if (document.activeElement && document.activeElement.blur && "ontouchstart" in window) document.activeElement.blur(); pruefen(); };
    const hb = el.querySelector("[data-hilfe]"); if (hb) hb.onclick = () => { S.hi[p.n] = (S.hi[p.n] || 0) + 1; hinweise(p); save(); };
    el.querySelector("[data-loes]").onclick = () => { S.lo[p.n] = 1; zeigeLoesung(p); if (!(p.kriterien || []).length) meld(p, "", ""); save(); fazit(); };
    const ks = [...el.querySelectorAll("[data-kr]")]; ks.forEach(k => { const key = p.n + "." + k.dataset.kr; k.checked = !!S.kr[key]; k.onchange = () => { if (k.checked) S.kr[key] = 1; else delete S.kr[key]; const voll = ks.every(y => y.checked); if (voll) S.ok[p.n] = 1; else delete S.ok[p.n]; el.classList.toggle("ok", voll); save(); fazit(); }; });
  });
  fazit();
  mrBind(root, c, key => { const p = a.teile.find(y => MR.keyT(c.id, a.id, y.n) === key); return p ? MR.antwort(p, i => S.v[p.n + "." + i]) : ""; });

  // Halbfertiges öffnet beim nächsten offenen Teil, ein gemerkter Teil (?t=) direkt dort
  if (ROUTE.neu && !window.scrollY) { const p = a.teile.find(y => String(y.n) === ROUTE.query.t) || (a.teile.some(fertig) && a.teile.find(y => !fertig(y))); if (p && (ROUTE.query.t || p !== a.teile[0])) teile[p.n].scrollIntoView({ block: "start" }); }

  let laeuft = false;
  root.querySelectorAll("[data-fertig]").forEach(b => b.onclick = async () => {
    if (laeuft) return; const auf = a.teile.filter(p => !fertig(p));
    if (b.dataset.fertig === "ok" && auf.length && !b.dataset.sicher) { b.dataset.sicher = "1"; b.textContent = "✓ Trotzdem abhaken"; root.querySelector("#tr_fazit").innerHTML = '<b>' + auf.map(name).join(", ") + (auf.length === 1 ? " ist" : " sind") + ' hier noch offen.</b> Hast du alles auf dem Blatt gerechnet? Dann tipp noch einmal.'; return; }
    laeuft = true; const s = b.dataset.fertig, vorher = trMap()[trKey(c, a.id)], m = Object.assign({}, trMap()); m[trKey(c, a.id)] = { s, d: todayISO() }; trLocSet(c, a.id, null);
    const min = trUhrFertig(c, a); await setSetting("kurs_training", m);
    if (s === "ok") { // dieselbe Aufgabe im Buch abhaken, Checkliste nachziehen
      const td = Object.assign({}, kursTasks()), neu = (a.buch || []).filter(k => !td[BK.doneKey(c.id, k)]);
      if (neu.length) { neu.forEach(k => td[BK.doneKey(c.id, k)] = todayISO()); await setSetting("kurs_aufgaben", td); const pts = new Set(); BK.allTasks(c).filter(t => neu.includes(t.key)).forEach(t => t.points.forEach(q => pts.add(q))); await kaSyncChecklist(c, [...pts], td, true); }
      if (!vorher) addXP(10);
    }
    const st = y => trState(c, y), block = TR.all(c).filter(y => y.b === x.b), blockOffen = block.find(y => ["", "an"].includes(st(y.a))), nx = TR.next(c, st, a.id);
    const dat = kursDatum(c), kurz = dat && daysUntil(dat) <= 3 ? (trListe(c).filter(e => !e.spaeter)[0] || {}).x : null;   // kurz vor der Klausur: weiter mit dem Wichtigsten
    const ohneNetz = spOhneNetz() ? " Ohne Netz bleibt es auf diesem Gerät und kommt später nach." : "", r = trRundeOffen(c);
    if (r && r.ids.includes(a.id)) {   // in einer Runde: zur nächsten Aufgabe der Runde, am Ende zur Übersicht
      r.st[a.id] = s; r.zeit = (r.zeit || 0) + min; const weiter = r.ids.find(id => !r.st[id]); if (!weiter) r.ende = Date.now(); lsSet("lc_tr_runde", r);
      if (weiter || ohneNetz) toast((s === "ok" ? "✓ Aufgabe " + x.nr + " sitzt." : "↻ Aufgabe " + x.nr + " kommt noch einmal dran.") + ohneNetz); if (!weiter) STELLEN.delete(trHref(c));   // Ende der Runde steht ganz oben, also dort anfangen
      location.hash = trHref(c, weiter); return;
    }
    if (!blockOffen && block.every(y => st(y.a) === "ok")) toast("🎉 Block „" + x.b.titel + "“ geschafft. Mach eine kurze Pause." + ohneNetz); else toast((s === "ok" ? "✓ Aufgabe " + x.nr + " sitzt." : "↻ Aufgabe " + x.nr + " kommt später noch einmal.") + ohneNetz);
    location.hash = kurz ? trHref(c, kurz.a.id) : blockOffen ? trHref(c, blockOffen.a.id) : nx && vorher && vorher.s === "nochmal" && st(nx.a) === "nochmal" ? trHref(c, nx.a.id) : trHref(c);
  });
}

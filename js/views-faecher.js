/* =====================================================================
   LERN-COCKPIT · FÄCHER
   #/faecher        alle Fächer des Halbjahrs: nächste Klausur, offene
                    Aufgaben, Fehler, Schnitt – Fächer mit Klausur zuerst
   #/fach/<Fach>    ein Fach = eine Seite: Klausur-Modus, Kurs/Checkliste,
                    Fehlerheft, Vokabeln, Hausaufgaben, Noten
   ===================================================================== */
const fachExam = f => upcomingKL().find(k => k.fach === f && !isVocabTest(k));
const fachTests = f => upcomingKL().filter(k => k.fach === f && isVocabTest(k));
const fachHW = f => openHW().filter(h => h.fach === f);
const FACH_LANG = { "Französisch": "fr", "Englisch": "en", "Spanisch": "es", "Latein": "la" };
function faecherList() {
  const hj = currentHJ();
  const all = Object.keys(LAUFBAHN).filter(f => belegung(f, hj));
  upcomingKL().forEach(k => { if (!all.includes(k.fach)) all.push(k.fach); });
  const rank = f => { const k = fachExam(f); return k ? daysUntil(k.datum) : 999; };
  return all.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, "de"));
}

V.faecher = () => {
  if (!STATE.loaded) return pageHead("Fächer");
  const hj = currentHJ();
  const rows = faecherList().map(f => {
    const k = fachExam(f), hw = fachHW(f).length, err = typeof fehlerOf === "function" ? fehlerOf(f).length : 0, s = fachSchnitt(f, hj).gesamt;
    const d = k ? daysUntil(k.datum) : null;
    return '<a class="fa-row" href="#/fach/' + encodeURIComponent(f) + '"><span class="fa-dot" style="background:' + fcol(f) + '"></span><div class="fa-main"><b>' + esc(f) + '</b><span class="fa-meta">' +
      [k ? '<span class="fa-exam' + (d <= 7 ? " soon" : "") + '">Klausur ' + (d === 0 ? "heute" : d === 1 ? "morgen" : "in " + d + " Tagen") + '</span>' : '', hw ? hw + " Aufgabe" + (hw === 1 ? "" : "n") : "", err ? err + " Fehler zum Üben" : ""].filter(Boolean).join(" · ") + '</span></div>' +
      (s != null ? '<span class="pt ' + ptClass(Math.round(s)) + '">' + fmtPt(s) + '</span>' : '') + '<span class="chev">' + ICO.chev + '</span></a>';
  }).join("");
  return pageHead("Fächer", { sub: "Ein Fach antippen – alles dazu in einer Liste." }) +
    '<div class="card fa-list">' + rows + '</div>' +
    '<div class="fa-links"><a class="btn" href="#/lernplan">' + ICO.lernplan + 'Alle Klausuren & Lernplan</a>' + (typeof fehlerAll === "function" && fehlerAll().length ? '<a class="btn" href="#/fehler">📕 Fehlerheft (' + fehlerAll().length + ')</a>' : '') + '</div>';
};

/** Fach-Teile (Kurse, Fehlerheft, Vokabeln, Hausaufgaben, Noten) – auf der Fach- und der Klausur-Seite */
function fachExtras(f, k) {
  const hj = currentHJ(); const s = fachSchnitt(f, hj); const learn = [];
  if (/Mathe/.test(f) && !k) learn.push(matheCard());
  if (f === "Französisch" && !k) learn.push(drillCard());
  const lang = FACH_LANG[f];
  if (lang && !k) { const cols = activeCols().filter(c => c.source_language === lang && !sammlungIstFertig(c.id)); const n = langPool(lang).length;
    learn.push('<a class="card dr-card" href="#/vokabeln"><span class="dr-ic">🗂️</span><span class="dr-tx"><b>Vokabeln</b><span class="t-sub">' + (n ? plural(cols.length, "Sammlung", "Sammlungen") + ' · ' + plural(n, "Wort", "Wörter") + ' zum Lernen' : 'nichts offen') + '</span></span><span class="chev">' + ICO.chev + '</span></a>'); }
  fachTests(f).forEach(t => learn.push('<a class="card dr-card" href="#/lernplan/' + esc(t.id) + '"><span class="dr-ic">📝</span><span class="dr-tx"><b>Vokabeltest ' + esc(fmtDL(t.datum)) + '</b><span class="t-sub">' + esc(t.thema || "") + '</span></span><span class="chev">' + ICO.chev + '</span></a>'));
  const errs = typeof fehlerOf === "function" ? fehlerOf(f) : [];
  if (errs.length) learn.push('<a class="card dr-card fa-err" href="#/fehler?fach=' + encodeURIComponent(f) + '"><span class="dr-ic">📕</span><span class="dr-tx"><b>Fehlerheft: ' + errs.length + ' Fehler</b><span class="t-sub">Genau die Aufgaben, die du falsch hattest – jetzt üben</span></span><span class="chev">' + ICO.chev + '</span></a>');
  const hw = fachHW(f);
  const hwc = '<div class="card"><div class="km-row-h"><h2 style="margin:0">Hausaufgaben</h2><a class="btn sm" href="#/aufgaben?neu=1">' + ICO.plus + 'Neu</a></div>' + (hw.length ? '<div style="margin-top:8px">' + hw.map(h => hwRow(h)).join("") + '</div>' : '<p class="t-sub" style="margin:8px 0 0">Nichts offen in ' + esc(f) + '.</p>') + '</div>';
  const nc = '<a class="card fa-grade" href="#/noten"><div><h2 style="margin:0">Noten ' + hj + '</h2><span class="t-sub">' + (s.rows.length ? plural(s.rows.length, "Eintrag", "Einträge") : "Noch keine Noten") + ' · antippen zum Eintragen</span></div>' + (s.gesamt != null ? '<span class="pt ' + ptClass(Math.round(s.gesamt)) + ' big">' + fmtPt(s.gesamt) + '</span>' : '<span class="chev">' + ICO.chev + '</span>') + '</a>';
  return '<div class="fa-extras">' + (learn.length ? '<h2 class="fa-sec">Mehr zu ' + esc(f) + '</h2>' + learn.join("") : '') + hwc + nc + '</div>';
}
/* ---------- Eine Fach-Seite: bei jedem Fach dieselbe Liste ----------
   1. anstehende Klausur(en)  2. Vokabeltests  3. Vokabeln  4. Fehlerheft  5. Hausaufgaben  6. Note
   7. weitere Infos / Lernhilfen  8. frühere Klausuren (Rückblick: Lernplan, Note, Zusammenfassung) */
const flRow = o => '<' + (o.href ? 'a href="' + o.href + '"' : 'div') + ' class="fl-row' + (o.cls ? " " + o.cls : "") + '"><span class="fl-ic">' + o.ico + '</span><span class="fl-tx"><b>' + o.t + '</b>' + (o.sub ? '<span class="t-sub">' + o.sub + '</span>' : '') + '</span>' + (o.right || "") + (o.href ? '<span class="chev">' + ICO.chev + '</span>' : '') + '</' + (o.href ? 'a' : 'div') + '>';
const flPt = p => p == null ? "" : '<span class="pt ' + ptClass(p) + '">' + fmtPt(p) + ' P.</span>';
/** Zeilen für die anstehenden Klausuren eines Fachs (die erste steht ganz oben) */
function fachExamRows(f) {
  return upcomingKL().filter(k => k.fach === f && !isVocabTest(k)).map(k => { const d = daysUntil(k.datum);
    return flRow({ href: engineReady() ? "#/klausur/" + esc(k.id) : "#/lernplan/" + esc(k.id), ico: "📝", cls: "flexam", t: 'Klausur' + (k.nr ? ' Nr. ' + k.nr : '') + ' · ' + esc(fmtDL(k.datum)), sub: esc(klTitle(k)) + ' · ' + (d === 0 ? "heute" : d === 1 ? "morgen" : "in " + d + " Tagen"), right: '<span class="fl-days"><b>' + d + '</b><small>' + (d === 1 ? "Tag" : "Tage") + '</small></span>' }); });
}
function fachInfo(f) {
  const ks = STATE.kl.filter(k => k.fach === f).sort((a, b) => (a.datum || "") < (b.datum || "") ? 1 : -1);
  const kurs = (ks.find(k => k.kurs) || {}).kurs, lehrer = (ks.find(k => k.lehrer) || {}).lehrer, raum = (ks.find(k => k.raum) || {}).raum;
  const bits = [kurs ? "Kurs " + esc(kurs) : "", lehrer ? "Lehrkraft " + esc(lehrer) : "", raum ? "Raum " + esc(raum) : ""].filter(Boolean);
  return bits.length ? flRow({ ico: "ℹ️", t: "Infos zum Fach", sub: bits.join(" · ") }) : "";
}
V.fach = () => {
  const f = decodeURIComponent(ROUTE.sub || ""); if (!f) { location.hash = "#/faecher"; return ""; }
  const hj = currentHJ(), s = fachSchnitt(f, hj), lang = FACH_LANG[f];
  const items = [];
  items.push(fachExamRows(f));
  fachTests(f).forEach(t => items.push(flRow({ href: "#/lernplan/" + esc(t.id), ico: "🔤", t: "Vokabeltest · " + esc(fmtDL(t.datum)), sub: esc(t.thema || "") + ' · in ' + daysUntil(t.datum) + ' Tagen' })));
  if (lang) { const cols = activeCols().filter(c => c.source_language === lang && !sammlungIstFertig(c.id)); const n = langPool(lang).length;
    items.push(flRow({ href: "#/vokabeln", ico: "🗂️", t: "Vokabeln", sub: n ? plural(cols.length, "Sammlung", "Sammlungen") + " · " + plural(n, "Wort", "Wörter") + " zum Lernen" : "nichts offen" })); }
  const errs = typeof fehlerOf === "function" ? fehlerOf(f) : [];
  items.push(flRow({ href: errs.length ? "#/fehler?fach=" + encodeURIComponent(f) : "", ico: "📕", t: "Fehlerheft", sub: errs.length ? errs.length + " Fehler zum Üben – genau die Aufgaben, die du falsch hattest" : "Keine Fehler offen" }));
  const hw = fachHW(f);
  items.push('<details class="fl-hw"><summary class="fl-row"><span class="fl-ic">🏠</span><span class="fl-tx"><b>Hausaufgaben</b><span class="t-sub">' + (hw.length ? hw.length + " offen" : "Nichts offen in " + esc(f)) + '</span></span><span class="chev">' + ICO.chev + '</span></summary><div class="fl-hwb">' + (hw.length ? hw.map(h => hwRow(h)).join("") : "") + '<a class="btn sm" href="#/aufgaben?neu=1">' + ICO.plus + 'Neue Aufgabe</a></div></details>');
  items.push(flRow({ href: "#/noten", ico: "🏅", t: "Note " + hj, sub: s.rows.length ? plural(s.rows.length, "Eintrag", "Einträge") + " · antippen zum Eintragen" : "Noch keine Noten · antippen zum Eintragen", right: s.gesamt != null ? '<span class="pt ' + ptClass(Math.round(s.gesamt)) + ' big">' + fmtPt(s.gesamt) + '</span>' : "" }));
  if (/Mathe/.test(f)) items.push(flRow({ href: "#/mathe", ico: "📐", t: "Mathe-Checkliste (1. Klausur)", sub: MC.ITEMS.filter(i => ckStatus()[i.nr] === "ok").length + " von " + MC.ITEMS.length + " „Kann ich“ · Erklärungen, Heft-Aufgaben, Probe" }));
  if (f === "Französisch") items.push(flRow({ href: "#/drill", ico: "👢", t: "Grammatik-Drill", sub: "acheter, mettre, ce/cet …" }));
  if (lang && langPool(lang).length >= 4) items.push(flRow({ href: "#/spiele", ico: "🎮", t: "Spiele & Lektion", sub: "kurz zwischendurch" }));
  items.push(fachInfo(f));
  // frühere Klausuren
  const past = pastKL().filter(k => k.fach === f);
  const pastHtml = past.length ? '<h2 class="fa-sec">Frühere Klausuren</h2><div class="card fl-list">' + past.map(k => flRow({ href: "#/klausur/" + esc(k.id), ico: "🗓️", t: (isVocabTest(k) ? "Vokabeltest" : "Klausur" + (k.nr ? " Nr. " + k.nr : "")) + ' · ' + esc(fmtD(k.datum)), sub: esc(klTitle(k)) + (k.punkte == null ? " · Note noch offen" : ""), right: flPt(k.punkte) })).join("") + '</div>' : '';
  const first = upcomingKL().find(k => k.fach === f && !isVocabTest(k));
  const head = '<a class="backlink" href="#/faecher">' + ICO.back + 'Fächer</a><div class="km-hero"><div style="min-width:0"><div class="eyebrow"><span class="dot" style="background:' + fcol(f) + ';margin-right:6px"></span>' + (first ? "Klausur " + (daysUntil(first.datum) === 0 ? "heute" : daysUntil(first.datum) === 1 ? "morgen" : "in " + daysUntil(first.datum) + " Tagen") : "Keine Klausur geplant") + '</div><h1 class="t-large">' + esc(f) + '</h1></div></div>';
  return netNotice() + head + '<div class="card fl-list">' + items.join("") + '</div>' + pastHtml + (first ? '' : '<div class="fa-links"><a class="btn sm" href="#/lernplan">' + ICO.plus + 'Klausur-Termin eintragen</a></div>');
};
function bindFach() {}

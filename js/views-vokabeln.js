/* =====================================================================
   LERN-COCKPIT · VOKABELN
   #/vokabeln                   Heute dran, Sammlungen, Abgehakt, Archiv
   #/vokabeln/<id>              eine Sammlung: abhaken, bearbeiten, verdecken
   #/vokabeln/<id>?check=1      Schnell-Check: Karte umdrehen, „Kann ich“ oder „Noch nicht“
   Abgehakt (istFertig, js/store.js) heißt: kommt nicht mehr dran, der Lernstand bleibt.
   ===================================================================== */
let VOK_FILTER = "", VOK_LANG = "", VOK_ZU = false;
const VOK_SICHT = {};        // Sammlung → "alle" | "offen" | "schwer" | "fertig"
const colCards = c => cardsOf(c.id);
const VI = {
  ton: svgI('<path d="M4.5 9.5v5h3.5l4.5 4v-13l-4.5 4z"/><path d="M16 9.2a4 4 0 010 5.6M18.6 6.6a7.6 7.6 0 010 10.8"/>'),
  zu: svgI('<path d="M4 4l16 16"/><path d="M9.9 5.7A9.6 9.6 0 0112 5.5c5 0 8.5 4.2 9.5 6.5a13 13 0 01-2.7 3.7M6.4 7.4A13 13 0 002.5 12c1 2.3 4.5 6.5 9.5 6.500a9.7 9.7 0 004.2-1"/><path d="M10 10a2.9 2.9 0 004 4"/>'),
  auf: svgI('<path d="M2.5 12c1-2.3 4.5-6.5 9.5-6.500s8.5 4.2 9.5 6.500c-1 2.3-4.5 6.5-9.5 6.500S3.5 14.3 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>'),
  karten: svgI('<rect x="7" y="4" width="12.5" height="15" rx="2.5"/><path d="M4.5 7.500v10a3 3 0 003 3h7"/>'),
  zurueck: svgI('<path d="M9 7L4.5 11.5 9 16"/><path d="M5 11.500h9a5 5 0 010 10h-2"/>')
};

/* ---------- Vorlesen ---------- */
/** Was gesprochen wird: das Wort ohne Klammern, bei mehreren Formen nur die erste */
const sprechText = v => String(v.begriff).replace(/\s*[([].*?[)\]]/g, "").split(/\s*[;/]\s*/)[0].trim();
const kannSprechen = v => canSpeak() && cardLang(v) !== "de" && !!sprechText(v);
const sprich = v => speak(sprechText(v), cardLang(v) || "fr");
const tonKnopf = v => kannSprechen(v) ? '<button type="button" class="iconbtn edit vk-ton" data-say="' + esc(v.id) + '" aria-label="' + esc(v.begriff) + ' vorlesen" title="Vorlesen">' + VI.ton + '</button>' : '';

/* ---------- Stufen im Gedächtnis ---------- */
const STAGES = [["new", "Neu"], ["learning", "Lernen"], ["short", "Kurzzeit"], ["mid", "Gefestigt"], ["long", "Langzeit"], ["done", "Abgehakt"]];
const stufe = v => istFertig(v) ? "done" : Engine.stageOf(v).key;
const stufenZahl = cards => { const n = {}; cards.forEach(v => { const k = stufe(v); n[k] = (n[k] || 0) + 1; }); return n; };
const sitztFest = n => (n.mid || 0) + (n.long || 0) + (n.done || 0);
const stufenBalken = (cnt, mini) => '<div class="sb-track' + (mini ? " mini" : "") + '">' + STAGES.map(([k]) => cnt[k] ? '<i class="' + k + '" style="flex:' + cnt[k] + '"></i>' : '').join("") + '</div>';
/** Wie viele Wörter auf welcher Gedächtnisstufe – statt eines Durchschnitts in Prozent */
function stageBar(cards) {
  if (!cards.length) return "";
  const cnt = stufenZahl(cards);
  return '<div class="stagebar"><div class="sb-head"><b>' + sitztFest(cnt) + '</b> von ' + cards.length + ' Wörtern sitzen fest</div>' + stufenBalken(cnt) +
    '<div class="sb-legend">' + STAGES.filter(([k]) => cnt[k]).map(([k, l]) => '<span><i class="' + k + '"></i>' + l + ' <b>' + cnt[k] + '</b></span>').join("") + '</div></div>';
}
function miniStages(cards) {
  if (!cards.length) return '<span class="t-cap">leer</span>';
  const cnt = stufenZahl(cards); return stufenBalken(cnt, true) + '<span>' + sitztFest(cnt) + ' fest</span>';
}
/** Erklärung der Stufe in Alltagssprache */
function stageHint(v) {
  if (istFertig(v)) return "Abgehakt: kommt nicht mehr dran";
  if (Engine.isNew(v)) return "Noch nicht gelernt";
  const m = Engine.memoryOf(v), p = Math.round(Engine.recallProbability(v, Date.now()) * 100);
  return "Heute erinnerst du dich mit etwa " + p + " % Wahrscheinlichkeit · stabil für ca. " + Math.round(m.S) + " Tage";
}
const HOWTO = '<details class="card howto" id="vok_howto"><summary>So lernst du hier – und warum es funktioniert</summary><ol>' +
  '<li><b>Neue Wörter:</b> ansehen, einmal abschreiben, dann <b>3× richtig aus dem Kopf</b> – mit Abstand dazwischen. Danach an späteren Tagen je 1×.</li>' +
  '<li><b>Fehler:</b> Du siehst die richtige Lösung (falsche Buchstaben markiert) und tippst sie einmal ab. Nach ein paar anderen Wörtern kommt es noch einmal – dann ohne Vorlage.</li>' +
  '<li><b>Klares Ende:</b> Eine Runde ist fertig, wenn jedes Wort sein Ziel erreicht hat. Höchstens 10 neue Wörter pro Tag, dann heißt es „Fertig für heute“.</li>' +
  '<li><b>Wiederholung zur richtigen Zeit:</b> Ein Wort kommt wieder, kurz bevor du es vergessen würdest (FSRS). Jedes Mal hält es länger: Lernen → Kurzzeit → Gefestigt → Langzeit.</li>' +
  '<li><b>Verteilt statt gepaukt:</b> Zweimal 10 Minuten an zwei Tagen bringen mehr als 20 Minuten am Stück. Schlaf dazwischen hilft beim Festigen.</li></ol>' +
  '<div class="src">Grundlagen: Karpicke & Roediger 2008 (Abrufen statt Wiederlesen) · Rawson & Dunlosky 2011 (3 richtige Abrufe, dann Wiederholen an späteren Tagen) · Pashler u. a. 2005 (Rückmeldung mit Lösung) · Cepeda u. a. 2008 (Abstände) · FSRS-6, getestet an ~727 Mio. echten Wiederholungen (open-spaced-repetition).</div></details>';

/* ---------- Wortliste: abhaken, antippen zum Bearbeiten, vorlesen ---------- */
/** zusatz: eigene Zeile unter dem Wort (HTML), z. B. im Vokabeltest */
function vocabRow(v, showCol, zusatz) {
  const col = colById(v.collection_id), f = istFertig(v), st = Engine.stageOf(v), schwer = !f && Engine.isTrouble(v);
  return '<div class="vr' + (f ? " fertig" : "") + '"><button type="button" class="check' + (f ? " done" : "") + '" role="checkbox" aria-checked="' + f + '" data-fertig="' + esc(v.id) + '" aria-label="' + esc(v.begriff) + ' abhaken" title="' + (f ? "Wieder öffnen" : "Kann ich: abhaken") + '">' + (f ? CHECK_SVG : "") + '</button>' +
    '<button type="button" class="vr-m" data-editvo="' + esc(v.id) + '" title="Antippen zum Bearbeiten"><span class="vt">' + esc(v.begriff) + '</span><span class="vb">' + esc(v.bedeutung) + '</span>' + (showCol && col ? '<span class="t-cap vr-c">' + esc(col.name) + '</span>' : '') + (zusatz || '') + '</button>' +
    tonKnopf(v) + '<span class="stage ' + (f ? "done" : schwer ? "schwer" : st.key) + '" title="' + esc(stageHint(v)) + '">' + (f ? "Abgehakt" : schwer ? "Schwierig" : st.label) + '</span></div>';
}
const wortListe = (cards, showCol) => '<div class="list vr-list' + (VOK_ZU && ROUTE.name === "vokabeln" && ROUTE.sub ? " zu-" + (dirPref(ROUTE.sub) === "forward" ? "b" : "t") : "") + '">' + cards.map(v => vocabRow(v, showCol)).join("") + '</div>';
/** Meldung mit einem Knopf „Rückgängig“ */
function toastZurueck(msg, zurueck) {
  toast(msg); const t = document.getElementById("toast"), b = document.createElement("button"); b.type = "button"; b.className = "toast-b"; b.textContent = "Rückgängig";
  b.onclick = async () => { t.style.display = "none"; await zurueck(); }; t.appendChild(b); clearTimeout(toastT); toastT = setTimeout(() => { t.style.display = "none"; }, 5000);
}
/** Seite neu zeichnen, ohne dass Lesestelle und aufgeklappte Listen verloren gehen */
const neuRuhig = () => { const a = document.activeElement; if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) a.blur(); route(ROUTE.name === "trainer" ? undefined : { still: true }); };
const fertigKopie = () => JSON.parse(JSON.stringify(vokFertig()));
/** Abhaken oder wieder öffnen, immer mit Weg zurück */
function abhaken(cards, on, neu) {
  const vorher = fertigKopie(), text = cards.length === 1 ? "„" + cards[0].begriff + "“ " : plural(cards.length, "Wort", "Wörter") + " ";
  fertigSetzen(cards, on); neu();
  toastZurueck(text + (on ? "abgehakt" : "wieder offen"), () => { fertigSpeichern(vorher); neu(); });
}
function bindWortliste(cards) {
  const wort = id => STATE.vo.find(x => String(x.id) === id);
  document.querySelectorAll("[data-fertig]").forEach(b => b.onclick = () => { const v = wort(b.dataset.fertig); if (v) abhaken([v], !istFertig(v), neuRuhig); });
  document.querySelectorAll("[data-say]").forEach(b => b.onclick = () => { const v = wort(b.dataset.say); if (v) sprich(v); });
  const ids = cards ? cards.map(v => String(v.id)) : [...document.querySelectorAll("[data-editvo]")].map(b => b.dataset.editvo);
  document.querySelectorAll("[data-editvo]").forEach(b => b.onclick = () => {
    const r = b.closest(".vr"), l = b.closest(".vr-list");
    if (l && /\bzu-/.test(l.className) && !r.classList.contains("auf")) { r.classList.add("auf"); return; }   // verdeckt: erst aufdecken
    const v = wort(b.dataset.editvo); if (v) vocabModal(v, null, ids);
  });
}
/** Kleines Menü hinter einem Knopf: [[id oder {attr}, Text, Unterzeile]] */
const menue = (knopf, punkte, cls) => '<details class="vmenu"><summary class="btn' + (cls ? " " + cls : "") + '">' + knopf + '</summary><div class="vmenu-p">' + punkte.filter(Boolean).map(([id, t, sub]) => '<button type="button" ' + (/=/.test(id) ? id : 'id="' + id + '"') + '><b>' + t + '</b>' + (sub ? '<span>' + sub + '</span>' : '') + '</button>').join("") + '</div></details>';
/** Das Menü bleibt immer im Bild, egal ob der Knopf links oder rechts steht */
document.addEventListener("toggle", e => { const d = e.target; if (!d.classList || !d.classList.contains("vmenu") || !d.open) return; const p = d.querySelector(".vmenu-p"), r = d.getBoundingClientRect(), w = p.offsetWidth, breit = document.documentElement.clientWidth; p.style.right = "auto"; p.style.left = Math.max(12, Math.min(r.right - w, breit - w - 12)) - r.left + "px"; }, true);
document.addEventListener("click", e => { document.querySelectorAll(".vmenu[open]").forEach(d => { if (!d.contains(e.target) || e.target.closest(".vmenu-p button")) d.open = false; }); });

/* ---------- Sprache antippen, los ---------- */
const VL_DIRS = [["forward", "Wort → Deutsch"], ["reverse", "Deutsch → Wort"], ["both", "Beide ⇄"]];
const vlDir = () => setting("vl_dir", "both");
const vlRichtung = () => '<div class="seg vl-dir">' + VL_DIRS.map(([k, t]) => '<button class="' + (vlDir() === k ? "on" : "") + '" data-vldir="' + k + '">' + t + '</button>').join("") + '</div>';
/** Was hinter dem Knopf steckt. Hat sich viel angesammelt, ist es das Tagespaket (wie im Tagesplan) und nicht der ganze Berg */
function vlSub(pool) {
  const p = vocabPaket(pool), fresh = pool.filter(Engine.isNew).length;
  if (p.gestaut) return p.rest ? "Paket für heute: " + plural(p.rest, "Wort", "Wörter") : "Paket für heute geschafft · freiwillig weiter";
  return p.due ? plural(p.due, "Wiederholung", "Wiederholungen") + (fresh ? " · " + fresh + " neu" : "") : fresh ? plural(fresh, "neues Wort", "neue Wörter") : "alles wiederholt – üben";
}
const vlCount = pool => { const p = vocabPaket(pool); return p.gestaut && p.rest ? p.rest : undefined; };
const vlSprachen = () => [...new Set(activeCols().map(c => c.source_language))].filter(l => l && l !== "de" && langPool(l).length).sort((a, b) => ["fr", "en", "la", "es"].indexOf(a) - ["fr", "en", "la", "es"].indexOf(b));
/** o: { titel, sub, fuss, ohne } – ohne: Sammlungen, die schon eine eigene Karte haben */
function vocabLauncher(o) {
  o = o || {}; const ohne = o.ohne || new Set(), rest = pool => pool.some(v => !ohne.has(v.collection_id));
  const langs = vlSprachen().filter(l => rest(langPool(l))), groups = Object.keys(GROUPS).filter(g => rest(groupPool(g)));
  if (!langs.length && !groups.length) return "";
  const knopf = (attr, cls, name, pool) => '<button class="vl-lang' + cls + '" ' + attr + '><span class="vl-name">' + esc(name) + '</span><span class="vl-sub">' + esc(vlSub(pool)) + '</span>' + ICO.play + '</button>';
  return '<div class="card vl-card" id="vl_card"><div class="vl-head"><div><h2>' + (o.titel || "Vokabeln lernen") + '</h2><div class="t-sub">' + (o.sub || "Sprache antippen – fertig.") + '</div></div>' + vlRichtung() + '</div><div class="vl-langs">' +
    groups.map(g => knopf('data-vgroup="' + g + '"', " alt", GROUPS[g].name, groupPool(g))).join("") + langs.map(l => knopf('data-vlearn="' + esc(l) + '"' + (ohne.size ? ' data-rest="1"' : ''), "", langName(l), langPool(l, ohne.size))).join("") + '</div>' + (o.fuss || "") + '</div>';
}
function bindVocabLauncher() {
  document.querySelectorAll("[data-vgroup]").forEach(b => b.onclick = () => startTraining({ mode: "vocab", group: b.dataset.vgroup, direction: "forward", count: vlCount(groupPool(b.dataset.vgroup)) }));
  document.querySelectorAll("[data-vlearn]").forEach(b => b.onclick = () => startTraining({ mode: "vocab", lang: b.dataset.vlearn, rest: !!b.dataset.rest, direction: vlDir(), count: vlCount(langPool(b.dataset.vlearn, b.dataset.rest)) }));
  document.querySelectorAll("[data-vldir]").forEach(b => b.onclick = async () => { await setSetting("vl_dir", b.dataset.vldir); document.querySelectorAll("[data-vldir]").forEach(x => x.classList.toggle("on", x.dataset.vldir === b.dataset.vldir)); });
  document.querySelectorAll("[data-vexam]").forEach(b => b.onclick = () => { const k = klById(b.dataset.vexam); if (k) startTraining({ mode: "vocab", exam_vocab: k.id, paket: !examPaket(k).done, direction: vlDir() }); });
}

/* ---------- Heute: die Wörter für die nächste Klausur ---------- */
const vokKlausuren = () => upcomingKL().filter(k => !isVocabTest(k) && daysUntil(k.datum) <= KLAUSUR_HORIZON && examVocab(k).length);
const vokRing = (n, von) => '<div class="vh-ring" style="--p:' + (von ? n / von * 100 : 0) + '" role="img" aria-label="' + n + ' von ' + von + ' Wörtern gelernt"><div><b>' + n + '</b><span>von ' + von + '</span></div></div>';
function vokHero(k) {
  const p = examPaket(k), d = daysUntil(k.datum), cols = linkedCollections(k), min = Math.max(3, Math.ceil(p.alt * 0.4 + p.fresh * 0.8)), gelernt = p.n - p.left;
  const titel = p.done ? "Für heute geschafft ✓" : "Heute: " + [p.fresh ? plural(p.fresh, "neues Wort", "neue Wörter") : "", p.alt ? plural(p.alt, "Wiederholung", "Wiederholungen") : ""].filter(Boolean).join(" + ");
  const tage = Math.ceil(p.left / EXAM_NEW), ab = p.fresh ? 0 : 1, bis = addDays(todayISO(), tage - 1 + ab);
  const plan = p.left ? "Mit " + EXAM_NEW + " neuen Wörtern am Tag hast du am " + new Date(bis + "T12:00:00").toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" }) + " alle einmal gelernt." : "Du hast alle Wörter einmal gelernt. Jetzt nur noch wiederholen.";
  return '<div class="card vh">' + vokRing(gelernt, p.n) + '<div class="vh-m"><div class="eyebrow">' + esc(k.fach) + '-Klausur ' + (d === 0 ? "heute" : d === 1 ? "morgen" : "in " + d + " Tagen") + '</div><h2>' + titel + '</h2><p class="t-sub">' + (p.done ? "" : "Etwa " + min + " Minuten. ") + (p.left && bis >= k.datum ? "Noch " + p.left + " Wörter sind neu." : plan) + '</p></div>' +
    '<button class="btn primary lg vh-go" data-vexam="' + esc(k.id) + '">' + ICO.play + (p.done ? "Freiwillig weiter" : "Jetzt lernen") + '</button>' +
    '<div class="vh-f">' + vlRichtung() + cols.map(c => '<a class="btn sm" href="#/vokabeln/' + esc(c.id) + '">' + (cols.length === 1 ? "Alle " + p.n + " Wörter" : esc(c.name)) + '</a>').join("") + (cols.length === 1 && offene(colCards(cols[0])).length ? '<a class="btn sm" href="#/vokabeln/' + esc(cols[0].id) + '?check=1">' + VI.karten + 'Schnell-Check</a>' : '') + '</div></div>';
}
/** Alles, was nicht zu einer nahen Klausur gehört: Tagespaket, je Sprache ein Knopf */
function vokUebrig(ohne) {
  const karten = planCards(), alle = activeCards().filter(v => !ohne.has(v.collection_id)); if (!alle.length) return "";
  const paket = vocabPaket(karten), berg = paket.gestaut, day = berg ? Object.assign(dayStatus(karten), { open: paket.rest }) : dayStatus(karten), schwer = alle.filter(Engine.isTrouble).length;
  const titel = berg ? (paket.rest ? "Heute: " + plural(paket.rest, "Wort", "Wörter") + " wiederholen" : "Paket für heute geschafft ✓") : day.open ? "Heute: " + [day.due ? plural(day.due, "Wiederholung", "Wiederholungen") : "", day.fresh ? plural(day.fresh, "neues Wort", "neue Wörter") : ""].filter(Boolean).join(" + ") : "Fertig für heute ✓";
  const sub = berg ? (paket.rest ? "Etwa " + Math.max(3, Math.ceil(paket.rest * 0.4)) + " Minuten. " + paket.due + " Wörter haben sich angesammelt. Jeden Tag " + VOK_PAKET + ", dann wird es wieder weniger." : "Morgen kommen die nächsten " + VOK_PAKET + ". Freiwillig üben geht trotzdem.")
    : day.open ? "Etwa " + Math.max(3, Math.round(day.due * 0.4 + day.fresh * 1.2)) + " Minuten. Die Runde endet, wenn jedes Wort sitzt."
    : (day.tomorrow ? "Morgen " + (day.tomorrow === 1 ? "kommt 1 Wort" : "kommen " + day.tomorrow + " Wörter") + " wieder dran." : "Die nächsten Wörter kommen, kurz bevor du sie vergessen würdest.");
  const extra = (schwer ? '<button class="btn" data-vstart="errors">Schwierige üben (' + schwer + ')</button>' : ''), l = vocabLauncher({ titel, sub, ohne, fuss: '<div class="vl-fuss">' + extra + '<button class="btn" data-vstart="vocab">Runde selbst einstellen</button></div>' });
  if (l) return l;
  const namen = [...new Set(alle.map(v => v.collection_id))].map(id => (colById(id) || {}).name).filter(Boolean);
  return '<div class="card vl-card klein" id="vl_card"><div class="vl-head"><div><div class="eyebrow">' + (ohne.size ? "Außerdem" : "Fachbegriffe") + '</div><h2>' + titel + '</h2><div class="t-sub">' + (namen.length < 4 ? esc(namen.join(", ")) + ". " : "") + sub + '</div></div><div class="vl-fuss">' + extra + '<button class="btn' + (ohne.size ? "" : " primary") + '" data-vplan="1">' + ICO.play + (day.open ? "Lernen" : "Zusatzrunde") + '</button></div></div></div>';
}

/* ---------- Vokabeln: Startseite ---------- */
function colTile(c) {
  const cards = colCards(c), off = offene(cards), st = Engine.vocabStats(off, Date.now()), k = vokKlausuren().find(x => linkedCollections(x).some(y => y.id === c.id));
  return '<a class="tile' + (k ? " exam" : "") + '" href="#/vokabeln/' + esc(c.id) + '">' + (st.due ? '<span class="due" title="' + st.due + ' sind heute dran">' + st.due + '</span>' : '') + '<div>' + (k ? '<div class="tk">Für die Klausur</div>' : '') + '<div class="tn">' + esc(c.name) + '</div><div class="tm">' + plural(cards.length, "Wort", "Wörter") + (st.fresh ? " · " + st.fresh + " neu" : "") + '</div></div><div class="tf">' + miniStages(cards) + '</div></a>';
}
V.vokabeln = () => {
  if (!engineReady()) return pageHead("Vokabeln") + setupCard();
  if (ROUTE.sub) return vokCollection(ROUTE.sub);
  const cols = activeCols(), fertig = cols.filter(c => sammlungIstFertig(c.id)), offen = cols.filter(c => !fertig.includes(c)), archived = ES.collections.filter(c => isArchived(c.id));
  const aktiv = activeCards().length, ab = zahlFertig(), langs = [...new Set(cols.map(c => c.source_language))];
  const head = pageHead("Vokabeln", { sub: STATE.vo.length ? plural(aktiv, "Wort", "Wörter") + " zum Lernen" + (ab ? " · " + ab.toLocaleString("de-DE") + " abgehakt" : "") : "Lege deine erste Sammlung an.",
    actions: menue(ICO.plus + "Neu", [["v_new", "Vokabel", "ein einzelnes Wort"], ["col_new", "Sammlung", "z. B. „Leçon 9“, auch für eine ganze Liste"], ["vt_new", "Vokabeltest", "mit Datum, die App plant bis dahin"]]) });
  const suche = '<div class="coll-tools"><label class="search"><span>' + ICO.search + '</span><input id="v_filter" placeholder="Alle Vokabeln durchsuchen" value="' + esc(VOK_FILTER) + '"></label>' + (langs.length > 1 ? '<div class="seg"><button class="' + (!VOK_LANG ? "on" : "") + '" data-vlang="">Alle</button>' + langs.map(l => '<button class="' + (VOK_LANG === l ? "on" : "") + '" data-vlang="' + esc(l) + '">' + esc(groupName(l)) + '</button>').join("") + '</div>' : '') + '</div>';
  if (VOK_FILTER.trim()) {
    const f = Engine.normalize(VOK_FILTER);
    const res = STATE.vo.filter(v => (!VOK_LANG || (colById(v.collection_id) || {}).source_language === VOK_LANG) && (Engine.normalize(v.begriff).includes(f) || Engine.normalize(v.bedeutung).includes(f) || (v.alternatives || []).some(a => Engine.normalize(a).includes(f))));
    return head + suche + sectionHead("Suchergebnisse", '<span class="sub">' + res.length + '</span>') + (res.length ? wortListe(res.slice(0, 100), true) + (res.length > 100 ? '<p class="t-sub" style="padding:12px 4px">Das sind die ersten 100. Tipp mehr Buchstaben ein.</p>' : '') : '<div class="card">' + emptyState("search", "Nichts gefunden", "Keine Vokabel passt zu „" + esc(VOK_FILTER) + "“.") + '</div>');
  }
  const kl = vokKlausuren(), ohne = new Set(kl.flatMap(k => linkedCollections(k).map(c => c.id)));
  const name = (a, b) => ohne.has(b.id) - ohne.has(a.id) || a.name.localeCompare(b.name, "de", { numeric: true });
  const groups = {}; offen.filter(c => !VOK_LANG || c.source_language === VOK_LANG).forEach(c => (groups[c.source_language] = groups[c.source_language] || []).push(c));
  const order = ["fr", "en", "la", "es", "de"].filter(l => groups[l]).concat(Object.keys(groups).filter(l => !["fr", "en", "la", "es", "de"].includes(l)));
  const body = order.map(l => '<div class="section"><div class="lang-h"><h2>' + esc(groupName(l)) + '</h2></div><div class="tiles">' + groups[l].sort(name).map(colTile).join("") + '</div></div>').join("");
  // Anstehende Vokabeltests ganz oben – mit direktem Weg zum Lernen
  const tests = upcomingTests();
  const testsBox = tests.length ? '<div class="section" style="margin-top:0">' + sectionHead("Vokabeltests") + '<div class="list">' + tests.map(k => { const d = daysUntil(k.datum); const n = testCards(k).length; const st = n ? testStatusOf(k) : null; const q = n ? testQueueOf(k).length : 0;
    return '<a class="li" href="#/lernplan/' + esc(k.id) + '"><span class="ico accent">' + ICO.vokabeln + '</span><div class="li-main"><div class="li-title">' + esc(vtName(k)) + '</div><div class="li-sub">' + esc(k.fach) + ' · ' + (d === 0 ? "heute" : d === 1 ? "morgen" : "in " + d + " Tagen") + ' · ' + (!n ? '<span style="color:var(--orange)">noch keine Vokabeln eingetragen</span>' : (q ? q + " heute dran" : "heute erledigt") + (st.expected != null ? " · erwartet " + st.expected + " %" : "")) + '</div></div><span class="li-trail"><span class="btn ' + (n && !q ? "" : "primary ") + 'sm">' + (!n ? "Vokabeln eintragen" : q ? "Lernen" : "Ansehen") + '</span></span></a>'; }).join("") + '</div></div>' : '';
  const zeile = (c, knopf) => '<div class="li tap"><a class="li-main" href="#/vokabeln/' + esc(c.id) + '"><div class="li-title">' + esc(c.name) + '</div><div class="li-sub">' + plural(colCards(c).length, "Wort", "Wörter") + '</div></a><span class="li-trail">' + knopf + '</span></div>';
  const sicht = c => !VOK_LANG || c.source_language === VOK_LANG, f2 = fertig.filter(sicht).sort(name), a2 = archived.filter(sicht);
  const abgehakt = f2.length ? '<details class="section archive" id="vok_fertig"><summary>' + ICO.check + 'Abgehakt · ' + plural(f2.length, "Sammlung", "Sammlungen") + '<span class="t-sub"> – kannst du schon, kommen nicht mehr dran</span></summary><div class="list" style="margin-top:var(--s3)">' + f2.map(c => zeile(c, '<button class="btn sm" data-fertigauf="' + esc(c.id) + '">Wieder öffnen</button>')).join("") + '</div></details>' : '';
  const archive = a2.length ? '<details class="section archive" id="vok_archiv"><summary>' + ICO.inbox + 'Archiv · ' + plural(a2.length, "Sammlung", "Sammlungen") + '<span class="t-sub"> – weggelegt, nicht im Tagesplan</span></summary><div class="list" style="margin-top:var(--s3)">' + a2.map(c => zeile(c, '<button class="btn sm" data-unarch="' + esc(c.id) + '">Wiederherstellen</button>')).join("") + '</div></details>' : '';
  const leer = '<div class="section"><div class="card">' + emptyState("vokabeln", "Noch keine Sammlung", "Eine Sammlung ist wie ein Ordner, z. B. „Unité 4“.", '<button class="btn primary sm" id="col_new2">Sammlung anlegen</button>') + '</div></div>';
  return netNotice() + head + kl.map(vokHero).join("") + testsBox + vokUebrig(ohne) + (cols.length || archived.length ? suche : "") + (cols.length ? body : leer) + abgehakt + archive + HOWTO;
};

/* ---------- Eine Sammlung ---------- */
function sichten(cards) {
  const off = offene(cards); return { alle: cards, offen: off, schwer: off.filter(Engine.isTrouble), fertig: cards.filter(istFertig) };
}
/** Gewählte Ansicht; ohne Wahl: offene Wörter, sobald etwas abgehakt ist */
function sichtVon(c, s) { const w = VOK_SICHT[c.id]; return w && (w === "alle" || s[w].length) ? w : s.fertig.length && s.offen.length ? "offen" : "alle"; }
function vokCollection(id) {
  const c = colById(id);
  if (!c) { const n = ES.collections.find(x => x.name === id); if (n) { location.replace("#/vokabeln/" + n.id); return ""; } return pageHead("Sammlung", { back: ["#/vokabeln", "Vokabeln"] }) + '<div class="card">' + emptyState("vokabeln", "Sammlung nicht gefunden", "Vielleicht wurde sie gelöscht.") + '</div>'; }
  if (ROUTE.query.check) return vokCheck(c);
  const cards = colCards(c), s = sichten(cards), sicht = sichtVon(c, s), dir = dirPref(c.id), vt = testForCollection(c.id), st = Engine.vocabStats(s.offen, Date.now()), f = Engine.normalize(VOK_FILTER), fach = isTermCollection(c);
  const list = s[sicht].filter(v => !f || Engine.normalize(v.begriff).includes(f) || Engine.normalize(v.bedeutung).includes(f)).sort((a, b) => String(a.created_at || a.id).localeCompare(String(b.created_at || b.id)));
  const alleFertig = cards.length > 0 && !s.offen.length, leicht = s.offen.some(v => Engine.isNew(v) && Engine.isTrivial(v));
  const head = pageHead(esc(c.name), { back: ["#/vokabeln", "Vokabeln"], eyebrow: esc(fach ? "Fachbegriffe" + (c.subject_id ? " · " + ((ES.subjects.find(x => x.id === c.subject_id) || {}).name || "") : "") : langName(c.source_language) + " → " + langName(c.target_language)),
    sub: alleFertig ? "Alle " + plural(cards.length, "Wort", "Wörter") + " abgehakt. Sie kommen nicht mehr dran." : plural(cards.length, "Wort", "Wörter") + (st.due ? " · " + st.due + " heute dran" : "") + (st.fresh ? " · " + st.fresh + " neu" : "") + (c.description ? " · " + esc(c.description) : ""),
    actions: (cards.length ? '<button class="btn primary" id="col_go">' + ICO.play + (alleFertig ? "Trotzdem üben" : "Lernen") + '</button>' : '') + (s.offen.length ? '<a class="btn" href="#/vokabeln/' + esc(c.id) + '?check=1">' + VI.karten + 'Schnell-Check</a>' : '') + '<button class="btn" id="v_new">' + ICO.plus + 'Wort</button>' +
      menue(ICO.mehr + "Mehr", [cards.length ? ["col_fertig", alleFertig ? "Alle wieder öffnen" : "Alle abhaken", alleFertig ? "kommen wieder dran" : "kann ich schon, nicht mehr abfragen"] : null, leicht ? ["col_easy", "Leichte abhaken", "z. B. bonjour, cool"] : null, ["v_import", "Liste einfügen", "viele Wörter auf einmal"], cards.length ? ['data-vstart="vocab"', "Runde einstellen", "Anzahl, Richtung, nur Fehler"] : null, fach ? null : ["vt_new", vt ? "Zum Vokabeltest" : "Vokabeltest eintragen"], ["col_edit", "Name und Sprache ändern"], ["col_arch", isArchived(c.id) ? "Aus dem Archiv holen" : "Ins Archiv legen"]]) });
  const vtNote = vt ? '<div class="notice"><span class="dot" style="background:var(--accent)"></span><span><b>Vokabeltest ' + esc(whenText(daysUntil(vt.datum))) + ':</b> ' + esc(vtName(vt)) + ' · ' + testStatusOf(vt).secure + ' von ' + testStatusOf(vt).total + ' sitzen</span><a class="btn primary sm" href="#/lernplan/' + esc(vt.id) + '">Zum Test</a></div>' : '';
  const chip = (k, t) => k === "alle" || s[k].length ? '<button class="' + (sicht === k ? "on" : "") + '" data-vsicht="' + k + '">' + t + ' <b>' + s[k].length + '</b></button>' : '';
  const knopf = (d, t, x) => '<button class="' + (dir === d ? "on" : "") + '" data-vdir="' + d + '"' + (x || "") + '>' + t + '</button>';
  const tools = cards.length ? '<div class="card vk-stand">' + stageBar(cards) + '</div><div class="coll-tools vk-tools"><div class="dirsw"><span class="t-sub">Abfrage</span><div class="seg">' + knopf("forward", esc(dirLabel(c, "forward"))) + knopf("reverse", esc(dirLabel(c, "reverse"))) + knopf("both", "Beide ⇄", ' title="Beide Richtungen gemischt – jedes Wort muss in beide Richtungen sitzen"') + '</div></div></div>' +
    '<div class="coll-tools vk-tools"><label class="search"><span>' + ICO.search + '</span><input id="v_filter" placeholder="Wort suchen" value="' + esc(VOK_FILTER) + '"></label><button class="btn' + (VOK_ZU ? " an" : "") + '" id="v_zu" aria-pressed="' + VOK_ZU + '">' + (VOK_ZU ? VI.auf + "Aufdecken" : VI.zu + "Verdecken") + '</button><div class="seg vk-sicht">' + chip("offen", "Offen") + chip("schwer", "Schwierig") + chip("fertig", "Abgehakt") + chip("alle", "Alle") + '</div></div>' +
    '<p class="t-sub vk-hint">' + (VOK_ZU ? "Überleg erst, dann tipp auf das Wort zum Aufdecken." : "Kreis antippen: abhaken. Wort antippen: ändern.") + '</p>' : '';
  const rows = list.length ? wortListe(list) : '<div class="card">' + (cards.length ? emptyState("search", "Nichts gefunden", f ? "Kein Wort passt zu „" + esc(VOK_FILTER) + "“." : "") : emptyState("vokabeln", "Leere Sammlung", "Füge das erste Wort hinzu oder gleich eine ganze Liste.", '<button class="btn primary sm" id="v_new2">Wort hinzufügen</button>')) + '</div>';
  return netNotice() + head + vtNote + tools + rows;
}

/* ---------- Schnell-Check: Karte umdrehen, ehrlich entscheiden ---------- */
let VC = null;   // { col, ids, i, ja, nein, auf }. Wird für heute gemerkt: Wer rausgeht, macht später an derselben Stelle weiter
function checkStart(c, neu) {
  const da = !neu && (VC && VC.col === c.id ? VC : lsGet("lc_check", null)), off = offene(colCards(c)).map(v => String(v.id));
  if (da && da.col === c.id && da.tag === todayISO() && da.i > 0 && da.i < da.ids.length) {
    const weg = da.ids.slice(0, da.i); VC = Object.assign({}, da, { auf: false, ids: weg.concat(da.ids.slice(da.i).filter(id => off.includes(id))) });   // inzwischen Abgehaktes überspringen
    VC.ids = VC.ids.concat(off.filter(id => !VC.ids.includes(id))); VC.nein = VC.nein.filter(id => off.includes(id));
  } else VC = { col: c.id, tag: todayISO(), ids: Engine.shuffle(off), i: 0, ja: [], nein: [], auf: false };
}
function vokCheck(c) {
  if (!VC || VC.col !== c.id || ROUTE.neu) checkStart(c);
  while (VC.i < VC.ids.length && !cardById(VC.ids[VC.i])) VC.ids.splice(VC.i, 1);   // inzwischen gelöscht
  const zurueck = '<a class="backlink" href="#/vokabeln/' + esc(c.id) + '">' + ICO.back + esc(c.name) + '</a>', v = cardById(VC.ids[VC.i]);
  if (!v) return zurueck + '<div class="card vc-end"><div class="done-mark">' + ICO.check + '</div><h1 class="t-large">' + (VC.ids.length ? "Fertig sortiert" : "Hier ist nichts mehr offen") + '</h1>' + (VC.ids.length ? '<div class="vc-zahl"><div class="ja"><b>' + VC.ja.length + '</b><span>kannst du, abgehakt</span></div><div class="nein"><b>' + VC.nein.length + '</b><span>übst du noch</span></div></div>' : '') +
    '<div class="vc-kn">' + (VC.nein.length ? '<button class="btn primary lg" id="vc_lernen">' + ICO.play + (VC.nein.length > Engine.ROUND.maxNew ? "Jetzt die ersten lernen" : "Diese jetzt lernen") + '</button>' : '') + (VC.i ? '<button class="btn" id="vc_back">' + VI.zurueck + 'Letztes Wort zurück</button>' : '') + '<a class="btn" href="#/vokabeln/' + esc(c.id) + '">Zur Liste</a></div></div>';
  const dir = dirPref(c.id) === "forward" ? "forward" : "reverse", s = Engine.vocabSides(v, dir), lang = t => t.length > 22 ? " long" : "";
  return zurueck + '<div class="vc"><div class="vc-h"><span>' + (VC.i + 1) + ' von ' + VC.ids.length + '</span>' + progBar(VC.i / VC.ids.length * 100) + '<span class="vc-n"><b class="ja">' + VC.ja.length + ' ✓</b><b class="nein">' + VC.nein.length + ' ↻</b></span></div>' +
    '<div class="vc-card' + (VC.auf ? " auf" : "") + '" id="vc_card" role="button" tabindex="0" aria-label="Karte umdrehen"><div class="kind">' + (VC.auf ? "Hast du es gewusst?" : "Weißt du es? Dann dreh um.") + '</div><div class="term' + lang(s.prompt) + '">' + esc(s.prompt) + '</div>' + (VC.auf ? '<div class="vc-a' + lang(s.answer) + '">' + esc(s.answer) + '</div>' + (v.example_sentence ? '<div class="t-sub">' + esc(v.example_sentence) + '</div>' : '') : '<div class="tap">Karte antippen</div>') + '</div>' +
    '<div class="vc-w">' + (VC.i ? '<button type="button" class="iconbtn edit" id="vc_back" aria-label="Letztes Wort zurück" title="Letztes Wort zurück">' + VI.zurueck + '</button>' : '') + (VC.auf || dir === "forward" ? tonKnopf(v) : '') + (VC.auf ? '<button type="button" class="iconbtn edit" id="vc_edit" aria-label="Wort ändern" title="Wort ändern">' + ICO.edit + '</button>' : '') + '</div>' +
    '<div class="vc-kn">' + (VC.auf ? '<button class="btn lg nein" id="vc_nein">Noch nicht</button><button class="btn lg ja" id="vc_ja">' + ICO.check + 'Kann ich</button>' : '<button class="btn primary lg" id="vc_um">Umdrehen</button>') + '</div><p class="t-sub vc-t">„Kann ich“ hakt das Wort ab. Es kommt dann nicht mehr dran. Zurückholen geht immer.' + (VC.i ? ' <button type="button" class="shl" id="vc_neu">Von vorn</button>' : '') + '</p></div>';
}
function bindVokCheck() {
  const q = id => document.getElementById(id), an = (id, f) => { const b = q(id); if (b) b.onclick = f; }, neu = () => route();
  lsSet("lc_check", VC); an("vc_neu", () => { checkStart(colById(VC.col), true); neu(); });
  const v = cardById(VC.ids[VC.i]), um = () => { VC.auf = !VC.auf; neu(); };
  const weiter = ja => { if (!v || !VC.auf) return; (ja ? VC.ja : VC.nein).push(String(v.id)); if (ja) fertigSetzen([v], true, 1200); VC.i++; VC.auf = false; neu(); };
  an("vc_um", um); an("vc_ja", () => weiter(true)); an("vc_nein", () => weiter(false)); an("vc_edit", () => vocabModal(v));
  an("vc_back", () => { VC.i--; const id = VC.ids[VC.i], w = cardById(id); if (VC.ja.includes(id) && w) fertigSetzen([w], false, 1200); VC.ja = VC.ja.filter(x => x !== id); VC.nein = VC.nein.filter(x => x !== id); VC.auf = false; neu(); });
  an("vc_lernen", () => startTraining({ mode: "vocab", ids: VC.nein.slice(), ref_col: VC.col, direction: dirPref(VC.col) }));
  bindWortliste();
  const k = q("vc_card"); if (k) {
    let x = null, y = 0, gewischt = false; k.onclick = () => { if (!gewischt) um(); gewischt = false; };
    k.ontouchstart = e => { x = e.touches[0].clientX; y = e.touches[0].clientY; gewischt = false; };
    k.ontouchend = e => { const t = e.changedTouches[0], dx = t.clientX - x; if (VC.auf && Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(t.clientY - y)) { gewischt = true; weiter(dx > 0); } };
  }
  document.onkeydown = e => { if (!tasteFrei(e) || e.metaKey || e.ctrlKey || e.altKey || !v) return; const t = e.key; if ((t === " " || t === "Enter") && !(e.target.closest && e.target.closest("a,button"))) { e.preventDefault(); um(); } else if (VC.auf && t === "ArrowRight") weiter(true); else if (VC.auf && t === "ArrowLeft") weiter(false); };
}

/* ---------- Anlegen und Bearbeiten ---------- */
const LANG_OPTS = [["fr", "Französisch"], ["en", "Englisch"], ["la", "Latein"], ["es", "Spanisch"], ["de", "Deutsch"]];
function collectionModal(c) {
  const isNew = !c; c = c || { name: "", description: "", source_language: VOK_LANG || "fr", target_language: "de" };
  openModal(isNew ? "Neue Sammlung" : "Sammlung bearbeiten", '<div class="form"><label class="fld">Name<input id="c_name" value="' + esc(c.name) + '" placeholder="z. B. Unité 4" maxlength="80"></label><div class="form c2"><label class="fld">Sprache der Begriffe<select id="c_src">' + LANG_OPTS.map(l => '<option value="' + l[0] + '"' + (c.source_language === l[0] ? " selected" : "") + '>' + l[1] + '</option>').join("") + '</select></label><label class="fld">Übersetzung in<select id="c_tgt">' + LANG_OPTS.map(l => '<option value="' + l[0] + '"' + (c.target_language === l[0] ? " selected" : "") + '>' + l[1] + '</option>').join("") + '</select></label></div><label class="fld">Beschreibung (optional)<input id="c_desc" value="' + esc(c.description || "") + '"></label></div>',
    (isNew ? '' : '<button class="btn danger left" id="c_del">Löschen</button>') + '<button class="btn" id="c_cancel">Abbrechen</button><button class="btn primary" id="c_save">Speichern</button>', () => {
      const q = id => document.getElementById(id);
      q("c_cancel").onclick = closeModal;
      q("c_save").onclick = async () => {
        const name = val("c_name"); if (!name) { q("c_name").focus(); return; }
        if (ES.collections.some(x => x.name.toLowerCase() === name.toLowerCase() && x.id !== c.id)) { toast("Es gibt schon eine Sammlung mit diesem Namen.", true); return; }
        const row = { name, source_language: val("c_src"), target_language: val("c_tgt"), description: val("c_desc") || null, subject_id: val("c_src") === "de" ? subjectId(subjectInName(name)) : subjectId(langName(val("c_src"))) };
        try {
          if (isNew) { const r = await dbInsert("vocab_collections", row); closeModal(); location.hash = "#/vokabeln/" + r.row.id; toast("Sammlung angelegt"); }
          else {
            const old = Object.assign({}, c), oldName = old.name;
            await dbPatch("vocab_collections", c.id, row);
            if (row.name !== oldName) for (const k of STATE.kl.filter(k => (k.vokabel_lektionen || []).some(x => String(x).toLowerCase() === oldName.toLowerCase()))) await saveKL(k, { vokabel_lektionen: k.vokabel_lektionen.map(x => String(x).toLowerCase() === oldName.toLowerCase() ? row.name : x) });
            if (row.source_language !== old.source_language || row.target_language !== old.target_language || row.name !== old.name) { const ids = colCards(c).map(v => encodeURIComponent(v.id)); colCards(c).forEach(v => Object.assign(v, { source_language: row.source_language, target_language: row.target_language, sprache: name })); for (let i = 0; i < ids.length; i += 150) await Api.write("PATCH", "vokabeln", "id=in.(" + ids.slice(i, i + 150).join(",") + ")", { source_language: row.source_language, target_language: row.target_language, sprache: name }); }
            closeModal(); route(); toast("Gespeichert");
          }
        } catch (e) { toast("Speichern fehlgeschlagen: " + e.message, true); }
      };
      const d = q("c_del"); if (d) d.onclick = async () => { const n = colCards(c).length; if (!confirm("Sammlung „" + c.name + "“ " + (n ? "mit " + plural(n, "Karte", "Karten") + " " : "") + "löschen? Das lässt sich nicht rückgängig machen.")) return; try { await dbDelete("vocab_collections", c.id); STATE.vo = STATE.vo.filter(v => v.collection_id !== c.id); bump(); closeModal(); location.hash = "#/vokabeln"; toast("Sammlung gelöscht"); } catch (e) { toast("Löschen fehlgeschlagen: " + e.message, true); } };
    });
}
/** Ein Wort anlegen oder ändern. liste: Wörter der Ansicht, dann geht es mit ‹ › zum nächsten, Geändertes wird dabei gespeichert */
function vocabModal(v, presetCol, liste) {
  const isNew = !v; v = v || { begriff: "", bedeutung: "", alternatives: [], example_sentence: "", notes: "", collection_id: presetCol || (activeCols()[0] || ES.collections[0] || {}).id };
  if (!ES.collections.length) { toast("Lege zuerst eine Sammlung an.", true); collectionModal(); return; }
  const c0 = colById(v.collection_id), fach = c0 && isTermCollection(c0), l1 = fach ? "Begriff" : c0 ? langName(c0.source_language) : "Begriff", l2 = fach ? "Erklärung" : c0 ? langName(c0.target_language) : "Übersetzung";
  const pos = liste ? liste.indexOf(String(v.id)) : -1, blaettern = pos >= 0 && liste.length > 1, f = !isNew && istFertig(v);
  const nav = blaettern ? '<div class="ve-nav"><button type="button" class="btn sm" id="e_prev" aria-label="Voriges Wort"' + (pos ? "" : " disabled") + '>' + ICO.back + '</button><span class="t-sub">' + (pos + 1) + ' von ' + liste.length + '</span><button type="button" class="btn sm" id="e_next" aria-label="Nächstes Wort"' + (pos < liste.length - 1 ? "" : " disabled") + '>' + ICO.chev + '</button></div>' : '';
  const stand = isNew ? "" : '<div class="ve-stand"><button type="button" class="ve-f' + (f ? " an" : "") + '" id="e_known" role="checkbox" aria-checked="' + f + '"><span class="check' + (f ? " done" : "") + '">' + (f ? CHECK_SVG : "") + '</span>' + (f ? "Abgehakt" : "Kann ich schon") + '</button>' + tonKnopf(v) + '<span class="t-sub">' + (f ? "kommt nicht mehr dran" : Engine.isNew(v) ? "noch nicht gelernt" : v.correct_count + " richtig · " + v.incorrect_count + " falsch · wieder am " + new Date(v.next_review_at).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })) + '</span></div>';
  const mehr = !!((v.alternatives || []).length || v.example_sentence || v.notes);
  openModal(isNew ? "Neues Wort" : "Wort ändern", nav + stand + '<div class="form"><label class="fld">' + esc(l1) + '<input id="e_term" value="' + esc(v.begriff) + '" autocomplete="off" autocapitalize="off"></label>' + (c0 ? akzentLeiste(c0.source_language, "e_term") : "") + '<label class="fld">' + esc(l2) + '<input id="e_tr" value="' + esc(v.bedeutung) + '" autocomplete="off" autocapitalize="off"></label>' +
    '<label class="fld">Auch richtig <span class="t-cap">(durch Komma getrennt)</span><input id="e_alt" value="' + esc((v.alternatives || []).join(", ")) + '" placeholder="z. B. schaffen, hinkriegen"></label><details class="ve-mehr"' + (mehr && (v.example_sentence || v.notes) ? " open" : "") + '><summary>Beispielsatz, Merkhilfe, Sammlung</summary><div class="form"><label class="fld">Beispielsatz<input id="e_ex" value="' + esc(v.example_sentence || "") + '"></label><label class="fld">Merkhilfe<input id="e_note" value="' + esc(v.notes || "") + '" placeholder="deine Eselsbrücke"></label><label class="fld">Sammlung<select id="e_col">' + ES.collections.map(c => '<option value="' + esc(c.id) + '"' + (c.id === v.collection_id ? " selected" : "") + '>' + esc(c.name) + ' (' + esc(groupName(c.source_language)) + ')</option>').join("") + '</select></label></div></details></div>',
    isNew ? '<button class="btn" id="e_cancel">Fertig</button><button class="btn primary" id="e_save">Hinzufügen</button>' : '<button class="btn danger left" id="e_del">Löschen</button><button class="btn" id="e_cancel">Abbrechen</button><button class="btn primary" id="e_save">Speichern</button>', () => {
      const q = id => document.getElementById(id), vorher = isNew ? null : fertigKopie(), war = f;
      const zu = still => { closeModal(); neuRuhig(); if (!isNew && still !== true && istFertig(v) !== war) toastZurueck("„" + v.begriff + "“ " + (war ? "wieder offen" : "abgehakt"), () => { fertigSpeichern(vorher); neuRuhig(); }); };
      const zeile = () => { const col = colById(val("e_col")); return { begriff: val("e_term"), bedeutung: val("e_tr"), alternatives: val("e_alt").split(/\s*,\s*/).filter(Boolean), example_sentence: val("e_ex") || null, notes: val("e_note") || null, collection_id: col.id, sprache: col.name, source_language: col.source_language, target_language: col.target_language, subject_id: col.subject_id || null }; };
      const geaendert = () => { const r = zeile(); return r.begriff !== v.begriff || r.bedeutung !== v.bedeutung || r.alternatives.join() !== (v.alternatives || []).join() || (r.example_sentence || "") !== (v.example_sentence || "") || (r.notes || "") !== (v.notes || "") || r.collection_id !== v.collection_id; };
      const voll = () => { const ok = val("e_term") && val("e_tr"); if (!ok) q(val("e_term") ? "e_tr" : "e_term").focus(); return !!ok; };
      const sichern = async () => { const war = istFertig(v), r = zeile(), um = r.collection_id !== v.collection_id; await dbPatch("vokabeln", v.id, r); if (um && istFertig(v) !== war) await fertigSetzen([v], war); };
      const fehler = e => { const b = q("e_save"); if (b) b.classList.remove("loading"); toast(e.network ? "Keine Verbindung – das Wort wurde nicht gespeichert. Deine Eingabe bleibt im Formular." : "Speichern fehlgeschlagen: " + e.message, true); };
      q("mclose").onclick = q("e_cancel").onclick = () => zu(); q("mbg").onclick = e => { if (e.target.id === "mbg") zu(); };
      const save = async () => {
        if (!voll()) return; const btn = q("e_save"); btn.classList.add("loading");
        try {
          if (!isNew) { await sichern(); zu(true); toast("Gespeichert"); return; }
          const row = zeile(), dup = STATE.vo.find(x => x.collection_id === row.collection_id && Engine.normalize(x.begriff) === Engine.normalize(row.begriff));
          if (dup && !confirm("„" + row.begriff + "“ gibt es in dieser Sammlung schon. Trotzdem anlegen?")) { btn.classList.remove("loading"); return; }
          const r = await Api.insert("vokabeln", Object.assign({ level: 0, next: todayISO() }, row));
          STATE.vo.push(normVO(r || row)); bump();
          toast("„" + row.begriff + "“ gespeichert"); ["e_term", "e_tr", "e_alt", "e_ex", "e_note"].forEach(id => q(id).value = ""); q("e_term").focus(); btn.classList.remove("loading");
        } catch (e) { fehler(e); }
      };
      const gehe = async n => { try { if (geaendert()) { if (!voll()) return; await sichern(); toast("Gespeichert"); } const w = cardById(liste[pos + n]); if (w) vocabModal(w, null, liste); } catch (e) { fehler(e); } };
      if (blaettern) { q("e_prev").onclick = () => gehe(-1); q("e_next").onclick = () => gehe(1); }
      q("e_save").onclick = save; ["e_term", "e_tr", "e_alt"].forEach(id => q(id).onkeydown = e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); save(); } });
      bindAkzente(document.querySelector("#mbg .modal"));
      const say = document.querySelector("#mbg [data-say]"); if (say) say.onclick = () => sprich(Object.assign({}, v, { begriff: val("e_term") }));
      const kn = q("e_known"); if (kn) kn.onclick = () => { fertigSetzen([v], !istFertig(v)); const an = istFertig(v); kn.classList.toggle("an", an); kn.setAttribute("aria-checked", an); kn.innerHTML = '<span class="check' + (an ? " done" : "") + '">' + (an ? CHECK_SVG : "") + '</span>' + (an ? "Abgehakt" : "Kann ich schon"); kn.parentNode.querySelector(".t-sub").textContent = an ? "kommt nicht mehr dran" : "kommt wieder dran"; };
      const d = q("e_del"); if (d) d.onclick = async () => { if (!confirm("„" + v.begriff + "“ endgültig löschen? Wenn du es nur nicht mehr üben willst, hak es lieber ab.")) return; try { await dbDelete("vokabeln", v.id); zu(true); toast("Gelöscht"); } catch (e) { toast("Löschen fehlgeschlagen: " + e.message, true); } };
      if (isNew) fokus(q("e_term"));
    });
}
/* ---------- Akzente zum Antippen (Mac und iPad haben sie nicht auf der Tastatur) ---------- */
const AKZENTE = { fr: "é è ê à ç ù â î ô œ", es: "á é í ó ú ñ ¿ ¡" };
const akzentLeiste = (lang, ziel) => AKZENTE[lang] ? '<div class="akz" data-ziel="' + ziel + '">' + AKZENTE[lang].split(" ").map(x => '<button type="button" tabindex="-1" data-akz="' + x + '">' + x + '</button>').join("") + '</div>' : '';
function bindAkzente(root) {
  (root || document).querySelectorAll("[data-akz]").forEach(b => { b.onpointerdown = b.onmousedown = e => e.preventDefault(); b.onclick = () => {
    const i = document.getElementById(b.parentNode.dataset.ziel); if (!i || i.readOnly) return;
    const s = i.selectionStart == null ? i.value.length : i.selectionStart, e = i.selectionEnd == null ? s : i.selectionEnd; i.focus({ preventScroll: true }); i.setRangeText(b.dataset.akz, s, e, "end"); i.dispatchEvent(new Event("input", { bubbles: true }));
  }; });
}
/** Start-Dialog für Vokabel-Sessions: Sammlung, Modus, Richtung, Anzahl */
function vocabStartModal(mode, colId) {
  const cols = activeCols().concat(colId && isArchived(colId) ? [colById(colId)] : []); let sel = colId || "", dir = dirPref(sel), m = mode || "vocab", count = 20;
  const plan = () => !sel && m === "vocab" && vocabPaket(planCards()).gestaut;   // viel angestaut: dieselben Karten, die das Tagespaket zählt
  const render = () => {
    const c = sel ? colById(sel) : null; const alle = c ? colCards(c) : plan() ? planCards() : activeCards(), pool = offene(alle).length ? offene(alle) : alle;
    const ds = dayStatus(pool);
    const avail = m === "errors" ? pool.filter(Engine.isTrouble).length : m === "vocab" ? Math.min(ds.due, Engine.ROUND.maxCards) + Math.min(Engine.ROUND.maxNew, ds.fresh) : pool.length;
    return '<div class="form"><label class="fld">Sammlung<select id="vs_col"><option value="">Alle Sammlungen</option>' + cols.map(x => '<option value="' + esc(x.id) + '"' + (x.id === sel ? " selected" : "") + '>' + esc(x.name) + '</option>').join("") + '</select></label>' +
      '<label class="fld">Modus</label><div class="seg full" style="margin-top:-6px"><button data-vsm="vocab" class="' + (m === "vocab" ? "on" : "") + '">Abfrage</button><button data-vsm="mixed" class="' + (m === "mixed" ? "on" : "") + '">Gemischt</button><button data-vsm="errors" class="' + (m === "errors" ? "on" : "") + '">Fehler</button></div>' +
      '<label class="fld">Richtung</label><div class="seg full" style="margin-top:-6px"><button data-vsd="forward" class="' + (dir === "forward" ? "on" : "") + '">' + esc(dirLabel(c, "forward")) + '</button><button data-vsd="reverse" class="' + (dir === "reverse" ? "on" : "") + '">' + esc(dirLabel(c, "reverse")) + '</button><button data-vsd="both" class="' + (dir === "both" ? "on" : "") + '">Beide ⇄</button></div>' + (dir === "both" ? '<p class="hint" style="margin-top:6px">Gemischt in beide Richtungen. Ein Wort ist erst geschafft, wenn es in beide Richtungen richtig war.</p>' : '') + '' +
      (m === "mixed" ? '' : '<label class="fld">Höchstens<div class="seg full">' + [10, 20, 40].map(n => '<button data-vsn="' + n + '" class="' + (count === n ? "on" : "") + '">' + n + ' Karten</button>').join("") + '</div></label>') +
      '<p class="hint">' + (m === "vocab" ? (avail ? "Lernrunde mit " + plural(Math.min(avail, count), "Wort", "Wörtern") + ": fällige zuerst, dann neue. Neue brauchen 3 richtige Antworten, Wiederholungen eine – dann ist die Runde fertig." : "Für heute ist alles erledigt. Die Zusatzrunde nimmt die 10 Wörter, die du am ehesten vergisst.") : m === "errors" ? (avail ? plural(avail, "Karte", "Karten") + " mit Fehlern." : "Keine Fehlerkarten in dieser Auswahl.") : "Abwechselnd Freitext, Multiple Choice und Zuordnung.") + '</p></div>';
  };
  openModal("Vokabeln lernen", '<div id="vs_body">' + render() + '</div>', '<button class="btn" id="vs_cancel">Abbrechen</button><button class="btn primary" id="vs_go">' + ICO.play + 'Starten</button>', () => {
    const bind = () => {
      const q = id => document.getElementById(id);
      q("vs_col").onchange = e => { sel = e.target.value; dir = dirPref(sel); upd(); };
      document.querySelectorAll("[data-vsm]").forEach(b => b.onclick = () => { m = b.dataset.vsm; upd(); });
      document.querySelectorAll("[data-vsd]").forEach(b => b.onclick = () => { dir = b.dataset.vsd; upd(); });
      document.querySelectorAll("[data-vsn]").forEach(b => b.onclick = () => { count = +b.dataset.vsn; upd(); });
    };
    const upd = () => { document.getElementById("vs_body").innerHTML = render(); bind(); };
    bind();
    document.getElementById("vs_cancel").onclick = closeModal;
    document.getElementById("vs_go").onclick = () => { setDirPref(sel, dir); startTraining({ mode: m, plan: plan(), collection_id: sel || null, direction: dir, count }); };
  });
}
function bindVokabeln() {
  const q = id => document.getElementById(id), an = (id, f) => { const b = q(id); if (b) b.onclick = f; };
  const colId = ROUTE.sub || null, col = colId && colById(colId);
  if (colId && !col) return;
  if (col && ROUTE.query.check) return bindVokCheck();
  bindVocabLauncher(); bindWortliste();
  ["v_new", "v_new2"].forEach(id => an(id, () => vocabModal(null, colId)));
  ["col_new", "col_new2"].forEach(id => an(id, () => collectionModal()));
  an("col_edit", () => collectionModal(col));
  an("vt_new", () => { const k = colId && testForCollection(colId); if (k) location.hash = "#/lernplan/" + k.id; else testModal(null, colId); });
  an("v_import", () => importModal(colId));
  an("col_go", () => startTraining({ mode: "vocab", collection_id: colId, direction: dirPref(colId) }));
  an("col_fertig", () => { const on = !sammlungIstFertig(colId), vorher = fertigKopie(); sammlungFertigSetzen(colId, on); delete VOK_SICHT[colId]; route(); toastZurueck("„" + col.name + "“ " + (on ? "abgehakt" : "wieder offen"), () => { fertigSpeichern(vorher); route(); }); });
  an("col_easy", () => { const easy = offene(cardsOf(colId)).filter(v => Engine.isNew(v) && Engine.isTrivial(v)); if (confirm(plural(easy.length, "sehr leichtes Wort", "sehr leichte Wörter") + " abhaken?\n\n" + easy.slice(0, 12).map(v => v.begriff).join(", ") + (easy.length > 12 ? " …" : ""))) abhaken(easy, true, route); });
  an("col_arch", async () => { const on = !isArchived(colId); await setArchived(colId, on); toast(on ? "Im Archiv – nicht mehr im Tagesplan" : "Wiederhergestellt"); location.hash = on ? "#/vokabeln" : "#/vokabeln/" + colId; route(); });
  an("v_zu", () => { VOK_ZU = !VOK_ZU; route(); });
  document.querySelectorAll("[data-vsicht]").forEach(b => b.onclick = () => { VOK_SICHT[colId] = b.dataset.vsicht; route(); });
  document.querySelectorAll("[data-vplan]").forEach(b => b.onclick = () => startTraining({ mode: "vocab", plan: true, direction: "forward", count: vlCount(planCards()) }));
  document.querySelectorAll("[data-vstart]").forEach(b => b.onclick = () => vocabStartModal(b.dataset.vstart, colId));
  document.querySelectorAll("[data-vdir]").forEach(b => b.onclick = () => { setDirPref(colId, b.dataset.vdir); route(); });
  document.querySelectorAll("[data-unarch]").forEach(b => b.onclick = async () => { await setArchived(b.dataset.unarch, false); route(); toast("Wiederhergestellt"); });
  document.querySelectorAll("[data-fertigauf]").forEach(b => b.onclick = () => { const vorher = fertigKopie(), c = colById(b.dataset.fertigauf); sammlungFertigSetzen(c.id, false); neuRuhig(); toastZurueck("„" + c.name + "“ wieder offen", () => { fertigSpeichern(vorher); neuRuhig(); }); });
  document.querySelectorAll("[data-vlang]").forEach(b => b.onclick = () => { VOK_LANG = b.dataset.vlang; route(); });
  const vf = q("v_filter"); if (vf) vf.oninput = debounce(() => { VOK_FILTER = vf.value; const pos = vf.selectionStart; route(); const nf = q("v_filter"); if (nf) { nf.focus(); nf.setSelectionRange(pos, pos); } }, 200);
}

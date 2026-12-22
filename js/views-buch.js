/* =====================================================================
   LERN-COCKPIT · LERNBUCH (Anzeige)
   #/buch/<kursId>              Das Buch zur Klausur, an der zuletzt gelesenen Stelle
   #/buch/<kursId>?p=<Anker>    inhalt · lesen · papier · geraet · begriffe · videos · merkblatt · probe
                                k:<Kapitel> (Erklärung) · a:<Kapitel> (Aufgaben)
   Ein Kurs bekommt das Buch, wenn seine Daten "buch": true haben (docs/KURS-FORMAT.md).
   Alles andere am Kurs bleibt gleich: Lernstand (kurs_gelesen, Üben, Fachbegriffe), IDs, Aufgaben.
   Der Rechenteil (Abschnitte einordnen, Seiten füllen) steht in js/kurs-buch.js (BK).
   Seiten entstehen durch Messen: alle Blöcke werden unsichtbar in Seitenbreite gesetzt, dann füllt
   BK.layout die Seiten. Läuft eine Seite über (z. B. nach dem Aufdecken einer Lösung), scrollt sie.
   ===================================================================== */
const buchOn = c => !!c && !!c.db && c.buch === true;
const buchOf = k => { const c = typeof kursOfFach === "function" ? kursOfFach(k.fach, k.id) : null; return buchOn(c) ? c : null; };
let BKS = null;                          // Zustand des geöffneten Buchs
const bkEnc = x => encodeURIComponent(JSON.stringify(x));

/* ---------- kleine Bausteine ---------- */
/** Zeilen; steht „(a) … (b) … (c) …“ in einer Zeile, bekommt jede Teilaufgabe ihre eigene */
const bkTeile = t => String(t || "").split("\n").flatMap(l => { const m = [...l.matchAll(/(^|\s)\(([a-h])\)\s/g)];
  return m.length > 1 && m.every((x, i) => !i || x[2].charCodeAt(0) === m[i - 1][2].charCodeAt(0) + 1) ? l.split(/\s+(?=\([a-h]\)\s)/) : [l]; });
/** Aufgabentext: Zeilen „(a) …“ werden zu eingerückten Teilaufgaben */
function bkQ(t) {
  return bkTeile(t).map(l => { const m = l.match(/^\s*\(?([a-h]|[1-9])\)\s+(.*)$/);
    return m ? '<div class="bk-sub"><b>' + esc(m[1]) + ')</b><span>' + kuMd(m[2]) + '</span></div>' : (l.trim() ? '<div class="bk-line">' + kuMd(l) + '</div>' : ""); }).join("");
}
const bkTbl = t => '<div class="ku-tw"><table class="ku-tbl"><tr>' + t[0].map(x => '<th>' + kuMd(x) + '</th>').join("") + '</tr>' + t.slice(1).map(r => '<tr>' + r.map((x, j) => j ? '<td>' + kuMd(x) + '</td>' : '<th>' + kuMd(x) + '</th>').join("") + '</tr>').join("") + '</table></div>';
const bkAside = (main, tip) => '<div class="bk-u has-aside"><div class="bk-um">' + main + '</div>' + tip + '</div>';
const bkMerke = f => '<div class="bk-merke"><span class="bk-ml">Merke</span><div class="bk-mb">' + kuMd(f) + '</div></div>';
const bkPg = id => '<span data-bkpg="' + id + '">00</span>';

/** Beispiel (mode "bsp": Schritte nacheinander aufdecken) bzw. Aufgabe (mode "task": Hinweise, dann Lösung) */
const bkFigCap = f => '<figure class="bk-figure bk-fig-in"><div class="bk-fig">' + (f.s.gfx || "") + '</div><figcaption class="bk-cap">' + esc(f.s.h) + '</figcaption></figure>';
const bkOps = q => { const o = BK.operatorsIn(q); return o.length ? '<div class="bk-op"><span>Das verlangt der Operator</span>' + o.map(x => '<div><b>' + esc(x.name) + '</b> → ' + esc(x.write) + '</div>').join("") + '</div>' : ""; };
function bkExHtml(s, mode, solFigs) {
  const e = s.ex, steps = e.steps || [];
  const sol = '<div class="bk-sol" hidden><b>' + (mode === "bsp" ? "Ergebnis" : "Lösung") + '</b>' + bkQ(e.a) + (solFigs || []).map(bkFigCap).join("") + '</div>';
  if (mode === "bsp") return '<p class="bk-note">Erst selbst auf Papier lösen – dann Schritt für Schritt aufdecken.</p><div class="bk-q">' + bkQ(e.q) + '</div><div class="bk-ex" data-bkex="bsp"><ol class="bk-steps">' + steps.map(x => '<li hidden data-bkh>' + kuMd(x) + '</li>').join("") + '</ol>' + sol +
    '<div class="bk-exb"><button type="button" class="btn sm primary" data-bkstep>Nächster Schritt</button><button type="button" class="btn sm" data-bkall>Ganze Lösung</button></div></div>';
  const hints = (s.tip ? ["💡 " + s.tip] : []).concat(steps);
  return '<div class="bk-ex" data-bkex="task">' + hints.map(x => '<div class="bk-hint" hidden data-bkh>' + kuMd(x) + '</div>').join("") + sol +
    '<div class="bk-exb">' + (hints.length ? '<button type="button" class="btn sm primary" data-bkstep>💡 Hinweis zeigen</button>' : '') + '<button type="button" class="btn sm" data-bkall>Lösung zeigen</button></div></div>';
}

/** Teile einer Erklärung als einzelne Blöcke (Überschrift bleibt beim ersten) */
function bkSecItems(s) {
  const it = []; const gfx = s.gfx || ""; let main = "";
  if (s.top && gfx) main += '<div class="bk-fig">' + gfx + '</div>';
  if (s.t) main += '<p>' + kuMd(s.t) + '</p>';
  if (s.f) main += bkMerke(s.f);
  if (main) it.push(main);
  if (s.tbl) it.push(bkTbl(s.tbl));
  if (gfx && !s.top) it.push('<div class="bk-fig">' + gfx + '</div>');
  if (s.drill && s.drill.length) it.push('<div class="ku-dr" data-dr="' + bkEnc(s.drill) + '"></div>');
  if (s.frage) s.frage.forEach(q => it.push('<div class="ku-fr" data-fr="' + bkEnc(q) + '"></div>'));
  if (s.paare) it.push('<div class="ku-pa" data-pa="' + bkEnc(s.paare) + '"></div>');
  if (s.ordnen) it.push('<div class="ku-or" data-or="' + bkEnc(s.ordnen) + '"></div>');
  return it;
}
function bkSecBlocks(s, kind, n) {
  const tip = s.tip ? '<aside class="bk-aside"><div class="bk-tip"><span class="bk-tl">Lerntipp</span>' + kuMd(s.tip) + '</div></aside>' : "";
  if (kind === "beispiel") {
    const eh = BK.exampleHead(s.h);
    let h = '<div class="bk-bsp"><div class="bk-bsp-h"><span>Beispiel ' + n + '</span><b>' + esc(eh.title) + '</b>' + (eh.label && !/^Muster/i.test(eh.label) ? '<i class="bk-chip">' + esc(eh.label) + '</i>' : '') + '</div>';
    if (s.t) h += '<p>' + kuMd(s.t) + '</p>'; if (s.f) h += bkMerke(s.f); if (s.tbl) h += bkTbl(s.tbl); if (s.gfx) h += '<div class="bk-fig">' + s.gfx + '</div>';
    if (s.ex) h += bkExHtml(s, "bsp");
    h += '</div>'; return [tip ? bkAside(h, tip) : h];
  }
  const items = bkSecItems(s); if (!items.length) items.push("");
  items[0] = '<h3 class="bk-h">' + esc(s.h) + '</h3>' + items[0];
  if (tip) items[0] = bkAside(items[0], tip);
  return items;
}
function bkTaskBlock(s, n, figs, key, pm, c) {
  const ti = BK.taskInfo(s); figs = figs || []; const pts = BK.pointsOf(s);
  const head = '<div class="bk-thead">' + (s.thema ? '<span class="bk-th">Thema: <b>' + esc(s.thema) + '</b>' + (pts.length ? ' <i>· ' + pts.map(p => '<span data-bkpt="' + esc(p) + '">' + esc(kaPointTxt(pm, p)) + '</span>').join(" + ") + '</i>' : '') + '</span>' : '<span></span>') +
    (key ? mrBtn(MR.keyB(c.id, key)) + '<label class="bk-done"><input type="checkbox" data-bkdone="' + esc(key) + '"><span>Erledigt</span></label>' : '') + '</div>' + (key ? mrWrap(c, MR.keyB(c.id, key)) : '');
  let h = '<div class="bk-task"><span class="bk-tnum">' + n + '</span><div class="bk-tmain">' + head + '<div class="bk-tsrc"><b>' + esc(ti.src) + '</b>' + (ti.stufe ? ' · ' + esc(ti.stufe) : '') + (ti.nr ? ' · Nr. ' + esc(ti.nr) : '') + '</div>' + (ti.extra ? '<div class="bk-ttl">' + esc(ti.extra) + '</div>' : '');
  if (s.t) h += '<p>' + kuMd(s.t) + '</p>';
  if (s.ex) h += '<div class="bk-q">' + bkQ(s.ex.q) + '</div>' + bkOps(s.ex.q);
  if (s.f) h += bkMerke(s.f);
  if (s.tbl) h += bkTbl(s.tbl);
  if (s.gfx) h += '<div class="bk-fig">' + s.gfx + '</div>';
  figs.filter(f => f.role !== "loesung").forEach(f => { h += bkFigCap(f); });
  if (s.ex) h += bkExHtml(s, "task", figs.filter(f => f.role === "loesung"));
  return h + '</div></div>';
}
const bkFigBlock = s => '<figure class="bk-figure"><div class="bk-fig">' + (s.gfx || "") + '</div><figcaption class="bk-cap">' + esc(s.h) + '</figcaption></figure>';
const bkVidRows = ch => { const seen = videoSeen(); return ch.vids.map(v => '<div class="ku-vid' + (seen[v.id] ? " seen" : "") + '"><a href="https://www.youtube.com/watch?v=' + esc(v.id) + '" target="_blank" rel="noopener"><img loading="lazy" onerror="this.remove()" src="https://i.ytimg.com/vi/' + esc(v.id) + '/mqdefault.jpg" alt=""><span>' + esc(v.t) + '</span></a><button type="button" class="vid-chk" data-vid="' + esc(v.id) + '" aria-label="Gesehen">' + (seen[v.id] ? "✓" : "") + '</button></div>').join(""); };

/* ---------- Teile des Buchs ---------- */
function bkErklBlocks(c, ch, ci, sp) {
  const out = []; const items = (c.items || []).filter(it => (ch.nrs || []).includes(it.nr));
  out.push('<div class="bk-band"><span class="bk-bn">' + (ci + 1) + '</span><div><small>Kapitel ' + (ci + 1) + ' von ' + c.chapters.length + '</small><h1>' + esc(ch.ico) + ' ' + esc(ch.title) + '</h1></div></div>' +
    '<div class="bk-goal"><b>Ziel</b><p>' + kuMd(ch.goal) + '</p></div>' +
    (items.length ? '<div class="bk-enter"><b>Das steht auf deinem Zettel</b><ul>' + items.map(it => '<li><b>' + esc(it.nr) + '</b> ' + esc(it.title) + '</li>').join("") + '</ul></div>' : '') +
    '<div class="bk-way">' + '<button type="button" data-mkstart="' + c.unit(ch.id) + '">📱 Am Gerät üben</button></div>');
  let nb = 0;
  sp.erkl.forEach(({ s, kind }) => out.push(...bkSecBlocks(s, kind, kind === "beispiel" ? ++nb : 0)));
  if (ch.vids.length) out.push('<div class="bk-vids"><h3 class="bk-h">🎬 Videos zum Kapitel</h3>' + bkVidRows(ch) + '</div>');
  if (ch.pit && ch.pit.length) out.push('<div class="bk-pit"><b>⚠️ Typische Fehler in der Klausur</b><ul>' + ch.pit.map(x => '<li>' + kuMd(x) + '</li>').join("") + '</ul></div>');
  out.push('<div class="bk-read"><label><input type="checkbox" data-bkread="' + ch.id + '"> Kapitel gelesen und Beispiele mitgerechnet</label>' +
    (sp.aufg.length ? '<button type="button" class="btn sm primary" data-bkgo="a:' + ch.id + '">Weiter zu den Aufgaben</button>' : '<button type="button" class="btn sm primary" data-mkstart="' + c.unit(ch.id) + '">Jetzt üben</button>') + '</div>');
  return out;
}
function bkAufgBlocks(c, ch, ci, sp) {
  const gr = BK.groupTasks(sp.aufg, ch.id), nT = gr.tasks.length, pm = kaPointMapFor(c); let n = 0;
  const out = ['<div class="bk-ahead"><small>Kapitel ' + (ci + 1) + ' · Aufgaben</small><h2>' + esc(ch.ico) + ' ' + esc(ch.title) + '</h2><p>' + plural(nT, "Aufgabe", "Aufgaben") + '. Erst auf Papier rechnen – dann Hinweis und Lösung aufdecken, am Ende abhaken. <b class="bk-prog" data-bkprog="' + esc(ch.id) + '"></b></p></div>' +
    '<div class="bk-way"><button type="button" data-mkstart="' + c.unit(ch.id) + '">📱 Am Gerät üben</button></div>'];
  gr.tasks.forEach(t => out.push(bkTaskBlock(t.s, ++n, t.figs, t.key, pm, c)));
  gr.orphans.forEach(f => out.push(bkFigBlock(f.s)));
  return out;
}
function bkTermBlocks(c) {
  const chs = c.chapters.filter(ch => (ch.terms || []).length); if (!chs.length) return [];
  const out = ['<div class="bk-ahead"><small>Anhang</small><h2>🔤 ' + esc(kuTL(c)) + '</h2><p>Die bringen in der Klausur Punkte. Erst lesen, dann eintippen üben.</p></div>' +
    '<div class="bk-way"><a class="btn primary" href="#/kurs/' + c.id + '?k=begriffe&m=lernen" style="text-decoration:none">🧠 Lernen (Päckchen)</a><button type="button" data-mkstart="ku:' + c.id + ':begriffe">🔤 Gemischt abfragen</button></div><p class="bk-note">' + KB.statusText(c) + '</p>'];
  chs.forEach((ch, i) => { const ci = c.chapters.indexOf(ch);
    for (let j = 0; j < ch.terms.length; j += 8) { const rows = ch.terms.slice(j, j + 8);
      out.push('<h3 class="bk-h">' + (ci + 1) + ' · ' + esc(ch.short) + (ch.terms.length > 8 ? ' <span class="bk-sm">(' + (j / 8 + 1) + '/' + Math.ceil(ch.terms.length / 8) + ')</span>' : '') + '</h3><div class="ku-tw"><table class="ku-tbl ku-gl">' + rows.map(t => '<tr><th>' + KB.dot(c, t[0]) + esc(t[0]) + '</th><td>' + esc(t[1]) + '</td></tr>').join("") + '</table></div>'); } });
  return out;
}
function bkVideoBlocks(c) {
  const chs = c.chapters.filter(ch => ch.vids.length); if (!chs.length) return [];
  return ['<div class="bk-ahead"><small>Anhang</small><h2>🎬 Videos</h2><p>Antippen öffnet YouTube. Danach rechts abhaken.</p></div>'].concat(chs.map(ch => '<div class="bk-vids"><h3 class="bk-h">' + (c.chapters.indexOf(ch) + 1) + ' · ' + esc(ch.short) + '</h3>' + bkVidRows(ch) + '</div>'));
}
function bkSheetBlocks(c) {
  const out = ['<div class="bk-ahead"><small>Anhang</small><h2>📋 Merkblatt</h2><p>Alles Wichtige auf einen Blick.</p></div><div class="bk-way"><a class="btn sm" href="#/kurs/' + c.id + '?k=merkblatt" style="text-decoration:none">🖨️ Zum Drucken öffnen</a></div>'];
  if (c.sheetFigs) c.sheetFigs.forEach(x => out.push('<div class="bk-fig"><div class="ku-fig ku-ill">' + x + '</div></div>'));
  (c.sheet || []).forEach(b => out.push('<div class="bk-sheet"><h3 class="bk-h">' + esc(b.h) + '</h3><table class="bk-st">' + b.rows.map(r => '<tr><th>' + esc(r[0]) + '</th><td>' + esc(r[1]) + '</td></tr>').join("") + '</table></div>'));
  return out;
}
function bkDeviceBlocks(c) {
  const out = ['<div class="bk-ahead"><small>Anhang</small><h2>📱 Am Gerät rechnen</h2><p>Zufällige Aufgaben, sofort kontrolliert. Fehler landen im Fehlerheft.</p></div>' + modeSeg("ma") + '<div class="bk-way"><button type="button" data-mkstart="' + c.all + '">▶ Alles gemischt (10 Aufgaben)</button></div>'];
  for (let i = 0; i < c.chapters.length; i += 4) out.push('<div class="bk-dev">' + c.chapters.slice(i, i + 4).map((ch, j) => { const p = kuProg(c, ch);
    return '<div class="bk-chl"><div class="t">' + (i + j + 1) + ' · ' + esc(ch.title) + '<small>' + p + ' % geübt' + (p >= MK_DONE ? " ✓" : "") + '</small>' + progBar(p, p >= MK_DONE ? "g" : "") + '</div><button type="button" class="btn sm primary" data-mkstart="' + c.unit(ch.id) + '">▶ Üben</button></div>'; }).join("") + '</div>');
  return out;
}
function bkProbeBlocks(c) {
  const kl = c.klausur_id ? klById(c.klausur_id) : null; const errs = typeof fehlerOf === "function" ? fehlerOf(c.fach).length : 0;
  const card = (href, ico, t, sub) => '<a class="bk-pc" href="' + href + '"><span>' + ico + '</span><div><b>' + t + '</b><small>' + sub + '</small></div></a>';
  return ['<div class="bk-ahead"><small>Anhang</small><h2>📝 Probe</h2><p>Zum Schluss: unter Klausurbedingungen testen.</p></div>' +
    card(c.exam, "📝", "Probe-Klausur in der App", "ohne Hilfe, mit Note") + card(c.blitz, "⚡", "Blitz", "60 Sekunden quer durch alle Kapitel") +
    (c.noCrash ? "" : card("#/kurs/" + c.id + "?k=crash", "🚀", "Crashkurs", "alles einmal durch: Input, dann Abfrage")) +
    (kl && c.items ? card("#/klausur/" + kl.id + "?tab=checkliste", "✅", "Checkliste", "Lehrer-Liste abhaken") : "") +
    (errs ? card("#/fehler?fach=" + encodeURIComponent(c.fach), "📕", "Fehlerheft", plural(errs, "Fehler", "Fehler") + " üben") : "")];
}
function bkParts(c) {
  const parts = [];
  c.chapters.forEach((ch, ci) => { const sp = BK.splitChapter(ch);
    parts.push({ id: "k:" + ch.id, opener: true, ch, ci, rh: [(ci + 1) + " · " + ch.short, "Erklärung"], blocks: bkErklBlocks(c, ch, ci, sp) });
    if (sp.aufg.length) parts.push({ id: "a:" + ch.id, opener: true, ch, ci, rh: [(ci + 1) + " · " + ch.short, "Aufgaben"], blocks: bkAufgBlocks(c, ch, ci, sp) }); });
  parts.push({ id: "begriffe", opener: true, rh: ["Anhang", kuTL(c)], blocks: bkTermBlocks(c) }, { id: "videos", opener: true, rh: ["Anhang", "Videos"], blocks: bkVideoBlocks(c) }, { id: "merkblatt", opener: true, rh: ["Anhang", "Merkblatt"], blocks: bkSheetBlocks(c) },
    { id: "geraet", opener: true, rh: ["Anhang", "Am Gerät rechnen"], blocks: bkDeviceBlocks(c) }, { id: "probe", opener: true, rh: ["Anhang", "Probe"], blocks: bkProbeBlocks(c) });
  return parts.filter(p => p.blocks.length);
}

/* ---------- Wo geht es weiter? (Lernplan heute, ungelesene Kapitel) ---------- */
function bkTodayCh(c) {
  const pl = kursPlan(c), t = todayISO(); const day = pl.find(p => p.d === t) || pl.find(p => p.d > t) || pl[pl.length - 1];
  const ids = day ? day.tasks.map(x => x.ch || x.unit).filter(Boolean).map(x => String(x).replace(/^beg-/, "")).filter(id => c.chapters.some(ch => ch.id === id)) : [];
  return ids[0] || null;
}
function bkLesenCh(c) { const rd = kursRead(), td = bkTodayCh(c); if (td && !rd[c.id + ":" + td]) return td; const un = c.chapters.find(ch => !rd[c.id + ":" + ch.id]); return (un || c.chapters.find(ch => ch.id === td) || c.chapters[0]).id; }
function bkPapierCh(c) { const has = id => c.chapters.some(ch => ch.id === id && BK.splitChapter(ch).aufg.length); const td = bkTodayCh(c); if (td && has(td)) return td; const f = c.chapters.find(ch => BK.splitChapter(ch).aufg.length); return f ? f.id : c.chapters[0].id; }
const bkTask = (c, t) => { const li = kuTask(c, t); return t.ch ? li.replace('href="#/kurs/' + c.id + '?k=' + t.ch + '"', 'href="#/buch/' + c.id + '?p=' + encodeURIComponent("k:" + t.ch) + '"') : li; };

/* =====================================================================
   „Was möchte ich üben?“ – Auswahl auf der Klausur-Seite
   ===================================================================== */
function kmBuchMenu(k, c) {
  const rd = kursRead(), B = p => "#/buch/" + c.id + "?p=" + encodeURIComponent(p);
  const gel = c.chapters.filter(ch => rd[c.id + ":" + ch.id]).length; const seen = videoSeen(), vids = c.chapters.flatMap(ch => ch.vids), vs = vids.filter(v => seen[v.id]).length;
  const nTerms = c.chapters.reduce((a, ch) => a + (ch.terms || []).length, 0), nTasks = c.chapters.reduce((a, ch) => a + BK.splitChapter(ch).aufg.filter(x => !BK.isFigureOnly(x.s)).length, 0);
  const errs = typeof fehlerOf === "function" ? fehlerOf(c.fach).length : 0; const pl = kursPlan(c), t = todayISO(), day = pl.find(p => p.d === t) || pl.find(p => p.d > t);
  const opt = (href, ico, title, sub, bar, cls) => '<a class="bkm-opt' + (cls ? " " + cls : "") + '" href="' + href + '"><span class="bkm-ico">' + ico + '</span><b>' + title + '</b><span class="t-sub">' + sub + '</span>' + (bar != null ? '<span class="bkm-bar"><i style="width:' + bar + '%"></i></span>' : '') + '</a>';
  const today = day ? '<div class="card bkm-today"><div class="km-row-h"><b>📅 Lernplan ' + (day.d === t ? "heute" : fmtDL(day.d)) + ': ' + esc(day.title) + '</b></div><ul class="ku-tasks">' + day.tasks.map(x => bkTask(c, x)).join("") + '</ul></div>' : "";
  const oben = daysUntil(k.datum) <= 1 && kursZu(k) === c && (c.sheet || []).length;   // Merkblatt steht dann schon in der Liste darüber (kmNebenbei)
  const tr = typeof trCard === "function" ? trCard(c) : "";   // Klausurtraining: wenige, ausgewählte Aufgaben auf eigenen Seiten
  return tr + (tr ? "" : today) + kmNebenbei(k) + '<div class="bkm-q"><h2>' + (tr ? 'Nachlesen und mehr üben' : 'Was möchte ich üben?') + '</h2><div class="t-sub">' + (tr ? 'Das Buch mit allen Erklärungen und allen Aufgaben, dazu Begriffe und Videos.' : 'Alles steckt in einem Buch. Such dir aus, womit du anfängst.') + '</div></div>' +
    '<div class="bkm-opts">' +
    opt(B("lesen"), "📖", "Erklärungen lesen", gel + " von " + c.chapters.length + " Kapiteln gelesen", Math.round(gel / c.chapters.length * 100), tr ? "" : "main") +
    opt(B("papier"), "🗂️", tr ? "Alle Aufgaben im Buch" : "Rechnen auf Papier", plural(nTasks, "Aufgabe", "Aufgaben") + " mit Hinweis und Lösung zum Aufdecken", null) +
    opt(B("geraet"), "📱", "Am Gerät rechnen", "Zufällige Aufgaben, sofort kontrolliert", null) +
    opt(B("begriffe"), "🔤", kuTL(c), plural(nTerms, "Begriff", "Begriffe") + " lesen und eintippen", null) +
    (vids.length ? opt(B("videos"), "🎬", "Videos ansehen", vs + " von " + vids.length + " gesehen", Math.round(vs / vids.length * 100)) : "") +
    (oben ? "" : opt(B("merkblatt"), "📋", "Merkblatt", "alles auf einen Blick", null)) +
    opt(B("probe"), "📝", "Probe", "Probe-Klausur, Blitz, Crashkurs", null) +
    (c.items ? opt("#/klausur/" + esc(k.id) + "?tab=checkliste", "✅", "Checkliste", "Lehrer-Liste abhaken", null) : "") +
    (errs ? opt("#/fehler?fach=" + encodeURIComponent(c.fach), "📕", "Fehlerheft", plural(errs, "Fehler", "Fehler") + " üben", null) : "") +
    (!tr && mrAll(c).length ? opt(mrHref(c), "🔖", "Gemerkte Aufgaben", plural(mrAll(c).length, "Aufgabe", "Aufgaben") + " zum Nachfragen", null) : "") + '</div>' +
    '<div class="bkm-more"><a class="btn" href="' + B("inhalt") + '">📚 Ganzes Buch von vorn</a><a class="btn" href="#/klausur/' + esc(k.id) + '?tab=start">Weitere Werkzeuge der Klausur</a></div>';
}

/* =====================================================================
   Das Buch
   ===================================================================== */
V.buch = () => {
  if (!STATE.loaded) return pageHead("Lernbuch");
  const c = kursById(ROUTE.sub || ""); if (!c || !buchOn(c)) { location.hash = c ? "#/kurs/" + c.id : "#/faecher"; return ""; }
  const kl = c.klausur_id ? klById(c.klausur_id) : null; const z = ROUTE.query.z && typeof TR !== "undefined" && TR.all(c).find(x => x.a.id === ROUTE.query.z);   // aus einer Trainings-Aufgabe geöffnet → dorthin zurück
  const back = z ? trHref(c, z.a.id) : kl ? "#/klausur/" + esc(kl.id) : "#/kurs/" + c.id, backT = z ? "Zurück zu Aufgabe " + z.nr : c.fach;
  return '<div class="bk" id="bk" data-id="' + c.id + '">' +
    '<div class="bk-top"><a class="bk-back" href="' + back + '" aria-label="Buch verlassen: ' + esc(backT) + '">' + ICO.back + '<span>' + esc(backT) + '</span></a><div class="bk-wf" id="bk_way"></div><button type="button" class="bk-tocbtn" id="bk_toc">☰ Alle Kapitel</button></div>' +
    '<div class="bk-desk"><button type="button" class="bk-nav prev" data-bkturn="-1" aria-label="Zurückblättern">‹</button><div class="bk-spread" id="bk_spread"></div><button type="button" class="bk-nav next" data-bkturn="1" aria-label="Weiterblättern">›</button></div>' +
    '<div class="bk-bot"><div class="bk-pager"><button type="button" data-bkturn="-1" aria-label="Zurückblättern">‹</button></div><div class="bk-pos" id="bk_pos"></div><input type="range" class="bk-slider" id="bk_slider" min="1" max="1" value="1" aria-label="Seite"><div class="bk-pager"><button type="button" data-bkturn="1" aria-label="Weiterblättern">›</button></div></div>' +
    '<div class="bk-drawer" id="bk_drawer"><div class="bk-dshade" data-bkclose></div><div class="bk-dpanel"><div class="bk-dh"><b>Alle Kapitel</b><button type="button" data-bkclose aria-label="Schließen">×</button></div><div class="bk-db" id="bk_dbody"></div></div></div></div>';
};

/* ----- Titelseite und Inhaltsverzeichnis ----- */
function bkCover() {
  const S = BKS, c = S.c, rd = kursRead(); const gel = c.chapters.filter(ch => rd[c.id + ":" + ch.id]).length; const dat = kursDatum(c), d = dat ? daysUntil(dat) : null;
  const nT = c.chapters.reduce((a, ch) => a + BK.splitChapter(ch).aufg.filter(x => !BK.isFigureOnly(x.s)).length, 0), nB = c.chapters.reduce((a, ch) => a + (ch.terms || []).length, 0);
  return '<div class="bk-cover"><div class="bk-cv-fach">' + esc(c.fach) + (dat ? ' · Klausur ' + esc(fmtDL(dat)) : '') + '</div><h1>' + esc(c.title) + '</h1><div class="bk-cv-sub">' + esc(c.sub) + '</div>' +
    (d != null && d >= 0 ? '<div class="bk-cv-days"><b>' + (d === 0 ? "heute" : d) + '</b><span>' + (d === 0 ? "Klausur" : (d === 1 ? "Tag" : "Tage") + " bis zur Klausur") + '</span></div>' : '') +
    '<div class="bk-cv-stats"><div><b>' + gel + '/' + c.chapters.length + '</b>Kapitel gelesen</div><div><b>' + nT + '</b>Aufgaben</div><div><b>' + nB + '</b>' + esc(kuTL(c)) + '</div></div>' +
    '<div class="bk-cv-go"><button type="button" class="btn primary" data-bkgo="lesen">📖 Weiterlesen</button><button type="button" class="btn" data-bkgo="papier">✏️ Aufgaben</button></div></div>';
}
const bkAppx = c => [["begriffe", kuTL(c)], ["videos", "Videos"], ["merkblatt", "Merkblatt"], ["geraet", "Am Gerät rechnen"], ["probe", "Probe"]];
function bkToc() {
  const S = BKS, c = S.c, st = S.lay.start, rd = kursRead();
  let h = '<div class="bk-toc"><h2>Alle Kapitel</h2><div class="bk-tsub">Tippe auf „Erklärung“, um zu lesen, oder auf „Aufgaben“, um zu rechnen.</div>';
  c.chapters.forEach((ch, i) => { const p = kuProg(c, ch), r = !!rd[c.id + ":" + ch.id], nA = BK.splitChapter(ch).aufg.filter(x => !BK.isFigureOnly(x.s)).length, nd = kaCount(c, ch.id);
    h += '<div class="bk-tc"><span class="n">' + (i + 1) + '</span><div class="m"><b>' + esc(ch.short).replace(/\//g, "/<wbr>") + '</b><small>' + (r ? '<span class="ok">✓ gelesen</span>' : 'noch nicht gelesen') + (p ? ' · ' + p + ' % geübt' : '') + '</small></div>' +
      '<div class="p"><button type="button" data-bkgo="k:' + ch.id + '">📖 Erklärung</button>' + (nA ? '<button type="button" data-bkgo="a:' + ch.id + '">✏️ Aufgaben · ' + (nd ? nd + "/" + nA : nA) + '</button>' : '') + '</div></div>'; });
  const ap = bkAppx(c).filter(([id]) => st[id]);
  const ng = mrAll(c).length;
  if (ap.length || ng) { h += '<div class="bk-tg">Außerdem</div>' + (ng ? '<div class="bk-tc bk-tca"><div class="m"><b>🔖 Gemerkte Aufgaben (' + ng + ')</b></div><div class="p"><a class="btn sm" href="' + mrHref(c) + '">Öffnen</a></div></div>' : ''); ap.forEach(([id, t]) => { h += '<div class="bk-tc bk-tca"><div class="m"><b>' + esc(t) + '</b></div><div class="p"><button type="button" data-bkgo="' + id + '">Öffnen</button></div></div>'; }); }
  return h + '</div>';
}

/* ----- Seiten ----- */
function bkPageHtml(n, side) {
  const S = BKS, pg = S.lay.pages[n - 1]; const cls = "bk-page" + (side ? " " + side : "");
  if (!pg) return '<div class="' + cls + '"><div class="bk-rh"></div><div class="bk-body"><div class="bk-notes">Ende des Buchs</div></div><div class="bk-pn"></div></div>';
  let rh = ["", ""], body = "";
  if (n === 1) body = bkCover(); else if (n === 2) { body = bkToc(); rh = ["Alle Kapitel", ""]; }
  else if (pg.blank) body = '<div class="bk-notes">Platz für Notizen</div>';
  else { const p = S.parts[pg.part]; rh = p.rh; body = pg.blocks.map(i => '<div class="bk-b" data-i="' + i + '">' + p.blocks[i] + '</div>').join(""); }
  return '<div class="' + cls + '" data-n="' + n + '"><div class="bk-rh"><span>' + esc(rh[0]) + '</span><span>' + esc(rh[1]) + '</span></div><div class="bk-body">' + body + '</div><div class="bk-pn">' + n + '</div></div>';
}
function bkPosOf(page) {
  const S = BKS; for (let n = page; n <= S.lay.pages.length; n++) { const pg = S.lay.pages[n - 1]; if (pg.part != null) return { pid: S.parts[pg.part].id, bi: pg.blocks[0] || 0 }; if (n <= 2) break; }
  return { pid: "inhalt" };
}
function bkPageOf(pos) {
  const S = BKS; if (!pos || !pos.pid || pos.pid === "inhalt") return 1; const st = S.lay.start[pos.pid]; if (!st) return 1;
  for (let n = st; n <= S.lay.pages.length; n++) { const pg = S.lay.pages[n - 1]; if (!pg || pg.part == null || S.parts[pg.part].id !== pos.pid) break; if (pg.blocks.includes(pos.bi)) return n; }
  return st;
}
const bkNorm = p => { const S = BKS, N = S.lay.pages.length; p = Math.max(1, Math.min(N, p)); return S.cols === 2 && p % 2 === 0 ? p - 1 : p; };

/** Seite zeigen (dir: "n" nach vorn blättern, "p" zurück, null ohne Bewegung) */
function bkShow(page, dir) {
  const S = BKS, root = S.root, sp = root.querySelector("#bk_spread"), N = S.lay.pages.length; S.page = bkNorm(page);
  sp.innerHTML = S.cols === 2 ? bkPageHtml(S.page, "l") + bkPageHtml(S.page + 1, "r") : bkPageHtml(S.page, "");
  sp.classList.remove("flip-n", "flip-p"); if (dir) { void sp.offsetWidth; sp.classList.add("flip-" + dir); }
  bkSync(sp); bkBind(sp);
  const last = S.cols === 2 ? Math.min(N, S.page + 1) : S.page, pp = bkPosOf(S.page), pi = pp.pid === "inhalt" ? null : bkPartInfo(pp.pid);
  const sl = root.querySelector("#bk_slider");
  if (pi) { const a = S.page - pi.start + 1, b = Math.min(last, pi.end) - pi.start + 1, n = pi.end - pi.start + 1;
    let txt = pi.name + " · Seite " + (b > a ? a + "–" + b : a) + " von " + n;
    if (/^a:/.test(pp.pid)) { const nums = [...sp.querySelectorAll(".bk-tnum")].map(e => +e.textContent).filter(Boolean), tot = BK.groupTasks(BK.splitChapter(BKS.c.chapters.find(x => "a:" + x.id === pp.pid)).aufg).tasks.length;
      if (nums.length) txt = "Aufgabe " + (nums.length > 1 ? nums[0] + "–" + nums[nums.length - 1] : nums[0]) + " von " + (tot || nums[nums.length - 1]); }
    root.querySelector("#bk_pos").textContent = txt; sl.min = pi.start; sl.max = Math.max(pi.start, pi.end); }
  else { root.querySelector("#bk_pos").textContent = "Titelseite und Kapitelübersicht"; sl.min = 1; sl.max = 2; }
  sl.value = S.page;
  root.querySelectorAll('[data-bkturn="-1"]').forEach(b => b.disabled = S.page <= 1); root.querySelectorAll('[data-bkturn="1"]').forEach(b => b.disabled = S.page + S.cols > N);
  bkJump(); try { localStorage.setItem("lc_buch_" + S.c.id, JSON.stringify(bkPosOf(S.page))); } catch (e) { }
}
/** Teil des Buchs (Erklärung eines Kapitels, Aufgaben, Anhang …): Name und Seitenbereich */
function bkPartInfo(pid) {
  const S = BKS, c = S.c, m = String(pid).match(/^([ka]):(.+)$/); const start = S.lay.start[pid]; if (!start) return null;
  let end = start; for (let n = start; n <= S.lay.pages.length; n++) { const pg = S.lay.pages[n - 1]; if (pg.part != null && S.parts[pg.part].id === pid) end = n; else if (n > start) break; }
  const name = m ? (m[1] === "k" ? "Erklärung" : "Aufgaben") : ((bkAppx(c).find(x => x[0] === pid) || [0, pid])[1]);
  return { start, end, name };
}
/** Wegweiser oben: Wo bin ich (Kapitel x von y), eine Station zurück/weiter, Umschalter Erklärung ↔ Aufgaben */
function bkJump() {
  const S = BKS, c = S.c, w = S.root.querySelector("#bk_way"), pos = bkPosOf(S.page), m = String(pos.pid).match(/^([ka]):(.+)$/);
  const stations = c.chapters.map(ch => "k:" + ch.id).concat(bkAppx(c).map(x => x[0]).filter(id => S.lay.start[id]));
  const nameOf = id => { const mm = String(id).match(/^[ka]:(.+)$/); if (mm) { const ch = c.chapters.find(x => x.id === mm[1]); return ch ? ch.short : id; } return (bkAppx(c).find(x => x[0] === id) || [0, id])[1]; };
  let h = "";
  if (pos.pid === "inhalt") h = '<div class="bk-wl"><b>' + esc(c.title) + '</b></div>';
  else {
    const cur = m ? "k:" + m[2] : pos.pid, i = stations.indexOf(cur), prev = stations[i - 1], next = stations[i + 1];
    const arrow = (id, sym, lab) => id ? '<button type="button" class="bk-wa" data-bkgo="' + id + '" aria-label="' + lab + ': ' + esc(nameOf(id)) + '" title="' + esc(nameOf(id)) + '">' + sym + '</button>' : '<span class="bk-wa off">' + sym + '</span>';
    const ci = m ? c.chapters.findIndex(ch => ch.id === m[2]) : -1, ch = ci >= 0 ? c.chapters[ci] : null;
    h = arrow(prev, "‹", "Zurück zu") + '<div class="bk-wl"><small>' + (ch ? "Kapitel " + (ci + 1) + " von " + c.chapters.length : "Außerdem") + '</small><b>' + esc(nameOf(cur)) + '</b></div>' + arrow(next, "›", "Weiter zu");
    if (ch) { const nA = BK.splitChapter(ch).aufg.filter(x => !BK.isFigureOnly(x.s)).length, hasA = !!S.lay.start["a:" + ch.id];
      h += '<div class="bk-seg" role="tablist"><button type="button" role="tab" class="' + (m[1] === "k" ? "on" : "") + '" data-bkgo="k:' + ch.id + '">📖 Erklärung</button>' + (hasA ? '<button type="button" role="tab" class="' + (m[1] === "a" ? "on" : "") + '" data-bkgo="a:' + ch.id + '">✏️ Aufgaben' + (nA ? ' · ' + nA : '') + '</button>' : '') + '</div>'; }
  }
  w.innerHTML = h; bkBindGo(w);
}
/** Dinge, die sich seit dem Bauen der Blöcke ändern können (gesehen, gelesen, Seitenzahlen) */
function bkSync(sp) {
  const S = BKS, seen = videoSeen(), rd = kursRead();
  sp.querySelectorAll("[data-vid]").forEach(b => { const on = !!seen[b.dataset.vid]; b.textContent = on ? "✓" : ""; const r = b.closest(".ku-vid"); if (r) r.classList.toggle("seen", on); });
  sp.querySelectorAll("[data-bkread]").forEach(i => i.checked = !!rd[S.c.id + ":" + i.dataset.bkread]);
  const td = kursTasks();
  sp.querySelectorAll("[data-bkdone]").forEach(i => { const on = !!td[BK.doneKey(S.c.id, i.dataset.bkdone)]; i.checked = on; const t = i.closest(".bk-task"); if (t) t.classList.toggle("done", on); });
  const pm = kaPointMapFor(S.c); sp.querySelectorAll("[data-bkpt]").forEach(e => e.textContent = kaPointTxt(pm, e.dataset.bkpt));
  sp.querySelectorAll("[data-bkprog]").forEach(e => { const tot = BK.allTasks(S.c).filter(t => t.ch === e.dataset.bkprog).length, d = kaCount(S.c, e.dataset.bkprog); e.textContent = d ? "✓ " + d + " von " + tot + " erledigt" : ""; });
  sp.querySelectorAll("[data-bkpg]").forEach(e => { const n = S.lay.start[e.dataset.bkpg]; e.textContent = n ? "S. " + n : ""; });
}
function bkBindGo(el) { el.querySelectorAll("[data-bkgo]").forEach(b => b.onclick = () => { bkGo(b.dataset.bkgo); }); }
function bkBindInteractive(el) {
  el.querySelectorAll(".ku-dr").forEach(bindKuDrill); el.querySelectorAll(".ku-fr").forEach(bindKuFrage); el.querySelectorAll(".ku-or").forEach(bindKuOrdnen); el.querySelectorAll(".ku-pa").forEach(bindKuPaare);
}
function bkBind(sp) {
  const S = BKS; bkBindInteractive(sp); bkBindGo(sp);
  sp.querySelectorAll("[data-mkstart]").forEach(b => b.onclick = () => mkStart(b.dataset.mkstart));
  sp.querySelectorAll("[data-bkex]").forEach(ex => {
    const hs = [...ex.querySelectorAll("[data-bkh]")], sol = ex.querySelector(".bk-sol"), bs = ex.querySelector("[data-bkstep]"), ba = ex.querySelector("[data-bkall]"), bsp = ex.dataset.bkex === "bsp";
    const zeig = x => { if (x && x.scrollIntoView) x.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, leiste = () => ex.querySelector(".bk-exb");
    // Beispiel: „Ganze Lösung“ zeigt alles. Aufgabe: „Lösung zeigen“ zeigt nur die Lösung, die Hinweise bleiben einzeln aufklappbar.
    const done = () => { if (bsp) { hs.forEach(x => x.hidden = false); leiste().remove(); } else { ba.remove(); if (!bs || bs.disabled) leiste().remove(); } sol.hidden = false; zeig(sol); };
    if (bs) bs.onclick = () => { const n = hs.find(x => x.hidden); if (n) n.hidden = false; if (hs.some(x => x.hidden)) return zeig(n); if (bsp) return done(); if (sol.hidden) { bs.disabled = true; bs.textContent = "Alle Hinweise gezeigt"; } else leiste().remove(); zeig(n); };
    if (ba) ba.onclick = done;
  });
  sp.querySelectorAll("[data-vid]").forEach(b => b.onclick = async () => { const id = b.dataset.vid, m = Object.assign({}, videoSeen()), was = !!m[id]; if (was) delete m[id]; else m[id] = todayISO(); await setSetting("videos_gesehen", m); if (!was) addXP(5); bkSync(sp); });
  sp.querySelectorAll("[data-bkdone]").forEach(i => i.onchange = async () => { const on = i.checked, t = i.closest(".bk-task"); if (t) t.classList.toggle("done", on); await kaToggle(S.c, i.dataset.bkdone, on); bkSync(sp); });
  sp.querySelectorAll("[data-bkread]").forEach(i => i.onchange = async () => { const m = Object.assign({}, kursRead()), key = S.c.id + ":" + i.dataset.bkread; if (i.checked) { m[key] = todayISO(); addXP(10); } else delete m[key]; await setSetting("kurs_gelesen", m); if (i.checked) toast("✓ Kapitel gelesen – jetzt üben!"); });
  mrBind(sp, S.c);
  if (sp.querySelector("[data-lmode]")) bindModeSeg();
  sp.querySelectorAll(".bk-body").forEach(b => b.scrollTop = 0);
}

/* ----- Aufgaben abhaken ↔ Checkliste (einstellungen.kurs_aufgaben, einstellungen.checklisten) -----
   Regel: Ein Checklisten-Punkt ist ✅ „Kann ich“, sobald ALLE seine Aufgaben abgehakt sind (Aufgabe hat s.punkt).
   Haken weg → Punkt von ✅ auf 🟡. Setzt Filip einen Punkt in der Checkliste auf ✅, werden seine Aufgaben abgehakt;
   setzt er ihn zurück, bleiben die Aufgaben-Haken stehen (nichts geht verloren). */
const kursTasks = () => setting("kurs_aufgaben", {}) || {};
const kaCount = (c, chId) => { const td = kursTasks(); return BK.allTasks(c).filter(t => t.ch === chId && td[BK.doneKey(c.id, t.key)]).length; };
/** Teilstand je Checklisten-Punkt: { "6": { done, total, course, ch: [{ id, short, done, total }] } } (nur Punkte mit Aufgaben im Buch) */
function kaPointMapFor(c) {
  const td = kursTasks(), out = {};
  BK.allTasks(c).forEach(t => t.points.forEach(p => {
    const o = out[p] = out[p] || { done: 0, total: 0, course: c.id, ch: [] }, on = !!td[BK.doneKey(c.id, t.key)];
    o.total++; if (on) o.done++;
    let h = o.ch.find(x => x.id === t.ch); if (!h) { const chap = c.chapters.find(x => x.id === t.ch); h = { id: t.ch, short: chap ? chap.short : t.ch, done: 0, total: 0 }; o.ch.push(h); }
    h.total++; if (on) h.done++;
  }));
  return out;
}
function kaPointMap(klausurId) { const c = LERNKURSE().find(x => x.klausur_id === klausurId && x.buch); return c ? kaPointMapFor(c) : {}; }
const kaPointHtml = p => p ? '<span class="ck-p ka-p">' + progBar(Math.round(p.done / p.total * 100), p.done === p.total ? "g" : "") + '<i>' + p.done + ' von ' + p.total + ' Aufgaben</i></span>' : "";
const kaPointTxt = (pm, nr) => "Zettel " + nr + (pm && pm[nr] ? " · " + pm[nr].done + "/" + pm[nr].total : "");
async function kaSyncChecklist(c, nrs, m, onlyUp) {
  const ck = c.klausur_id && klCheck(c.klausur_id); if (!ck || !(nrs || []).length) return;
  const st = Object.assign({}, ck.st), flips = [];
  nrs.forEach(nr => { nr = String(nr); if (!ck.items.some(i => String(i.nr) === nr)) return; const d = BK.pointDone(c, nr, m); if (d === null) return;
    if (d && st[nr] !== "ok") { st[nr] = "ok"; flips.push(nr); } else if (!d && !onlyUp && st[nr] === "ok") st[nr] = "mid"; });
  if (JSON.stringify(st) === JSON.stringify(ck.st || {})) return;
  await klCheckSave(c.klausur_id, Object.assign({}, ck, { st }));
  if (flips.length) toast("✅ Checkliste: Punkt " + flips.join(" und ") + " ist jetzt „Kann ich“");
}
async function kaToggle(c, key, on) {
  const m = Object.assign({}, kursTasks()), k = BK.doneKey(c.id, key);
  if (on) m[k] = todayISO(); else delete m[k];
  await setSetting("kurs_aufgaben", m);
  const t = BK.allTasks(c).find(x => x.key === key);
  await kaSyncChecklist(c, t ? t.points : [], m, false);
}
/** Filip setzt in der Checkliste einen Punkt: bei ✅ werden die Aufgaben dieses Punkts im Buch abgehakt */
async function kaFromChecklist(klausurId, nr, state) {
  if (state !== "ok") return;
  const c = LERNKURSE().find(x => x.klausur_id === klausurId && x.buch); if (!c) return;
  const ks = BK.tasksByPoint(c)[String(nr)] || []; if (!ks.length) return;
  const m = Object.assign({}, kursTasks()); let n = 0; ks.forEach(k => { const kk = BK.doneKey(c.id, k); if (!m[kk]) { m[kk] = todayISO(); n++; } });
  if (!n) return;
  await setSetting("kurs_aufgaben", m);
  const pts = new Set(); BK.allTasks(c).filter(t => ks.includes(t.key)).forEach(t => t.points.forEach(p => pts.add(p)));
  await kaSyncChecklist(c, [...pts], m, true);
  toast("✏️ " + plural(n, "Aufgabe", "Aufgaben") + " im Buch abgehakt");
}
window.kaFromChecklist = kaFromChecklist;

/* ----- Navigation ----- */
function bkGo(a) {
  const S = BKS; let id = a; document.getElementById("bk_drawer").classList.remove("open");
  if (a === "inhalt") id = null; else if (a === "lesen") id = "k:" + bkLesenCh(S.c); else if (a === "papier") id = "a:" + bkPapierCh(S.c);
  if (id && !S.lay.start[id]) id = id.replace(/^a:/, "k:");
  const to = id && S.lay.start[id] ? S.lay.start[id] : 1; bkShow(to, to >= S.page ? "n" : "p");
}
const bkTurn = d => { const S = BKS; if (!S) return; const to = bkNorm(S.page + d * S.cols); if (to !== S.page) bkShow(to, d > 0 ? "n" : "p"); };

/* ----- Messen und Seiten füllen ----- */
function bkLayout(pos) {
  const S = BKS, root = S.root, desk = root.querySelector(".bk-desk"), sp = root.querySelector("#bk_spread");
  S.cols = desk.clientWidth >= 940 ? 2 : 1; sp.classList.toggle("single", S.cols === 1);
  sp.innerHTML = S.cols === 2 ? '<div class="bk-page l"><div class="bk-rh"></div><div class="bk-body"></div><div class="bk-pn">0</div></div><div class="bk-page r"><div class="bk-rh"></div><div class="bk-body"></div><div class="bk-pn">0</div></div>' : '<div class="bk-page"><div class="bk-rh"></div><div class="bk-body"></div><div class="bk-pn">0</div></div>';
  const body = sp.querySelector(".bk-page:last-child .bk-body"), cs = getComputedStyle(body);
  const H = Math.max(200, Math.floor(body.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)) - 4);
  const m = document.createElement("div"); m.className = "bk-body bk-measure"; m.style.width = body.offsetWidth + "px"; m.style.padding = cs.padding; root.appendChild(m);
  const parts = S.parts.map(p => { m.innerHTML = p.blocks.map((b, i) => '<div class="bk-b" data-i="' + i + '">' + b + '</div>').join(""); bkBindInteractive(m); return { id: p.id, opener: p.opener, heights: [...m.children].map(el => el.offsetHeight) }; });
  m.remove();
  S.lay = BK.layout(parts, H, { pageOffset: 2, parity: S.cols === 2 }); S.H = H;
  bkShow(bkPageOf(pos), null);
}

function bindBuch() {
  const root = document.getElementById("bk"); if (!root) return; document.body.classList.add("focus");
  const c = kursById(root.dataset.id); if (!c) return;
  const S = BKS = { c, root, parts: bkParts(c), cols: 1, page: 1, lay: null, H: 0 };
  const key = "lc_buch_" + c.id; let saved = null; try { saved = JSON.parse(localStorage.getItem(key)); } catch (e) { }
  const q = $id => root.querySelector($id);
  root.querySelectorAll("[data-bkturn]").forEach(b => b.onclick = () => bkTurn(+b.dataset.bkturn));
  q("#bk_slider").onchange = e => bkShow(+e.target.value, +e.target.value >= S.page ? "n" : "p");
  const dr = q("#bk_drawer"), closeDr = () => dr.classList.remove("open");
  q("#bk_toc").onclick = () => { const b = q("#bk_dbody"); b.innerHTML = bkToc(); bkBindGo(b); dr.classList.add("open"); };
  root.querySelectorAll("[data-bkclose]").forEach(b => b.onclick = closeDr);
  document.onkeydown = e => { if (!tasteFrei(e) || /INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || "") && e.target.type !== "range") return; if (e.key === "ArrowRight") bkTurn(1); else if (e.key === "ArrowLeft") bkTurn(-1); else if (e.key === "Escape") closeDr(); };
  let sx = 0, sy = 0, ok = false; const desk = q(".bk-desk");
  desk.ontouchstart = e => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; ok = e.touches.length === 1 && !e.target.closest("input,textarea,select,.ku-tw,.ku-fig,svg"); };
  desk.ontouchend = e => { if (!ok) return; const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy; if (Math.abs(dx) > 70 && Math.abs(dy) < 50) bkTurn(dx < 0 ? 1 : -1); };
  const anchor = ROUTE.query.p; let pos = saved && saved.pid ? saved : { pid: "inhalt" };
  bkLayout(pos);
  if (anchor) { bkGo(anchor); history.replaceState(null, "", location.pathname + location.search + "#/buch/" + encodeURIComponent(c.id) + (ROUTE.query.z ? "?z=" + encodeURIComponent(ROUTE.query.z) : "")); }   // z: Weg zurück zur Trainings-Aufgabe
  if (!window.__bkResizeBound) { window.__bkResizeBound = true; window.addEventListener("resize", debounce(() => { const s = BKS; if (!s || !s.root.isConnected) return; bkLayout(bkPosOf(s.page)); }, 250)); }
}

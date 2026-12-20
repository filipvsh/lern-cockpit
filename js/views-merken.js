/* =====================================================================
   LERN-COCKPIT · GEMERKTE AUFGABEN (Anzeige)
   #/gemerkt/<kursId>   Liste nach Themenbereich: Notiz, „Text kopieren“ zum Einfügen im Chat, „Verstanden“
   mrBtn + mrWrap       Knopf „Merken“ und das Feld darunter – an jeder Teilaufgabe im Klausurtraining und an jeder Aufgabe im Buch
   Stand: einstellungen.kurs_merk (Aufbau und Texte: js/merken.js, MR)
   ===================================================================== */
const mrMap = () => setting("kurs_merk", {}) || {};
const mrAll = c => MR.list(c, mrMap());
const mrHref = c => "#/gemerkt/" + c.id;
const mrDatum = c => c.datum ? c.datum.split("-").reverse().join(".") : "";
const MR_WEG = {};   // eben Entferntes: „Rückgängig“ und nochmal „Merken“ holen Notiz und Antwort zurück
/** upd = Felder ändern/anlegen, null = von der Liste nehmen */
function mrSet(key, upd) {
  const m = Object.assign({}, mrMap());
  if (upd) m[key] = Object.assign({ d: todayISO() }, m[key] || MR_WEG[key] || {}, upd); else { if (m[key]) MR_WEG[key] = m[key]; delete m[key]; }
  return setSetting("kurs_merk", m);
}
const mrBtn = key => { const on = !!mrMap()[key]; return '<button type="button" class="mr-b' + (on ? " on" : "") + '" data-mr="' + esc(key) + '" aria-pressed="' + on + '"><span aria-hidden="true">🔖</span><b>' + (on ? "Gemerkt" : "Merken") + '</b></button>'; };
const mrNotiz = (key, n) => '<label class="mr-n"><span>Was verstehst du nicht? <i>Kannst du auch leer lassen.</i></span><textarea rows="2" data-mrn="' + esc(key) + '" placeholder="z. B. Warum hilft mir hier die Mittellinie?">' + esc(n || "") + '</textarea></label>';
function mrPanel(c, key) {
  const e = mrMap()[key], x = e && MR.info(c, key); if (!x) return "";
  return '<div class="mr-p"><div class="mr-t">Gemerkt unter <b>' + esc(x.bereich) + '</b>: ' + esc(x.thema) + '</div>' + mrNotiz(key, e.n) +
    '<div class="mr-a"><button type="button" class="btn sm primary" data-mrc="' + esc(key) + '">📋 Text kopieren</button><a class="btn sm" href="' + mrHref(c) + '">Alle gemerkten ansehen (' + mrAll(c).length + ')</a></div><p class="mr-h">Füg den kopierten Text im Chat mit Claude ein. Dort bekommst du die Aufgabe erklärt.</p></div>';
}
const mrWrap = (c, key) => '<div class="mr-w" data-mrw="' + esc(key) + '">' + mrPanel(c, key) + '</div>';

/** Text in die Zwischenablage; klappt das nicht, geht ein Fenster mit markiertem Text auf */
async function mrKopiere(text, btn) {
  let ok = false;
  try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); ok = true; } } catch (e) { }
  if (!ok) { const t = document.createElement("textarea"); t.value = text; t.setAttribute("readonly", ""); t.style.cssText = "position:fixed;left:-9999px;top:0;font-size:16px"; document.body.appendChild(t); t.select(); t.setSelectionRange(0, text.length); try { ok = document.execCommand("copy"); } catch (e) { } t.remove(); }
  if (ok) { toast("✓ Kopiert. Jetzt im Chat mit Claude einfügen."); if (btn) { const alt = btn.dataset.alt || (btn.dataset.alt = btn.innerHTML); btn.innerHTML = "✓ Kopiert"; clearTimeout(btn._t); btn._t = setTimeout(() => { btn.innerHTML = alt; }, 2500); } return true; }
  openModal("Text kopieren", '<p class="hint" style="margin-bottom:var(--s3)">Automatisch ging es nicht. Tipp in den Text, wähl alles aus und kopier ihn.</p><textarea id="mr_txt" readonly rows="12" style="width:100%">' + esc(text) + '</textarea>', '<button class="btn primary" id="mr_ok">Fertig</button>', () => { document.getElementById("mr_ok").onclick = closeModal; const t = document.getElementById("mr_txt"); t.focus(); t.select(); });
  return false;
}

/** Knöpfe, Notizen und „Text kopieren“ in root anschließen. antwort(key) → was gerade eingetippt ist (nur Training) */
function mrBind(root, c, antwort) {
  const feld = key => [...root.querySelectorAll("[data-mrw]")].find(x => x.dataset.mrw === key);
  const innen = el => {   // Feld unter dem Knopf bzw. Zeile in der Liste
    el.querySelectorAll("[data-mrn]").forEach(t => { const sichern = () => { clearTimeout(t._t); const e = mrMap()[t.dataset.mrn]; if (e && (e.n || "") !== t.value.trim()) mrSet(t.dataset.mrn, { n: t.value.trim() }); }; t.oninput = () => { clearTimeout(t._t); t._t = setTimeout(sichern, 700); }; t.onblur = sichern; t._sichern = sichern; });
    el.querySelectorAll("[data-mrc]").forEach(b => b.onclick = () => { root.querySelectorAll("[data-mrn]").forEach(t => t._sichern && t._sichern()); const l = mrAll(c).filter(x => x.key === b.dataset.mrc); if (l.length) mrKopiere(MR.text(c, l, mrDatum(c)), b); });
  };
  const zeige = (b, an) => { b.classList.toggle("on", an); b.setAttribute("aria-pressed", an); b.querySelector("b").textContent = an ? "Gemerkt" : "Merken"; };
  // Das Buch hält seine Seiten als fertigen Text bereit: Knopf und Feld auf den aktuellen Stand bringen
  root.querySelectorAll("[data-mr]").forEach(b => { const an = !!mrMap()[b.dataset.mr], w = feld(b.dataset.mr); if (an !== b.classList.contains("on")) zeige(b, an); if (w && an !== !!w.firstChild) w.innerHTML = mrPanel(c, b.dataset.mr); });
  root.querySelectorAll("[data-mr]").forEach(b => b.onclick = () => {
    const key = b.dataset.mr, an = !mrMap()[key], x = MR.info(c, key); if (!x) return;
    if (an) { const a = antwort ? antwort(key) : ""; mrSet(key, a ? { a } : {}); toast("🔖 Gemerkt: " + x.bereich); } else mrSet(key, null);
    zeige(b, an);
    const w = feld(key); if (w) { w.innerHTML = mrPanel(c, key); innen(w); }
  });
  innen(root);
}

/* ---------- Hinweise auf die Liste: Übersicht des Trainings, Klausur-Seite, Kapitelliste im Buch ---------- */
const mrBereiche = l => MR.gruppen(l).map(g => g.bereich + (g.l.length > 1 ? " (" + g.l.length + ")" : "")).join(", ");
function mrLink(c) { const l = mrAll(c); return l.length ? '<a class="card mr-link" href="' + mrHref(c) + '"><span class="i">🔖</span><span class="tx"><b>' + plural(l.length, "gemerkte Aufgabe", "gemerkte Aufgaben") + '</b><small>' + esc(mrBereiche(l)) + '</small></span><span class="chev">' + ICO.chev + '</span></a>' : ""; }

/* =====================================================================
   Liste
   ===================================================================== */
V.gemerkt = () => {
  if (!STATE.loaded) return pageHead("Gemerkte Aufgaben");
  const c = kursById(ROUTE.sub || ""); if (!c) { location.hash = "#/faecher"; return ""; }
  const l = mrAll(c), kl = c.klausur_id ? klById(c.klausur_id) : null, tr = TR.has(c);
  let h = '<a class="backlink" href="' + (tr ? trHref(c) : kl ? "#/klausur/" + esc(kl.id) : "#/kurs/" + c.id) + '">' + ICO.back + (tr ? esc(c.training.titel) : esc(c.fach)) + '</a><div class="mr-hero"><div class="eyebrow">' + esc(c.fach) + '</div><h1 class="t-large">Gemerkte Aufgaben</h1>';
  if (!l.length) return h + '</div><div class="card mr-leer"><p><b>Hier ist noch nichts.</b></p><p>Wenn du eine Aufgabe nicht verstehst, tipp dort auf <span class="mr-b">🔖 <b>Merken</b></span>. Dann steht sie hier, sortiert nach Themenbereich, und du kannst einen fertigen Text für Claude kopieren.</p></div>';
  h += '<p>' + (l.length === 1 ? "Eine Aufgabe" : l.length + " Aufgaben") + ' zum Nachfragen. ' + (MR.gruppen(l).length === 1 ? "Themenbereich: " : "Themenbereiche: ") + '<b>' + esc(mrBereiche(l)) + '</b></p></div>' +
    '<div class="card mr-so"><ol><li><b>Text kopieren</b></li><li><b>Im Chat mit Claude einfügen</b></li><li><b>Danach die Aufgabe nochmal machen</b></li></ol>' + (l.length > 1 ? '<button type="button" class="btn primary lg" id="mr_alle">📋 Alle ' + l.length + ' als Text kopieren</button>' : '') + '</div>';
  MR.gruppen(l).forEach(g => { h += '<h2 class="mr-g">' + esc(g.bereich) + '<span>' + plural(g.l.length, "Aufgabe", "Aufgaben") + '</span></h2>' + g.l.map(x => mrZeile(c, x)).join(""); });
  return h;
};
function mrZeile(c, x) {
  const q = x.frage.replace(/\s+/g, " "), wo = x.art === "t" ? "Aufgabe " + x.nr + ", Teil " + x.teil + " · " + x.quelle : x.quelle;
  return '<article class="card mr-z" data-mrz="' + esc(x.key) + '"><h3>' + esc(x.thema) + '</h3><p class="wo">' + esc(wo) + '</p><p class="q">' + esc(q.length > 190 ? q.slice(0, 180).replace(/\s\S*$/, "") + " …" : q) + '</p>' + (x.a ? '<p class="a">Deine Eingabe: <b>' + esc(x.a) + '</b></p>' : '') + mrNotiz(x.key, x.n) +
    '<div class="mr-a"><button type="button" class="btn sm primary" data-mrc="' + esc(x.key) + '">📋 Text kopieren</button><a class="btn sm" href="' + esc(x.ort) + '">Zur Aufgabe</a><button type="button" class="btn sm" data-mrv>✓ Verstanden</button></div></article>';
}
function bindGemerkt() {
  const c = kursById(ROUTE.sub || ""), root = document.getElementById("view"); if (!c) return;
  mrBind(root, c);
  const alle = document.getElementById("mr_alle"); if (alle) alle.onclick = () => { root.querySelectorAll("[data-mrn]").forEach(t => t._sichern && t._sichern()); mrKopiere(MR.text(c, mrAll(c), mrDatum(c)), alle); };
  root.querySelectorAll("[data-mrv]").forEach(b => b.onclick = () => {
    const z = b.closest("[data-mrz]"), key = z.dataset.mrz, t = z.querySelector("h3").textContent; z.querySelectorAll("[data-mrn]").forEach(n => n._sichern && n._sichern()); mrSet(key, null);
    z.outerHTML = '<div class="mr-weg" data-mrr="' + esc(key) + '"><span>✓ Verstanden: ' + esc(t) + '</span><button type="button">Rückgängig</button></div>';
    const r = [...root.querySelectorAll("[data-mrr]")].find(y => y.dataset.mrr === key); r.querySelector("button").onclick = () => { mrSet(key, {}); route(); };
  });
}

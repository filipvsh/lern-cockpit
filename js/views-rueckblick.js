/* =====================================================================
   LERN-COCKPIT · RÜCKBLICK auf eine geschriebene Klausur
   Steht an Stelle von „Klausur abgehakt“ auf #/klausur/<id>:
   Note, Lernplan von damals, Zusammenfassung (aus „Wiederholung“) und Fehler.
   Es werden nur Daten gezeigt, die es wirklich gibt – sonst steht da ehrlich, dass nichts gespeichert ist.
   ===================================================================== */
function kmRueckblick(k) {
  const co = typeof kursOfFach === "function" ? kursOfFach(k.fach, k.id) : null;
  const kurs = co && co.klausur_id === k.id ? co : null;   // Kurs, der für genau diese Klausur gebaut wurde
  const wl = typeof wdAll === "function" ? wdAll().entries : [];
  const wd = wl.find(w => w.klausur_id === k.id) || wl.find(w => w.fach === k.fach && w.datum === k.datum);
  const note = k.punkte != null ? (PT_NOTE[k.punkte] || "") : "";
  const head = '<a class="backlink" href="#/fach/' + encodeURIComponent(k.fach) + '">' + ICO.back + esc(k.fach) + '</a><div class="km-hero"><div style="min-width:0"><div class="eyebrow"><span class="dot" style="background:' + fcol(k.fach) + ';margin-right:6px"></span>Klausur' + (k.nr ? " Nr. " + k.nr : "") + ' · ' + esc(fmtDL(k.datum)) + ' · geschrieben</div><h1 class="t-large">' + esc(k.fach) + '</h1><p class="t-callout">' + esc(klTitle(k)) + '</p></div></div>';
  const noteCard = '<div class="card rb-note"><div>' + (k.punkte != null ? '<div class="rb-big">' + k.punkte + '<small>Punkte</small></div>' : '<div class="rb-big">–</div>') + '</div><div><h2>' + (k.punkte != null ? "Note " + esc(note) : "Note noch offen") + '</h2><div class="t-sub">' + (k.punkte != null ? "Gespeichert in deinen Noten." : "Sobald du die Klausur zurückbekommst, trag die Note ein.") + '</div>' +
    '<div class="rb-acts">' + (k.punkte == null ? '<button class="btn primary sm" id="rb_note">Note eintragen</button>' : '<button class="btn sm" id="rb_note">Note ändern</button><a class="btn sm" href="#/noten">Zu den Noten</a>') + '<a class="btn sm" href="#/lernplan/' + esc(k.id) + '">Alle Angaben</a></div></div></div>';
  // Lernplan von damals: Plan des Kurses (nur wenn er zu dieser Klausur gehört), sonst die Checkliste mit abgehakten Tagen
  let plan = "";
  if (kurs && kurs.plan && kurs.plan.length) plan = kurs.plan.map(p => '<details class="rb-day"><summary><b>' + esc(fmtDL(p.d)) + '</b><span>' + esc(p.title) + '</span></summary><ul>' + p.tasks.map(t => '<li>' + kuMd(t.t) + '</li>').join("") + '</ul></details>').join("");
  else { const c = typeof klCheck === "function" ? klCheck(k.id) : null; if (c && c.plan && c.plan.length) plan = c.plan.map(p => { const done = c.planDone || {}; return '<details class="rb-day"><summary><b>' + esc(fmtDL(p.d)) + '</b><span>' + esc(p.title || "") + '</span></summary><ul>' + (p.tasks || []).map((t, j) => '<li class="' + (done[p.d + "|" + j] ? "ok" : "") + '">' + kuMd(typeof t === "string" ? t : t.t || "") + '</li>').join("") + '</ul></details>'; }).join(""); }
  const themen = ((k.themen && k.themen.length ? k.themen : (wd && wd.themen) || []).map(x => typeof x === "string" ? x : (x.titel || x.text || x.t || "")).filter(Boolean));
  const planCard = '<div class="card rb-plan"><h2>📅 Lernplan von damals</h2>' + (plan || '<div class="t-sub">Zu dieser Klausur ist kein Lernplan gespeichert.</div>') + (themen.length ? '<h3 class="t-sub" style="margin:12px 0 4px">Themen damals</h3><ul class="rb-fehler">' + themen.map(x => '<li>' + esc(x.length > 140 ? x.slice(0, 140) + " …" : x) + '</li>').join("") + '</ul>' : '') + '</div>';
  const sumCard = '<div class="card rb-sum"><h2>📝 Zusammenfassung</h2>' + (wd ? (wd.fazit ? '<p>' + kuMd(wd.fazit) + '</p>' : '') + (wd.fehler && wd.fehler.length ? '<p class="t-sub">' + plural(wd.fehler.length, "Fehler", "Fehler") + ' nachbereitet' + (wd.muster && wd.muster.length ? " · " + plural(wd.muster.length, "Muster", "Muster") : "") + '.</p>' : '') + '<div class="rb-acts"><a class="btn sm" href="#/wiederholung/' + esc(wd.id) + '">Ganze Nachbereitung öffnen</a></div>'
    : '<div class="t-sub">Zu dieser Klausur gibt es noch keine Nachbereitung.</div><div class="rb-acts"><a class="btn sm" href="#/wiederholung">Nachbereitung anlegen</a></div>') + '</div>';
  const errs = typeof fehlerOf === "function" ? fehlerOf(k.fach).length : 0;
  const more = '<div class="rb-acts">' + (kurs && buchOn(kurs) ? '<a class="btn" href="#/buch/' + kurs.id + '">📚 Lernbuch öffnen</a>' : kurs ? '<a class="btn" href="#/kurs/' + kurs.id + '">📚 Lernkurs öffnen</a>' : '') + (errs ? '<a class="btn" href="#/fehler?fach=' + encodeURIComponent(k.fach) + '">📕 Fehlerheft (' + errs + ')</a>' : '') + '<a class="btn" href="#/fach/' + encodeURIComponent(k.fach) + '">Zurück zum Fach</a></div>';
  return head + '<div class="rb-grid">' + noteCard + sumCard + '</div>' + planCard + more;
}

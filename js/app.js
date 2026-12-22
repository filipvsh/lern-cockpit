/* =====================================================================
   LERN-COCKPIT · APP
   Anmeldung, Dashboard, Vokabeln, Trainer-Start, Router und Start.
   Lernplan, KI, Fortschritt und Einstellungen: js/views-learn.js
   ===================================================================== */

/* ---------- kleine Helfer ---------- */
function fmtClock(ms) { const t = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60; return (h ? h + ":" + two(m) : m) + ":" + two(s); }
function setLast(o) { lsSet("lc_last", Object.assign({}, o, { ts: Date.now() })); }
const agoText = d => d == null ? "noch nie" : d === 0 ? "heute" : d === 1 ? "gestern" : "vor " + d + " Tagen";
const engineReady = () => STATE.engine === "ready";
function masteryBadge(score, attempts) {
  if (score == null) return '<span class="t-sub">Neu</span>';
  return progBar(score, score < 60 ? "o" : "") + '<span class="pct">' + score + ' %</span>';
}
const dirPref = colId => (lsGet("lc_vokdir3", {}) || {})[colId || "all"] || "forward";
const setDirPref = (colId, d) => { const m = lsGet("lc_vokdir3", {}) || {}; m[colId || "all"] = d; lsSet("lc_vokdir3", m); };
function netNotice() {
  const n = Api.pending, failed = Api.failed().length, at = STATE.syncedAt || STATE.snapshotAt;
  if (STATE.offline) return '<div class="notice"><span class="dot" style="background:var(--orange)"></span><span><b>Offline.</b> ' + (at ? "Stand " + (sameDay(at) ? "von" : "vom " + fmtD(isoLocal(new Date(at))) + ",") + " " + new Date(at).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) + " Uhr. " : "") + 'Du kannst weiterlernen, alles wird nachgereicht.</span><button class="btn sm" onclick="init()">Verbinden</button></div>';
  if (n) return '<div class="notice"><span class="spinner"></span><span>' + plural(n, "Änderung wird", "Änderungen werden") + ' synchronisiert …</span></div>';
  if (SP.weg && spZahl()) return '<div class="notice"><span class="dot" style="background:var(--orange)"></span><span>' + plural(spZahl(), "Änderung liegt", "Änderungen liegen") + ' sicher auf diesem Gerät und ' + (spZahl() === 1 ? "wird" : "werden") + ' nachgereicht, sobald wieder Netz da ist.</span></div>';
  if (failed) return '<div class="notice"><span class="dot" style="background:var(--red)"></span><span>' + plural(failed, "Änderung konnte", "Änderungen konnten") + ' nicht gespeichert werden.</span><a class="btn sm" href="#/einstellungen">Details</a></div>';
  return "";
}

/* =====================================================================
   ANMELDUNG
   ===================================================================== */
let AUTH_MODE = "login";
V.auth = () => {
  const m = AUTH_MODE;
  const title = m === "signup" ? "Konto erstellen" : m === "reset" ? "Passwort zurücksetzen" : m === "newpw" ? "Neues Passwort" : "Anmelden";
  const sub = m === "signup" ? "Dein Lernstand wird in deinem Konto gespeichert – nur du kannst ihn sehen." : m === "reset" ? "Wir schicken dir einen Link per E-Mail." : m === "newpw" ? "Wähle ein neues Passwort für dein Konto." : "Melde dich an, um weiterzulernen. Hast du einen Zugangslink? Dann öffne einfach den – ohne Anmeldung.";
  return '<div class="auth"><div class="auth-card"><div class="brand" style="padding:0 0 var(--s6)"><div><b>Lern-Cockpit</b></div></div><h1 class="t-title">' + title + '</h1><p class="t-callout" style="margin:6px 0 var(--s6)">' + sub + '</p>' +
    '<form id="auth_form" class="form" novalidate>' +
    (m === "signup" ? '<label class="fld">Name<input id="a_name" autocomplete="name" placeholder="Filip"></label>' : '') +
    (m !== "newpw" ? '<label class="fld">E-Mail<input id="a_mail" type="email" autocomplete="email" required></label>' : '') +
    (m !== "reset" ? '<label class="fld">Passwort<input id="a_pw" type="password" autocomplete="' + (m === "login" ? "current-password" : "new-password") + '" minlength="8" required></label>' : '') +
    '<div class="err" id="a_err" role="alert"></div>' +
    '<button class="btn primary lg wide" id="a_go" type="submit">' + (m === "signup" ? "Konto erstellen" : m === "reset" ? "Link senden" : m === "newpw" ? "Passwort speichern" : "Anmelden") + '</button></form>' +
    '<div class="auth-links">' + (m === "login" ? '<button class="btn plain sm" data-am="reset">Passwort vergessen?</button><button class="btn plain sm" data-am="signup">Konto erstellen</button>' : m === "newpw" ? '' : '<button class="btn plain sm" data-am="login">Zur Anmeldung</button>') + '</div></div></div>';
};
function bindAuth() {
  document.body.classList.add("focus");
  document.querySelectorAll("[data-am]").forEach(b => b.onclick = () => { AUTH_MODE = b.dataset.am; route(); });
  const f = document.getElementById("auth_form"); const err = document.getElementById("a_err"); const go = document.getElementById("a_go");
  const first = f.querySelector("input"); if (first) fokus(first);
  f.onsubmit = async e => {
    e.preventDefault(); err.textContent = "";
    const mail = val("a_mail"), pw = (document.getElementById("a_pw") || {}).value || "";
    if (AUTH_MODE !== "newpw" && !/^\S+@\S+\.\S+$/.test(mail)) { err.textContent = "Bitte gib eine gültige E-Mail-Adresse ein."; return; }
    if (AUTH_MODE !== "reset" && pw.length < 8) { err.textContent = "Das Passwort braucht mindestens 8 Zeichen."; return; }
    go.classList.add("loading");
    try {
      if (AUTH_MODE === "login") { await Api.signIn(mail, pw); await init(); return; }
      if (AUTH_MODE === "signup") { const r = await Api.signUp(mail, pw, val("a_name")); if (r.confirm) { AUTH_MODE = "login"; route(); toast("Fast geschafft: Bestätige deine E-Mail über den Link im Postfach."); return; } await init(); return; }
      if (AUTH_MODE === "reset") { await Api.recover(mail); AUTH_MODE = "login"; route(); toast("Wenn ein Konto existiert, ist der Link unterwegs."); return; }
      if (AUTH_MODE === "newpw") { await Api.updatePassword(pw); AUTH_MODE = "login"; toast("Passwort geändert"); await init(); return; }
    } catch (ex) { err.textContent = ex.message; go.classList.remove("loading"); }
  };
}
function setupCard() {
  return '<div class="card"><h2>Lern-Engine einrichten</h2><p class="hint" style="margin-bottom:var(--s4)">Lernstand, Trainer, Lernplan und KI brauchen einmalig ein Datenbank-Update. Bis dahin funktionieren Aufgaben, Stundenplan, Noten und Infos wie gewohnt.</p><ol class="steps"><li>Supabase öffnen → <b>SQL Editor</b> → <b>New query</b></li><li>Inhalt von <code>supabase/migrations/003_learning_engine.sql</code> einfügen → <b>Run</b></li><li>Diese Seite neu laden und ein Konto anlegen – deine bisherigen Daten werden automatisch übernommen.</li></ol><p class="hint" style="margin-top:var(--s4)">Die vollständige Anleitung (inkl. KI und Absicherung) steht in <code>docs/SETUP.md</code>.</p><button class="btn primary" style="margin-top:var(--s4)" onclick="init()">Neu prüfen</button></div>';
}

/* =====================================================================
   DASHBOARD · „Was ist für mich jetzt wichtig?“
   ===================================================================== */
function continueItem() {
  if (tsActive()) return { kind: "session", title: TS.label, crumb: modeName(), href: "#/trainer/session", sub: TS.status === "paused" ? "Pausiert · " + fmtClock(Engine.elapsedMs(TS, Date.now())) : "Läuft seit " + fmtClock(Engine.elapsedMs(TS, Date.now())) };
  // Anstehender Vokabeltest mit offenem Tagespensum geht vor
  const vt = upcomingTests().filter(k => daysUntil(k.datum) <= 7 && testQueueOf(k).length)[0];
  if (vt) { const st = testStatusOf(vt); const n = testQueueOf(vt).length;
    return { kind: "test", title: vtName(vt), crumb: vt.fach + " · Vokabeltest " + whenText(daysUntil(vt.datum)), m: { score: st.expected }, reasons: [plural(n, "Wort", "Wörter") + " für heute", st.expected == null ? "noch nicht begonnen" : "erwartet " + st.expected + " % im Test"], start: { mode: "test", exam_id: vt.id, planKey: "test:" + vt.id } }; }
  const last = lsGet("lc_last", null);
  if (last && last.kind === "subtopic") {
    const st = subById(last.sub); const ex = st && examOfSub(st); const m = st && masteryOf(st.id);
    if (st && (!ex || (daysUntil(ex.datum) >= 0 && ex.punkte == null)) && (m.score == null || m.score < 85))
      return { kind: "subtopic", st, ex, m, title: st.title, crumb: (ex ? ex.fach + " · " : "") + (topicById(st.topic_id) || {}).title, resumed: true, start: { mode: "topic", subtopic_id: st.id } };
  }
  const p = priorities()[0];
  if (p) return { kind: "subtopic", st: p.subtopic, ex: p.exam, m: masteryOf(p.subtopic.id), title: p.subtopic.title, crumb: (p.exam ? p.exam.fach + " · " : "") + p.topic.title, reasons: p.reasons, start: { mode: "topic", subtopic_id: p.subtopic.id } };
  const due = vocabDue().reduce((a, x) => a + x.count, 0);
  if (due) return { kind: "vocab", title: plural(due, "fällige Vokabel", "fällige Vokabeln"), crumb: "Vokabeln · Wiederholung nach Plan", start: { mode: "vocab", count: 30 } };
  return null;
}
function contCard(c) {
  if (!c) {
    const next = upcomingKL()[0];
    return '<div class="card cont"><div><div class="label">' + ICO.play + 'Als Nächstes</div><h3>' + (next ? "Lege Themen für " + esc(next.fach) + " an" : "Lege deine nächste Prüfung an") + '</h3><p class="t-callout" style="margin-top:6px">Aus Prüfung, Themen und Unterthemen entsteht dein Lernplan.</p></div><div class="cont-foot"><a class="btn primary lg" href="#/lernplan' + (next ? "/" + esc(next.id) : "") + '">Lernplan öffnen</a></div></div>';
  }
  if (c.kind === "session") return '<div class="card cont"><div><div class="label">' + ICO.play + 'Weitermachen</div><div class="crumb"><b>' + esc(c.crumb) + '</b></div><h3>' + esc(c.title) + '</h3></div><div class="cont-foot"><a class="btn primary lg" href="' + c.href + '">Fortsetzen</a><span class="t-sub">' + esc(c.sub) + ' · deine Antworten sind gespeichert</span></div></div>';
  const ringHtml = c.m ? (c.m.score == null ? ring(0, 76, 7, "Neu") : ring(c.m.score / 100, 76, 7, c.m.score + "%")) : "";
  const why = c.resumed ? "Hier hast du zuletzt aufgehört" + (c.m && c.m.lastAt ? " (" + agoText(c.m.daysSince) + ")" : "") + "." : c.reasons ? "Empfohlen: " + c.reasons.join(" · ") : "";
  return '<div class="card cont"><div><div class="label">' + ICO.play + (c.resumed ? "Weiterlernen" : "Empfohlen als Nächstes") + '</div><div class="cont-top"><div style="min-width:0"><div class="crumb"><b>' + esc(c.crumb) + '</b></div><h3>' + esc(c.title) + '</h3></div>' + ringHtml + '</div></div><div class="cont-foot"><button class="btn primary lg" id="cont_go">Weiterlernen</button><span class="t-sub">' + esc(why) + '</span></div></div>';
}
function planList(plan) {
  if (!plan.items.length) return '<div class="card">' + emptyState("check", "Heute ist nichts geplant", ES.subtopics.length ? "Keine fälligen Vokabeln und keine Prüfung in den nächsten 60 Tagen." : "Lege im Lernplan Prüfungen mit Themen an – dann entsteht hier dein Tagesplan.", '<a class="btn sm" href="#/lernplan">Lernplan</a>') + '</div>';
  const done = plan.items.filter(i => i.done).length;
  return '<div class="list">' + plan.items.map((it, i) => '<div class="li' + (it.done ? " done" : "") + '" style="--li-inset:66px"><span class="ico' + (it.done ? "" : " accent") + '">' + (it.done ? ICO.check : ICO[it.kind === "vocab" || it.kind === "test" ? "vokabeln" : it.kind === "errors" ? "target" : "lernplan"]) + '</span><div class="li-main"><div class="li-title">' + esc(it.title) + '</div><div class="li-sub">' + esc(it.sub || "") + (it.reasons && it.reasons.length && it.kind === "subtopic" ? " · " + esc(it.reasons.slice(0, 2).join(" · ")) : "") + '</div></div><span class="li-trail">' + (it.doneMin ? it.doneMin + "/" : "") + it.minutes + ' Min.' + (it.done ? "" : '<button class="btn sm" data-plan="' + i + '">Starten</button>') + '</span></div>').join("") +
    '<div class="list-foot plan-foot"><span class="t-sub">' + done + ' von ' + plan.items.length + ' erledigt · Budget ' + plan.budget + ' Min.</span>' + (done < plan.items.length ? '<button class="btn primary sm" id="plan_go">' + ICO.play + 'Training starten</button>' : '') + '</div></div>';
}
/** Bis wann ist etwas „gleich“ fällig? Bis zum nächsten Schultag: am Freitag also bis Montag, am letzten Schultag bis nach den Ferien.
    In den Ferien selbst nur bis morgen, bis die Schule fast wieder anfängt. */
function hwBis() { const t = todayISO(), n = naechsterSchultag(); return n && n.iso > t && (n.i <= 4 || !schulfrei(t)) ? n.iso : addDays(t, 1); }
function hwToday() {
  const bis = hwBis(), list = openHW().filter(h => h.faellig && h.faellig <= bis);
  if (!list.length) return "";
  return '<div class="list">' + list.slice(0, 6).map(h => { const d = daysUntil(h.faellig); return '<div class="li" style="--li-inset:66px"><span style="width:34px;display:flex;justify-content:center;flex:0 0 auto"><button class="check" data-done="' + esc(h.id) + '" aria-label="Erledigt"></button></span><div class="li-main"><div class="li-title">' + esc(h.aufgabe) + '</div><div class="li-sub">' + esc(h.typ === "todo" ? "To-do" : h.fach) + ' · ' + (d < 0 ? '<span class="over">überfällig</span>' : "fällig " + relDay(h.faellig)) + (h.dauer ? " · " + h.dauer + " Min." : "") + '</div></div><span class="dot" style="background:' + (h.typ === "todo" ? "var(--text-3)" : fcol(h.fach)) + '"></span></div>'; }).join("") + '</div>';
}
function weakList(limit) {
  const ws = weakSpots(limit);
  if (!ws.length) return emptyState("target", "Noch keine Schwachstellen erkannt", ES.events.length ? "Alles, was du geübt hast, sitzt bisher ordentlich." : "Noch nicht genug Lernaktivität für eine zuverlässige Einschätzung.").replace('class="empty"', 'class="empty sm"');
  const info = w => w.kind === "subtopic" ? [w.sub, w.errors ? plural(w.errors, "Fehler", "Fehler") + " in 14 Tagen" : "", "zuletzt geübt " + agoText(w.daysSince), (w.mistakes || []).join(", ")].filter(Boolean).join(" · ") : w.sub;
  return ws.map(w => '<a class="weak" href="' + esc(w.href) + '" aria-label="' + esc(w.label) + ' trainieren"><div class="meter' + (w.pct < 60 ? " weak" : "") + '" style="padding:0"><span class="mt-l">' + esc(w.label) + '<span class="mt-s">' + esc(info(w)) + '</span></span><span class="mt-v">' + w.pct + ' %</span>' + progBar(w.pct, w.pct < 60 ? "o" : "") + '</div><span class="chev">' + ICO.chev + '</span></a>').join("");
}
/* ---------------- Start: ganz einfach – 1. Jetzt dran · 2. Schule · 3. Klausuren · 4. Schnell üben · 5. Offenes (Noten, Checklisten) ---------------- */
V.dashboard = () => {
  const name = (Api.user && Api.user.name) || (ES.profile && ES.profile.name) || USER_NAME;
  const date = new Date().toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
  if (!engineReady()) return '<header class="ph"><div><div class="eyebrow">' + esc(date) + '</div><h1 class="t-large">' + greeting() + ', ' + esc(name) + '.</h1></div></header><div class="dsh">' + setupCard() + dashSchool() + '</div>';
  const st = xpStreak(), today = xpToday(), goal = xpGoal(); const risk = streakAtRisk();
  const chip = '<a class="dsh-streak' + (risk ? " risk" : today >= goal ? " done" : "") + '" href="#/fortschritt" title="Serie · XP heute"><span class="fl' + (today ? " lit" : "") + '">🔥</span><b>' + st + '</b><span class="xp">' + today + '/' + goal + ' XP</span></a>';
  const head = '<header class="dsh-h"><div style="min-width:0"><div class="eyebrow">' + esc(date) + '</div><h1>' + greeting() + ', ' + esc(name) + '</h1></div>' + chip + '</header>';
  const push = typeof pushSupported === "function" && pushSupported() && PUSH.checked && !pushOn() ? '<a class="dsh-hint" href="#/einstellungen">🔔 Erinnerungen einschalten – damit deine Serie nicht reißt</a>' : '';
  return netNotice() + dbBanner() + head + '<div class="dsh">' + dashNow() + '<div class="dsh-col">' + dashSchool() + dashQuick() + '</div><div class="dsh-col">' + dashExams() + dashGrades() + dashChecks() + '</div>' + push + '<div class="dsh-ver">Version ' + APP_VERSION + '</div></div>';
};
/** Klausurtag: alles für heute auf einer Karte, bis die Klausur abgehakt ist */
/** Ist die Klausur von heute schon vorbei? Mit Uhrzeit nach ihrer letzten Stunde, ohne nach Schulschluss */
function klVorbei(k) {
  const s = klSlot(k), z = s ? null : tagZeiten(tagPlan(todayISO())), bis = s ? SLOTS[s.s + s.n - 1][1] : z && z.bis, j = new Date();
  return !!bis && j.getHours() * 60 + j.getMinutes() >= toMin(bis);
}
function dashHeute() {
  return kmExams().filter(k => daysUntil(k.datum) === 0).map(k => { const c = kursZu(k), fehlt = mitListe(k).filter(x => !x.done).length;
    if (klVorbei(k)) return '<div class="card dsh-now heute"><div class="dsh-l">Heute</div><h2>' + esc(k.fach) + '-Klausur</h2><p class="t-sub">Hast du sie geschrieben? Dann hak sie hier ab. Danach zeigt die Startseite wieder deinen normalen Plan.</p><button class="btn primary lg wide" data-klfertig="' + esc(k.id) + '">✓ Klausur geschrieben</button></div>';
    return '<div class="card dsh-now heute"><div class="dsh-l">Heute</div><h2>' + esc(k.fach) + '-Klausur</h2><p class="t-sub">' + (klZeit(k) ? esc(klZeit(k)) + '. ' : '') + 'Lies vorher nur noch einmal kurz drüber und fang nichts Neues an.' + (klSlot(k) ? '' : ' Schon geschrieben? Dann hak sie hier ab.') + '</p><div class="dsh-ka">' +
      (c && (c.sheet || []).length ? '<a class="btn lg" href="#/kurs/' + c.id + '?k=merkblatt">📋 Merkblatt</a>' : '') + '<button class="btn lg" data-pack="' + esc(k.id) + '">🎒 Tasche' + (fehlt ? '' : ' ✓') + '</button></div><button class="btn primary lg wide" data-klfertig="' + esc(k.id) + '">✓ Klausur geschrieben</button></div>'; }).join("");
}
/** Angefangene Übung, die schon länger liegt: eine Zeile statt der großen Karte, damit sie den Plan nicht verdeckt */
function dashLiegt() {
  return '<div class="card dsh-alt"><span class="dsh-et"><b>Angefangen: ' + esc(TS.label) + '</b><span class="t-sub">' + (isoLocal(new Date(tsLast())) === todayISO() ? "heute" : "zuletzt am " + esc(fmtDL(isoLocal(new Date(tsLast()))))) + ', deine Antworten sind gespeichert</span></span><span class="dsh-ab"><a class="btn sm" href="#/trainer/session">Weitermachen</a><button class="btn plain sm" data-tsweg>Beenden</button></span></div>';
}
/** 1 · Jetzt dran: genau ein großer Knopf */
const PLAN_KNOPF = { sheet: "Merkblatt öffnen", pack: "Liste zum Abhaken", setup: "Themen festlegen", kurs: "Zum Lernkurs" };
function dashNow() {
  if (tsActive() && !tsLiegt()) return contCard(continueItem());
  const plan = todayPlan(); const items = plan.items; const open = items.filter(i => !i.done); const done = items.length - open.length;
  const vor = (tsActive() ? dashLiegt() : "") + dashHeute(); if (vor && !open.length) return vor;
  return vor + dashPlan(items, open, done);
}
function dashPlan(items, open, done) {
  const steps = items.length ? '<div class="dsh-steps"><div class="dsh-bar"><i style="width:' + Math.round(done / items.length * 100) + '%"></i></div><span class="t-sub">' + done + ' von ' + items.length + ' erledigt</span></div>' : '';
  const morgen = kmExams().find(k => daysUntil(k.datum) === 1);
  if (!open.length && items.length && morgen) return '<div class="card dsh-now done"><div class="dsh-l">Heute</div><h2>Für morgen ist alles bereit</h2><p class="t-sub">Morgen schreibst du ' + esc(morgen.fach) + (klZeit(morgen) ? ' (' + esc(klZeit(morgen)) + ')' : '') + '. Geh früh schlafen, das bringt jetzt am meisten.</p>' + steps + '</div>';
  if (!open.length) return '<div class="card dsh-now done"><div class="dsh-l">Heute</div><h2>' + (items.length ? "Alles geschafft 🎉" : "Heute ist nichts geplant") + '</h2><p class="t-sub">' + (items.length ? "Stark! Wenn du magst: eine kurze Lektion für extra XP." : "Trag deine nächste Klausur ein – dann plant die App für dich.") + '</p>' +
    (gameCards(quickScope()).length >= 4 ? '<button class="btn primary lg wide" data-lektion="' + esc(quickScope()) + '">' + ICO.play + 'Lektion starten</button>' : '<a class="btn primary lg wide" href="#/lernplan">Klausur eintragen</a>') + steps + '</div>';
  const it = open[0], idx = items.indexOf(it);
  const rest = open.slice(1, 4).map(x => '<button class="dsh-next" data-plan="' + items.indexOf(x) + '"><span class="dsh-dot"></span><span class="dsh-nt">' + esc(x.title) + '</span><span class="t-sub">' + x.minutes + ' Min.</span></button>').join("");
  // Merkblatt und Kurs-Tag hakt Filip selbst ab, „Festlegen“ darf warten
  const neben = it.kind === "sheet" || it.kind === "kurs" ? '<button class="btn plain sm" data-planok="' + esc(it.key) + '">✓ Schon erledigt</button>' : it.kind === "setup" && daysUntil(klById(it.exam_id).datum) > 3 ? '<button class="btn plain sm" data-planspaeter="' + esc(it.key) + '">Weiß ich noch nicht, in 3 Tagen wieder fragen</button>' : '';
  const tr = it.kind === "training" ? trainingOf(klById(it.exam_id)) : null, warum = it.exam_id != null && it.reasons && it.reasons[0] && it.kind === "training" ? '<p class="dsh-warum">' + esc(it.reasons[0]) + '</p>' : '';
  return '<div class="card dsh-now"><div class="dsh-l">Jetzt dran</div><h2>' + esc(it.title) + '</h2><p class="t-sub">' + esc(it.sub || "") + ' · ca. ' + Math.max(1, it.minutes - (it.doneMin || 0)) + ' Min.</p>' + warum +
    '<button class="btn primary lg wide" data-plan="' + idx + '">' + (PLAN_KNOPF[it.kind] ? '' : ICO.play) + (PLAN_KNOPF[it.kind] || 'Starten') + '</button>' + (neben ? '<div class="dsh-neben">' + neben + '</div>' : '') + (tr ? trZeitwahl(tr, "Oder nach Zeit:") : '') + (rest ? '<div class="dsh-rest"><div class="dsh-l2">Danach</div>' + rest + '</div>' : '') + steps + '</div>';
}
/** Abgehakte/vergangene Klausuren ohne Note → bis zur Note hier erinnern */
const gradeDue = () => STATE.kl.filter(k => k.datum && k.punkte == null && !isVocabTest(k) && (klDone(k.id) || daysUntil(k.datum) < 0) && daysUntil(k.datum) >= -90).sort((a, b) => a.datum < b.datum ? -1 : 1);
function dashGrades() {
  const ks = gradeDue(); if (!ks.length) return '';
  const zu = ks.length > 2, l = '<div class="dsh-l">Note eintragen' + (zu ? ' <span class="t-sub">' + ks.length + ' Klausuren</span>' : '') + '</div>';   // ab 3 zugeklappt
  return (zu ? '<details class="card dsh-grades"><summary>' + l + '</summary>' : '<div class="card dsh-grades">' + l) + ks.map(k => '<div class="dsh-gr"><span class="dot" style="background:' + fcol(k.fach) + '"></span><span class="dsh-et"><b>' + esc(k.fach) + (k.nr ? " · Klausur Nr. " + k.nr : "") + '</b><span class="t-sub">Klausur vom ' + esc(fmtDL(k.datum)) + ' · zurückbekommen?</span></span><button class="btn sm primary" data-klres="' + esc(k.id) + '">Note</button></div>').join("") + (zu ? '</details>' : '</div>');
}
/** Termin steht, aber noch keine Checkliste → Foto oder eintippen */
function dashChecks() {
  if (typeof klCheck !== "function") return '';
  const ks = kmExams().filter(k => !klCheck(k.id) && daysUntil(k.datum) > 0 && daysUntil(k.datum) <= 35 && !(typeof kursPasst === "function" && kursPasst(k))); if (!ks.length) return '';
  return '<div class="card dsh-checks"><div class="dsh-l">📋 Checkliste fehlt</div><p class="t-sub" style="margin:2px 0 8px">Foto vom Themenzettel oder Punkte eintippen – Claude baut Erklärungen und Übungen.</p>' + ks.slice(0, 4).map(k => '<a class="dsh-gr" href="#/klausur/' + esc(k.id) + '?tab=checkliste"><span class="dot" style="background:' + fcol(k.fach) + '"></span><span class="dsh-et"><b>' + esc(k.fach) + '</b><span class="t-sub">Klausur in ' + plural(daysUntil(k.datum), "Tag", "Tagen") + '</span></span><span class="chev">' + ICO.chev + '</span></a>').join("") + '</div>';
}
/** 2 · Klausuren: Tippen öffnet die Klausur-Seite */
function dashExams() {
  const ks = upcomingKL(); if (!ks.length) return '';
  return '<section class="dsh-sec dsh-kl"><div class="dsh-sh"><h2>Deine Klausuren</h2><a class="shl" href="#/lernplan">Alle</a></div><div class="card tight dsh-exams">' + ks.slice(0, 5).map(k => {
    const d = daysUntil(k.datum); const test = isVocabTest(k); const href = klHref(k);
    const st = test ? { pct: null } : klStand(k), pct = st.pct;
    return '<a class="dsh-ex" href="' + esc(href) + '"><span class="dot" style="background:' + fcol(k.fach) + '"></span><span class="dsh-et"><b>' + esc(k.fach) + (test ? " · Vokabeltest" : "") + '</b><span class="t-sub">' + esc(test ? vtName(k) : klName(k)) + '</span>' +
      (pct != null ? '<span class="dsh-rd"><i style="width:' + pct + '%"></i></span><span class="t-cap">' + esc(st.text) + '</span>' : '') + '</span><span class="dsh-days' + (d <= 3 ? " soon" : "") + '"><b' + (d <= 1 ? ' class="w"' : '') + '>' + (d === 0 ? "heute" : d === 1 ? "morgen" : d) + '</b>' + (d <= 1 ? "" : "Tage") + '</span><span class="chev">' + ICO.chev + '</span></a>'; }).join("") + '</div></section>';
}
/** 3 · Schnell üben: vier große Kacheln */
function dashQuick() {
  const sc = quickScope(); const canLesson = gameCards(sc).length >= 4;
  const tile = (attrs, ico, t, sub) => '<' + (attrs.startsWith("href") ? "a" : "button") + ' class="dsh-tile" ' + attrs + '><span class="dsh-ti">' + ico + '</span><b>' + t + '</b><span class="t-sub">' + sub + '</span></' + (attrs.startsWith("href") ? "a" : "button") + '>';
  return '<section class="dsh-sec dsh-quick"><div class="dsh-sh"><h2>Schnell üben</h2></div><div class="dsh-tiles">' +
    tile('data-dq="vok"', "🗂️", "Vokabeln", "Sprache wählen, los") +
    (canLesson ? tile('data-lektion="' + esc(sc) + '"', "🦉", "Lektion", "Wie Duolingo") : tile('href="#/spiele"', "🦉", "Lektion", "Wie Duolingo")) +
    tile('href="#/spiele"', "🎮", "Spiele", "Kurz zwischendurch") +
    (typeof fehlerAll === "function" && fehlerAll().length ? tile('href="#/fehler"', "📕", "Fehlerheft", plural(fehlerAll().length, "Fehler", "Fehler") + " üben") : tile('href="#/faecher"', "📚", "Fächer", "Alles pro Fach")) + '</div></section>';
}
/** Schule: was bis morgen fertig sein muss, darunter der Stundenplan (heute, nach der letzten Stunde der nächste Schultag) */
function dashSchool() {
  const hw = hwToday(), p = planKarte(), frei = schulfrei(todayISO()), bis = hwBis(), d = daysUntil(bis), n = d < 2 ? "morgen" : d < 7 ? DAYS[wtag(bis)] : fmtDL(bis);
  if (!hw && !p) return '';
  return '<section class="dsh-sec dsh-school"><div class="dsh-sh"><h2>Schule</h2><a class="shl" href="#/aufgaben">Aufgaben</a></div>' + (hw || '<div class="card tight"><div class="t-sub" style="padding:4px 2px">' + (frei ? esc(frei) + ': gerade ist nichts fällig ✓' : 'Keine Hausaufgaben für ' + n + ' ✓') + '</div>' + laterHW(bis) + '</div>') +
    (p ? '<details class="card tight dsh-plan"><summary><span>' + esc(p.titel) + '</span><span class="t-sub">' + esc(p.sub) + '</span></summary>' + p.html + '<a class="hlink" href="#/stundenplan">Ganze Woche ansehen</a></details>' : '') + '</section>';
}
function bindDashboard() {
  if (!engineReady()) return;
  bindLessonCards();
  const c = document.getElementById("cont_go"); if (c) c.onclick = () => { const it = continueItem(); if (it && it.start) startTraining(it.start); };
  const plan = todayPlan();
  document.querySelectorAll("[data-plan]").forEach(b => b.onclick = () => startPlanItem(plan.items[+b.dataset.plan]));
  const vq = document.querySelector('[data-dq="vok"]'); if (vq) vq.onclick = vocabPicker;
  document.querySelectorAll("[data-klres]").forEach(b => b.onclick = () => { const k = klById(b.dataset.klres); if (k) resultModal(k); });
  trRundeBind();
  const klick = (sel, fn) => document.querySelectorAll(sel).forEach(b => b.onclick = () => fn(b));
  klick("[data-planok]", b => { planSetzen(b.dataset.planok, "fertig"); route(); });
  klick("[data-planspaeter]", b => { planSetzen(b.dataset.planspaeter, "spaeter", addDays(todayISO(), 3)); route(); toast("Okay, in 3 Tagen steht es wieder hier."); });
  klick("[data-pack]", b => packModal(klById(b.dataset.pack)));
  klick("[data-klfertig]", async b => { const k = klById(b.dataset.klfertig); if (!k || !klVorbei(k) && !klFrage(k)) return; await markKlDone(k); route(); toast("✓ " + k.fach + "-Klausur geschrieben. Gut gemacht, jetzt ist Pause!"); });
  klick("[data-tsweg]", async () => { await tsFinish("abandoned", true); TS = null; UI = {}; tsSave(); route(); });
}
/** Tasche packen: Liste zum Abhaken. Der Stand steht bei der Klausur (klausuren.mitnehmen) */
function packModal(k) {
  if (!k) return; const items = mitListe(k).map(x => Object.assign({}, x));
  const html = () => items.map((x, i) => '<button type="button" class="pk" role="checkbox" aria-checked="' + !!x.done + '" data-pk="' + i + '"><span class="check' + (x.done ? " done" : "") + '">' + (x.done ? CHECK_SVG : "") + '</span><span>' + esc(x.text) + '</span></button>').join("");
  openModal("Tasche für " + esc(k.fach), '<div id="pk_l">' + html() + '</div>', '<button class="btn primary" id="pk_ok">Fertig</button>', () => {
    const l = document.getElementById("pk_l");
    l.onclick = e => { const b = e.target.closest("[data-pk]"); if (!b) return; const i = +b.dataset.pk; items[i].done = !items[i].done; l.innerHTML = html(); l.querySelector('[data-pk="' + i + '"]').focus(); saveKL(k, { mitnehmen: items.map(x => Object.assign({}, x)) }); route({ still: true }); };
    document.getElementById("pk_ok").onclick = () => { closeModal(); route({ still: true }); };
  });
}
/** Vokabeln: bei einer Sprache direkt los, sonst kurz wählen */
function vocabPicker() {
  const html = vocabLauncher();
  const langs = [...new Set(activeCols().map(c => c.source_language))].filter(l => l && l !== "de");
  if (langs.length === 1 && !Object.keys(GROUPS).some(g => groupPool(g).length)) { startTraining({ mode: "vocab", lang: langs[0], direction: vlDir() }); return; }
  if (!html) { location.hash = "#/vokabeln"; return; }
  openModal("Vokabeln lernen", html.replace('class="card vl-card"', 'class="vl-card in-modal"'), '<a class="btn" href="#/vokabeln" onclick="closeModal()">Alle Sammlungen</a>', () => bindVocabLauncher());
}

/* =====================================================================
   VOKABELN · Sammlungen, Suche, Bearbeiten, Lernrichtung
   ===================================================================== */
let VOK_FILTER = "", VOK_LANG = "";
const colCards = c => cardsOf(c.id);
function colTile(c) {
  const cards = colCards(c); const st = Engine.vocabStats(cards, Date.now());
  return '<a class="tile" href="#/vokabeln/' + esc(c.id) + '">' + (st.due ? '<span class="due" title="fällig">' + st.due + '</span>' : '') + '<div><div class="tn">' + esc(c.name) + '</div><div class="tm">' + plural(st.total, "Karte", "Karten") + (st.fresh ? " · " + st.fresh + " neu" : "") + '</div></div><div class="tf">' + miniStages(cards) + '</div></a>';
}
function vocabRow(v, showCol) {
  const col = colById(v.collection_id); const now = Date.now();
  const status = Engine.isNew(v) ? "noch nicht gelernt" : Engine.isDue(v, now) ? "heute dran" : "wieder am " + new Date(v.next_review_at).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" });
  const st = Engine.stageOf(v);
  return '<button class="vrow" data-editvo="' + esc(v.id) + '"><span class="vt">' + esc(v.begriff) + '</span><span class="vb">' + esc(v.bedeutung) + (showCol && col ? ' <span class="t-cap">· ' + esc(col.name) + '</span>' : '') + '</span><span class="t-cap vstat">' + status + '</span><span class="stage ' + st.key + '" title="' + esc(stageHint(v)) + '">' + st.label + '</span></button>';
}
/** Erklärung der Stufe in Alltagssprache */
function stageHint(v) {
  if (Engine.isNew(v)) return "Noch nicht gelernt";
  const m = Engine.memoryOf(v); const p = Math.round(Engine.recallProbability(v, Date.now()) * 100);
  return "Heute erinnerst du dich mit etwa " + p + " % Wahrscheinlichkeit · stabil für ca. " + Math.round(m.S) + " Tage";
}
const HOWTO = '<details class="card howto"><summary>So lernst du hier – und warum es funktioniert</summary><ol>' +
  '<li><b>Neue Wörter:</b> ansehen, einmal abschreiben, dann <b>3× richtig aus dem Kopf</b> – mit Abstand dazwischen. Danach an späteren Tagen je 1×.</li>' +
  '<li><b>Fehler:</b> Du siehst die richtige Lösung (falsche Buchstaben markiert) und tippst sie einmal ab. Nach ein paar anderen Wörtern kommt es noch einmal – dann ohne Vorlage.</li>' +
  '<li><b>Klares Ende:</b> Eine Runde ist fertig, wenn jedes Wort sein Ziel erreicht hat. Höchstens 10 neue Wörter pro Tag, dann heißt es „Fertig für heute“.</li>' +
  '<li><b>Wiederholung zur richtigen Zeit:</b> Ein Wort kommt wieder, kurz bevor du es vergessen würdest (FSRS). Jedes Mal hält es länger: Lernen → Kurzzeit → Gefestigt → Langzeit.</li>' +
  '<li><b>Verteilt statt gepaukt:</b> Zweimal 10 Minuten an zwei Tagen bringen mehr als 20 Minuten am Stück. Schlaf dazwischen hilft beim Festigen.</li></ol>' +
  '<div class="src">Grundlagen: Karpicke & Roediger 2008 (Abrufen statt Wiederlesen) · Rawson & Dunlosky 2011 (3 richtige Abrufe, dann Wiederholen an späteren Tagen) · Pashler u. a. 2005 (Rückmeldung mit Lösung) · Cepeda u. a. 2008 (Abstände) · FSRS-6, getestet an ~727 Mio. echten Wiederholungen (open-spaced-repetition).</div></details>';
/** Wie viele Wörter auf welcher Gedächtnisstufe – statt eines Durchschnitts in Prozent */
const STAGES = [["new", "Neu"], ["learning", "Lernen"], ["short", "Kurzzeit"], ["mid", "Gefestigt"], ["long", "Langzeit"]];
function stageBar(cards) {
  if (!cards.length) return "";
  const cnt = {}; cards.forEach(v => { const k = Engine.stageOf(v).key; cnt[k] = (cnt[k] || 0) + 1; });
  const sure = (cnt.mid || 0) + (cnt.long || 0);
  return '<div class="stagebar"><div class="sb-head"><b>' + sure + '</b> von ' + cards.length + ' Wörtern sitzen fest<span class="t-sub"> · gefestigt oder Langzeit</span></div>' +
    '<div class="sb-track">' + STAGES.map(([k]) => cnt[k] ? '<i class="' + k + '" style="flex:' + cnt[k] + '" title="' + cnt[k] + '"></i>' : '').join("") + '</div>' +
    '<div class="sb-legend">' + STAGES.map(([k, l]) => '<span><i class="' + k + '"></i>' + l + ' <b>' + (cnt[k] || 0) + '</b></span>').join("") + '</div></div>';
}
function miniStages(cards) {
  if (!cards.length) return '<span class="t-cap">leer</span>';
  const cnt = {}; cards.forEach(v => { const k = Engine.stageOf(v).key; cnt[k] = (cnt[k] || 0) + 1; });
  return '<div class="sb-track mini">' + STAGES.map(([k]) => cnt[k] ? '<i class="' + k + '" style="flex:' + cnt[k] + '"></i>' : '').join("") + '</div><span>' + ((cnt.mid || 0) + (cnt.long || 0)) + ' fest</span>';
}
function lvlDots(m) { const n = Math.round((m || 0) / 20); let h = '<span class="lvl" title="Lernstand ' + (m || 0) + ' %">'; for (let i = 1; i <= 5; i++) h += '<i class="' + (i <= n ? "on" : "") + '"></i>'; return h + '</span>'; }
/* ---------- Ganz einfach: „Vokabeln lernen“ – Sprache tippen, los ---------- */
const VL_DIRS = [["forward", "Wort → Deutsch"], ["reverse", "Deutsch → Wort"], ["both", "Beide ⇄"]];
const vlDir = () => setting("vl_dir", "both");
/** Was hinter dem Knopf steckt. Hat sich viel angesammelt, ist es das Tagespaket (wie im Tagesplan) und nicht der ganze Berg */
function vlSub(pool) {
  const p = vocabPaket(pool), fresh = pool.filter(Engine.isNew).length;
  if (p.gestaut) return p.rest ? "Paket für heute: " + plural(p.rest, "Wort", "Wörter") : "Paket für heute geschafft · freiwillig weiter";
  return p.due ? plural(p.due, "Wiederholung", "Wiederholungen") + (fresh ? " · " + fresh + " neu" : "") : fresh ? plural(fresh, "neues Wort", "neue Wörter") : "alles wiederholt – üben";
}
const vlCount = pool => { const p = vocabPaket(pool); return p.gestaut && p.rest ? p.rest : undefined; };
function vocabLauncher() {
  const langs = [...new Set(activeCols().map(c => c.source_language))].filter(l => l && l !== "de")
    .sort((a, b) => ["fr", "en", "la", "es"].indexOf(a) - ["fr", "en", "la", "es"].indexOf(b));
  const groups = Object.keys(GROUPS).filter(g => groupPool(g).length);
  if (!langs.length && !groups.length) return "";
  const gbtns = groups.map(g => '<button class="vl-lang alt" data-vgroup="' + g + '"><span class="vl-name">' + esc(GROUPS[g].name) + '</span><span class="vl-sub">' + esc(vlSub(groupPool(g))) + '</span>' + ICO.play + '</button>').join("");
  const btns = gbtns + langs.map(l => { const sub = vlSub(langPool(l));
    return '<button class="vl-lang" data-vlearn="' + esc(l) + '"><span class="vl-name">' + esc(langName(l)) + '</span><span class="vl-sub">' + esc(sub) + '</span>' + ICO.play + '</button>'; }).join("");
  return '<div class="card vl-card" id="vl_card"><div class="vl-head"><div><h2>Vokabeln lernen</h2><div class="t-sub">Sprache antippen – fertig.</div></div><div class="seg vl-dir">' + VL_DIRS.map(([k, t]) => '<button class="' + (vlDir() === k ? "on" : "") + '" data-vldir="' + k + '">' + t + '</button>').join("") + '</div></div><div class="vl-langs">' + btns + '</div></div>';
}
function bindVocabLauncher() {
  document.querySelectorAll("[data-vgroup]").forEach(b => b.onclick = () => startTraining({ mode: "vocab", group: b.dataset.vgroup, direction: "forward", count: vlCount(groupPool(b.dataset.vgroup)) }));
  document.querySelectorAll("[data-vlearn]").forEach(b => b.onclick = () => startTraining({ mode: "vocab", lang: b.dataset.vlearn, direction: vlDir(), count: vlCount(langPool(b.dataset.vlearn)) }));
  document.querySelectorAll("[data-vldir]").forEach(b => b.onclick = async () => { await setSetting("vl_dir", b.dataset.vldir); document.querySelectorAll("[data-vldir]").forEach(x => x.classList.toggle("on", x === b)); });
}
V.vokabeln = () => {
  if (!engineReady()) return pageHead("Vokabeln") + setupCard();
  if (ROUTE.sub) return vokCollection(decodeURIComponent(ROUTE.sub));
  const now = Date.now(); const all = Engine.vocabStats(activeCards(), now); const due = vocabDue().reduce((a, x) => a + x.count, 0);
  const cols = activeCols(), archived = ES.collections.filter(c => isArchived(c.id));
  const langs = [...new Set(cols.map(c => c.source_language))];
  const head = pageHead("Vokabeln", { sub: all.total ? plural(all.total, "Karte", "Karten") + " in " + plural(cols.length, "Sammlung", "Sammlungen") + " · " + all.secure + " sicher · " + due + " fällig" : "Lege deine erste Sammlung an.", actions: '<button class="btn" id="vt_new">' + ICO.plus + 'Test eintragen</button><button class="btn" id="col_new">' + ICO.plus + 'Sammlung</button><button class="btn primary" id="v_new">' + ICO.plus + 'Vokabel</button>' });
  const paket = vocabPaket(planCards()), berg = paket.gestaut, day = berg ? Object.assign(dayStatus(), { open: paket.rest }) : dayStatus();   // viel angestaut → dasselbe Tagespaket wie im Tagesplan
  const wahl = vocabLauncher();   // steht oben schon ein blauer Knopf je Sprache, ist dieser hier nur der zweite Weg
  const daily = '<div class="card daily">' + '<div class="dm"><div class="t-headline">' + (berg ? (paket.rest ? "Heute: " + plural(paket.rest, "Wort", "Wörter") + " wiederholen" : "Paket für heute geschafft ✓") : day.open ? "Heute: " + [day.due ? plural(day.due, "Wiederholung", "Wiederholungen") : "", day.fresh ? plural(day.fresh, "neues Wort", "neue Wörter") : ""].filter(Boolean).join(" + ") : "Fertig für heute ✓") + '</div><div class="t-sub">' + (berg ? (paket.rest ? "Etwa " + Math.max(3, Math.ceil(paket.rest * 0.4)) + " Minuten. " + paket.due + " Wörter haben sich angesammelt. Jeden Tag " + VOK_PAKET + ", dann wird es wieder weniger." : "Morgen kommen die nächsten " + VOK_PAKET + ". Freiwillig üben geht trotzdem.") : day.open ? "Etwa " + Math.max(3, Math.round(day.due * 0.4 + day.fresh * 1.2)) + " Minuten. Die Runde endet, wenn jedes Wort sitzt." : (day.tomorrow ? "Morgen " + (day.tomorrow === 1 ? "kommt 1 Wort" : "kommen " + day.tomorrow + " Wörter") + " wieder dran." : "Die nächsten Wörter kommen, kurz bevor du sie vergessen würdest.") + " Freiwillig üben geht trotzdem.") + '</div></div><div class="dact">' + (all.trouble ? '<button class="btn" data-vstart="errors">Fehlertraining</button>' : '') + '<button class="btn' + (wahl ? "" : " primary") + '" data-vstart="vocab">' + (day.open ? "Lernrunde starten" : "Zusatzrunde") + '</button></div>' + stageBar(activeCards()) + '</div>' + HOWTO;
  const search = '<div class="coll-tools" style="margin-top:var(--s7)"><label class="search"><span>' + ICO.search + '</span><input id="v_filter" placeholder="Alle Vokabeln durchsuchen" value="' + esc(VOK_FILTER) + '"></label>' + (langs.length > 1 ? '<div class="seg"><button class="' + (!VOK_LANG ? "on" : "") + '" data-vlang="">Alle</button>' + langs.map(l => '<button class="' + (VOK_LANG === l ? "on" : "") + '" data-vlang="' + esc(l) + '">' + esc(groupName(l)) + '</button>').join("") + '</div>' : '') + '</div>';
  if (VOK_FILTER.trim()) {
    const f = Engine.normalize(VOK_FILTER);
    const res = STATE.vo.filter(v => (!VOK_LANG || (colById(v.collection_id) || {}).source_language === VOK_LANG) && (Engine.normalize(v.begriff).includes(f) || Engine.normalize(v.bedeutung).includes(f) || (v.alternatives || []).some(a => Engine.normalize(a).includes(f))));
    return head + daily + search + sectionHead("Suchergebnisse", '<span class="sub">' + res.length + '</span>') + (res.length ? '<div class="list">' + res.slice(0, 100).map(v => vocabRow(v, true)).join("") + '</div>' : '<div class="card">' + emptyState("search", "Nichts gefunden", "Keine Vokabel passt zu „" + esc(VOK_FILTER) + "“.") + '</div>');
  }
  const groups = {}; cols.filter(c => !VOK_LANG || c.source_language === VOK_LANG).forEach(c => (groups[c.source_language] = groups[c.source_language] || []).push(c));
  const order = ["fr", "en", "la", "es", "de"].filter(l => groups[l]).concat(Object.keys(groups).filter(l => !["fr", "en", "la", "es", "de"].includes(l)));
  const body = order.map(l => { const cols = groups[l].sort((a, b) => a.name.localeCompare(b.name, "de", { numeric: true })); const cards = cols.flatMap(colCards); const st = Engine.vocabStats(cards, now);
    return '<div class="section"><div class="lang-h"><h2>' + esc(groupName(l)) + '</h2><span class="t-sub">' + plural(st.total, "Karte", "Karten") + ' · ' + st.secure + ' sicher</span></div><div class="tiles">' + cols.map(colTile).join("") + '</div></div>'; }).join("");
  // Anstehende Vokabeltests ganz oben – mit direktem Weg zum Lernen
  const tests = upcomingTests();
  const testsBox = tests.length ? '<div class="section" style="margin-top:0">' + sectionHead("Vokabeltests") + '<div class="list">' + tests.map(k => { const d = daysUntil(k.datum); const n = testCards(k).length; const st = n ? testStatusOf(k) : null; const q = n ? testQueueOf(k).length : 0;
    return '<a class="li" href="#/lernplan/' + esc(k.id) + '"><span class="ico accent">' + ICO.vokabeln + '</span><div class="li-main"><div class="li-title">' + esc(vtName(k)) + '</div><div class="li-sub">' + esc(k.fach) + ' · ' + (d === 0 ? "heute" : d === 1 ? "morgen" : "in " + d + " Tagen") + ' · ' + (!n ? '<span style="color:var(--orange)">noch keine Vokabeln eingetragen</span>' : (q ? q + " heute dran" : "heute erledigt") + (st.expected != null ? " · erwartet " + st.expected + " %" : "")) + '</div></div><span class="li-trail"><span class="btn ' + (n && !q ? "" : "primary ") + 'sm">' + (!n ? "Vokabeln eintragen" : q ? "Lernen" : "Ansehen") + '</span></span></a>'; }).join("") + '</div></div>' : '';
  const archive = archived.length ? '<details class="section archive"><summary>' + ICO.inbox + 'Archiv · ' + plural(archived.length, "Sammlung", "Sammlungen") + '<span class="t-sub"> – alte Vokabeltests, nicht im Tagesplan</span></summary><div class="list" style="margin-top:var(--s3)">' + archived.map(c => '<div class="li"><div class="li-main"><a class="li-title" href="#/vokabeln/' + esc(c.id) + '">' + esc(c.name) + '</a><div class="li-sub">' + plural(cardsOf(c.id).length, "Karte", "Karten") + '</div></div><span class="li-trail"><button class="btn sm" data-unarch="' + esc(c.id) + '">Wiederherstellen</button></span></div>').join("") + '</div></details>' : '';
  return netNotice() + head + wahl + testsBox + daily + search + (cols.length ? body + archive : '<div class="section"><div class="card">' + emptyState("vokabeln", "Noch keine Sammlung", "Eine Sammlung ist wie ein Ordner, z. B. „Unité 4“.", '<button class="btn primary sm" id="col_new2">Sammlung anlegen</button>') + '</div></div>');
};
function vokCollection(id) {
  let c = colById(id);
  if (!c) { c = ES.collections.find(x => x.name === id); if (c) { location.replace("#/vokabeln/" + c.id); return ""; } return pageHead("Sammlung", { back: ["#/vokabeln", "Vokabeln"] }) + '<div class="card">' + emptyState("vokabeln", "Sammlung nicht gefunden", "Vielleicht wurde sie gelöscht.") + '</div>'; }
  const cards = colCards(c); const st = Engine.vocabStats(cards, Date.now()); const f = Engine.normalize(VOK_FILTER);
  const list = cards.filter(v => !f || Engine.normalize(v.begriff).includes(f) || Engine.normalize(v.bedeutung).includes(f)).sort((a, b) => String(a.created_at || a.id).localeCompare(String(b.created_at || b.id)));
  const dir = dirPref(c.id); const vt = testForCollection(c.id);
  const head = pageHead(esc(c.name), { back: ["#/vokabeln", "Vokabeln"], eyebrow: esc(isTermCollection(c) ? "Fachbegriffe" + (c.subject_id ? " · " + ((ES.subjects.find(x => x.id === c.subject_id) || {}).name || "") : "") : langName(c.source_language) + " → " + langName(c.target_language)), sub: plural(st.total, "Karte", "Karten") + " · " + st.due + " fällig · " + st.secure + " sicher · " + st.fresh + " neu" + (c.description ? " · " + esc(c.description) : ""), actions: '<button class="btn" id="col_edit">Bearbeiten</button><button class="btn" id="col_arch">' + (isArchived(c.id) ? "Wiederherstellen" : "Archivieren") + '</button>' + (isTermCollection(c) ? '' : '<button class="btn" id="vt_new">' + (vt ? "Zum Test" : "Test eintragen") + '</button>') + '<button class="btn" id="v_import">Liste einfügen</button>' + (cards.some(v => Engine.isNew(v) && Engine.isTrivial(v)) ? '<button class="btn" id="col_easy">' + ICO.check + 'Leichte abhaken</button>' : '') + '<button class="btn" id="v_new">' + ICO.plus + 'Karte</button><button class="btn primary" data-vstart="vocab">' + ICO.play + 'Lernen</button>' });
  const tools = '<div class="coll-tools"><div class="dirsw"><span class="t-sub">Abfrage</span><div class="seg"><button class="' + (dir === "forward" ? "on" : "") + '" data-vdir="forward">' + esc(dirLabel(c, "forward")) + '</button><button class="' + (dir === "reverse" ? "on" : "") + '" data-vdir="reverse">' + esc(dirLabel(c, "reverse")) + '</button><button class="' + (dir === "both" ? "on" : "") + '" data-vdir="both" title="Beide Richtungen gemischt – jedes Wort muss in beide Richtungen sitzen">Beide ⇄</button></div></div><label class="search"><span>' + ICO.search + '</span><input id="v_filter" placeholder="In ' + esc(c.name) + ' suchen" value="' + esc(VOK_FILTER) + '"></label></div>';
  const rows = list.length ? '<div class="list">' + list.slice(0, 300).map(v => vocabRow(v)).join("") + '</div>' + (list.length > 300 ? '<div class="t-sub" style="padding:12px 4px">… und ' + (list.length - 300) + ' weitere. Nutze die Suche.</div>' : '') : '<div class="card">' + (cards.length ? emptyState("search", "Nichts gefunden", "Keine Karte passt zu „" + esc(VOK_FILTER) + "“.") : emptyState("vokabeln", "Leere Sammlung", "Füge die erste Karte hinzu.", '<button class="btn primary sm" id="v_new2">Karte hinzufügen</button>')) + '</div>';
  const vtNote = vt ? '<div class="notice"><span class="dot" style="background:var(--accent)"></span><span><b>Vokabeltest ' + esc(whenText(daysUntil(vt.datum))) + ':</b> ' + esc(vtName(vt)) + ' · ' + testStatusOf(vt).secure + ' von ' + testStatusOf(vt).total + ' sitzen</span><a class="btn primary sm" href="#/lernplan/' + esc(vt.id) + '">Zum Test</a></div>' : '';
  return netNotice() + head + vtNote + tools + rows;
}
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
function vocabModal(v, presetCol) {
  const isNew = !v; v = v || { begriff: "", bedeutung: "", alternatives: [], example_sentence: "", notes: "", collection_id: presetCol || (ES.collections[0] || {}).id };
  if (!ES.collections.length) { toast("Lege zuerst eine Sammlung an.", true); collectionModal(); return; }
  const stats = isNew ? "" : '<div class="vstats"><span>' + v.correct_count + ' richtig</span><span>' + v.incorrect_count + ' falsch</span><span>Lernstand ' + v.mastery + ' %</span><span>' + (Engine.isNew(v) ? "noch nicht abgefragt" : "nächste Wiederholung " + new Date(v.next_review_at).toLocaleDateString("de-DE")) + '</span></div>';
  openModal(isNew ? "Neue Vokabel" : "Vokabel bearbeiten", stats + '<div class="form"><div class="form c2"><label class="fld">Begriff<input id="e_term" value="' + esc(v.begriff) + '" autocomplete="off" autocapitalize="off"></label><label class="fld">Übersetzung<input id="e_tr" value="' + esc(v.bedeutung) + '" autocomplete="off"></label></div><label class="fld">Weitere richtige Übersetzungen <span class="t-cap">(durch Komma getrennt)</span><input id="e_alt" value="' + esc((v.alternatives || []).join(", ")) + '" placeholder="z. B. schaffen, hinkriegen"></label><label class="fld">Beispielsatz<input id="e_ex" value="' + esc(v.example_sentence || "") + '"></label><label class="fld">Notiz<input id="e_note" value="' + esc(v.notes || "") + '"></label><label class="fld">Sammlung<select id="e_col">' + ES.collections.map(c => '<option value="' + esc(c.id) + '"' + (c.id === v.collection_id ? " selected" : "") + '>' + esc(c.name) + ' (' + esc(groupName(c.source_language)) + ')</option>').join("") + '</select></label></div>',
    (isNew ? '<button class="btn" id="e_cancel">Fertig</button><button class="btn primary" id="e_save">Hinzufügen</button>' : '<button class="btn danger left" id="e_del">Löschen</button>' + (Engine.stageOf(v).key !== "long" ? '<button class="btn" id="e_known">' + ICO.check + 'Kann ich schon</button>' : '') + '<button class="btn" id="e_cancel">Abbrechen</button><button class="btn primary" id="e_save">Speichern</button>'), () => {
      const q = id => document.getElementById(id);
      q("e_cancel").onclick = () => { closeModal(); route(); };
      const save = async () => {
        const term = val("e_term"), tr = val("e_tr"); if (!term || !tr) { q(term ? "e_tr" : "e_term").focus(); return; }
        const col = colById(val("e_col"));
        const row = { begriff: term, bedeutung: tr, alternatives: val("e_alt").split(/\s*,\s*/).filter(Boolean), example_sentence: val("e_ex") || null, notes: val("e_note") || null, collection_id: col.id, sprache: col.name, source_language: col.source_language, target_language: col.target_language, subject_id: col.subject_id || null };
        const btn = q("e_save"); btn.classList.add("loading");
        try {
          if (isNew) {
            const dup = STATE.vo.find(x => x.collection_id === col.id && Engine.normalize(x.begriff) === Engine.normalize(term));
            if (dup && !confirm("„" + term + "“ gibt es in dieser Sammlung schon. Trotzdem anlegen?")) { btn.classList.remove("loading"); return; }
            const r = await Api.insert("vokabeln", Object.assign({ level: 0, next: todayISO() }, row));
            STATE.vo.push(normVO(r || row)); bump();
            toast("„" + term + "“ gespeichert"); ["e_term", "e_tr", "e_alt", "e_ex", "e_note"].forEach(id => q(id).value = ""); q("e_term").focus(); btn.classList.remove("loading");
          } else { await dbPatch("vokabeln", v.id, row); closeModal(); route(); toast("Gespeichert"); }
        } catch (e) { btn.classList.remove("loading"); toast(e.network ? "Keine Verbindung – die Vokabel wurde nicht gespeichert. Deine Eingabe bleibt im Formular." : "Speichern fehlgeschlagen: " + e.message, true); }
      };
      q("e_save").onclick = save; q("e_tr").onkeydown = e => { if (e.key === "Enter") save(); };
      const kn = q("e_known"); if (kn) kn.onclick = () => { markCardKnown(v); closeModal(); route(); toast("„" + v.begriff + "“ abgehakt – kommt in " + Engine.KNOWN_DAYS + " Tagen zur Kontrolle"); };
      const d = q("e_del"); if (d) d.onclick = async () => { if (!confirm("„" + v.begriff + "“ löschen?")) return; try { await dbDelete("vokabeln", v.id); closeModal(); route(); toast("Gelöscht"); } catch (e) { toast("Löschen fehlgeschlagen: " + e.message, true); } };
      fokus(q("e_term"));
    });
}
/** Start-Dialog für Vokabel-Sessions: Sammlung, Modus, Richtung, Anzahl */
function vocabStartModal(mode, colId) {
  const cols = activeCols().concat(colId && isArchived(colId) ? [colById(colId)] : []); let sel = colId || "", dir = dirPref(sel), m = mode || "vocab", count = 20;
  const plan = () => !sel && m === "vocab" && vocabPaket(planCards()).gestaut;   // viel angestaut: dieselben Karten, die das Tagespaket zählt
  const render = () => {
    const c = sel ? colById(sel) : null; const pool = c ? colCards(c) : plan() ? planCards() : activeCards();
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
  const q = id => document.getElementById(id);
  const colId = ROUTE.sub ? decodeURIComponent(ROUTE.sub) : null;
  bindVocabLauncher();
  ["v_new", "v_new2"].forEach(id => { const b = q(id); if (b) b.onclick = () => vocabModal(null, colId); });
  ["col_new", "col_new2"].forEach(id => { const b = q(id); if (b) b.onclick = () => collectionModal(); });
  const ce = q("col_edit"); if (ce) ce.onclick = () => collectionModal(colById(colId));
  const vtn = q("vt_new"); if (vtn) vtn.onclick = () => { const k = colId && testForCollection(colId); if (k) location.hash = "#/lernplan/" + k.id; else testModal(null, colId); };
  const im = q("v_import"); if (im) im.onclick = () => importModal(colId);
  document.querySelectorAll("[data-vstart]").forEach(b => b.onclick = () => vocabStartModal(b.dataset.vstart, colId));
  document.querySelectorAll("[data-vdir]").forEach(b => b.onclick = () => { setDirPref(colId, b.dataset.vdir); route(); });
  document.querySelectorAll("[data-unarch]").forEach(b => b.onclick = async () => { await setArchived(b.dataset.unarch, false); route(); toast("Wiederhergestellt"); });
  const ez = q("col_easy"); if (ez) ez.onclick = () => { const easy = cardsOf(colId).filter(v => Engine.isNew(v) && Engine.isTrivial(v)); if (!confirm(plural(easy.length, "sehr leichtes Wort", "sehr leichte Wörter") + " abhaken?\n\n" + easy.slice(0, 12).map(v => v.begriff).join(", ") + (easy.length > 12 ? " …" : ""))) return; easy.forEach(markCardKnown); route(); toast(plural(easy.length, "Wort", "Wörter") + " abgehakt"); };
  const ar = q("col_arch"); if (ar) ar.onclick = async () => { const on = !isArchived(colId); await setArchived(colId, on); toast(on ? "Archiviert – nicht mehr im Tagesplan" : "Wiederhergestellt"); location.hash = on ? "#/vokabeln" : "#/vokabeln/" + colId; route(); };
  document.querySelectorAll("[data-vlang]").forEach(b => b.onclick = () => { VOK_LANG = b.dataset.vlang; route(); });
  document.querySelectorAll("[data-editvo]").forEach(b => b.onclick = () => { const v = STATE.vo.find(x => String(x.id) === b.dataset.editvo); if (v) vocabModal(v); });
  const vf = q("v_filter"); if (vf) vf.oninput = debounce(() => { VOK_FILTER = vf.value; const pos = vf.selectionStart; route(); const nf = q("v_filter"); if (nf) { nf.focus(); nf.setSelectionRange(pos, pos); } }, 200);
}

/* =====================================================================
   TRAINER · Start
   ===================================================================== */
V.trainer = () => {
  if (ROUTE.sub === "session") return V.trainerSession();
  if (!engineReady()) return pageHead("Trainer") + setupCard();
  const plan = todayPlan(); const open = plan.items.filter(i => !i.done);
  const head = pageHead("Trainer", { sub: "Der aktive Lernmodus. Wähle, was du trainieren willst – der Rest der App tritt in den Hintergrund." });
  const running = tsActive() ? '<div class="notice"><span class="timer" data-tsstate><i></i><span data-tstime>' + tsClock() + '</span></span><span class="t-callout" style="color:var(--text)">' + esc(TS.label) + (TS.status === "paused" ? " · pausiert" : " · läuft") + '</span><a class="btn primary sm" href="#/trainer/session">Fortsetzen</a></div>' : '';
  const planCard = '<div class="section" style="margin-top:0">' + sectionHead("Dein Plan für heute", '<span class="sub">' + plan.items.reduce((a, i) => a + i.minutes, 0) + ' Min.</span>') + planList(plan) + '</div>';
  const due = vocabDue().reduce((a, x) => a + x.count, 0); const trouble = troubleCards().length + troubleExercises().length;
  const modes = '<div class="section">' + sectionHead("Modus wählen") + '<div class="starter">' +
    '<button class="opt" data-mode="vocab"><span class="oi">' + ICO.vokabeln + '</span><span class="ot">Vokabeln</span><span class="od">Abfrage nach Wiederholungsplan, in der Richtung deiner Wahl.</span><span class="om">' + (due ? due + " fällig" : "nichts fällig") + '</span></button>' +
    '<button class="opt" data-mode="errors"><span class="oi">' + ICO.target + '</span><span class="ot">Fehlertraining</span><span class="od">Nur Vokabeln und Aufgaben, bei denen du Schwierigkeiten hattest.</span><span class="om">' + plural(trouble, "Element", "Elemente") + '</span></button>' +
    '<button class="opt" data-mode="mixed"><span class="oi">' + ICO.dumbbell + '</span><span class="ot">Gemischtes Training</span><span class="od">Multiple Choice, Freitext, Übersetzung, Zuordnung und kurze Schreibaufgaben.</span><span class="om">aus deinen schwächsten Themen</span></button>' +
    '<button class="opt" data-mode="exam"><span class="oi">' + ICO.clock + '</span><span class="ot">Prüfungsmodus</span><span class="od">Mit Zeitlimit, ohne Hinweise. Auswertung am Ende.</span><span class="om">' + (upcomingKL().length ? "für " + esc(upcomingKL()[0].fach) + " und weitere" : "braucht eine Prüfung") + '</span></button>' +
    '<button class="opt" data-mode="free"><span class="oi">' + ICO.bulb + '</span><span class="ot">Freie Lernzeit</span><span class="od">Nur der Timer – für Hausaufgaben, Lesen oder Zusammenfassungen.</span><span class="om">zählt in deine Lernzeit</span></button></div></div>';
  const prio = priorities().slice(0, 6);
  const topics = prio.length ? '<div class="section">' + sectionHead("Empfohlene Unterthemen", '<a class="shl" href="#/lernplan">Lernplan</a>') + '<div class="list">' + prio.map(p => { const m = masteryOf(p.subtopic.id); return '<button class="li tap" data-topic="' + esc(p.subtopic.id) + '" style="width:100%;border:none;background:none;font:inherit;text-align:left"><div class="li-main"><div class="li-title">' + esc(p.subtopic.title) + '</div><div class="li-sub">' + esc((p.exam ? p.exam.fach + " · " : "") + p.topic.title + " · " + p.reasons.join(" · ")) + '</div></div><span class="li-trail st-trail">' + masteryBadge(m.score) + '<span class="chev">' + ICO.chev + '</span></span></button>'; }).join("") + '</div></div>' : '';
  return netNotice() + head + running + planCard + modes + topics;
};
function examStartModal(examId, topicId) {
  const exams = upcomingKL().filter(k => topicsOfExam(k.id).length);
  if (!exams.length) { toast("Lege zuerst Themen und Unterthemen für eine Prüfung an.", true); return; }
  let ex = examId != null ? klById(examId) : exams[0];
  openModal("Prüfungsmodus", '<div class="form"><label class="fld">Prüfung<select id="xm_ex">' + exams.map(k => '<option value="' + esc(k.id) + '"' + (ex && k.id === ex.id ? " selected" : "") + '>' + esc(k.fach + " · " + klTitle(k)) + '</option>').join("") + '</select></label><label class="fld">Thema<select id="xm_tp"></select></label><label class="fld">Zeit<div class="seg full">' + [15, 30, 45, 90].map(n => '<button data-xmin="' + n + '" class="' + (n === 45 ? "on" : "") + '">' + n + ' Min.</button>').join("") + '</div></label><p class="hint">Mehrere Aufgaben aus deinen schwächsten Unterthemen. Keine Hinweise, keine Rückmeldung zwischendurch – die Auswertung kommt am Ende. Die Zeit läuft auch weiter, wenn du die App kurz verlässt.</p></div>',
    '<button class="btn" id="xm_cancel">Abbrechen</button><button class="btn primary" id="xm_go">' + ICO.play + 'Prüfung starten</button>', () => {
      const q = id => document.getElementById(id); let mins = 45;
      const fillTopics = () => { const k = klById(q("xm_ex").value); q("xm_tp").innerHTML = '<option value="">Alle Themen</option>' + topicsOfExam(k.id).map(t => '<option value="' + esc(t.id) + '"' + (t.id === topicId ? " selected" : "") + '>' + esc(t.title) + '</option>').join(""); };
      fillTopics(); q("xm_ex").onchange = fillTopics;
      document.querySelectorAll("[data-xmin]").forEach(b => b.onclick = () => { mins = +b.dataset.xmin; document.querySelectorAll("[data-xmin]").forEach(x => x.classList.toggle("on", x === b)); });
      q("xm_cancel").onclick = closeModal;
      q("xm_go").onclick = () => startTraining({ mode: "exam", exam_id: q("xm_ex").value, topic_id: q("xm_tp").value || null, minutes: mins, count: Math.max(4, Math.round(mins / 6)) });
    });
}
function mixedStartModal() {
  const exams = upcomingKL().filter(k => topicsOfExam(k.id).length);
  openModal("Gemischtes Training", '<div class="form"><label class="fld">Worum geht es?<select id="mx_sc"><option value="">Meine schwächsten Themen + fällige Vokabeln</option>' + exams.map(k => '<option value="exam:' + esc(k.id) + '">' + esc(k.fach + " · " + klTitle(k)) + '</option>').join("") + ES.collections.map(c => '<option value="col:' + esc(c.id) + '">Vokabeln · ' + esc(c.name) + '</option>').join("") + '</select></label><p class="hint">Abwechselnd Multiple Choice, Freitext, Übersetzung, Zuordnung und kurze Schreibaufgaben – mit Rückmeldung nach jeder Aufgabe.</p></div>',
    '<button class="btn" id="mx_cancel">Abbrechen</button><button class="btn primary" id="mx_go">' + ICO.play + 'Starten</button>', () => {
      document.getElementById("mx_cancel").onclick = closeModal;
      document.getElementById("mx_go").onclick = () => { const v = val("mx_sc"); const [k, id] = v.split(":"); startTraining({ mode: "mixed", exam_id: k === "exam" ? id : null, collection_id: k === "col" ? id : null, direction: dirPref(k === "col" ? id : "") }); };
    });
}
function freeStartModal() { startTraining({ mode: "free", label: "Freie Lernzeit" }); }
function bindTrainer() {
  if (ROUTE.sub === "session") { bindTrainerSession(); return; }
  if (ROUTE.sub === "start") {   // Deep-Link: #/trainer/start?mode=…&sub=…&col=…&exam=…
    const q = ROUTE.query; history.replaceState(null, "", "#/trainer");
    if (q.mode === "topic" && q.sub) startTraining({ mode: "topic", subtopic_id: q.sub });
    else if (q.mode === "exam") examStartModal(q.exam, q.topic);
    else if (q.mode === "errors") startTraining({ mode: "errors", collection_id: q.col || null, subtopic_id: q.sub || null, direction: dirPref(q.col) });
    else if (q.mode === "vocab" || q.mode === "mixed") vocabStartModal(q.mode, q.col);
    else if (q.mode === "free") freeStartModal();
  }
  const plan = todayPlan();
  document.querySelectorAll("[data-plan]").forEach(b => b.onclick = () => startPlanItem(plan.items[+b.dataset.plan]));
  const go = document.getElementById("plan_go"); if (go) go.onclick = startNextPlanItem;
  document.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => { const m = b.dataset.mode; if (m === "vocab" || m === "errors") vocabStartModal(m); else if (m === "mixed") mixedStartModal(); else if (m === "exam") examStartModal(); else freeStartModal(); });
  document.querySelectorAll("[data-topic]").forEach(b => b.onclick = () => startTraining({ mode: "topic", subtopic_id: b.dataset.topic }));
}

/* =====================================================================
   ROUTER
   ===================================================================== */
const ROUTE = { name: "dashboard", sub: "", id: "", query: {} };
const ALIASES = { klausuren: "lernplan", statistik: "fortschritt" };
const OWN_HEADER = ["wiederholung", "dashboard", "vokabeln", "lernplan", "trainer", "material", "spiele", "extrem", "klausur", "lektion", "drill", "mathe", "faecher", "fach", "fehler", "kurs", "buch", "training", "gemerkt", "ki", "fortschritt", "auth"];
const ENGINE_FREE = ["wiederholung", "aufgaben", "stundenplan", "noten", "info", "ernaehrung", "einstellungen"];
function parseRoute() {
  let h = location.hash.replace(/^#\/?/, ""); const qi = h.indexOf("?"); let q = {};
  if (qi >= 0) { new URLSearchParams(h.slice(qi + 1)).forEach((v, k) => q[k] = v); h = h.slice(0, qi); }
  const parts = h.split("/").filter(Boolean);
  let name = parts[0] || "dashboard", sub = parts[1] ? decodeURIComponent(parts[1]) : "";
  if (name === "fokus") { name = "trainer"; sub = ""; q = { mode: "free" }; }
  if (name === "trainer" && (sub === "vok" || sub === "thema")) sub = "";      // alte Phase-1-Links
  if (ALIASES[name]) name = ALIASES[name];
  if (name === "klausur" && !sub) name = "lernplan";                           // alter Link ohne Klausur → Lernplan
  ROUTE.name = name; ROUTE.sub = sub; ROUTE.id = name === "lernplan" ? sub : ""; ROUTE.query = q;
  if (!V[ROUTE.name] || ROUTE.name === "auth" || ROUTE.name === "trainerSession") { ROUTE.name = "dashboard"; ROUTE.sub = ""; }
}
/** Tastendruck für die Seite? Nein, wenn ein Fenster offen ist oder gerade im Taschenrechner gerechnet wird */
const tasteFrei = e => !document.getElementById("mbg") && !(document.querySelector(".rk.on") && !(e.target.closest && e.target.closest("#view")));
let LAST_KEY = "", LAST_URL = "", LAST_HTML = "";
/* ---------- Ruhiger Abgleich ----------
   route({ still: true }) kommt aus dem Hintergrund (Geräte-Abgleich, Uhr, Rückkehr zur App). Filip hat dann nichts angetippt,
   also darf sich unter seinen Fingern nichts bewegen: Ergibt sich dieselbe Seite, bleibt sie unberührt. Hat sich etwas
   geändert, bleiben Lesestelle, aufgeklappte Kästen und Eingetipptes erhalten. */
const klappen = view => { const n = {}; return [...view.querySelectorAll("details")].map(d => { const s = d.querySelector("summary"), t = (d.id || (s ? s.textContent : "")).replace(/\d+/g, "#"); n[t] = (n[t] || 0) + 1; return [t + "|" + n[t], d]; }); };
const seiteMerken = view => ({ y: window.scrollY, auf: new Map(klappen(view).map(([k, d]) => [k, d.open])) });
/** Angefangene Eingaben: Wer gerade tippt, etwas ausgewählt oder ein Formular aufgeklappt hat, behält seine Seite, bis er fertig ist */
const wert = e => e.tagName === "DETAILS" ? e.open : e.type === "checkbox" || e.type === "radio" ? e.checked : e.tagName === "BUTTON" ? e.className : e.value;
const eingaben = view => [...view.querySelectorAll("input,textarea,select,details.add-box,details.add-box button")].map(e => [e, wert(e)]);
let EINGABEN = [];   // Stand nach dem Zeichnen
const angefangen = view => /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "") && view.contains(document.activeElement) || EINGABEN.some(([e, v]) => view.contains(e) && wert(e) !== v);
function seiteZurueck(view, m) {
  klappen(view).forEach(([k, d]) => { if (m.auf.has(k) && d.open !== m.auf.get(k)) d.open = m.auf.get(k); });
  if (Math.abs(window.scrollY - m.y) > 1) window.scrollTo(0, m.y);
}
/* ---------- Lesestelle ----------
   Jede neue Seite beginnt oben. Wer zurückgeht (Zurück-Taste, „← Fächer“, eine Aufgabe schließen), landet wieder dort, wo er war –
   auch wenn das iPad die App im Hintergrund ganz geschlossen hat. */
const STELLEN = new Map();   // Adresse → zuletzt gelesene Höhe
let NAV_ZURUECK = false;
try { history.scrollRestoration = "manual"; } catch (e) {}
{ const s = lsGet("lc_stelle", null); if (s && Date.now() - s.t < 3 * 36e5) STELLEN.set(s.h, s.y); }
window.addEventListener("scroll", () => { if (STATE.loaded) STELLEN.set(LAST_URL, window.scrollY); }, { passive: true });   // LAST_URL: die gezeichnete Seite – die Adresse kann schon die nächste sein
const stelleSichern = () => { if (STATE.loaded) lsSet("lc_stelle", { h: location.hash, y: Math.round(window.scrollY), t: Date.now() }); };
window.addEventListener("pagehide", stelleSichern);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") stelleSichern(); });
document.addEventListener("click", e => { NAV_ZURUECK = !!(e.target.closest && e.target.closest("a.backlink,a[data-zurueck]")); }, true);
/** Von … nach …: dieselbe Seite mit weniger Angaben, z. B. #/training/x?a=i3 → #/training/x */
function istZurueck(von, nach) {
  const [a, qa] = von.split("?"), [b, qb] = nach.split("?"); if (a !== b || !qa) return false;
  const v = new URLSearchParams(qa), n = [...new URLSearchParams(qb || "")]; return n.length < [...v].length && n.every(([k, w]) => v.get(k) === w);
}
function skeleton() { return '<div class="page"><div class="skel h1"></div><div class="skel p"></div><div class="grid main-aside"><div class="skel blk" style="height:260px"></div><div class="skel blk" style="height:260px"></div></div><div class="skel blk"></div></div>'; }
function route(o) {
  parseRoute();
  let name = ROUTE.name;
  if (STATE.needAuth) name = "auth";
  renderNav(name === "auth" ? "" : name);
  document.title = (name === "dashboard" || name === "auth" ? "" : TITLES[name] + " · ") + "Lern-Cockpit";
  const view = document.getElementById("view");
  const needs = !["ernaehrung", "info", "auth"].includes(name);
  if (needs && !STATE.loaded) { document.body.classList.remove("focus"); LAST_HTML = ""; view.innerHTML = STATE.error ? '<div class="page narrow"><div class="card" style="margin-top:var(--s9)">' + emptyState("info", "Keine Verbindung", "Der Speicher ist gerade nicht erreichbar und auf diesem Gerät gibt es noch keinen gespeicherten Stand.<br><span class=\"t-cap\">" + esc(STATE.error) + "</span>", '<button class="btn primary sm" onclick="init()">Erneut versuchen</button>') + '</div></div>' : skeleton(); return; }
  const focus = name === "auth" || name === "buch" || (name === "training" && !!ROUTE.query.a) || (name === "trainer" && ROUTE.sub === "session");
  const key = name + "/" + ROUTE.sub, enter = key !== LAST_KEY, still = !!(o && o.still) && !enter; LAST_KEY = key;
  ROUTE.neu = !still && (enter || location.hash !== LAST_URL);   // neu = andere Seite geöffnet (auch ?a=…), nicht nur neu gezeichnet
  // Einträge im Verlauf, die schon einmal offen waren, tragen eine Marke → so ist „zurück“ zu erkennen
  const zurueck = ROUTE.neu && (NAV_ZURUECK || !!(history.state && history.state.lc) || istZurueck(LAST_URL, location.hash)); LAST_URL = location.hash; NAV_ZURUECK = false;
  if (!(history.state && history.state.lc)) try { history.replaceState({ lc: 1 }, ""); } catch (e) {}
  let merk = null;
  try {
    let html = V[name]();
    if (!OWN_HEADER.includes(name)) html = pageHead(TITLES[name], { sub: SUBTITLES[name] }) + html;
    if (still && view.firstElementChild && (html === LAST_HTML || angefangen(view))) { sessTick(); return; }
    if (still) merk = seiteMerken(view);
    document.onkeydown = null; document.body.classList.remove("focus"); LAST_HTML = html;
    view.innerHTML = focus ? html : '<div class="page' + (enter ? " enter" : "") + '">' + html + '</div>';
  } catch (e) { LAST_HTML = ""; document.body.classList.remove("focus"); view.innerHTML = '<div class="page"><div class="card">' + emptyState("info", "Anzeigefehler", esc(e.message)) + '</div></div>'; console.error(e); return; }
  if (ROUTE.neu && !ROUTE.query.keep) window.scrollTo(0, zurueck && STELLEN.get(location.hash) || 0);
  try { bindPage(name); } catch (e) { console.error(e); }
  sessTick();
  if (merk) seiteZurueck(view, merk);
  EINGABEN = eingaben(view); if (typeof RECHNER !== "undefined") RECHNER.sync();
  lesFuss();
  if (NEUE_VERSION) neuLaden();
}
/** Übungen: Die Leiste unten ist je nach Lösung verschieden hoch. Der Inhalt bekommt genau so viel Platz darunter,
    und die Erklärung nach einem Fehler rückt ins Bild, statt hinter der Leiste zu verschwinden. */
function lesFuss() {
  const f = document.querySelector(".les .les-foot"); if (!f) return;
  const l = f.closest(".les"), h = f.offsetHeight, w = l.querySelector(".mk-warum"); l.style.setProperty("--fuss", h + "px");
  if (w) { const r = w.getBoundingClientRect(), zuTief = r.bottom + 12 - (innerHeight - h); if (zuTief > 0) window.scrollBy(0, Math.min(zuTief, Math.max(0, r.top - 70))); }
}
function bindPage(name) {
  const b = { auth: bindAuth, dashboard: bindDashboard, aufgaben: bindAufgaben, lernplan: bindLernplan, noten: bindNoten, vokabeln: bindVokabeln, stundenplan: bindStundenplan, info: bindInfo, trainer: bindTrainer, material: bindMaterial, spiele: bindSpiele, extrem: bindExtrem, klausur: bindKlausur, lektion: bindLektion, drill: bindDrill, mathe: bindMathe, fach: bindFach, fehler: bindFehler, kurs: bindKurs, buch: bindBuch, training: bindTraining, gemerkt: bindGemerkt, ki: bindKI, einstellungen: bindEinstellungen, fortschritt: bindMotivation, wiederholung: bindWiederholung }[name];
  if (b) b();
}
window.addEventListener("hashchange", () => { closeModal(); const prev = ROUTE.name + "/" + ROUTE.sub; parseRoute(); if (ROUTE.name + "/" + ROUTE.sub !== prev) VOK_FILTER = ""; route(); });
window.addEventListener("resize", debounce(() => { if (ROUTE.name === "stundenplan") route(); }, 200));
Api.on("outbox", () => { if (!document.getElementById("mbg") && !document.body.classList.contains("focus") && ["dashboard", "vokabeln", "trainer"].includes(ROUTE.name)) { const n = document.querySelector("#view .notice"); if (n || Api.pending === 0) route({ still: true }); } });
Api.on("offen", n => { if (STATE.loaded && !document.getElementById("mbg") && ["dashboard", "vokabeln", "trainer"].includes(ROUTE.name) && !document.body.classList.contains("focus") && (SP.weg && n || document.querySelector("#view .notice"))) route({ still: true }); if (NEUE_VERSION) neuLaden(); });
Api.on("auth", s => {
  if (s || STATE.open || STATE.engine !== "ready" || STATE.needAuth) return;
  if (Api.hasAccess()) { init(true); return; }   // Sitzung abgelaufen → mit dem Zugangslink neu anmelden
  STATE.needAuth = true; route();
});

/* =====================================================================
   START
   ===================================================================== */
/**
 * Alles vom Server holen und einsetzen. Ändert man währenddessen hier etwas, wäre das Geladene schon wieder alt: Dann bleibt der Stand
 * auf dem Bildschirm, und es wird neu geholt. null = dreimal dazwischengekommen, später noch einmal.
 * zwingend = auch laden, wenn sich etwas nicht abgeben lässt
 */
async function ladeAlles(zwingend) {
  const da = STATE.engine === "ready", leer = !STATE.loaded;   // leer: Es steht noch nichts da, also kann auch nichts zurückspringen
  for (let i = 0; i < 3; i++) {
    // Erst abgeben, was hier noch liegt, dann holen. Nach langem Lernen ohne Netz dauert das: warten, solange es weniger wird
    let rest; do { rest = Api.pending; await Promise.race([Promise.all([Api.idle(), Api.flush()]), new Promise(r => setTimeout(r, leer ? 5000 : 20000))]); } while (!leer && Api.pending && Api.pending < rest);
    if (Api.pending && !zwingend) return null;
    const nr = Api.nr, frisch = () => leer || Api.nr === nr;
    const [a, b, remote] = await Promise.all([loadAll(frisch), da ? loadEngine(frisch) : true,
      da ? Api.get("training_sessions", "select=id,status,state,updated_at&status=in.(active,paused)&order=updated_at.desc&limit=1").then(r => r && r[0] || null).catch(() => null) : null]);
    if (a && b) return { remote };
  }
  return null;
}
async function init(silent) {
  const redirect = Api.handleRedirect();
  if (redirect && redirect.error) toast("Link ungültig oder abgelaufen: " + redirect.error, true);
  if (redirect && redirect.type === "recovery") { STATE.engine = "ready"; STATE.needAuth = true; AUTH_MODE = "newpw"; STATE.loaded = true; route(); return; }
  // App gerade geöffnet: sofort den letzten Stand von diesem Gerät zeigen, das Neueste kommt im Hintergrund nach
  let steht = STATE.loaded && !STATE.needAuth && !STATE.error, anders = false;
  if (!steht) {
    const snap = STATE.needAuth ? null : Api.loadSnapshot();
    if (snap && Date.now() - snap.at < 14 * 864e5) { try { restoreSnap(snap); STATE.open = Api.isOpen; STATE.loaded = steht = true; } catch (e) { console.warn("Offline-Stand", e); } }
    if (!steht) STATE.loaded = false;
    if (!silent || steht) route();
  }
  SYNCING = true;
  try {
    let version = 0;
    try { version = await Api.rpc("lern_engine_version"); }
    catch (e) { if (e.network || e.retryable || Api.isOpen) throw e; version = 0; }   // Das Gerät war schon verbunden: Dann fehlt nichts, der Server ist nur gestört
    STATE.engine = version >= 3 ? "ready" : "missing"; STATE.engineVersion = version;
    if (STATE.offline) { STATE.offline = false; if (document.querySelector("#view .notice")) route({ still: true }); }   // Der Server antwortet wieder: „… Änderungen werden synchronisiert“ statt „Offline“
    // Ab Version 5 (Migration 005) gibt es keine Anmeldung mehr: alle Zugriffe laufen ohne Konto
    STATE.open = version >= 5; Api.setOpen(STATE.open);
    if (STATE.open && Api.session) Api.dropSession();
    // Zugangslink: mit dem gespeicherten Schlüssel automatisch anmelden
    if (STATE.engine === "ready" && !STATE.open && !Api.session && Api.hasAccess()) {
      try { await Api.accessLogin(); }
      catch (e) { if (e.network) throw e; if (e.accessInvalid) toast("Dieser Zugangslink gilt nicht mehr – es wurde ein neuer erstellt. Öffne den neuen Link oder melde dich an.", true); }
    }
    if (STATE.engine === "ready" && !STATE.open && !Api.session) { STATE.needAuth = true; STATE.loaded = true; route(); return; }
    STATE.needAuth = false;
    if (STATE.engine === "ready" && !STATE.open) { try { const c = await Api.rpc("claim_legacy_data"); if (c && Object.keys(c).length && !c.skipped) console.info("Altdaten übernommen", c); } catch (e) { console.warn("Übernahme", e); } }
    let geholt = await ladeAlles(!steht); if (!geholt && Api.pending) geholt = await ladeAlles(true);   // etwas lässt sich nicht abgeben: trotzdem das Neueste zeigen
    if (geholt && STATE.engine === "ready") { await normalizeEngine(); anders = reconcileSession(geholt.remote) && ROUTE.name === "trainer" && ROUTE.sub === "session"; }
    if (geholt) STATE.syncedAt = Date.now(); if (!geholt || Api.pending) setTimeout(() => refreshData("nachholen"), 20000);
    STATE.loaded = true; STATE.error = null; STATE.offline = false;
    saveSnap();
    Api.flush(); spNachreichen();
  } catch (e) {
    const snap = !steht && (e.network || e.retryable) ? Api.loadSnapshot() : null;
    if (e.status === 401 && STATE.engine === "ready" && !STATE.open) { STATE.needAuth = true; STATE.loaded = true; }
    else if (steht || snap) { if (snap) restoreSnap(snap); STATE.open = Api.isOpen; STATE.offline = true; STATE.loaded = true; STATE.error = null; if (!e.network && !e.retryable) console.error(e); }
    else { STATE.error = e && e.message ? e.message : String(e); STATE.loaded = false; }
  } finally { SYNCING = false; }
  route({ still: (steht || !!silent) && !anders }); setTimeout(checkReminders, 1500);   // anders: Die offene Übung ging auf einem anderen Gerät weiter
  if (STATE.loaded && !STATE.offline && !STATE.error && !STATE.needAuth && typeof runContentPacks === "function") runContentPacks().catch(e => console.warn("Pakete", e));
}
window.init = init;
const SNAP_KEYS = ["hw", "kl", "klHidden", "vo", "news", "noten", "log", "settings", "kursAt", "termine", "aend", "v2", "dbReady", "engine", "engineVersion"];
/* Lange Listen platzsparend ablegen: Feldnamen einmal statt in jeder Zeile. Der Gerätespeicher fasst nur rund 5 MB, und dort liegen
   auch angefangene Aufgaben – ist er voll, geht deren Zwischenstand verloren. */
const snapPacken = l => { if (!Array.isArray(l) || l.length < 30) return l; const f = [...new Set(l.flatMap(Object.keys))]; return { _f: f, _z: l.map(x => f.map(k => x[k])) }; };
const snapAus = p => p && p._f ? p._z.map(z => { const x = {}; p._f.forEach((k, i) => { if (z[i] !== undefined) x[k] = z[i]; }); return x; }) : p;
/* Auch ohne Netz: Wird die App im Bus geschlossen, steht beim nächsten Öffnen das Gelernte da und nicht der Stand von vorher */
function saveSnap() { if (!STATE.loaded || (!Api.session && !STATE.open)) return; const d = { es: {} }; Object.keys(ES).forEach(k => d.es[k] = snapPacken(ES[k])); SNAP_KEYS.forEach(k => d[k] = snapPacken(STATE[k])); Api.saveSnapshot(d, STATE.syncedAt || STATE.snapshotAt); }
function restoreSnap(s) { const d = s.data; SNAP_KEYS.forEach(k => { if (d[k] !== undefined) STATE[k] = snapAus(d[k]); }); Object.keys(d.es || {}).forEach(k => { ES[k] = snapAus(d.es[k]); }); if (STATE.v2 && STATE.v2.einstellungen) spGeladen(STATE.settings); STATE.snapshotAt = s.at; bump(); }
let SNAP_VER = -1; setInterval(() => { if (SNAP_VER !== ES_VER) { SNAP_VER = ES_VER; saveSnap(); } }, 30000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") saveSnap(); });
window.addEventListener("online", () => { if (STATE.offline) init(true); });

/* ---------------- Geräte-Abgleich ----------------
   Alle Lerndaten liegen in Supabase. Damit Handy und Laptop denselben Stand
   zeigen, wird beim Zurückkehren zur App und regelmäßig im Vordergrund neu
   geladen – nur, wenn nichts mehr auf dem Weg zum Server ist. Neu gezeichnet
   wird nur, was sich wirklich geändert hat (route({ still: true })). */
let SYNCING = false, hiddenAt = 0;
async function refreshData(reason) {
  if (SYNCING || !STATE.loaded || STATE.offline || STATE.needAuth || STATE.engine !== "ready" || (!Api.session && !STATE.open)) return;
  SYNCING = true;
  try {
    const geholt = await ladeAlles(); if (!geholt) { if (!Api.pending) setTimeout(() => refreshData("nachholen"), 20000); return; }
    const changed = reconcileSession(geholt.remote);
    STATE.syncedAt = Date.now(); bump(); saveSnap();
    const typing = document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    const inSession = ROUTE.name === "trainer" && ROUTE.sub === "session";
    if (inSession) { if (changed) route(); }
    else if (!document.getElementById("mbg") && !typing) route({ still: true });
  } catch (e) { if (!e.network) console.warn("Abgleich", reason, e); }
  finally { SYNCING = false; }
}
window.refreshData = refreshData;
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") { hiddenAt = Date.now(); if (TS) tsSync(); }
  else if (hiddenAt && Date.now() - hiddenAt > 15000 && Date.now() - hiddenAt < 10 * 60000) refreshData("zurück");   // länger weg: init() lädt ohnehin neu
});
setInterval(() => { if (document.visibilityState !== "visible") return; if (STATE.offline && navigator.onLine !== false && !SYNCING) init(true); else refreshData("regelmäßig"); }, 120000);
init();

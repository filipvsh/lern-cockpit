/* =====================================================================
   LERN-COCKPIT · STORE
   Lädt die Lerndaten (Fächer, Sammlungen, Themen, Unterthemen, Übungen,
   Lernereignisse, Sessions), übernimmt Altdaten in das neue Modell und
   stellt Selektoren (Lernstand, Bereitschaft, Plan, Schwachstellen) und
   Schreiboperationen bereit. Kennt kein DOM.
   Abhängigkeiten: Engine (js/engine.js), Api (js/api.js), STATE & Helfer
   aus index.html.
   ===================================================================== */
const ES = { subjects: [], collections: [], topics: [], subtopics: [], exercises: [], events: [], sessions: [], profile: null, docs: [] };
let ES_VER = 0;                         // Version für Memo-Caches
const bump = () => { ES_VER++; MEMO.clear(); };
const MEMO = new Map();
function memo(key, fn) { const k = ES_VER + ":" + key; if (MEMO.has(k)) return MEMO.get(k); const v = fn(); MEMO.set(k, v); return v; }

const LANG_CODE = { "Französisch": "fr", "Englisch": "en", "Latein": "la", "Spanisch": "es", "Deutsch": "de" };
const CODE_LANG = { fr: "Französisch", en: "Englisch", la: "Latein", es: "Spanisch", de: "Deutsch" };
const langName = c => CODE_LANG[c] || c || "—";
const isTermCollection = c => !!c && c.source_language === c.target_language;   // Fachbegriffe: Begriff → Erklärung
const groupName = code => code === "de" ? "Fachbegriffe" : langName(code);
/** Schulfach im Namen einer Sammlung (z. B. „Chemie“, „Mathe Grundbegriffe“) – nur Nicht-Fremdsprachen */
function subjectInName(name) {
  const s = String(name || "").toLowerCase();
  return FACHER.filter(f => !["Englisch", "Französisch"].includes(f)).find(f => s.includes(f.toLowerCase())) || null;
}
/** Sprache einer Altdaten-Lektion: erkannte Fremdsprache, sonst Fachbegriffe (nie mehr pauschal Französisch) */
const guessLangCode = name => Engine.guessLanguage(name) || "de";

/* ---------------- Laden ---------------- */
const SINCE_DAYS = 180;
async function loadEngine(frisch) {
  const since = new Date(Date.now() - SINCE_DAYS * 864e5).toISOString();
  const [subjects, collections, topics, subtopics, exercises, events, sessions, profile] = await Promise.all([
    Api.getAll("subjects", "select=*&order=name.asc"),
    Api.getAll("vocab_collections", "select=*&order=name.asc"),
    Api.getAll("topics", "select=*&order=sort.asc,created_at.asc"),
    Api.getAll("subtopics", "select=*&order=sort.asc,created_at.asc"),
    Api.getAll("exercises", "select=*&order=created_at.asc"),
    Api.getAll("learning_events", "select=id,type,result,difficulty,subject,exam_id,topic_id,subtopic_id,exercise_id,vocab_id,session_id,detail,created_at&created_at=gte." + since + "&order=created_at.asc,id.asc"),
    Api.getAll("training_sessions", "select=id,mode,status,label,subject,exam_id,topic_id,subtopic_id,collection_id,direction,started_at,completed_at,time_limit_s,active_seconds,question_count,correct_count,wrong_count,score&or=(started_at.gte." + since + ",status.in.(active,paused))&order=started_at.asc"),
    Api.get("profiles", "select=*&limit=1").then(r => r && r[0] || null)
  ]);
  // Material (Migration 006) – fehlt die Tabelle noch, bleibt die Liste leer
  const docs = (STATE.engineVersion || 0) >= 6 ? await Api.getAll("dokumente", "select=*&order=created_at.desc").catch(() => []) : [];
  if (frisch && !frisch()) return false;
  Object.assign(ES, { subjects: behalte(ES.subjects, subjects), collections: behalte(ES.collections, collections), topics: behalte(ES.topics, topics), subtopics: behalte(ES.subtopics, subtopics), exercises: behalte(ES.exercises, exercises), events, sessions, profile, docs: behalte(ES.docs, docs) });
  bump(); return true;
}
const normVO = r => ({
  id: r.id, begriff: r.begriff || "", bedeutung: r.bedeutung || "", sprache: r.sprache || "", level: r.level || 0, next: r.next || "",
  collection_id: r.collection_id || null, subject_id: r.subject_id || null,
  source_language: r.source_language || null, target_language: r.target_language || null,
  alternatives: Array.isArray(r.alternatives) ? r.alternatives : [], example_sentence: r.example_sentence || "", notes: r.notes || "",
  difficulty: r.difficulty || 2, mastery: r.mastery || 0, interval_days: +r.interval_days || 0, ease: +r.ease || 2.5,
  reps: r.reps || 0, lapses: r.lapses || 0, next_review_at: r.next_review_at || null, last_reviewed_at: r.last_reviewed_at || null,
  last_result: r.last_result || null, correct_count: r.correct_count || 0, incorrect_count: r.incorrect_count || 0, created_at: r.created_at || null
});

/* ---------------- Schreiben (optimistisch, mit Offline-Puffer) ---------------- */
const TABLE_KEY = { dokumente: "docs", subjects: "subjects", vocab_collections: "collections", topics: "topics", subtopics: "subtopics", exercises: "exercises", learning_events: "events", training_sessions: "sessions" };
function localList(table) { return table === "vokabeln" ? STATE.vo : ES[TABLE_KEY[table]]; }
async function dbInsert(table, row, conflict) {
  row.id = row.id || Engine.uuid();
  const list = localList(table); if (list && !list.some(x => x.id === row.id)) list.push(row);
  bump();
  const res = await Api.write("POST", table, conflict ? "on_conflict=" + conflict : null, stripLocal(row));
  return Object.assign({ row }, res);
}
/** nur: Bedingung an die Zeile auf dem Server. Passt sie nicht, bleibt dort alles, wie es ist */
async function dbPatch(table, id, patch, nur) {
  const list = localList(table); const it = list && list.find(x => x.id === id); if (it) Object.assign(it, patch);
  bump();
  return Api.write("PATCH", table, "id=eq." + encodeURIComponent(id) + (nur ? "&" + nur : ""), stripLocal(patch));
}
/** Lernstand einer Karte: Hat ein anderes Gerät das Wort inzwischen später geübt, bleibt dessen Stand stehen (dieser kommt vielleicht erst Tage später raus) */
const dbStand = (id, stand) => dbPatch("vokabeln", id, stand, "or=(last_reviewed_at.is.null,last_reviewed_at.lte." + stand.last_reviewed_at + ")");
async function dbDelete(table, id) {
  const list = localList(table); if (list) { const i = list.findIndex(x => x.id === id); if (i >= 0) list.splice(i, 1); }
  bump();
  return Api.write("DELETE", table, "id=eq." + encodeURIComponent(id));
}
const stripLocal = o => { const c = {}; Object.keys(o).forEach(k => { if (!k.startsWith("_")) c[k] = o[k]; }); return c; };

/* ---------------- Übernahme der Altdaten ----------------
   Läuft nach jedem Laden (idempotent):
     • Fächer anlegen, die in Stundenplan/Prüfungen vorkommen
     • Vokabeln ohne Sammlung → Sammlung aus dem bisherigen Feld „sprache“
     • Prüfungen mit alter Themenliste → Thema + Unterthemen
   Routinen, die weiterhin im alten Format schreiben, werden so laufend
   in das neue Modell überführt. */
async function normalizeEngine() {
  const names = new Set(FACHER.concat(["Französisch", "Englisch"]).concat(STATE.kl.map(k => k.fach).filter(Boolean)));
  for (const n of names) {
    if (!ES.subjects.some(s => s.name === n)) await dbInsert("subjects", { name: n, color: fcol(n), language_code: LANG_CODE[n] || null }, "user_id,name");
  }
  // Vokabeln → Sammlungen
  const orphan = STATE.vo.filter(v => !v.collection_id);
  const byDeck = {}; orphan.forEach(v => { const k = (v.sprache || "Allgemein").trim(); (byDeck[k] = byDeck[k] || []).push(v); });
  for (const [name, cards] of Object.entries(byDeck)) {
    let col = ES.collections.find(c => c.name.toLowerCase() === name.toLowerCase());
    if (!col) {
      const code = guessLangCode(name);
      col = (await dbInsert("vocab_collections", { name, source_language: code, target_language: "de", subject_id: code === "de" ? subjectId(subjectInName(name)) : subjectId(langName(code)) }, "user_id,name")).row;
    }
    const patch = { collection_id: col.id, source_language: col.source_language, target_language: col.target_language, subject_id: col.subject_id || null };
    cards.forEach(v => Object.assign(v, patch));
    for (let i = 0; i < cards.length; i += 150) {
      const ids = cards.slice(i, i + 150).map(v => encodeURIComponent(v.id)).join(",");
      await Api.write("PATCH", "vokabeln", "id=in.(" + ids + ")", patch);
    }
  }
  // Korrektur: Lektionen mit Fachnamen (z. B. „Chemie“), die beim ersten Übernehmen als Französisch eingeordnet wurden
  for (const c of ES.collections) {
    const subj = subjectInName(c.name);
    if (c.source_language !== "fr" || c.target_language !== "de" || Engine.guessLanguage(c.name) || !subj) continue;
    const fix = { source_language: "de", target_language: "de", subject_id: subjectId(subj) };
    await dbPatch("vocab_collections", c.id, fix);
    const cards = cardsOf(c.id); cards.forEach(v => Object.assign(v, { source_language: "de", target_language: "de", subject_id: fix.subject_id }));
    for (let i = 0; i < cards.length; i += 150) await Api.write("PATCH", "vokabeln", "id=in.(" + cards.slice(i, i + 150).map(v => encodeURIComponent(v.id)).join(",") + ")", { source_language: "de", target_language: "de", subject_id: fix.subject_id });
  }
  // Alte Themenlisten → Thema + Unterthemen (+ bisherige Selbsteinschätzungen als Ereignis)
  for (const k of STATE.kl) {
    if (k._topicsMigrated || k.topics_migrated) continue;
    const has = ES.topics.some(t => t.exam_id === k.id);
    if (!has && k.themen && k.themen.length) {
      const topic = (await dbInsert("topics", { title: klTitle(k), exam_id: k.id, subject_id: subjectId(k.fach), priority: 2, status: "active" })).row;
      for (let i = 0; i < k.themen.length; i++) {
        const t = k.themen[i];
        const st = (await dbInsert("subtopics", { topic_id: topic.id, title: String(t.text || "Unterthema").slice(0, 160), difficulty: 2, sort: i })).row;
        const prior = t.done ? 1 : (t.score != null ? +t.score / 100 : null);
        if (prior != null) await logEvent({ type: "self_assessment", result: prior, subject: k.fach, exam_id: k.id, topic_id: topic.id, subtopic_id: st.id, detail: { source: "übernommen aus der alten Themenliste" } });
      }
    }
    k._topicsMigrated = true;
    await Api.write("PATCH", "klausuren", "id=eq." + encodeURIComponent(k.id), { topics_migrated: true }).catch(() => {});
  }
  bump();
}

/* ---------------- Lernereignisse ---------------- */
function logEvent(e) {
  const row = Object.assign({ id: Engine.uuid(), created_at: new Date().toISOString(), detail: {} }, e);
  if (row.result != null) row.result = Math.round(Math.max(0, Math.min(1, row.result)) * 1000) / 1000;
  ES.events.push(row); bump();
  Api.write("POST", "learning_events", null, row).catch(err => { console.warn("Lernereignis", err); toast("Lernereignis konnte nicht gespeichert werden: " + err.message, true); });
  return row;
}
/** Lernstand-Cache in subtopics.mastery_score aktualisieren (für Abfragen außerhalb der App) */
function syncMasteryCache(subIds) {
  [...new Set(subIds)].forEach(id => {
    const st = ES.subtopics.find(s => s.id === id); if (!st) return;
    const m = masteryOf(id).score;
    if (st.mastery_score !== m) dbPatch("subtopics", id, { mastery_score: m, updated_at: new Date().toISOString() });
  });
}

/* ---------------- Selektoren ---------------- */
const subjectId = name => { const s = ES.subjects.find(x => x.name === name); return s ? s.id : null; };
const topicById = id => ES.topics.find(t => t.id === id) || null;
const subById = id => ES.subtopics.find(s => s.id === id) || null;
const exById = id => ES.exercises.find(e => e.id === id) || null;
const colById = id => ES.collections.find(c => c.id === id) || null;
const topicsOfExam = examId => ES.topics.filter(t => t.exam_id === examId).sort((a, b) => a.sort - b.sort || String(a.created_at).localeCompare(String(b.created_at)));
const subsOfTopic = topicId => ES.subtopics.filter(s => s.topic_id === topicId).sort((a, b) => a.sort - b.sort || String(a.created_at).localeCompare(String(b.created_at)));
const exercisesOf = subId => ES.exercises.filter(e => e.subtopic_id === subId);
const subsOfExam = examId => topicsOfExam(examId).filter(t => t.status !== "paused").flatMap(t => subsOfTopic(t.id).map(s => Object.assign({ priority: t.priority }, s)));
const examOfSub = st => { const t = st && topicById(st.topic_id); return t && t.exam_id != null ? klById(t.exam_id) : null; };
const cardsOf = colId => STATE.vo.filter(v => v.collection_id === colId);
/* ---------------- Abgehakt ----------------
   Ein abgehaktes Wort kann Filip schon: Es kommt in keiner Runde, keinem Tagesplan und keiner Zahl „fällig“ mehr vor. Sein Lernstand
   bleibt unberührt, wieder geöffnet geht es genau dort weiter. Für Klausuren und Vokabeltests zählt es als gelernt.
   einstellungen.vok_fertig = { s: { <Sammlung>: <Zeitpunkt> }, w: { <Karte>: 1 | 0 } } – die Angabe am Wort geht vor. Wörter, die erst
   nach dem Abhaken der Sammlung dazukommen, sind offen. Ein Objekt, damit zwei Geräte gleichzeitig abhaken können. */
const vokFertig = () => memo("fertig", () => { const f = setting("vok_fertig", null) || {}; return { s: f.s || {}, w: f.w || {} }; });
const mitSammlungFertig = v => { const t = vokFertig().s[v.collection_id]; return !!t && !(v.created_at && Date.parse(v.created_at) > Date.parse(t)); };
const istFertig = v => { const w = vokFertig().w[v.id]; return w == null ? mitSammlungFertig(v) : !!w; };
const offene = cards => cards.filter(v => !istFertig(v));
const sammlungIstFertig = colId => { const c = cardsOf(colId); return c.length > 0 && c.every(istFertig); };
/** Für Klausur und Test: Ein abgehaktes Wort zählt wie eines, das fest sitzt */
const alsGelernt = v => istFertig(v) ? Object.assign({}, v, Engine.markKnown(v, Date.now())) : v;
function fertigSpeichern(f, pause) { const r = setSetting("vok_fertig", f, pause); bump(); return r; }
function fertigSetzen(cards, on, pause) {
  const f = vokFertig(), w = Object.assign({}, f.w);
  cards.forEach(v => { if (mitSammlungFertig(v) === !!on) delete w[v.id]; else w[v.id] = on ? 1 : 0; });
  return fertigSpeichern({ s: Object.assign({}, f.s), w }, pause);
}
function sammlungFertigSetzen(colId, on) {
  const f = vokFertig(), w = Object.assign({}, f.w), s = Object.assign({}, f.s); cardsOf(colId).forEach(v => delete w[v.id]);
  if (on) s[colId] = new Date(Math.max(Date.now(), ...cardsOf(colId).map(v => Date.parse(v.created_at) || 0))).toISOString(); else delete s[colId];   // geht die Uhr hier nach, zählen trotzdem alle Wörter mit
  return fertigSpeichern({ s, w });
}
function eventsBySub() { return memo("ebs", () => { const m = {}; ES.events.forEach(e => { if (e.subtopic_id) (m[e.subtopic_id] = m[e.subtopic_id] || []).push(e); }); return m; }); }
function masteryOf(subId) { return memo("m:" + subId, () => Engine.subtopicMastery(eventsBySub()[subId] || [], Date.now())); }
function lastExerciseResult(exId) { for (let i = ES.events.length - 1; i >= 0; i--) { const e = ES.events[i]; if (e.exercise_id === exId && e.result != null) return +e.result; } return null; }
function recentMistakes(subId, n) {
  const out = [];
  (eventsBySub()[subId] || []).slice().reverse().forEach(e => {
    if (out.length >= (n || 5)) return;
    const d = e.detail || {};
    (d.mistakes || []).forEach(x => { if (out.length < (n || 5) && !out.includes(x)) out.push(x); });
    if (+e.result < 0.5 && d.mistake && !out.includes(d.mistake)) out.push(d.mistake);
  });
  return out;
}
/** Vokabel-Lernstand einer Sammlung – nur wenn schon abgefragt (sonst null) */
function collectionMastery(colId) {
  const cards = cardsOf(colId); if (!cards.some(c => istFertig(c) || !Engine.isNew(c))) return null;
  return Engine.vocabStats(cards.map(alsGelernt), Date.now()).mastery;
}
function linkedCollections(k) {
  const loc = (!k.vokabel_lektionen || !k.vokabel_lektionen.length) ? lsGet("lc_kl_" + k.id, {}).vokabel_lektionen : null;
  const names = (loc || k.vokabel_lektionen || []).map(x => String(x).toLowerCase());
  return ES.collections.filter(c => names.includes(c.name.toLowerCase()));
}
/* ---------------- Vokabeltests (Prüfung mit fester Sammlung, z. B. „Voc. 7A p. 222/223“) ---------------- */
const VT_PREFIX = "Vokabeltest: ";
// Erkennt auch Tests, die per Foto/Aushang eingetragen wurden („Voc. 7A …“, „test de vocabulaire“, „Vokabeltest Unit 3“)
const VT_RE = /vokabel|vocab|\bvoc\.|test de vocabulaire|lexique/i;
const isVocabTest = k => !!k && (k.description === "Vokabeltest" || VT_RE.test(k.thema || "") || VT_RE.test(k.description || ""));
const vtName = k => String(k.thema || "").replace(/^vokabeltest:?\s*/i, "") || "Vokabeltest";
const upcomingTests = () => upcomingKL().filter(isVocabTest);
const testCards = k => { const ids = linkedCollections(k).map(c => c.id); return STATE.vo.filter(v => ids.includes(v.collection_id)); };
const testDayMs = k => new Date(k.datum + "T08:00:00").getTime();
function testStatusOf(k) { return memo("ts:" + k.id, () => Engine.testStatus(testCards(k).map(alsGelernt), testDayMs(k))); }
function testQueueOf(k) { return memo("tq:" + k.id, () => Engine.testQueue(offene(testCards(k)), { now: Date.now(), daysLeft: daysUntil(k.datum), testDay: testDayMs(k) })); }
/** Anstehender Test, zu dem diese Sammlung gehört (für die Begrenzung der Wiederholungsabstände) */
const testForCollection = colId => upcomingTests().find(k => linkedCollections(k).some(c => c.id === colId)) || null;
function readinessOf(k) {
  if (isVocabTest(k)) return memo("r:" + k.id, () => { const s = testStatusOf(k); return { score: s.expected, total: s.total, withData: s.seen, secure: s.secure, test: true }; });
  return memo("r:" + k.id, () => Engine.examReadiness(subsOfExam(k.id), id => masteryOf(id).score, linkedCollections(k).map(c => collectionMastery(c.id))));
}
function minutesTodayFor(pred) {
  const t = todayISO();
  return Math.round(ES.sessions.filter(s => s.started_at && isoLocal(new Date(s.started_at)) === t && pred(s)).reduce((a, s) => a + (s.active_seconds || 0), 0) / 60);
}
function priorities() {
  return memo("prio", () => Engine.prioritize({
    now: Date.now(), topicById, examById: id => klById(id),
    // Schon geschrieben, oder es gibt einen Kurs zur Klausur (dann übt Filip damit) → keine Einzelthemen mehr vorschlagen
    subtopics: ES.subtopics.filter(st => { const ex = examOfSub(st); return !ex || !(klDone(ex.id) || kursZu(ex)); }),
    masteryOf: id => masteryOf(id), minutesToday: id => minutesTodayFor(s => s.subtopic_id === id)
  }));
}
function focusCollections() { const tr = getTrainer(); if (!tr.on || !tr.lessons.length) return null; const n = tr.lessons.map(x => x.toLowerCase()); return ES.collections.filter(c => n.includes(c.name.toLowerCase())).map(c => c.id); }
function vocabDue() {
  return memo("due", () => {
    const now = Date.now(); const focus = focusCollections();
    return activeCols().filter(c => !focus || focus.includes(c.id)).map(c => ({ id: c.id, name: c.name, count: offene(cardsOf(c.id)).filter(v => Engine.isDue(v, now)).length })).filter(x => x.count > 0);
  });
}
/* ---------------- Tagesziel Vokabeln ----------------
   Höchstens NEW_PER_DAY neue Wörter pro Tag (Successive Relearning: wenige neue,
   dafür sicher). „Fertig für heute“ = nichts fällig und Tageskontingent erreicht. */
const NEW_PER_DAY = 10;
function newToday(colIds) {
  const t = todayISO();
  return ES.events.filter(e => e.vocab_id && e.detail && e.detail.fresh && isoLocal(new Date(e.created_at)) === t && (!colIds || colIds.includes((cardById(e.vocab_id) || {}).collection_id))).length;
}
const newLeftToday = () => Math.max(0, NEW_PER_DAY - newToday());
/* Tagespaket: Hat sich viel angestaut, sind jeden Tag 20 Wiederholungen dran – dann ist Schluss für heute. Neue Wörter kommen
   erst wieder dazu, wenn der Berg weg ist. So gibt es jeden Tag ein Ziel, das man schaffen kann. */
const VOK_PAKET = 20;
function vocabPaket(pool) {
  const s = dayStatus(pool), ids = new Set(pool.map(v => String(v.id))), t = todayISO();
  const heute = new Set(ES.events.filter(e => e.vocab_id && ids.has(String(e.vocab_id)) && isoLocal(new Date(e.created_at)) === t).map(e => String(e.vocab_id))).size;
  const voll = s.due > VOK_PAKET || (heute > 0 && heute + s.due > VOK_PAKET);   // gestaut
  const rest = voll ? Math.max(0, VOK_PAKET - heute) : s.open;
  return { due: s.due, fresh: s.fresh, heute, gestaut: voll, rest, done: rest === 0 };
}
/** Karten für den Punkt „Vokabeln“ im Tagesplan: ohne die Sammlungen, die ein Vokabeltest oder eine nahe Klausur selbst einplant */
function planCards() {
  const eigen = new Set(upcomingKL().filter(k => isVocabTest(k) ? upcomingTests().includes(k) : daysUntil(k.datum) <= KLAUSUR_HORIZON).flatMap(k => linkedCollections(k).map(c => c.id)));
  const focus = focusCollections(); return activeCards().filter(v => !eigen.has(v.collection_id) && (!focus || focus.includes(v.collection_id)));
}
const cardById = id => STATE.vo.find(v => String(v.id) === String(id));
/** pool: Karten-Auswahl (Sammlung o. ä.) → was heute noch offen ist */
function dayStatus(pool) {
  const now = Date.now(); pool = pool || activeCards();
  const due = pool.filter(v => Engine.isDue(v, now)).length;
  const fresh = Math.min(newLeftToday(), pool.filter(Engine.isNew).length);
  const tomorrowEnd = Engine.startOfDay(now) + 2 * Engine.DAY;
  const tomorrow = pool.filter(v => !Engine.isNew(v) && !Engine.isDue(v, now) && v.next_review_at && new Date(v.next_review_at).getTime() < tomorrowEnd).length;
  const nextAt = pool.filter(v => !Engine.isNew(v) && v.next_review_at && new Date(v.next_review_at).getTime() > now).map(v => new Date(v.next_review_at).getTime()).sort((a, b) => a - b)[0] || null;
  return { due, fresh, open: due + fresh, done: due + fresh === 0, tomorrow, nextAt };
}
/* ---------------- Archiv ----------------
   Sammlungen vergangener Vokabeltests werden automatisch archiviert (nicht gelöscht):
   nicht mehr in der Liste, im Tagesplan oder in Lernrunden. Wiederherstellen jederzeit.
   Manuell: Einstellung „archiv_sammlungen“; zurückgeholt: „archiv_ausnahmen“. */
function archivedIds() {
  return memo("arch", () => {
    const manual = setting("archiv_sammlungen", []) || [], keep = setting("archiv_ausnahmen", []) || [];
    const set = new Set(manual);
    const linked = k => (k.vokabel_lektionen || []).map(x => String(x).toLowerCase());
    ES.collections.forEach(c => {
      if (keep.includes(c.id)) return;
      const n = c.name.toLowerCase();
      const tests = STATE.kl.filter(k => isVocabTest(k) && linked(k).includes(n));
      const upcoming = STATE.kl.some(k => linked(k).includes(n) && daysUntil(k.datum) >= 0 && k.punkte == null);
      if (tests.length && !upcoming && tests.every(k => daysUntil(k.datum) < 0)) set.add(c.id);
    });
    return set;
  });
}
const isArchived = colId => archivedIds().has(colId);
const activeCols = () => ES.collections.filter(c => !isArchived(c.id));
/** Alle Wörter, die gerade gelernt werden: nicht im Archiv und nicht abgehakt */
const activeCards = () => memo("activeCards", () => { const a = archivedIds(); return STATE.vo.filter(v => !a.has(v.collection_id) && !istFertig(v)); });
async function setArchived(colId, on) {
  const manual = (setting("archiv_sammlungen", []) || []).filter(x => x !== colId);
  const keep = (setting("archiv_ausnahmen", []) || []).filter(x => x !== colId);
  if (on) manual.push(colId); else keep.push(colId);
  await setSetting("archiv_sammlungen", manual); await setSetting("archiv_ausnahmen", keep); bump();
}
const troubleCards = () => activeCards().filter(Engine.isTrouble);
const troubleExercises = () => ES.exercises.filter(e => { const r = lastExerciseResult(e.id); return r != null && r < 0.5; });
const budgetMinutes = () => (ES.profile && ES.profile.daily_minutes) || 30;
const zahlFertig = () => memo("zahlFertig", () => STATE.vo.filter(istFertig).length);
const planNeu = () => Math.min(newLeftToday(), planCards().filter(Engine.isNew).length);
const planFaellig = () => { const cols = new Set(planCards().map(v => v.collection_id)); return vocabDue().filter(x => cols.has(x.id)); };
/** Tagesplan: einmal pro Tag berechnet und gespeichert, damit er sich nicht unter der Hand umsortiert */
function todayPlan(forceNew) {
  const key = "lc_plan_" + todayISO();
  let plan = forceNew ? null : lsGet(key, null);
  // neu berechnen, sobald neue Themen/Prüfungen/Sammlungen dazukommen (z. B. nach dem Themen-Assistenten) oder eine Sammlung abgehakt wird
  const sig = ES.subtopics.length + ":" + upcomingKL().length + ":" + ES.collections.length + ":" + Object.keys(vokFertig().s).map(x => x.slice(0, 8)).sort().join();
  const vokAlt = plan && plan.v === 5 ? plan.items.find(i => i.kind === "vocab") : null, wiederDa = plan && plan.fertig !== zahlFertig() && !vokAlt && planFaellig().length + planNeu() > 0;   // Wörter wieder geöffnet
  if (!plan || plan.v !== 5 || plan.sig !== sig || wiederDa) {
    const p = Engine.dailyPlan({ budgetMin: budgetMinutes(), vocabDue: planFaellig(), vocabNew: planNeu(), priorities: priorities(), troubleCount: troubleCards().length + troubleExercises().length });
    plan = { v: 5, sig, fertig: zahlFertig(), budget: p.budget, items: p.items.map(i => ({ key: i.key, kind: i.kind, minutes: i.minutes, title: i.title, sub: i.sub, reasons: i.reasons, subtopic_id: i.ref ? i.ref.subtopic.id : null })) };
    // Heute schon Vokabeln geübt und dann den Rest abgehakt: Der geschaffte Schritt bleibt stehen
    if (vokAlt && !plan.items.some(i => i.kind === "vocab") && ES.sessions.some(s => sameDay(s.started_at) && s.mode === "vocab" && s.status === "completed" && s.exam_id == null)) plan.items.unshift(Object.assign({}, vokAlt, { title: "Vokabeln geübt", sub: "Für heute geschafft" }));
    lsSet(key, plan);
  }
  // Auftrag für heute: was in den nächsten 3 Tagen geschrieben wird → Themen festlegen → Vokabeltests → übrige Klausuren → Rest.
  // Live berechnet (nicht im Tages-Cache), damit erledigte Schritte sofort abgehakt sind.
  const exams = upcomingKL().filter(k => !isVocabTest(k));
  const examItems = exams.flatMap(examMissionItems);
  const setup = examItems.filter(i => i.kind === "setup"), phase = examItems.filter(i => i.kind !== "setup");
  const tests = upcomingTests().flatMap(testPlanItems);
  // Am Tag der Probeklausur und am Vortag keine zusätzlichen Einzelthemen derselben Klausur
  const busy = new Set(phase.filter(i => i.kind === "mock" || i.kind === "final").map(i => String(i.exam_id)));
  const rest = plan.items.filter(i => i.kind !== "test" && !(i.kind === "subtopic" && busy.has(String((examOfSub(subById(i.subtopic_id)) || {}).id))));
  const tage = i => i.exam_id == null ? 99 : daysUntil(klById(i.exam_id).datum), nah = i => tage(i) <= 3;
  const alle = setup.concat(tests, phase), vorn = alle.filter(nah).map((i, n) => ({ i, n })).sort((a, b) => tage(a.i) - tage(b.i) || a.n - b.n).map(x => x.i);
  // Am Abend vor einer Klausur und am Klausurtag zählt nur sie: Alles, was warten kann, wartet bis danach
  const abend = exams.some(k => daysUntil(k.datum) <= 1);
  plan = Object.assign({}, plan, { items: abend ? vorn : vorn.concat(alle.filter(i => !nah(i)), rest) });
  // Reihenfolge bleibt stabil; Begründungen und Fortschritt sind immer aktuell
  const prio = priorities();
  plan.items.forEach(i => {
    if (i.kind === "subtopic") { const p = prio.find(x => x.subtopic.id === i.subtopic_id); const st = subById(i.subtopic_id); if (p) i.reasons = p.reasons; if (st) i.title = st.title; }
    if (i.exam_id != null) return;   // Schritte zu Klausur und Vokabeltest kennen ihren Stand selbst
    i.doneMin = i.kind === "vocab" ? minutesTodayFor(s => s.mode === "vocab" && s.status === "completed" && s.exam_id == null)
      : i.kind === "errors" ? minutesTodayFor(s => s.mode === "errors")
      : minutesTodayFor(s => s.subtopic_id === i.subtopic_id);
    if (i.kind === "vocab") {
      // erledigt = nichts mehr fällig und Tageskontingent neuer Wörter genutzt, bei einem Berg: das Tagespaket geschafft
      const p = vocabPaket(planCards()); i.done = p.done;
      if (p.gestaut) { i.title = p.rest ? plural(p.rest, "fällige Vokabel", "fällige Vokabeln") : VOK_PAKET + " Vokabeln wiederholt"; i.sub = "Dein Paket für heute, danach ist Schluss"; i.minutes = Math.max(4, Math.ceil(VOK_PAKET * 0.4)); i.paket = p.rest; }
      else if (!i.done && plan.fertig !== zahlFertig()) { const n = Engine.dailyPlan({ vocabDue: planFaellig(), vocabNew: planNeu() }).items[0]; if (n) Object.assign(i, { title: n.title, sub: n.sub, minutes: n.minutes }); }   // seitdem einzelne Wörter abgehakt
      if (i.done) i.doneMin = Math.max(i.doneMin, i.minutes);
    } else i.done = i.doneMin >= i.minutes * 0.8;
  });
  return plan;
}
/* ---------------- Klausur-Fahrplan (Engine.examRoadmap) ---------------- */
const KLAUSUR_HORIZON = 21;   // ab 3 Wochen vorher plant die App mit
const sameDay = iso => iso && isoLocal(new Date(iso)) === todayISO();
function mockInfo(k) {
  const ms = ES.sessions.filter(s => s.mode === "exam" && String(s.exam_id) === String(k.id) && s.status === "completed" && s.started_at).map(s => s.started_at).sort();
  const last = ms[ms.length - 1]; if (!last) return null;
  return { at: last, daysAgo: Engine.calDays(new Date(last).getTime(), Date.now()) };
}
const reviewSessions = (k, mock) => mock ? ES.sessions.filter(s => String(s.exam_id) === String(k.id) && ["topic", "mixed", "errors"].includes(s.mode) && s.status === "completed" && s.started_at > mock.at) : [];
function roadmapOf(k) {
  const mock = mockInfo(k);
  return Engine.examRoadmap({ daysLeft: daysUntil(k.datum), hasTopics: subsOfExam(k.id).length > 0, mockDoneDaysAgo: mock ? mock.daysAgo : null, reviewDone: reviewSessions(k, mock).length > 0 });
}
const weakestSubs = (k, n) => subsOfExam(k.id).map(s => ({ s, m: masteryOf(s.id).score })).sort((a, b) => (a.m == null ? -1 : a.m) - (b.m == null ? -1 : b.m)).slice(0, n || 2).map(x => x.s);
const mockMinutes = k => Math.min(k.dauer || 90, 135);
/** Kurs aus der Datenbank, der genau für diese Klausur gebaut wurde, sonst null */
function kursZu(k) { const c = k && typeof kursOfFach === "function" && typeof TR !== "undefined" ? kursOfFach(k.fach, k.id) : null; return c && c.db && String(c.klausur_id || "") === String(k.id) ? c : null; }
/** Tag der Klausur zu einem Kurs: der Termin in der App (der kann verlegt werden), sonst der aus dem Kurs */
const kursDatum = c => { const k = c.klausur_id && klById(c.klausur_id); return (k && k.datum) || c.datum || ""; };
/** In der App verlegt? Dann wandern die festen Tage im Kurs mit: Der letzte Tag im Lernplan bleibt der Klausurtag */
const kursVersatz = c => { const p = c.plan || [], alt = p.length ? p[p.length - 1].d : c.datum, neu = kursDatum(c); return alt && neu && alt !== neu ? Math.round((new Date(neu + "T12:00:00") - new Date(alt + "T12:00:00")) / 864e5) : 0; };
const kursTag = (c, iso) => { const n = iso ? kursVersatz(c) : 0; return n ? addDays(iso, n) : iso; };
const kursPlan = c => { const n = kursVersatz(c), p = c.plan || []; return n ? p.map(x => Object.assign({}, x, { d: addDays(x.d, n), title: String(x.title || "").replace(/^(Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag)\s*[:,]\s*/, "") })) : p; };
/** Klausurtraining zu dieser Klausur, sonst null */
const trainingOf = k => { const c = kursZu(k); return c && TR.has(c) ? c : null; };
/** Beginn der Klausur: die eingetragene Uhrzeit, bei „5.–6. Stunde“ der Anfang der Stunde, sonst "" */
const klZeit = k => { const u = String(k.uhrzeit || "").trim(); if (/\d[:.]\d\d/.test(u)) return /uhr/i.test(u) ? u : u + " Uhr"; const t = klSlot(k); return t ? SLOTS[t.s][0] + " Uhr" : u; };
/** Worum geht es? Mit Lernkurs dessen Titel (das alte Feld „Thema“ passt dann oft nicht mehr) */
const klName = k => { const c = kursZu(k); return c && c.title ? c.title : klTitle(k); };
/** Wie weit bin ich? Mit Klausurtraining zählen dessen Aufgaben, sonst die Themen → { pct | null, text } */
function klStand(k) {
  const c = trainingOf(k); if (c) { const s = trStat(c); return { pct: Math.round(s.ok / s.n * 100), text: s.ok + " von " + s.n + " Aufgaben sitzen" }; }
  const r = readinessOf(k), p = r && r.score != null ? r.score : null; return { pct: p, text: p == null ? "" : p + " % bereit" };
}
/** Fahrplan bis zur Klausur → [{ date, bis, label, sub, state }]. Gibt es einen Kurs mit Lernplan, gilt der. Gleiche Tage hintereinander
    werden zu einer Zeile zusammengefasst („25.12. bis 02.01.“). */
function fahrplanOf(k) {
  const t = todayISO(), c = kursZu(k), out = [];
  const tage = c && kursPlan(c).some(p => p.d >= t) ? kursPlan(c).filter(p => p.d >= t).map(p => ({ date: p.d, label: p.title, sub: p.tasks.map(x => String(x.t).replace(/\*\*/g, "")).join(" · ") }))
    : roadmapOf(k).map(s => ({ date: addDays(t, s.day), label: s.label, sub: s.sub }));
  tage.forEach(x => { const v = out[out.length - 1]; if (v && v.date !== t && v.label === x.label && v.sub === x.sub && addDays(v.bis, 1) === x.date) v.bis = x.date; else out.push({ date: x.date, bis: x.date, label: x.label, sub: x.sub, state: x.date === t ? "now" : "future" }); });
  return out;
}
/* Schritte, deren Stand die App nicht selbst messen kann (Merkblatt lesen, Lernplan-Tag), hakt Filip ab; „Später“ lässt einen
   Schritt bis zu einem Tag ruhen. einstellungen.plan_merk = { "<Schritt>": { s: "fertig" | "spaeter", bis: "JJJJ-MM-TT" } } */
const planMerk = () => setting("plan_merk", {}) || {};
const planFertig = key => { const x = planMerk()[key]; return !!x && x.s === "fertig" && x.bis === todayISO(); };
const planRuht = key => { const x = planMerk()[key]; return !!x && x.s === "spaeter" && x.bis > todayISO(); };
function planSetzen(key, s, bis) {
  const t = todayISO(), m = {}; Object.entries(planMerk()).forEach(([k, x]) => { if (x && x.bis >= t) m[k] = x; });   // Altes fällt weg
  m[key] = { s, bis: bis || t }; return setSetting("plan_merk", m);
}
/** Was am Klausurtag in die Tasche muss: eigene Liste, sonst die Zeile „Einpacken: …“ aus dem Lernplan des Kurses, sonst je Fach */
function mitListe(k) {
  if (k.mitnehmen.length) return k.mitnehmen;
  const c = kursZu(k), z = c && (c.plan || []).flatMap(p => p.tasks || []).map(t => /^Einpacken:\s*(.+)$/.exec(String(t.t || ""))).find(Boolean);
  return (z ? z[1].replace(/\.$/, "").split(/,\s*/) : MITNEHMEN_DEFAULT[k.fach] || ["Stifte", "Wasser"]).map((t, i) => ({ id: "m" + i, text: t.charAt(0).toUpperCase() + t.slice(1), done: false }));
}
/** Klausurtraining heute: die Blöcke bis heute, am Vorabend alles, was noch offen ist */
function trainingItem(k, c, base) {
  const d = daysUntil(k.datum), t = todayISO(), dran = trListe(c).filter(e => !e.spaeter && (d <= 1 || !e.x.b.tag || kursTag(c, e.x.b.tag) <= t)), s = trStat(c), nx = dran[0];
  if (!nx) return base("training", 10, s.ok === s.n ? "Klausurtraining geschafft" : "Klausurtraining für heute geschafft", s.ok + " von " + s.n + " Aufgaben sitzen", [], true);
  return Object.assign(base("training", nx.x.a.min, "Aufgabe " + nx.x.nr + ": " + nx.x.a.titel, s.ok + " von " + s.n + " Aufgaben sitzen" + (d === 1 && new Date().getHours() >= 21 ? " · nur, wenn du noch fit bist" : ""), [trWarum(c, nx)].filter(Boolean), false), { task: nx.x.a.id });
}
const EXAM_NEW = 8;   // neue Klausur-Wörter am Tag
/** Tagespaket der Wörter, die mit der Klausur verknüpft sind: 8 neue und was fällig ist, zusammen aber nur so viel, wie in eine Runde
    passt. Genau das kündigt der Schritt im Tagesplan an, übt die Runde und zählt die Zusammenfassung. */
function examPaket(k) {
  const words = examVocab(k), ids = new Set(words.map(v => String(v.id))), t = todayISO(), now = Date.now(), offen = offene(words), left = offen.filter(Engine.isNew).length, due = offen.filter(v => Engine.isDue(v, now)).length;
  const ev = ES.events.filter(e => e.vocab_id && ids.has(String(e.vocab_id)) && isoLocal(new Date(e.created_at)) === t), heute = new Set(ev.map(e => String(e.vocab_id))).size;
  const fresh = Math.min(left, Math.max(0, EXAM_NEW - ev.filter(e => e.detail && e.detail.fresh).length)), alt = Math.min(due, Math.max(0, Engine.ROUND.maxCards - heute - fresh));
  return { n: words.length, left, due, fresh, alt, heute, gestaut: due > alt, rest: fresh + alt, done: !(fresh + alt) };
}
function examVocabItem(k, base) {
  const p = examPaket(k), cols = linkedCollections(k); if (!p.n) return null;
  const was = [p.fresh ? plural(p.fresh, "neues Wort", "neue Wörter") : "", p.alt ? plural(p.alt, "Wiederholung", "Wiederholungen") : ""].filter(Boolean).join(" + ");
  return base("examvocab", Math.max(4, Math.min(15, Math.ceil(p.alt * 0.4 + p.fresh * 0.8))), k.fach + ": " + (was || "Wörter für heute geschafft"), (cols.length === 1 ? "„" + cols[0].name + "“ · " : "") + (p.n - p.left) + " von " + p.n + " gelernt", [], p.done);
}
/** Schritte einer Klausur für heute. Mit Kurs: Klausurtraining bzw. Lernplan des Kurses, sonst Themen festlegen, Probeklausur, Nacharbeiten, Vortag.
    Dazu die verknüpften Wörter und am Vorabend Merkblatt und Tasche. */
function examMissionItems(k) {
  const d = daysUntil(k.datum); if (d < 1 || d > KLAUSUR_HORIZON) return [];
  const when = d === 1 ? "morgen" : "in " + d + " Tagen";
  const base = (kind, minutes, title, sub, reasons, done) => ({ key: kind + ":" + k.id, kind, exam_id: k.id, minutes, title, sub: k.fach + "-Klausur " + when + " · " + sub, reasons, done, doneMin: done ? minutes : 0 });
  const c = kursZu(k), voc = examVocabItem(k, base), day = c && !trainingOf(k) ? kursPlan(c).find(p => p.d === todayISO()) : null; let out;
  if (trainingOf(k)) out = [trainingItem(k, c, base)];
  else if (c) { out = day && day.tasks.length ? [base("kurs", 25, day.title.replace(/\s*\((?:ca\.|etwa)[^)]*\)\s*$/, ""), day.tasks.map(t => String(t.t).replace(/\*\*/g, "")).slice(0, 2).join(" · "), [], planFertig("kurs:" + k.id))] : []; }
  else out = missionOhneKurs(k, base);
  if (voc) out.push(voc);
  if (d === 1) {
    const mit = mitListe(k), drin = mit.filter(x => x.done).length;
    const zuletzt = [c && (c.sheet || []).length && !(day && day.tasks.some(t => t.sheet)) ? base("sheet", 10, "Merkblatt lesen", "alles Wichtige auf einer Seite", [], planFertig("sheet:" + k.id)) : null, base("pack", 3, "Tasche packen", drin ? drin + " von " + mit.length + " eingepackt" : mit.slice(0, 3).map(x => x.text).join(", ") + (mit.length > 3 ? " …" : ""), [], drin === mit.length)].filter(Boolean);
    // Nach 21 Uhr zuerst Merkblatt und Tasche: Schlaf bringt jetzt mehr als die nächste Aufgabe
    out = new Date().getHours() >= 21 ? zuletzt.concat(out) : out.concat(zuletzt);
  }
  return out.filter(i => !planRuht(i.key));
}
function missionOhneKurs(k, base) {
  const today = roadmapOf(k).filter(s => s.day === 0).map(s => s.kind);
  const mock = mockInfo(k), themen = subsOfExam(k.id).length > 0; const out = [];
  if (today.includes("setup")) out.push(base("setup", 5, "Festlegen, was in " + k.fach + " drankommt", "Themen aus Heft und Unterricht ankreuzen", ["Ohne Themenliste weiß die App nicht, was du üben sollst"], false));
  if ((themen && today.includes("mock")) || (mock && mock.daysAgo === 0)) out.push(base("mock", mockMinutes(k), "Probeklausur " + k.fach, mockMinutes(k) + " Min. wie echt, ohne Hilfen", ["Zeigt die Lücken, solange noch Zeit ist (" + Engine.MOCK_DAYS_BEFORE + " Tage vorher)"], !!(mock && mock.daysAgo === 0)));
  const rv = reviewSessions(k, mock);
  if (today.includes("review") || rv.some(s => sameDay(s.started_at))) {
    const w = weakestSubs(k, 1)[0];
    out.push(Object.assign(base("review", 15, "Probeklausur nacharbeiten" + (w ? ": " + w.title : ""), "dein schwächster Bereich", ["Fehler direkt nach der Probeklausur schließen"], rv.some(s => sameDay(s.started_at))), { subtopic_id: w ? w.id : null }));
  }
  if (themen && today.includes("final")) {
    const min = minutesTodayFor(s => String(s.exam_id) === String(k.id));
    const w = weakestSubs(k, 2);
    out.push(Object.assign(base("final", 20, "Letzte Wiederholung " + k.fach, w.length ? w.map(s => s.title).join(" · ") : "die zwei schwächsten Themen", ["Am Vortag nur festigen, nichts Neues – dann früh schlafen"], min >= 15), { subtopic_id: w[0] ? w[0].id : null, doneMin: min }));
  }
  return out;
}
/** Vokabeltest: Lernrunde, am Vortag zusätzlich Probetest */
function testPlanItems(k) {
  const it = testPlanItem(k); if (!it) return [];
  if (it.kind === "testsetup") return [it];
  const out = [it]; const d = daysUntil(k.datum);
  if (d <= 1) {
    const probe = ES.sessions.find(s => s.mode === "exam" && String(s.exam_id) === String(k.id) && s.status === "completed" && sameDay(s.started_at));
    out.push({ key: "probe:" + k.id, kind: "probe", exam_id: k.id, minutes: 15, title: "Probetest: " + vtName(k), sub: "Vokabeltest " + (d === 0 ? "heute" : "morgen") + " · alle Wörter, mit Zeitlimit, wie in der Schule" + (probe && probe.score != null ? " · " + Math.round(probe.score * 100) + " %" : ""), reasons: ["Prüft, ob es ohne Hilfe klappt – Fehlerwörter kommen danach in die Lernrunde"], done: !!probe, doneMin: probe ? 15 : 0 });
  }
  return out;
}
function testPlanItem(k) {
  const cards = testCards(k);
  if (!cards.length) {
    // Ohne Wörter kann nicht abgefragt werden – dann ist das Eintragen der erste Schritt
    const d = daysUntil(k.datum);
    return { key: "testsetup:" + k.id, kind: "testsetup", exam_id: k.id, minutes: 5, title: "Vokabeln eintragen: " + vtName(k),
      sub: "Vokabeltest " + (d === 0 ? "heute" : d === 1 ? "morgen" : "in " + d + " Tagen") + " · Liste einfügen, dann geht's los", reasons: ["Ohne die Wörter kann die App dich nicht abfragen"], done: false, doneMin: 0 };
  }
  const d = daysUntil(k.datum); const q = testQueueOf(k); const st = testStatusOf(k);
  const fresh = q.filter(Engine.isNew).length, rev = q.length - fresh;
  const doneMin = minutesTodayFor(s => String(s.exam_id) === String(k.id));
  const when = d === 0 ? "heute" : d === 1 ? "morgen" : "in " + d + " Tagen";
  return { key: "test:" + k.id, kind: "test", exam_id: k.id, minutes: Math.max(5, Math.min(25, Math.ceil(Math.max(q.length, 1) * 0.4))),
    title: vtName(k), sub: "Vokabeltest " + when + " · " + (q.length ? (fresh ? fresh + " neue" : "") + (fresh && rev ? " + " : "") + (rev ? rev + " Wiederholungen" : "") : "für heute erledigt") + " · " + (st.expected == null ? "noch nicht begonnen" : "erwartet " + st.expected + " % im Test"),
    reasons: [d <= 1 ? "Letzte Runde: alle Wörter noch einmal" : "Verteilt bis zum Test"], doneMin, done: !q.length };
}
/** Schwachstellen: geübte Unterthemen unter 70 % und Sammlungen mit Fehlerkarten */
function weakSpots(limit) {
  return memo("weak:" + limit, () => {
    const out = [];
    ES.subtopics.forEach(st => {
      // Schwachstelle = nachweislich schwache Leistung oder wiederholte Fehler – nicht bloß wenige Daten
      const m = masteryOf(st.id); if (m.score == null || m.score >= 70) return;
      if (m.base >= 0.7 && m.recentErrors < 2) return;
      const t = topicById(st.topic_id); const ex = examOfSub(st);
      if (ex && (ex.punkte != null || daysUntil(ex.datum) < 0)) return;
      out.push({ kind: "subtopic", id: st.id, label: st.title, sub: (ex ? ex.fach + " · " : "") + (t ? t.title : ""), pct: m.score, errors: m.recentErrors, daysSince: m.daysSince, mistakes: recentMistakes(st.id, 2), href: "#/trainer/start?mode=topic&sub=" + st.id });
    });
    activeCols().forEach(c => {
      const cards = offene(cardsOf(c.id)); const tr = cards.filter(Engine.isTrouble).length; if (!tr) return;
      const st = Engine.vocabStats(cards, Date.now());
      out.push({ kind: "collection", id: c.id, label: c.name, sub: "Vokabeln · " + groupName(c.source_language) + " · " + plural(tr, "Fehlerkarte", "Fehlerkarten"), pct: st.mastery, errors: tr, href: "#/trainer/start?mode=errors&col=" + c.id });
    });
    return out.sort((a, b) => a.pct - b.pct || b.errors - a.errors).slice(0, limit || 5);
  });
}
/** Lernzeit in Minuten je Tag (Sessions + ältere Fokus-Einträge) */
function minutesByDay() {
  return memo("mbd", () => {
    const m = {};
    ES.sessions.forEach(s => { if (!s.started_at || !s.active_seconds) return; const d = isoLocal(new Date(s.started_at)); m[d] = (m[d] || 0) + s.active_seconds / 60; });
    STATE.log.filter(l => l.art === "fokus").forEach(l => { m[l.datum] = (m[l.datum] || 0) + (l.minuten || 0); });
    return m;
  });
}
function activeDays() {
  return memo("ad", () => {
    const set = new Set();
    Object.entries(minutesByDay()).forEach(([d, v]) => { if (v >= 1) set.add(d); });
    ES.events.forEach(e => set.add(isoLocal(new Date(e.created_at))));
    STATE.log.filter(l => l.art === "vokabel" && l.anzahl > 0).forEach(l => set.add(l.datum));
    return set;
  });
}
const learnStreak = () => Engine.streak(activeDays(), Date.now());

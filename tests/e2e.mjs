// Ende-zu-Ende-Tests im echten Browser (Chromium) gegen ein In-Memory-Supabase.
// Ausführen: node tests/e2e.mjs   ·   Screenshots: SHOTS=/pfad node tests/e2e.mjs
// Aufgeteilt (z. B. drei Gruppen gleichzeitig): GRUPPE=1/3 node tests/e2e.mjs
import { MockBackend, seed, iso } from "./mock-backend.mjs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";

let pw;
try { pw = await import("playwright"); } catch (e) { pw = await import("/opt/node-tools/node_modules/playwright/index.mjs"); }
const { chromium } = pw.default || pw;
const APP = "file://" + fileURLToPath(new URL("../index.html", import.meta.url));
const SHOTS = process.env.SHOTS || ""; if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const only = process.argv[2] || "";
const [gruppe, gruppen] = (process.env.GRUPPE || "1/1").split("/").map(Number); let laufend = 0;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/opt/pw-browsers/chromium" });
let passed = 0, failed = 0;
const errors = [];

async function open(backend, o = {}) {
  const ctx = await browser.newContext({ viewport: o.viewport || { width: 1280, height: 860 }, colorScheme: o.colorScheme || "light" });
  const page = await ctx.newPage();
  page.on("pageerror", e => errors.push("pageerror: " + e.message));
  page.on("console", m => { if (m.type() === "error" && !/Failed to load resource|ERR_INTERNET_DISCONNECTED|ERR_FAILED/.test(m.text())) errors.push("console: " + m.text()); });
  page.on("dialog", d => d.accept());
  await page.route("**/*", r => backend.handle(r));
  if (o.now) await page.clock.setSystemTime(new Date(o.now));   // feste Uhrzeit für Szenarien mit festen Terminen
  await page.goto(APP + (o.hash || "#/dashboard"));
  return { ctx, page };
}
async function login(page) {
  // Das Anmeldeformular kann direkt nach dem Laden noch einmal neu gezeichnet werden → bei Bedarf erneut ausfüllen
  for (let i = 0; i < 3; i++) {
    await page.waitForSelector("#auth_form");
    await page.fill("#a_mail", "filip@example.org"); await page.fill("#a_pw", "geheim123");
    await page.click("#a_go");
    try { await page.waitForSelector(".dsh", { timeout: i < 2 ? 6000 : 15000 }); return; }
    catch (e) { if (i === 2 || !(await page.$("#auth_form"))) throw e; }
  }
}
/** Spielt die laufende Lernrunde durch: Einprägen (abschreiben), Abruf, bei Fehlern Lösung abtippen. wrong(n) → diese Antwort absichtlich falsch */
async function playRoundUI(page, wrong) {
  let n = 0;
  for (let guard = 0; guard < 120; guard++) {
    const it = await page.evaluate(() => { const it = TS && TS.status === "active" && Engine.current(TS); if (!it) return null; const c = cardById(it.vocab_id); const sd = Engine.vocabSides(c, it.direction); return { kind: it.kind, ans: sd.answers[0], raw: sd.answer }; });
    if (!it) break;
    if (it.kind === "vocab_study") { await page.fill("#vc", it.ans); await page.click("#st_next"); continue; }
    const bad = wrong && wrong(n++);
    await page.fill("#va", bad ? "falsch" : it.ans); await page.click("#va_check");
    if (bad) { await page.fill("#vc", it.ans); }
    await page.click("#va_next");
  }
}
/** Mathe-Aufgaben laufen im Papier-Modus – für Tipp-Tests auf „Lieber tippen“ umschalten */
async function typeMode(page) { await page.waitForSelector("#oa, #oa_type"); if (await page.$("#oa_type")) await page.click("#oa_type"); await page.waitForSelector("#oa"); }
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: SHOTS + "/" + name + ".png", fullPage: true }); };
const einst = (b, key) => (b.db.einstellungen.find(r => r.key === key) || {}).value;
/** Punkt in einem Knopf-Menü („+ Neu“, „Mehr“) antippen */
const menue = async (page, sel) => { await page.click(`.vmenu:has(${sel}) summary`); await page.click(sel); };
const go = async (page, hash) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(250); };
async function scenario(name, fn) {
  if (only && !name.toLowerCase().includes(only.toLowerCase())) return;
  if (laufend++ % gruppen !== gruppe - 1) return;
  const before = errors.length;
  try { await fn(); if (errors.length > before) throw new Error(errors.slice(before).join("\n")); passed++; console.log("  ✓ " + name); }
  catch (e) { failed++; console.log("  ✗ " + name + "\n    " + String(e.stack || e).split("\n").slice(0, 4).join("\n    ")); }
}

console.log("Ende-zu-Ende");

await scenario("Anmeldung + Übernahme der Altdaten in das neue Modell", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b);
  await login(page);
  assert.ok(b.db.klausuren.every(k => k.user_id), "Altdaten übernommen");
  assert.deepEqual(b.db.vocab_collections.map(c => c.name).sort(), ["Chemie", "Unit 1", "Unité 1"]);
  const chem = b.db.vocab_collections.find(c => c.name === "Chemie");
  assert.equal(chem.source_language, "de", "Fach-Lektion wird Fachbegriffe, nicht Französisch");
  assert.equal(chem.subject_id, b.db.subjects.find(s => s.name === "Chemie").id);
  assert.ok(b.db.vokabeln.every(v => v.collection_id), "jede Vokabel hat eine Sammlung");
  assert.equal(b.db.vocab_collections.find(c => c.name === "Unit 1").source_language, "en");
  const topic = b.db.topics.find(t => t.title === "Short Story Writing"); assert.ok(topic, "Thema aus alter Themenliste");
  assert.deepEqual(b.db.subtopics.filter(s => s.topic_id === topic.id).map(s => s.title), ["Structure", "Narrative Perspective", "Characterisation"]);
  assert.equal(b.db.learning_events.filter(e => e.type === "self_assessment").length, 1, "nur „erledigt“ wird als Selbsteinschätzung übernommen");
  assert.ok(b.db.klausuren.every(k => k.topics_migrated), "Migration markiert");
  // erneutes Laden erzeugt keine Duplikate
  b.log.length = 0; await page.reload(); await page.waitForSelector(".dsh"); await page.waitForTimeout(300);
  assert.equal(b.db.topics.length, 1); assert.equal(b.db.vocab_collections.length, 3);
  assert.deepEqual(b.log.filter(l => !l.startsWith("GET") && !l.includes("/rpc/")), [], "zweites Laden schreibt nichts");
  await shot(page, "01-dashboard");
  const text = await page.textContent(".dsh");
  assert.ok(/fällige Vokabel|neue Vokabel/.test(text), "Tagesplan enthält Vokabeln");
  assert.ok(text.includes("Narrative Perspective") || text.includes("Characterisation"), "Tagesplan enthält Unterthema der nahen Prüfung");
  assert.ok(!/NaN|undefined/.test(text), "keine kaputten Werte");
  await ctx.close();
});

await scenario("Reparatur: früher als Französisch eingeordnete Fach-Lektion wird zu Fachbegriffen", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b); await login(page);
  const chem = b.db.vocab_collections.find(c => c.name === "Chemie");
  Object.assign(chem, { source_language: "fr", subject_id: null });               // Zustand nach dem alten Fehler
  b.db.vokabeln.filter(v => v.collection_id === chem.id).forEach(v => v.source_language = "fr");
  const fr = b.db.vocab_collections.find(c => c.name === "Unité 1");
  await page.reload(); await page.waitForSelector(".dsh"); await page.waitForTimeout(400);
  assert.equal(chem.source_language, "de"); assert.ok(chem.subject_id);
  assert.ok(b.db.vokabeln.filter(v => v.collection_id === chem.id).every(v => v.source_language === "de"));
  assert.equal(fr.source_language, "fr", "echte Französisch-Sammlung bleibt unberührt");
  await go(page, "#/vokabeln"); await page.waitForSelector(".tiles");
  const groups = await page.$$eval(".lang-h h2", els => els.map(e => e.textContent));
  assert.deepEqual(groups, ["Französisch", "Englisch", "Fachbegriffe"]);
  await go(page, "#/vokabeln/" + chem.id); await page.waitForSelector(".dirsw");
  assert.ok((await page.textContent(".dirsw")).includes("Begriff → Erklärung"));
  await shot(page, "02b-fachbegriffe");
  await ctx.close();
});

await scenario("Vokabeln: Sammlung anlegen, Vokabel anlegen, bearbeiten, löschen, suchen", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b); await login(page);
  await go(page, "#/vokabeln"); await menue(page, "#col_new");
  await page.fill("#c_name", "Unité 4"); await page.selectOption("#c_src", "fr"); await page.click("#c_save");
  await page.waitForSelector("text=Leere Sammlung");
  const col = b.db.vocab_collections.find(c => c.name === "Unité 4"); assert.ok(col);
  await page.click("#v_new");
  await page.fill("#e_term", "le quartier"); await page.fill("#e_tr", "das Viertel"); await page.fill("#e_alt", "der Stadtteil"); await page.click("#e_save");
  await page.waitForFunction(() => STATE.vo.some(x => x.begriff === "le quartier"), null, { timeout: 5000 }); await page.click("#e_cancel"); await page.waitForTimeout(200);
  const v = b.db.vokabeln.find(x => x.begriff === "le quartier"); assert.ok(v, "gespeichert"); assert.equal(v.collection_id, col.id); assert.deepEqual(v.alternatives, ["der Stadtteil"]);
  await page.click(`[data-editvo="${v.id}"]`); await page.fill("#e_tr", "das Stadtviertel"); await page.click("#e_save"); await page.waitForTimeout(300);
  assert.equal(b.db.vokabeln.find(x => x.id === v.id).bedeutung, "das Stadtviertel");
  await go(page, "#/vokabeln"); await page.fill("#v_filter", "stadt"); await page.waitForTimeout(450);
  assert.ok(await page.isVisible(`[data-editvo="${v.id}"]`), "Suche findet über Übersetzung");
  await page.click(`[data-editvo="${v.id}"]`); await page.click("#e_del"); await page.waitForTimeout(300);
  assert.ok(!b.db.vokabeln.some(x => x.id === v.id), "gelöscht");
  await shot(page, "02-vokabeln");
  await ctx.close();
});

await scenario("Vokabeltraining: Richtung, richtig, falsch, Spaced Repetition, Lernereignisse", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b); await login(page);
  const col = b.db.vocab_collections.find(c => c.name === "Unité 1");
  await go(page, "#/vokabeln/" + col.id);
  await page.click('[data-vdir="reverse"]'); await menue(page, '[data-vstart="vocab"]');
  await page.waitForSelector("#vs_go"); await page.click("#vs_go");
  await page.waitForSelector("#va");
  assert.ok(await page.textContent(".fx-ctx").then(t => t.includes("Deutsch → Französisch")), "Richtung Teil der Session");
  const prompt = (await page.textContent(".term")).trim();
  const card = b.db.vokabeln.find(v => v.bedeutung.split(",")[0].trim() === prompt || v.bedeutung === prompt);
  assert.ok(card, "Abfrage zeigt die deutsche Seite: " + prompt);
  await page.fill("#va", card.begriff.toUpperCase() + "  "); await page.click("#va_check");
  await page.waitForSelector(".fb.ok"); await page.evaluate(() => Api.idle());
  let row = b.db.vokabeln.find(v => v.id === card.id);
  assert.equal(row.correct_count, 1); assert.ok(row.next_review_at > new Date().toISOString(), "Intervall verlängert");
  assert.ok(b.db.learning_events.some(e => e.type === "vocabulary_correct" && e.vocab_id === card.id && e.detail.direction === "reverse"));
  await page.click("#va_next");
  const prompt2 = (await page.textContent(".term")).trim();
  await page.fill("#va", "völlig falsch"); await page.click("#va_check");
  await page.waitForSelector(".fb.bad"); await page.evaluate(() => Api.idle());
  const wrong = b.db.learning_events.filter(e => e.type === "vocabulary_wrong"); assert.equal(wrong.length, 1);
  const wcard = b.db.vokabeln.find(v => v.id === wrong[0].vocab_id); assert.equal(wcard.incorrect_count, 1);
  assert.ok(new Date(wcard.next_review_at).getTime() - Date.now() < 15 * 60000, "falsch → gleich noch einmal");
  assert.ok(await page.$eval("#va_next", b => b.disabled), "erst weiter, wenn die Lösung abgetippt ist");

  // „Ich hatte recht“ korrigiert Ereignis und Planung
  await page.click("#va_override"); await page.waitForTimeout(200); await page.evaluate(() => Api.idle());
  const fixed = b.db.learning_events.find(e => e.id === wrong[0].id); assert.equal(fixed.type, "vocabulary_correct");
  assert.ok(!b.db.vokabeln.find(v => v.id === wcard.id).alternatives.includes("völlig falsch"), "Richtung DE→FR: französische Antwort wird nicht als deutsche Übersetzung gespeichert");
  assert.ok(b.db.vokabeln.find(v => v.id === wcard.id).interval_days > 0, "nach Korrektur wie „richtig“ geplant");
  await shot(page, "03-vokabel-session");
  assert.ok(prompt2);
  await ctx.close();
});

await scenario("Trainer: Pause, Fortsetzen, Reload-sicherer Timer, Beenden", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b); await login(page);
  await go(page, "#/trainer"); await page.click('[data-mode="exam"]'); await page.waitForSelector("#xm_go");
  await page.click('[data-xmin="15"]'); await page.click("#xm_go");
  await page.waitForSelector(".timer.countdown");
  const ts = b.db.training_sessions[0]; assert.equal(ts.mode, "exam"); assert.equal(ts.time_limit_s, 900);
  // 5 Minuten zurückdatieren: wie wenn seit Start 5 Minuten vergangen sind
  await page.evaluate(() => { TS.started_at -= 5 * 60000; tsSave(); });
  await page.reload(); await page.waitForSelector(".timer.countdown");
  const t1 = await page.textContent("[data-tstime]"); assert.ok(/^(9|10):\d\d$/.test(t1), "nach Reload ~10:00 statt 15:00: " + t1);
  await page.click("#ts_pause"); await page.waitForSelector("text=Pausiert"); await page.evaluate(() => Api.idle());
  assert.equal(b.db.training_sessions[0].status, "paused");
  const p1 = await page.textContent("[data-tstime]"); await page.waitForTimeout(1600);
  assert.equal(await page.textContent("[data-tstime]"), p1, "Timer steht in der Pause");
  await page.click("#ts_resume"); await page.evaluate(() => Api.idle()); assert.equal(b.db.training_sessions[0].status, "active");
  // Session-Pille außerhalb des Trainers
  await go(page, "#/dashboard"); await page.waitForSelector(".session-pill");
  assert.ok((await page.textContent(".dsh")).includes("Weitermachen"));
  await page.click(".session-pill .btn"); await typeMode(page);
  await page.fill("#oa", "Meine Antwort unter Prüfungsbedingungen."); await page.click("#oa_check");
  assert.equal(await page.$(".fb"), null, "keine Rückmeldung im Prüfungsmodus");
  assert.equal(await page.$("#hint_btn"), null, "keine Hinweise im Prüfungsmodus");
  await page.click("#ts_end"); await page.click("#ce_yes");
  await page.waitForSelector("text=Auswertung");
  await shot(page, "04-pruefung-auswertung");
  await ctx.close();
});

await scenario("Lernplan: Prüfung, Thema, Unterthema, Übung anlegen, üben, Lernstand ändert sich", async () => {
  const b = new MockBackend({ ai: false }); const { ctx, page } = await open(b); await login(page);
  await go(page, "#/lernplan"); await page.click("#lp_new");
  await page.selectOption("#k_fach", "Mathe"); await page.fill("#k_thema", "Funktionen");
  await page.fill("#k_datum", iso(12)); await page.click("#k_add");
  // neue Prüfung → erst die Klausur-Seite mit Checkliste-Aufforderung, Themen dann im Lernplan
  await page.waitForSelector(".km-ask"); const nk = await page.evaluate(() => ROUTE.sub); await go(page, "#/lernplan/" + nk);
  await page.waitForSelector(".topic-head");
  const exam = b.db.klausuren.find(k => k.thema === "Funktionen"); assert.ok(exam);
  const topic = b.db.topics.find(t => t.exam_id === exam.id); assert.equal(topic.title, "Funktionen");
  await page.fill(`[data-subadd="${topic.id}"]`, "Ableitungen"); await page.press(`[data-subadd="${topic.id}"]`, "Enter"); await page.waitForTimeout(250);
  const st = b.db.subtopics.find(s => s.title === "Ableitungen"); assert.ok(st);
  await page.click(`details[data-sid="${st.id}"] summary`); await page.click(`[data-exnew="${st.id}"]`);
  await page.selectOption("#x_type", "multiple_choice"); await page.fill("#x_q", "Ableitung von x²?");
  await page.fill("#x_opts", "x\n* 2x\nx³"); await page.click("#x_save"); await page.waitForTimeout(250);
  const ex = b.db.exercises.find(e => e.subtopic_id === st.id); assert.equal(ex.correct_index, 1);
  assert.ok((await page.textContent(`details[data-sid="${st.id}"]`)).includes("Noch kein Lernstand"));
  await page.click(`[data-practice="${st.id}"]`); await page.waitForSelector(".choices");
  await page.click('[data-pick="1"]'); await page.click("#ch_check"); await page.waitForSelector("#ch_next");
  const ev = b.db.learning_events.find(e => e.exercise_id === ex.id); assert.equal(ev.type, "exercise_correct"); assert.equal(ev.subtopic_id, st.id);
  // restliche Vorlagen ohne KI: Selbsteinschätzung
  await page.click("#ch_next"); await typeMode(page);
  await page.fill("#oa", "Die Ableitung beschreibt die Steigung."); await page.click("#oa_check");
  await page.waitForSelector("[data-rate]"); await page.click('[data-rate="0.5"]'); await page.click("#oa_next");
  await page.waitForSelector("#oa, #oa_show"); await page.click("#ts_end"); await page.click("#ce_yes");
  await page.waitForSelector("text=Lernstand");
  await shot(page, "05-session-ergebnis");
  await page.click("#sm_close"); await page.waitForSelector(".topic-head");
  const subText = await page.textContent(`details[data-sid="${st.id}"] summary`);
  assert.ok(/\d+ %/.test(subText), "Lernstand angezeigt: " + subText);
  assert.ok(b.db.subtopics.find(s => s.id === st.id).mastery_score > 0, "Lernstand-Cache gespeichert");
  await page.click(`details[data-sid="${st.id}"] summary`);
  await shot(page, "06-lernplan-detail");
  await ctx.close();
});

await scenario("KI: Erklären, Übung erzeugen + lösen, Prüfen, Korrigieren, Sokratisch, Hinweise", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b); await login(page);
  const st = b.db.subtopics.find(s => s.title === "Narrative Perspective");
  await go(page, "#/ki?sub=" + st.id + "&mode=erklaeren"); await page.waitForSelector("#ki_send");
  await page.click("#ki_send"); await page.waitForSelector(".kq");
  assert.equal(b.lastAi.subtopic_id, st.id, "Kontext-IDs werden mitgeschickt");
  await page.click('[data-ki="ueben"]'); await page.click("#ki_send"); await page.waitForSelector("[data-kpick]");
  const ex = b.db.exercises.find(e => e.source === "ai"); assert.ok(ex, "KI-Übung gespeichert");
  await page.click('[data-kpick$=":0"]'); await page.waitForTimeout(200);
  assert.ok(b.db.learning_events.some(e => e.exercise_id === ex.id && e.type === "exercise_correct"));
  await page.click('[data-ki="pruefen"]'); await page.click("#ki_send"); await page.waitForSelector(".kq");
  await page.fill("#ki_in", "Der personale Erzähler weiß alles."); await page.click("#ki_send"); await page.waitForSelector(".verdict.wrong");
  assert.ok(b.db.learning_events.some(e => e.detail && e.detail.mistake === "Personal vs. auktorial verwechselt"), "Fehler gespeichert");
  await page.click('[data-ki="korrigieren"]'); await page.fill("#ki_in", "I walked into the room. She looked at me."); await page.click("#ki_send");
  await page.waitForSelector(".rubric"); assert.ok((await page.textContent(".rubric")).includes("Lernhilfe, keine Note"));
  assert.ok(b.db.learning_events.some(e => e.type === "ai_feedback" && e.subtopic_id === st.id));
  await shot(page, "07-ki-korrektur");
  await page.click('[data-ki="sokratisch"]'); await page.click("#ki_send"); await page.waitForSelector(".kq");
  // Hinweise im Trainer
  await page.evaluate(id => startTraining({ mode: "topic", subtopic_id: id }), st.id);
  await page.waitForSelector(".fx-card");
  if (await page.$("#hint_btn")) { await page.click("#hint_btn"); await page.waitForSelector(".hint-it"); assert.equal(b.lastAi.level, 1); }
  // Weakspots und Weiterlernen auf dem Dashboard
  await page.click("#ts_end"); await page.click("#ce_yes"); await page.click("#sm_close");
  await go(page, "#/dashboard"); await page.waitForSelector(".dsh");
  const dash = await page.textContent(".dsh");
  assert.ok(dash.includes("Narrative Perspective"), "Dashboard kennt das Unterthema");
  await shot(page, "08-dashboard-nach-lernen");
  await ctx.close();
});

await scenario("KI nicht eingerichtet: klare Meldung, Eingabe bleibt erhalten, Rest funktioniert", async () => {
  const b = new MockBackend({ ai: false }); const { ctx, page } = await open(b); await login(page);
  const st = b.db.subtopics.find(s => s.title === "Narrative Perspective");
  await go(page, "#/ki?sub=" + st.id + "&mode=korrigieren"); await page.waitForSelector("#ki_in");
  await page.fill("#ki_in", "Mein Text"); await page.click("#ki_send"); await page.waitForTimeout(400);
  assert.ok((await page.textContent("#view")).includes("noch nicht eingerichtet"));
  await page.reload(); await page.waitForSelector("#ki_in");
  assert.equal(await page.inputValue("#ki_in"), "Mein Text", "Entwurf gespeichert");
  await ctx.close();
});

await scenario("Offline: Antworten werden gepuffert und nach der Verbindung nachgereicht", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b); await login(page);
  await page.evaluate(() => startTraining({ mode: "vocab", count: 5 })); await page.waitForSelector("#va");
  b.offline = true;
  await page.fill("#va", "xyz"); await page.click("#va_check"); await page.waitForSelector(".fb");
  await page.waitForFunction(() => Api.pending > 0, null, { timeout: 3000 }).catch(() => {});
  const pending = await page.evaluate(() => Api.pending); assert.ok(pending > 0, "Schreibvorgänge gepuffert: " + pending);
  assert.equal(b.db.learning_events.filter(e => e.type.startsWith("vocabulary")).length, 0);
  b.offline = false; await page.evaluate(() => Api.flush()); await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => Api.pending), 0);
  assert.equal(b.db.learning_events.filter(e => e.type === "vocabulary_wrong").length, 1, "nachgereicht, ohne Duplikat");
  // Offline-Start aus dem gespeicherten Stand
  await page.evaluate(() => saveSnap());
  b.offline = true; await page.reload(); await page.waitForSelector("#va");   // laufende Session offline wiederhergestellt
  await go(page, "#/dashboard"); await page.waitForSelector(".dsh");
  assert.ok((await page.textContent("#view")).includes("Offline"), "Offline-Hinweis statt leerer Seite");
  b.offline = false; await ctx.close();
});

await scenario("Abmelden und erneut anmelden: Daten und aktive Session bleiben", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b); await login(page);
  await page.evaluate(() => startTraining({ mode: "free" })); await page.waitForSelector(".fx-big-time");
  await page.reload(); await page.waitForSelector(".fx-big-time"); // Session nach Reload wieder offen
  await go(page, "#/einstellungen"); await page.click("#s_logout"); await page.waitForSelector("#auth_form");
  assert.equal(b.db.training_sessions[0].status, "abandoned", "Session beim Abmelden sauber beendet");
  await login(page);
  assert.ok((await page.textContent(".dsh")).includes("Short Story Writing"));
  await ctx.close();
});

await scenario("Ohne Migration: Einrichtungshinweis, Schulseiten funktionieren weiter", async () => {
  const b = new MockBackend({ engine: false }); const { ctx, page } = await open(b);
  await page.waitForSelector(".dsh"); assert.ok((await page.textContent(".dsh")).includes("Lern-Engine einrichten"));
  await go(page, "#/aufgaben"); await page.waitForSelector("text=S. 42");
  await go(page, "#/vokabeln"); assert.ok((await page.textContent("#view")).includes("003_learning_engine.sql"));
  await ctx.close();
});

await scenario("Mobil: Dashboard, Trainer und Lernplan ohne horizontales Scrollen", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b, { viewport: { width: 390, height: 844 } }); await login(page);
  for (const h of ["#/dashboard", "#/vokabeln", "#/lernplan/" + b.db.klausuren[0].id, "#/fortschritt", "#/ki", "#/trainer"]) {
    await go(page, h); await page.waitForTimeout(300);
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(w <= 392, h + " zu breit: " + w);
    await shot(page, "m-" + h.replace(/[#\/]/g, "_"));
  }
  await page.evaluate(() => startTraining({ mode: "mixed" })); await page.waitForSelector(".fx-card");
  await shot(page, "m-trainer-session");
  await ctx.close();
});

await scenario("Fortschritt zeigt nur echte Werte und sinnvolle Leerzustände", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b); await login(page);
  await go(page, "#/fortschritt"); await page.waitForSelector(".kpis");
  const t = await page.textContent("#view");
  assert.ok(!/NaN|undefined|Infinity/.test(t));
  assert.ok(t.includes("Noch keine Lernzeit"), "ehrlicher Leerzustand");
  await shot(page, "09-fortschritt");
  await ctx.close();
});

await scenario("Vokabeltest: eintragen, Liste einfügen, verteilt lernen, Probetest", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b); await login(page);
  const testDay = await page.evaluate(() => addDays(todayISO(), 4));
  await go(page, "#/lernplan"); await page.click("#lp_vt"); await page.waitForSelector("#vt_name");
  await page.fill("#vt_name", "Voc. 7A p. 222/223"); await page.fill("#vt_date", testDay);
  await page.click("#vt_save");
  await page.waitForSelector("#im_txt");
  const list = ["la rentrée - der Schulbeginn", "le collège - die Gesamtschule", "avoir peur de qc = Angst haben vor etw.", "la cantine\tdie Kantine", "peut-être ; vielleicht", "l'emploi du temps – der Stundenplan", "le/la prof - der/die Lehrer/in", "réussir - schaffen, gelingen", "la récré - die Pause", "nur ein Wort", "la cantine - doppelt"];
  await page.fill("#im_txt", list.join("\n")); await page.waitForTimeout(300);
  assert.match(await page.textContent("#im_prev"), /9 Vokabeln erkannt · ist schon drin|9 Vokabeln erkannt/);
  await shot(page, "vt-01-import");
  await page.click("#im_go"); await page.waitForSelector("#vt_learn");
  const k = b.db.klausuren.find(x => /^Vokabeltest: Voc\. 7A/.test(x.thema)); assert.ok(k, "Test gespeichert");
  assert.equal(k.datum, testDay); assert.equal(k.description, "Vokabeltest");
  const col = b.db.vocab_collections.find(c => c.name === "Voc. 7A p. 222/223"); assert.ok(col); assert.equal(col.source_language, "fr");
  assert.deepEqual(k.vokabel_lektionen, [col.name]);
  const cards = b.db.vokabeln.filter(v => v.collection_id === col.id); assert.equal(cards.length, 9);
  const t = await page.textContent("#view");
  assert.ok(t.includes("Noch keine Vorhersage"), "ehrliche Bereitschaft");
  assert.ok(t.includes("3 neue Vokabeln"), "9 Wörter auf 3 Lerntage verteilt");
  assert.ok(t.includes("Alles wiederholen + Probetest"));
  await shot(page, "vt-02-detail");
  // Tagesplan: Test steht oben
  await go(page, "#/dashboard"); await page.waitForSelector(".dsh");
  assert.ok(await page.evaluate(() => todayPlan().items.some(i => i.kind === "test" && i.sub.includes("Vokabeltest in 4 Tagen"))));
  assert.ok((await page.textContent(".dsh-now")).includes("Voc. 7A p. 222/223"), "Als Nächstes: der Test");
  // Lernen: Deutsch → Französisch, eine Antwort falsch
  await go(page, "#/lernplan/" + k.id); await page.click("#vt_learn"); await page.waitForSelector(".fx-card");
  await playRoundUI(page, n => n === 0);
  await page.waitForSelector(".fx-done");
  const sum = await page.textContent("#fxStage");
  assert.ok(sum.includes("Noch üben"), "falsche Wörter mit Lösung"); assert.ok(sum.includes("Bis zum Test"));
  assert.ok(sum.includes("Runde geschafft"), "klares Ende"); assert.ok(sum.includes("sofort richtig"));
  await shot(page, "vt-03-summary");
  const ev = b.db.learning_events.filter(e => e.vocab_id && cards.some(c => c.id === e.vocab_id));
  assert.equal(ev.filter(e => e.type === "vocabulary_correct").length, 2 , "2 richtig");
  const reviewed = b.db.vokabeln.filter(v => v.collection_id === col.id && v.last_reviewed_at);
  assert.equal(reviewed.length, 3, "heute nur der Tagesanteil");
  const cap = await page.evaluate(d => new Date(d + "T00:00:00").getTime() - 864e5, testDay);
  assert.ok(reviewed.every(v => new Date(v.next_review_at).getTime() <= cap), "Wiederholung spätestens am Vortag");
  const sess = b.db.training_sessions.find(s => String(s.exam_id) === String(k.id)); assert.equal(sess.mode, "vocab");
  // Probetest: alle Wörter, Zeitlimit, ohne Rückmeldung
  await page.click("#sm_close").catch(() => {}); await page.waitForTimeout(200);
  await go(page, "#/lernplan/" + k.id); await page.click("#vt_probe"); await page.click("#pm_go"); await page.waitForSelector("#va");
  assert.ok(await page.evaluate(() => TS.mode === "exam" && TS.items.length === 9 && !TS.feedback && TS.time_limit_s > 0));
  for (let i = 0; i < 9; i++) { await page.fill("#va", "x"); await page.click("#va_check"); }
  await page.waitForSelector(".fx-done");
  assert.ok((await page.textContent("#fxStage")).includes("Probetest"));
  assert.ok(await page.evaluate(() => TS.items.length === 9), "keine Wiederholungen im Probetest");
  // Vortag des Tests: Auftrag = alle Wörter wiederholen + Probetest (heute schon geschrieben → abgehakt)
  const steps = await page.evaluate(id => { const k = klById(id); k.datum = addDays(todayISO(), 1); bump(); return todayPlan().items.filter(i => String(i.exam_id) === String(id)).map(i => i.kind + (i.kind === "probe" ? ":" + i.done : "")); }, k.id);
  assert.deepEqual(steps, ["test", "probe:true"], steps.join());
  await ctx.close();
});

await scenario("Geräte-Abgleich: Training auf dem Handy fortsetzen, Stand zurück am Laptop", async () => {
  const b = new MockBackend();
  const A = await open(b); await login(A.page);
  await A.page.evaluate(() => startTraining({ mode: "vocab", count: 5 })); await A.page.waitForSelector("#va");
  await A.page.fill("#va", "egal"); await A.page.click("#va_check");
  if (await A.page.$("#vc")) await A.page.fill("#vc", await A.page.evaluate(() => Engine.vocabSides(cardById(Engine.current(TS).vocab_id), Engine.current(TS).direction).answers[0]));
  await A.page.click("#va_next");
  await A.page.evaluate(async () => { tsSync(); await Api.idle(); });
  const idA = await A.page.evaluate(() => TS.id);
  // Handy: übernimmt das laufende Training
  const B = await open(b, { viewport: { width: 390, height: 844 } }); await login(B.page);
  assert.equal(await B.page.evaluate(() => TS && TS.id), idA, "Session übernommen");
  assert.equal(await B.page.evaluate(() => TS.answers.length), 1, "bisherige Antwort ist dabei");
  await B.page.evaluate(() => { location.hash = "#/trainer/session"; }); await B.page.waitForSelector("#va");
  await B.page.fill("#va", "auch egal"); await B.page.click("#va_check");
  if (await B.page.$("#vc")) await B.page.fill("#vc", await B.page.evaluate(() => Engine.vocabSides(cardById(Engine.current(TS).vocab_id), Engine.current(TS).direction).answers[0]));
  await B.page.click("#va_next");
  await B.page.evaluate(async () => { tsSync(); await Api.idle(); });
  // Laptop holt den neueren Stand
  await A.page.evaluate(() => refreshData("test")); await A.page.waitForTimeout(300);
  assert.equal(await A.page.evaluate(() => TS.answers.length), 2, "Fortschritt vom Handy ist am Laptop da");
  const reviewedOnPhone = await B.page.evaluate(() => TS.answers[1] && TS.items[TS.answers[1].index].vocab_id);
  assert.ok(await A.page.evaluate(id => !!STATE.vo.find(v => String(v.id) === String(id)).last_reviewed_at, reviewedOnPhone), "Karten-Lernstand synchronisiert");
  // Auf dem Handy beendet → am Laptop nicht mehr offen
  await B.page.evaluate(async () => { await tsFinish("abandoned", true); await Api.idle(); });
  await A.page.evaluate(() => refreshData("test")); await A.page.waitForTimeout(300);
  assert.equal(await A.page.evaluate(() => tsActive()), false);
  await A.ctx.close(); await B.ctx.close();
});

await scenario("Lernrunde: einprägen, 3× richtig, Fehler abtippen und später aus dem Kopf, dann „Fertig für heute“", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b); await login(page);
  // eigene Sammlung mit 4 neuen Wörtern
  const colId = await page.evaluate(async () => { const r = await dbInsert("vocab_collections", { name: "Leçon 7", source_language: "fr", target_language: "de" }); return r.row.id; });
  await page.evaluate(async id => { const c = colById(id); for (const [f, d] of [["la gare", "der Bahnhof"], ["réussir", "schaffen"], ["peut-être", "vielleicht"], ["la cantine", "die Kantine"]]) { const r = await Api.insert("vokabeln", { begriff: f, bedeutung: d, collection_id: id, sprache: c.name, source_language: "fr", target_language: "de", level: 0, next: todayISO() }); STATE.vo.push(normVO(r)); } bump(); }, colId);
  await page.evaluate(id => startTraining({ mode: "vocab", collection_id: id, direction: "reverse" }), colId);
  await page.waitForSelector(".study-ans");
  assert.ok(await page.$eval("#st_next", b => b.disabled), "erst abschreiben");
  await shot(page, "lr-01-einpraegen");
  if (SHOTS) { await page.setViewportSize({ width: 390, height: 844 }); await shot(page, "lr-01m-einpraegen"); await page.setViewportSize({ width: 1280, height: 860 }); }
  // eine falsche Antwort: Lösung mit markierten Buchstaben, abtippen, später erneut
  let shotDone = false;
  for (let guard = 0; guard < 60; guard++) {
    const it = await page.evaluate(() => { const it = TS && TS.status === "active" && Engine.current(TS); if (!it) return null; const c = cardById(it.vocab_id); return { kind: it.kind, ans: Engine.vocabSides(c, it.direction).answers[0], id: it.vocab_id, retry: !!it.retry, raw: c.begriff }; });
    if (!it) break;
    if (it.kind === "vocab_study") { await page.fill("#vc", it.ans); await page.click("#st_next"); continue; }
    const bad = it.raw === "réussir" && !it.retry;
    await page.fill("#va", bad ? "rester" : it.ans); await page.click("#va_check");
    if (bad) {
      assert.ok(await page.$("mark.dif"), "falsche Buchstaben markiert");
      if (!shotDone) { await shot(page, "lr-02-korrektur"); shotDone = true; }
      await page.fill("#vc", "réussir");
    }
    await page.click("#va_next");
  }
  await page.waitForSelector(".done-mark");
  const t = await page.textContent("#fxStage");
  assert.ok(t.includes("Runde geschafft")); assert.ok(t.includes("3sofort richtig"), t);
  const answers = await page.evaluate(() => TS.answers.filter(a => a.verdict).length);
  assert.equal(answers, 4 * 3 + 1, "4 neue Wörter × 3 richtige + 1 Fehler");
  await shot(page, "lr-03-geschafft");
  await page.evaluate(() => Api.idle());
  const rows = b.db.vokabeln.filter(v => v.collection_id === colId);
  assert.ok(rows.every(v => +v.ease >= 10), "FSRS-Zustand gespeichert");
  assert.equal(b.db.learning_events.filter(e => rows.some(r => r.id === e.vocab_id)).length, 4, "ein Lernereignis je Wort (erster Abruf)");
  // Fehler-Wort ist schwerer als die anderen
  const hard = rows.find(v => v.begriff === "réussir"), easy = rows.find(v => v.begriff === "la gare");
  assert.ok(+hard.ease > +easy.ease && +hard.interval_days < +easy.interval_days);
  // Vokabelseite: Fertig für heute (4 von 10 neuen genutzt, Sammlung leer) bzw. Stufen
  await page.click("#sm_close").catch(() => {}); await go(page, "#/vokabeln/" + colId); await page.waitForSelector(".stage");
  assert.ok((await page.textContent("#view")).includes("Lernen"), "Stufe sichtbar");
  await ctx.close();
});

await scenario("Auftrag für heute: Themen festlegen, Probeklausur schreiben und auswerten, nächster Schritt", async () => {
  const b = new MockBackend();
  const day = n => iso(n);
  b.db.klausuren[0].datum = day(4);                                  // Englisch: Probeklausur heute fällig
  b.db.klausuren.push({ id: "11111111-aaaa-4aaa-8aaa-000000000009", fach: "Mathe", thema: "Klausur Nr. 1", datum: day(7), nr: 1, themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: [], topics_migrated: false });
  const { ctx, page } = await open(b); await login(page);
  await page.waitForSelector(".dsh-now");
  let t = await page.textContent(".dsh-now");
  assert.ok(t.includes("Festlegen, was in Mathe drankommt"), "zuerst Themen festlegen");
  assert.ok(t.includes("Probeklausur Englisch"), "Probeklausur 4 Tage vorher");
  assert.ok(t.indexOf("Festlegen") < t.indexOf("Probeklausur"), "Reihenfolge");
  await shot(page, "au-01-auftrag");
  // 1. Themen festlegen über den großen Knopf
  await page.click(".dsh-now .btn.primary"); await page.waitForSelector(".pickchip");
  await page.click('[data-pick="1"]'); await page.click('[data-pick="4"]');
  await page.fill("#ta_more", "Integrale (Ausblick)");
  await shot(page, "au-02-themen");
  await page.click("#ta_save"); await page.waitForTimeout(400); await page.evaluate(() => Api.idle());
  const mathTopic = b.db.topics.find(x => x.exam_id === "11111111-aaaa-4aaa-8aaa-000000000009");
  assert.deepEqual(b.db.subtopics.filter(x => x.topic_id === mathTopic.id).map(x => x.title), ["Negative Exponenten (x⁻¹, x⁻²)", "Strecken, Spiegeln, Verschieben", "Integrale (Ausblick)"]);
  t = await page.textContent(".dsh-now");
  assert.ok(!t.includes("Festlegen, was in Mathe"), "Schritt erledigt: " + t);
  // 2. Probeklausur Englisch mit eigener Aufgabe
  const mi = await page.evaluate(() => todayPlan().items.findIndex(i => i.kind === "mock"));
  await page.click(`[data-plan="${mi}"]`); await page.waitForSelector("#mk_task");
  const prompt = await page.evaluate(() => mockPrompt(klById("11111111-aaaa-4aaa-8aaa-000000000001"), 90));
  assert.ok(prompt.includes("Englisch") && prompt.includes("Narrative Perspective") && prompt.includes("90 Minuten"));
  await page.fill("#mk_task", "Analyse the narrative perspective of the short story.");
  await page.click("#mk_go"); await page.waitForSelector("#mo_ans");
  await page.fill("#mo_ans", "The story is told by a first-person narrator ...");
  await shot(page, "au-03-probeklausur");
  await page.click("#mo_done"); await page.click("#md_yes"); await page.waitForSelector(".mrate");
  assert.ok(await page.$eval("#me_done", x => x.disabled), "erst alle Themen bewerten");
  const subs = await page.$$eval("[data-mr]", xs => [...new Set(xs.map(x => x.dataset.mr.split(":")[0]))]);
  for (const [i, id] of subs.entries()) await page.click(`[data-mr="${id}:${i === 0 ? 0 : 1}"]`);
  await page.fill("#me_pts", "9");
  const corr = await page.evaluate(() => correctionPrompt(klById(TS.scope.exam_id), TS.items[0].task, TS.items[0].answer));
  assert.ok(corr.includes("first-person narrator") && corr.includes("Analyse the narrative"));
  await shot(page, "au-04-auswertung");
  await page.click("#me_done"); await page.waitForSelector(".fx-done");
  await page.evaluate(() => Api.idle());
  const ev = b.db.learning_events.filter(e => e.type === "exam_result" && e.detail.mode === "mock");
  assert.equal(ev.length, subs.length); assert.equal(ev[0].detail.points, 9);
  assert.ok(b.db.training_sessions.some(x => x.mode === "exam" && x.status === "completed" && x.exam_id === "11111111-aaaa-4aaa-8aaa-000000000001"));
  assert.ok(await page.$("#sm_next"), "direkt weiter zum nächsten Schritt");
  // Auftrag: Probeklausur abgehakt
  await page.click("#sm_close"); await go(page, "#/dashboard"); await page.waitForSelector(".dsh-now");
  assert.ok(await page.evaluate(() => todayPlan().items.find(i => i.kind === "mock").done), "Probeklausur abgehakt");
  assert.ok(!(await page.textContent(".dsh-now")).includes("Probeklausur Englisch"), "nicht mehr offen");
  // Fahrplan der Klausurseite: morgen nacharbeiten
  await go(page, "#/lernplan/11111111-aaaa-4aaa-8aaa-000000000001"); await page.waitForSelector(".tl");
  const tl = await page.textContent(".tl");
  assert.ok(tl.includes("Probeklausur nacharbeiten") && tl.includes("Locker wiederholen"), tl);
  await ctx.close();
});

await scenario("Zugangslink: ohne Login-Seite rein, neuer Link macht den alten ungültig", async () => {
  const b = new MockBackend();
  const A = await open(b); await login(A.page);
  await go(A.page, "#/einstellungen"); await A.page.click("#s_link_new"); await A.page.click("#al_yes");
  await A.page.waitForSelector("#s_link");
  const link1 = await A.page.inputValue("#s_link");
  assert.match(link1, /#zugang=[A-Za-z0-9_-]+$/);
  assert.notEqual(b.users["filip@example.org"].password, "geheim123", "neues Zufallspasswort");
  // neues Gerät: Link öffnen → direkt im Dashboard, keine Anmeldung, Schlüssel aus der Adresse entfernt
  const B = await open(b, { hash: link1.slice(link1.indexOf("#")) });
  await B.page.waitForSelector(".dsh", { timeout: 15000 });
  assert.ok(!(await B.page.$("#auth_form")));
  assert.equal(await B.page.evaluate(() => location.hash), "#/dashboard");
  // Sitzung läuft ab → automatisch wieder drin
  await B.page.evaluate(() => { localStorage.removeItem("lc_auth"); }); await B.page.reload(); await B.page.waitForSelector(".dsh", { timeout: 15000 });
  // neuer Link auf Gerät A → alter Link funktioniert nicht mehr
  await A.page.click("#s_link_new"); await A.page.click("#al_yes"); await A.page.waitForTimeout(400);
  const link2 = await A.page.inputValue("#s_link"); assert.notEqual(link2, link1);
  const C = await open(b, { hash: link1.slice(link1.indexOf("#")) });
  await C.page.waitForSelector("#auth_form", { timeout: 15000 });
  const D = await open(b, { hash: link2.slice(link2.indexOf("#")) });
  await D.page.waitForSelector(".dsh", { timeout: 15000 });
  // Abmelden vergisst den Link auf diesem Gerät
  await go(D.page, "#/einstellungen"); await D.page.click("#s_logout"); await D.page.waitForSelector("#auth_form");
  assert.equal(await D.page.evaluate(() => Api.hasAccess()), false);
  for (const x of [A, B, C, D]) await x.ctx.close();
});

await scenario("Ohne Anmeldung (Migration 005): direkt im Dashboard, Daten speichern und lesen", async () => {
  const b = new MockBackend({ open: true });
  b.db.klausuren.forEach(k => { k.user_id = "aaaaaaaa-0000-4000-8000-000000000001"; });
  const { ctx, page } = await open(b);
  await page.waitForSelector(".dsh", { timeout: 15000 });
  assert.ok(!(await page.$("#auth_form")), "keine Login-Seite");
  // Vokabel anlegen und lernen funktioniert ohne Konto
  await page.evaluate(() => startTraining({ mode: "vocab", count: 5 })); await page.waitForSelector(".fx-card");
  await page.evaluate(() => Api.idle());
  assert.ok(b.db.training_sessions.length >= 1, "Session gespeichert");
  // Einstellungen: kein Konto/Abmelden, Hinweis auf offenen Zugang
  await page.evaluate(() => { TS = null; tsSave(); }); await go(page, "#/einstellungen"); await page.waitForTimeout(300);
  const t = await page.textContent("#view");
  assert.ok(t.includes("ohne Anmeldung")); assert.ok(!(await page.$("#s_logout")));
  // zweites Gerät sieht denselben Stand, ebenfalls ohne Login
  const B = await open(b); await B.page.waitForSelector(".dsh", { timeout: 15000 });
  assert.ok(await B.page.evaluate(() => ES.sessions.length >= 1));
  await ctx.close(); await B.ctx.close();
});

await scenario("Vokabeltest per Aushang eingetragen (ohne Wörter): sichtbar, Wörter eintragen, lernen", async () => {
  const b = new MockBackend();
  const day = n => iso(n);
  b.db.klausuren.push({ id: "11111111-aaaa-4aaa-8aaa-0000000000aa", fach: "Französisch", thema: "Voc. 8B test de vocabulaire", datum: day(3), themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: [], topics_migrated: true });
  const { ctx, page } = await open(b); await login(page);
  await page.waitForSelector(".dsh-now");
  assert.ok((await page.textContent(".dsh-now")).includes("Vokabeln eintragen: Voc. 8B"), "Test im Auftrag, obwohl noch ohne Wörter");
  await go(page, "#/vokabeln"); await page.waitForSelector(".li");
  const vt = await page.textContent("#view");
  assert.ok(vt.includes("Vokabeltests") && vt.includes("noch keine Vokabeln eingetragen"), "Vokabelseite zeigt den Test");
  await go(page, "#/dashboard"); await page.waitForSelector(".dsh-now");
  const i = await page.evaluate(() => todayPlan().items.findIndex(x => x.kind === "testsetup"));
  await page.click(`[data-plan="${i}"]`);
  await page.waitForSelector("#im_txt", { timeout: 8000 });
  await page.fill("#im_txt", "la cantine - die Kantine\nle collège - die Gesamtschule\nla récré - die Pause"); await page.waitForTimeout(300);
  await page.click("#im_go"); await page.waitForSelector("#vt_learn");
  await page.evaluate(() => Api.idle());
  const k = b.db.klausuren.find(x => x.id === "11111111-aaaa-4aaa-8aaa-0000000000aa");
  assert.equal(k.vokabel_lektionen.length, 1, "Sammlung verknüpft");
  assert.equal(b.db.vokabeln.filter(v => v.sprache === k.vokabel_lektionen[0]).length, 3);
  await go(page, "#/dashboard"); await page.waitForSelector(".dsh-now");
  const kinds = await page.evaluate(() => todayPlan().items.filter(x => x.exam_id === "11111111-aaaa-4aaa-8aaa-0000000000aa").map(x => x.kind));
  assert.deepEqual(kinds, ["test"], "jetzt: Lernrunde für den Test");
  await ctx.close();
});

await scenario("Vokabeln in beide Richtungen gemischt: jedes Wort in beide Richtungen, Handy ohne Querscrollen", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b, { viewport: { width: 390, height: 844 } }); await login(page);
  const col = b.db.vocab_collections.find(c => c.name === "Unité 1");
  await go(page, "#/vokabeln/" + col.id); await page.waitForSelector('[data-vdir="both"]');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "kein Querscrollen");
  await page.click('[data-vdir="both"]'); await page.waitForSelector('[data-vdir="both"].on');
  await menue(page, '[data-vstart="vocab"]'); await page.waitForSelector("#vs_go");
  assert.ok((await page.textContent("#vs_body")).includes("in beide Richtungen richtig"));
  await page.click("#vs_go"); await page.waitForSelector(".fx-card");
  await playRoundUI(page);
  await page.waitForSelector(".done-mark");
  const dirs = await page.evaluate(() => { const m = {}; TS.answers.forEach(a => { const it = TS.items[a.index]; (m[it.vocab_id] = m[it.vocab_id] || new Set()).add(it.direction); }); return Object.values(m).map(x => x.size); });
  assert.ok(dirs.length > 0 && dirs.every(n => n === 2), "jedes Wort in beide Richtungen: " + dirs);
  await page.evaluate(() => Api.idle());
  assert.equal(b.db.training_sessions.at(-1).direction, null, "DB bekommt keinen ungültigen Wert");
  await ctx.close();
});

const openApp = async (o = {}) => { const b = new MockBackend(Object.assign({ open: true, version: 6 }, o)); b.db.klausuren.forEach(k => { k.user_id = "aaaaaaaa-0000-4000-8000-000000000001"; }); const r = await open(b, o); await r.page.waitForSelector(".dsh", { timeout: 15000 }); return Object.assign(r, { b }); };
const MINI_PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF");

await scenario("Material: PDF hochladen, ansehen, auf der Prüfungsseite; Zeichenblatt speichern und weiterzeichnen", async () => {
  const { ctx, page, b } = await openApp();
  await go(page, "#/material"); await page.waitForSelector("#mt_up");
  await page.click("#mt_up"); await page.setInputFiles("#up_file", { name: "Analyse_Struktur.pdf", mimeType: "application/pdf", buffer: MINI_PDF });
  assert.equal(await page.inputValue("#up_title"), "Analyse Struktur");
  await page.selectOption("#up_fach", "Englisch"); await page.click("#up_go");
  await page.waitForSelector("#pdfview"); await page.waitForSelector("#pdfview iframe, #pdfview canvas", { timeout: 12000 });
  const d = b.db.dokumente[0]; assert.equal(d.title, "Analyse Struktur"); assert.equal(d.kind, "pdf"); assert.equal(d.fach, "Englisch");
  assert.ok(b.files["material/" + d.path], "Datei im Speicher");
  await go(page, "#/material"); await page.waitForSelector(".doc-tile");
  await shot(page, "mat-01-liste");
  await go(page, "#/lernplan/11111111-aaaa-4aaa-8aaa-000000000001"); await page.waitForSelector(".doc-list");
  assert.ok((await page.textContent(".doc-list")).includes("Analyse Struktur"), "PDF auf der Englisch-Prüfungsseite");
  // Zeichenblatt
  await go(page, "#/material/zeichnen"); await page.waitForSelector("#sk_canvas");
  const box = await page.$eval("#sk_canvas", c => { const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  await page.mouse.move(box.x + 50, box.y + 50); await page.mouse.down();
  for (let i = 1; i < 20; i++) await page.mouse.move(box.x + 50 + i * 15, box.y + 50 + Math.sin(i / 3) * 40);
  await page.mouse.up();
  await page.click('[data-skt="marker"]'); await page.mouse.move(box.x + 100, box.y + 150); await page.mouse.down(); await page.mouse.move(box.x + 300, box.y + 150); await page.mouse.up();
  assert.equal(await page.evaluate(() => SKETCH.strokes.length), 2);
  await page.click("#sk_undo"); assert.equal(await page.evaluate(() => SKETCH.strokes.length), 1, "Rückgängig");
  await shot(page, "mat-02-zeichenblatt");
  await page.click("#sk_save"); await page.fill("#sv_t", "Mindmap Kommunikation"); await page.selectOption("#sv_f", "Deutsch"); await page.click("#sv_s");
  await page.waitForSelector(".imgview img");
  const sk = b.db.dokumente.find(x => x.kind === "skizze"); assert.ok(sk); assert.equal(sk.fach, "Deutsch");
  assert.equal(b.files["material/" + sk.path].type, "image/png");
  const size1 = b.files["material/" + sk.path].data.length;
  await go(page, "#/material/zeichnen-" + sk.id); await page.waitForSelector("#sk_canvas"); await page.waitForTimeout(300);
  await page.mouse.move(box.x + 400, box.y + 300); await page.mouse.down(); await page.mouse.move(box.x + 600, box.y + 400); await page.mouse.up();
  await page.click("#sk_save"); await page.waitForSelector(".imgview img");
  assert.equal(b.db.dokumente.filter(x => x.kind === "skizze").length, 1, "überschrieben, nicht doppelt");
  assert.notEqual(b.files["material/" + sk.path].data.length, size1);
  await ctx.close();
});

await scenario("Material ohne Migration 006: Einrichtungshinweis statt Fehler", async () => {
  const { ctx, page } = await openApp({ version: 5 });
  await go(page, "#/material"); await page.waitForTimeout(300);
  assert.ok((await page.textContent("#view")).includes("006_material.sql"));
  await ctx.close();
});

await scenario("Spiele: Memory, Blitz und Buchstabensalat bis zum Ende, Bestwerte", async () => {
  const { ctx, page } = await openApp();
  await go(page, "#/spiele"); await page.waitForSelector(".game-tile");
  await shot(page, "sp-01-spiele");
  // Memory
  await page.click('[data-game="memory"]'); await page.waitForSelector(".mem-card");
  const pairs = await page.evaluate(() => { const m = {}; GAME.tiles.forEach((t, i) => (m[t.pair] = m[t.pair] || []).push(i)); return Object.values(m); });
  for (const [a, c] of pairs) { await page.click(`[data-mem="${a}"]`); await page.click(`[data-mem="${c}"]`); }
  await page.waitForSelector(".done-mark");
  assert.equal(await page.evaluate(() => GAME.moves), pairs.length);
  assert.ok((await page.textContent("#view")).includes("Neuer Bestwert"));
  // Blitz
  await go(page, "#/spiele"); await page.click('[data-game="blitz"]'); await page.waitForSelector("[data-bz]");
  for (let i = 0; i < 3; i++) { const c = await page.evaluate(() => GAME.q.correct); await page.click(`[data-bz="${c}"]`); await page.waitForTimeout(450); }
  const wrong = await page.evaluate(() => (GAME.q.correct + 1) % GAME.q.opts.length); await page.click(`[data-bz="${wrong}"]`);
  assert.equal(await page.evaluate(() => GAME.right), 3); assert.ok(await page.evaluate(() => GAME.score) > 30, "Serienbonus");
  await page.evaluate(() => { GAME.ends = Date.now() - 1; }); await page.waitForSelector(".done-mark", { timeout: 3000 });
  assert.ok((await page.textContent("#view")).includes("Noch üben"));
  // Buchstabensalat: mit Tipps lösen
  await go(page, "#/spiele"); await page.click('[data-game="salat"]'); await page.waitForSelector(".sl-tile");
  for (let guard = 0; guard < 200 && !(await page.$(".done-mark")); guard++) { await page.click("#sl_hint", { timeout: 1000 }).catch(() => {}); await page.waitForTimeout(80); }
  await page.waitForSelector(".done-mark");
  await ctx.close();
});

await scenario("Aufräumen: kein „Geschrieben“, keine Hinweise; alte Vokabeltest-Sammlung im Archiv", async () => {
  const day = n => iso(n);
  const b0 = { open: true, version: 6 };
  const bb = new MockBackend(b0); bb.db.klausuren.forEach(k => { k.user_id = "aaaaaaaa-0000-4000-8000-000000000001"; });
  bb.db.klausuren.push({ id: "11111111-aaaa-4aaa-8aaa-0000000000bb", fach: "Französisch", thema: "Vokabeltest: Unité 1", datum: day(-3), themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: ["Unité 1"], topics_migrated: true, user_id: "aaaaaaaa-0000-4000-8000-000000000001" });
  bb.db.neuigkeiten.push({ id: "n1", titel: "Wandertag", gelesen: false, created: new Date().toISOString() });
  const { ctx, page } = await open(bb); await page.waitForSelector(".dsh", { timeout: 15000 });
  assert.ok(!(await page.textContent("#view")).includes("Hinweise"), "keine Hinweise-Ecke");
  await go(page, "#/lernplan"); await page.waitForTimeout(300);
  assert.ok(!(await page.$('[data-lptab]')), "kein Tab „Geschrieben“");
  await go(page, "#/vokabeln"); await page.waitForSelector(".archive");
  const tiles = await page.$$eval(".tile .tn", xs => xs.map(x => x.textContent));
  assert.ok(!tiles.includes("Unité 1"), "alte Test-Sammlung nicht mehr in der Liste");
  assert.ok(await page.$(".tile .sb-track"), "Stufen statt Prozent-Durchschnitt");
  await shot(page, "auf-01-vokabeln");
  await page.setViewportSize({ width: 390, height: 844 });
  for (const h of ["#/vokabeln", "#/material", "#/material/zeichnen", "#/spiele"]) { await go(page, h); await page.waitForTimeout(250); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), h + " zu breit"); }
  await page.setViewportSize({ width: 1280, height: 860 }); await go(page, "#/vokabeln"); await page.waitForSelector(".archive");
  await page.click(".archive summary"); await page.click("[data-unarch]"); await page.waitForTimeout(400);
  assert.ok((await page.$$eval(".tile .tn", xs => xs.map(x => x.textContent))).includes("Unité 1"), "wiederhergestellt");
  await ctx.close();
});

await scenario("Deutsch Extrem-Modus: einrichten, alle 8 Bereiche am Handy, speichern ohne Duplikate", async () => {
  const day = n => iso(n);
  const EX = "0bf7d143-fdb2-45f2-9633-44e33dfb8a98";
  const b = new MockBackend({ open: true, version: 6 }); b.db.klausuren.forEach(k => { k.user_id = "aaaaaaaa-0000-4000-8000-000000000001"; });
  b.db.klausuren.push({ id: EX, fach: "Deutsch", thema: "Kommunikationsanalyse", datum: day(1), uhrzeit: "07:55", nr: 1, themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: [], topics_migrated: true, user_id: "aaaaaaaa-0000-4000-8000-000000000001" });
  const { ctx, page } = await open(b, { viewport: { width: 390, height: 844 } }); await page.waitForSelector(".dsh", { timeout: 15000 });
  const wide = async h => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), h + " zu breit");
  await go(page, "#/lernplan"); await page.waitForSelector(`.dx-entry[href="#/extrem/${EX}"]`);
  await page.click(`.dx-entry[href="#/extrem/${EX}"]`); await page.waitForSelector(".dx-count", { timeout: 15000 });
  await page.evaluate(() => Api.idle());
  const topic = b.db.topics.find(t => t.exam_id === EX); assert.ok(topic, "Thema angelegt");
  const subs = b.db.subtopics.filter(x => x.topic_id === topic.id).map(x => x.title).sort();
  assert.deepEqual(subs, ["Absatz schreiben", "Aufbau", "Axiome", "Zitieren"]);
  const exs = b.db.exercises.filter(e => b.db.subtopics.some(x => x.id === e.subtopic_id && x.topic_id === topic.id));
  assert.ok(exs.length >= 60 && exs.every(e => e.source === "ai"), "Übungen als source ai: " + exs.length);
  assert.ok(exs.filter(e => e.question.startsWith("Welches Axiom?")).length >= 20, "mind. 20 Quizfragen");
  assert.deepEqual([...new Set(exs.map(e => e.type))].sort(), ["free_text", "matching", "multiple_choice", "short_writing"]);
  assert.ok((await page.textContent(".dx-count")).includes("Noch"), "Countdown");
  await wide("start"); await shot(page, "dx-01-start");
  // Karten
  await go(page, `#/extrem/${EX}?tab=karten`); await page.waitForSelector("#dk_card");
  await page.click("#dk_card"); await page.click("#dk_yes"); await page.click("#dk_card"); await page.click("#dk_no");
  await shot(page, "dx-02-karten"); await wide("karten");
  // Quiz: eine richtig, eine falsch
  await go(page, `#/extrem/${EX}?tab=quiz`); await page.waitForSelector("[data-dq]");
  let a = await page.evaluate(() => DX.QUIZ[DXU.q[DXU.p].i].a - 1); await page.click(`[data-dq="${a}"]`); await page.waitForSelector(".fb.ok"); await page.click("#dq_next");
  a = await page.evaluate(() => { const q = DX.QUIZ[DXU.q[DXU.p].i]; return [0, 1, 2, 3, 4].find(i => i !== q.a - 1 && i !== (q.auch || 0) - 1); }); await page.click(`[data-dq="${a}"]`); await page.waitForSelector(".fb.bad");
  assert.ok(await page.evaluate(() => DXU.q.some(x => x.retry)), "falsche Frage kommt nochmal");
  await shot(page, "dx-03-quiz"); await wide("quiz");
  // Aufbau
  await go(page, `#/extrem/${EX}?tab=aufbau`); await page.waitForSelector("[data-dp]");
  const before = await page.evaluate(() => DXU.order.slice()); await page.click('[data-down="0"]');
  assert.deepEqual(await page.evaluate(() => DXU.order.slice(0, 2)), [before[1], before[0]], "Pfeil verschiebt");
  await page.evaluate(() => { DXU.order = [0, 1, 2, 3, 4]; route(); }); await page.click("#dp_check");
  assert.ok((await page.textContent("#dx_body")).includes("Textsorte, Titel, Autor"), "Inhalte nach dem Lösen");
  await wide("aufbau");
  // Absatz: Originaltext einfügen, Absatz schreiben, Checkliste
  await go(page, `#/extrem/${EX}?tab=absatz`); await page.waitForSelector("#da_text");
  await page.click("#da_paste"); await page.fill("#dp_txt", "Zeile eins der Szene.\nRita sagt: „Ach, ich glaub schon.“\nSie drückt die Hand ans Holz."); await page.click("#dp_s");
  await page.waitForFunction(() => document.querySelectorAll(".dx-lines li").length === 3, null, { timeout: 5000 }).catch(() => {});
  assert.equal(await page.$$eval(".dx-lines li", x => x.length), 3);
  await page.fill("#da_text", await page.evaluate(() => DX.MUSTER)); await page.waitForTimeout(400);
  assert.equal(await page.$$eval("[data-dc]", x => x.filter(c => c.checked).length), 5, "Checkliste erkennt alle 5 Punkte");
  await shot(page, "dx-04-absatz"); await wide("absatz");
  await page.click("#da_save"); await page.evaluate(() => Api.idle());
  const ev = b.db.learning_events.filter(e => e.exam_id === EX);
  assert.ok(ev.some(e => e.type === "self_assessment" && +e.result === 1 && e.detail.mode === "absatz"), "Absatz gespeichert");
  assert.ok(ev.some(e => e.detail.mode === "leitner") && ev.some(e => e.detail.mode === "quiz") && ev.some(e => e.detail.mode === "aufbau"));
  assert.ok(b.db.einstellungen.some(x => /^extrem_szenen_/.test(x.key)), "eingefügter Text gespeichert");
  // Zitieren
  await go(page, `#/extrem/${EX}?tab=zitieren`);
  for (let i = 0; i < 5; i++) { await page.waitForSelector("[data-dz]"); const c = await page.evaluate(() => DX.ZITIER[DXU.i].c); await page.click(`[data-dz="${c}"]`); await page.click("#dz_next"); }
  assert.ok((await page.textContent("#dx_body")).includes("5 von 5"));
  // Begriffe
  await go(page, `#/extrem/${EX}?tab=begriffe`); await page.waitForSelector("[data-ml]");
  for (let i = 0; i < 5; i++) { await page.click(`[data-ml="${i}"]`); await page.click(`[data-mr="${i}"]`); }
  await page.click("#dm_check"); assert.ok((await page.textContent("#dx_body")).includes("5 von 5 richtig")); await wide("begriffe");
  // Fahrplan
  await go(page, `#/extrem/${EX}?tab=fahrplan`); await page.waitForSelector("[data-df]");
  await page.click('[data-df="0"]'); await page.waitForTimeout(300); await page.evaluate(() => Api.idle());
  assert.ok(b.db.einstellungen.some(x => /^extrem_fahrplan_/.test(x.key) && JSON.stringify(x.value) === "[0]"));
  await shot(page, "dx-05-fahrplan"); await wide("fahrplan");
  // Start zeigt Tagesziel-Fortschritt; erneutes Laden legt nichts doppelt an
  const n1 = b.db.exercises.length, s1 = b.db.subtopics.length;
  await page.reload(); await page.waitForSelector(".dx-tabs", { timeout: 15000 });
  await go(page, `#/extrem/${EX}`); await page.waitForSelector(".dx-count", { timeout: 15000 }); await page.evaluate(() => Api.idle());
  assert.equal(b.db.exercises.length, n1, "keine doppelten Übungen"); assert.equal(b.db.subtopics.length, s1);
  assert.ok((await page.textContent(".dx-goals")).includes("1/1"), "Absatz-Ziel erreicht");
  await ctx.close();
});

await scenario("Inhalts-Pakete: Kleidung-Vokabeln, Englisch archiviert, leichte Wörter, Mathe & Französisch – nur einmal", async () => {
  const b = new MockBackend({ packs: true });
  const day = n => iso(n);
  b.db.klausuren = b.db.klausuren.filter(k => k.fach !== "Englisch");   // Englisch-Klausur vorbei
  b.db.klausuren.push({ id: "11111111-aaaa-4aaa-8aaa-0000000000m1", fach: "Mathe", thema: "Graphen, lineare Funktionen", datum: day(9), themen: [{ id: "a", text: "Grafen", done: false }, { id: "b", text: "linear", done: false }], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: [], topics_migrated: false });
  b.db.klausuren.push({ id: "11111111-aaaa-4aaa-8aaa-0000000000f1", fach: "Französisch", thema: "Klausur Nr. 1", datum: day(12), themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: [], topics_migrated: true });
  const { ctx, page } = await open(b, { now: "2026-11-19T08:00:00" }); await login(page);
  await page.waitForFunction(() => Object.keys(setting("packs_done", {}) || {}).length === 14 && !PACKS_RUNNING, null, { timeout: 15000 });
  await page.evaluate(() => Api.idle());
  const vet = b.db.vocab_collections.find(c => c.name === "Les vêtements");
  assert.ok(vet && vet.source_language === "fr", "Sammlung angelegt");
  const n = b.db.vokabeln.filter(v => v.collection_id === vet.id).length;
  assert.equal(n, await page.evaluate(() => VETEMENTS.length), "alle Wörter der Mindmap");
  assert.ok(n >= 50);
  const mus = b.db.vocab_collections.find(c => c.name === "La musique"); assert.ok(mus && mus.source_language === "fr", "Musik-Sammlung angelegt");
  assert.equal(b.db.vokabeln.filter(v => v.collection_id === mus.id).length, await page.evaluate(() => MUSIQUE.length), "alle Musik-Vokabeln");
  assert.ok(b.db.klausuren.find(k => k.fach === "Französisch").vokabel_lektionen.includes("La musique"), "für die Französisch-Klausur");
  const unit = b.db.vocab_collections.find(c => c.name === "Unit 1");
  assert.ok(await page.evaluate(id => isArchived(id), unit.id), "Englisch archiviert");
  const bj = b.db.vokabeln.find(v => v.begriff === "bonjour");
  assert.ok(bj.reps >= 3 && +bj.interval_days === 60, "bonjour abgehakt");
  const av = b.db.vokabeln.find(v => v.begriff === "l'avenir");
  assert.ok(!av.reps && +av.interval_days !== 60, "normale Wörter bleiben neu");
  // Mathe: laut Checkliste alle Themen aktiv (linear, quadratisch, Potenz) – nichts gelöscht
  const mk = b.db.klausuren.find(k => k.fach === "Mathe");
  assert.ok(/quadratisch/.test(mk.thema) && /Potenz/.test(mk.thema), mk.thema);
  const mt = b.db.topics.filter(t => t.exam_id === mk.id);
  assert.ok(mt.some(t => t.title === "Potenzfunktionen" && t.status === "active"));
  assert.ok(mt.length >= 2 && mt.every(t => t.status === "active"), "alte Themen wieder aktiv");
  assert.ok(await page.evaluate(id => !klDone(id) && upcomingKL().some(k => k.id === id), mk.id), "spätere Mathe-Klausur (in 9 Tagen) bleibt anstehend");
  const msubs = await page.evaluate(id => subsOfExam(id).map(s => s.title), mk.id);
  assert.ok(msubs.length >= 6 && msubs.includes("Klausur-Training (gemischt)") && msubs.includes("Grafen"));
  // Französisch: Vokabeln verknüpft, Themen für Texte / Listening / Grammatik
  const fk = b.db.klausuren.find(k => k.fach === "Französisch");
  assert.ok(fk.vokabel_lektionen.includes("Les vêtements"));
  const fsubs = await page.evaluate(id => subsOfExam(id).map(s => s.title), fk.id);
  assert.ok(fsubs.some(t => /Texte schreiben/.test(t)) && fsubs.some(t => /Listening/.test(t)) && fsubs.length === 3);
  const counts = () => [b.db.vokabeln.length, b.db.topics.length, b.db.subtopics.length, b.db.exercises.length].join(",");
  const c1 = counts();
  await page.reload(); await page.waitForSelector(".dsh", { timeout: 15000 }); await page.waitForTimeout(800); await page.evaluate(() => Api.idle());
  assert.equal(counts(), c1, "beim zweiten Start nichts doppelt");
  await ctx.close();
});

await scenario("Vokabeln lernen: Sprache antippen, Kann ich schon, Hören-Spiel – Handy ohne Querscrollen", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b, { viewport: { width: 390, height: 844 } }); await login(page);
  await page.waitForSelector('[data-dq="vok"]'); await page.click('[data-dq="vok"]');   // Start → Kachel „Vokabeln“ → Sprache wählen
  await page.waitForSelector("#vl_card");
  const noScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  assert.ok(await noScroll(), "Dashboard ohne Querscrollen");
  assert.ok(await page.$('[data-vlearn="fr"]') && await page.$('[data-vlearn="en"]'), "ein Knopf pro Sprache");
  await page.click('[data-vldir="forward"]'); await page.evaluate(() => Api.idle());
  assert.equal(await page.evaluate(() => setting("vl_dir")), "forward");
  await shot(page, "vl-01-dashboard");
  await page.click('[data-vlearn="fr"]'); await page.waitForSelector(".fx-card");
  const info = await page.evaluate(() => ({ subj: TS.scope.subject, dir: TS.direction, langs: [...new Set(TS.items.map(it => cardLang(cardById(it.vocab_id))))] }));
  assert.equal(info.subj, "Französisch"); assert.deepEqual(info.langs, ["fr"]); assert.equal(info.dir, "forward");
  // bis zu einem neuen Wort spielen und „Kann ich schon“ drücken
  let known = null;
  for (let g = 0; g < 40 && !known; g++) {
    const it = await page.evaluate(() => { const it = TS && TS.status === "active" && Engine.current(TS); if (!it) return null; const c = cardById(it.vocab_id); return { kind: it.kind, id: c.id, ans: Engine.vocabSides(c, it.direction).answers[0] }; });
    if (!it) break;
    if (it.kind === "vocab_study") { known = it.id; await page.click("#st_known"); break; }
    await page.fill("#va", it.ans); await page.click("#va_check"); await page.click("#va_next");
  }
  assert.ok(known != null, "neues Wort gefunden");
  await page.evaluate(() => Api.idle());
  await page.waitForFunction(() => spZahl() === 0); const kc = b.db.vokabeln.find(v => String(v.id) === String(known));
  assert.equal(einst(b, "vok_fertig").w[known], 1, "abgehakt in der DB"); assert.ok(!(kc.reps > 0), "der Lernstand bleibt, wie er war");
  assert.ok(await page.evaluate(id => !TS.items.slice(TS.index).some(it => String(it.vocab_id) === String(id)), known), "wird in dieser Runde nicht mehr gefragt");
  await page.evaluate(() => { TS = null; tsSave(); });
  // Vokabelseite zeigt den Knopf ebenfalls
  await go(page, "#/vokabeln"); await page.waitForSelector("#vl_card"); assert.ok(await noScroll(), "Vokabelseite ohne Querscrollen");
  // Hören: Sprachausgabe abfangen
  await page.evaluate(() => { window.__said = []; speechSynthesis.speak = u => window.__said.push(u.text + "|" + u.lang); });
  await go(page, "#/spiele"); await page.waitForSelector('[data-game="hoeren"]');
  await page.selectOption("#gm_col", { label: await page.evaluate(() => { const c = ES.collections.find(x => x.name === "Unité 1"); return c.name + " (" + gameCards(c.id).length + ")"; }) });
  await page.waitForSelector('[data-game="hoeren"]:not([disabled])'); await page.click('[data-game="hoeren"]');
  await page.waitForSelector("#hr_play"); await page.waitForTimeout(400);
  const said = await page.evaluate(() => window.__said);
  assert.ok(said.length >= 1 && said[0].endsWith("|fr-FR"), "spricht Französisch: " + said);
  assert.ok(await noScroll(), "Spiel ohne Querscrollen");
  await shot(page, "vl-02-hoeren");
  const rounds = await page.evaluate(() => GAME.rounds);
  for (let i = 0; i < rounds; i++) {
    await page.waitForSelector("[data-hr]");
    const c = await page.evaluate(() => GAME.q.correct); await page.click(`[data-hr="${c}"]`);
    await page.waitForSelector("#hr_next"); await page.click("#hr_next");
  }
  await page.waitForSelector(".done-mark");
  assert.ok((await page.textContent("#view")).includes(rounds + " von " + rounds + " richtig"));
  await ctx.close();
});

await scenario("Klausur-Modus: eigene Seite je Klausur, nur ihre Vokabeln, Artikel/Pronomen/Verb-Puzzle, verschwindet nach der Klausur", async () => {
  const b = new MockBackend();
  const day = n => iso(n);
  const FK = "11111111-aaaa-4aaa-8aaa-0000000000f2";
  b.db.klausuren.push({ id: FK, fach: "Französisch", thema: "Les vêtements", datum: day(6), themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: ["Unité 1"], topics_migrated: true });
  let n = 100; [["une casquette", "die Kappe"], ["un short", "die Shorts"], ["la jupe", "der Rock"], ["le pull", "der Pullover"]].forEach(([w, m]) => b.db.vokabeln.push({ id: n++, begriff: w, bedeutung: m, sprache: "Unité 1", level: 0, next: day(0) }));
  // schon gelernt: bleibt gelernt (Langzeit)
  Object.assign(b.db.vokabeln.find(v => v.begriff === "le travail"), { reps: 4, level: 4, interval_days: 40, next_review_at: day(30) + "T00:00:00.000Z", last_reviewed_at: day(-5) + "T10:00:00.000Z", last_result: "correct" });
  const { ctx, page } = await open(b, { viewport: { width: 390, height: 844 } }); await login(page);
  const noScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  await page.waitForSelector(`.dsh-ex[href="#/klausur/${FK}"]`);
  await page.$eval(`.dsh-ex[href="#/klausur/${FK}"]`, a => a.click()); await page.waitForSelector(".km-now");
  // eine Seite: „Jetzt direkt lernen“ + Kacheln statt Tabs
  assert.equal(await page.$(".km-tabs"), null, "keine Tabs mehr");
  const tiles = await page.$$eval(".km-tile b", a => a.map(x => x.textContent)); ["Vokabeln", "Checkliste", "Grammatik-Drill", "Grammatik", "Schreiben", "Spiele", "Videos", "Themen & Übungen"].forEach(t => assert.ok(tiles.includes(t), t + " fehlt: " + tiles));
  assert.ok(await noScroll(), "Überblick ohne Querscrollen");
  assert.ok((await page.textContent("#km_body")).includes("Dein Stand"), "Vokabel-Stand auf der Fach-Seite");
  const sure = await page.evaluate(id => examVocab(klById(id)).filter(v => ["mid", "long"].includes(Engine.stageOf(v).key)).length, FK);
  assert.ok(sure >= 1, "gelerntes Wort zählt");
  await shot(page, "km-01-start");
  // Vokabelrunde nur mit den Wörtern der Klausur
  await page.click('.km-tile[data-kmgo="vok"]'); await page.waitForSelector(".vm-opt"); assert.ok(await page.$(".vm-opt.rec em"), "eine Mischung ist (empfohlen)");
  await shot(page, "km-00-vokabelwahl"); await page.click('[data-vmix="mix"]'); await page.waitForSelector(".fx-card");
  const sc = await page.evaluate(() => ({ ex: TS.scope.exam_id, cols: [...new Set(TS.items.map(it => cardById(it.vocab_id).sprache))], travail: TS.items.some(it => cardById(it.vocab_id).begriff === "le travail") }));
  assert.equal(sc.ex, FK); assert.deepEqual(sc.cols, ["Unité 1"]); assert.ok(!sc.travail, "gelerntes Wort nicht von vorn");
  assert.ok((await page.getAttribute(".closebtn", "href")).startsWith("#/klausur/" + FK), "zurück zur Klausur-Seite");
  await page.evaluate(async () => { await tsFinish("abandoned", true); TS = null; tsSave(); await Api.idle(); });
  // Spiele mit genau diesen Wörtern
  await go(page, `#/klausur/${FK}?tab=spiele`); await page.waitForSelector('[data-game="verben"]');
  assert.ok(await noScroll(), "Spiele ohne Querscrollen");
  // Artikel-Duell
  await page.click('[data-game="artikel"]'); await page.waitForSelector("[data-ar]");
  const ar = await page.evaluate(() => GAME.rounds); assert.ok(ar >= 5, "Artikel-Wörter: " + ar);
  for (let i = 0; i < ar; i++) { await page.waitForSelector("[data-ar]"); const c = await page.evaluate(() => GAME.q.correct); await page.click(`[data-ar="${c}"]`); await page.click("#ar_next"); }
  await page.waitForSelector(".done-mark"); assert.ok((await page.textContent("#view")).includes(ar + " von " + ar + " richtig"));
  assert.ok((await page.getAttribute("#gm_back", "href")).includes("#/klausur/" + FK), "zurück zur Klausur");
  // Verb-Puzzle
  await page.click("#gm_back"); await page.waitForSelector('[data-game="verben"]'); await page.click('[data-game="verben"]'); await page.waitForSelector("[data-vp]");
  await shot(page, "km-02-puzzle"); assert.ok(await noScroll(), "Puzzle ohne Querscrollen");
  for (let i = 0; i < 8; i++) {
    await page.waitForSelector("#vp_check");
    const rows = await page.evaluate(() => GAME.pz.rows.map(r => [r.key, r.options.indexOf(r.correct)]));
    for (const [key, idx] of rows) await page.click(`[data-vp="${key}|${idx}"]`);
    await page.click("#vp_check"); await page.waitForSelector("#vp_next");
    assert.ok(await page.evaluate(() => GAME.res.ok), "Puzzle richtig zusammengesetzt");
    await page.click("#vp_next");
  }
  await page.waitForSelector(".done-mark"); assert.ok((await page.textContent("#view")).includes("8 von 8 richtig"));
  // ein Fehler wird erkannt
  await page.click("#gm_again"); await page.waitForSelector("#vp_check");
  const rows = await page.evaluate(() => GAME.pz.rows.map(r => [r.key, r.key === "pronoun" ? r.options.findIndex(o => o !== r.correct) : r.options.indexOf(r.correct)]));
  for (const [key, idx] of rows) await page.click(`[data-vp="${key}|${idx}"]`);
  await page.click("#vp_check"); await page.waitForSelector("#vp_next");
  assert.ok((await page.textContent(".fb")).includes("Richtig wäre"));
  // Pronomen
  await go(page, `#/klausur/${FK}?tab=spiele`); await page.waitForSelector('[data-game="pronomen"]'); await page.click('[data-game="pronomen"]');
  for (let i = 0; i < 12; i++) { await page.waitForSelector("[data-pr]"); const c = await page.evaluate(() => GAME.q.correct); await page.click(`[data-pr="${c}"]`); await page.click("#pr_next"); }
  await page.waitForSelector(".done-mark"); assert.ok((await page.textContent("#view")).includes("12 von 12 richtig"));
  // Vokabeln-Tab und Themen-Tab
  await go(page, `#/klausur/${FK}?tab=vokabeln`); await page.waitForSelector(".km-words"); assert.ok(await noScroll());
  await shot(page, "km-03-vokabeln");
  await go(page, `#/klausur/${FK}?tab=themen`); await page.waitForSelector(".km-actions"); assert.ok(await noScroll());
  // Grammatik: Spickzettel aufklappen, „Jetzt üben“ startet das passende Spiel, „Kurz erklärt“ im Spiel
  await go(page, `#/klausur/${FK}?tab=grammatik`); await page.waitForSelector(".gr-card"); assert.ok(await noScroll());
  await page.click(".gr-card summary"); await page.waitForSelector('.gr-card[open] [data-grgame="verben"]');
  await page.click('.gr-card[open] [data-grgame="verben"]'); await page.waitForSelector("[data-vp]");
  await page.click("#gm_explain"); await page.waitForSelector("#gr_ok"); await page.click("#gr_ok");
  // Schreiben: Baustein einfügen, Fehler finden, übernehmen, Entwurf gespeichert, KI-Korrektur
  await go(page, `#/klausur/${FK}?tab=schreiben`); await page.waitForSelector("#wr_text"); assert.ok(await noScroll(), "Schreiben ohne Querscrollen");
  await page.click('[data-wrb="0"]');
  assert.ok((await page.inputValue("#wr_text")).startsWith("Salut"), "Baustein eingefügt");
  await page.fill("#wr_text", "Salut Léa, je achète une robe vert. Nous achète des baskets. Bises, Filip");
  await page.click("#wr_check"); await page.waitForSelector(".wr-is");
  const iss = await page.$$eval(".wr-is b", x => x.map(e => e.textContent));
  assert.deepEqual(iss, ["j'achète", "verte", "achetons"]);
  await page.click('[data-wrfix="0"]'); await page.waitForSelector(".wr-is");
  assert.ok((await page.inputValue("#wr_text")).includes("j'achète une robe vert"), "Übernehmen bessert aus");
  assert.ok((await page.textContent(".wr-check")).includes("Anrede"));
  await shot(page, "km-04-schreiben");
  await page.evaluate(() => Api.idle());
  assert.ok(b.db.einstellungen.some(x => x.key === "schreiben_" + FK && /j'achète/.test(x.value.mail)), "Entwurf gespeichert");
  await page.click("#wr_ai"); await page.waitForSelector(".wr-ai, .wr-card .hint", { timeout: 10000 });
  // Dranbleiben: XP aus Spielen zählen, Karte im Dashboard, Abzeichen im Fortschritt
  assert.ok(await page.evaluate(() => xpToday() > 0), "XP aus Spielen gutgeschrieben");
  await go(page, "#/dashboard"); await page.waitForSelector(".dsh-streak");
  assert.ok(/\d+\/\d+ XP/.test(await page.textContent(".dsh-streak")));
  await go(page, "#/fortschritt"); await page.waitForSelector(".bd-grid"); assert.ok(await noScroll(), "Fortschritt ohne Querscrollen");
  await page.click('[data-xpgoal="50"]'); await page.waitForTimeout(300); assert.equal(await page.evaluate(() => xpGoal()), 50);
  // nach der Klausur: Modus weg
  await page.evaluate(id => { const k = klById(id); k.punkte = 11; bump(); }, FK);
  await go(page, `#/klausur/${FK}`); await page.waitForSelector(".rb-note");
  assert.ok((await page.textContent(".rb-note")).includes("11"), "Rückblick mit Note"); assert.equal(await page.$(".km-now"), null, "kein „Jetzt lernen“ mehr");
  await go(page, "#/dashboard"); await page.waitForSelector(".dsh");
  assert.ok(!(await page.$(`.dsh-ex[href="#/klausur/${FK}"]`)), "kein Eintrag mehr im Dashboard");
  await ctx.close();
});

await scenario("Lektion (Duolingo-Stil): Bilder, Übersetzen, Paare, Lücke, Satz bauen, Hören – Fehler kommen wieder, XP gespeichert", async () => {
  const b = new MockBackend();
  const day = n => iso(n);
  const src = (await import("node:fs")).readFileSync(new URL("../js/content-packs.js", import.meta.url), "utf8");
  const vet = [...src.matchAll(/\["([^"]+)", "([^"]+)"\]/g)].slice(0, 51);
  const COL = "cccccccc-0000-4000-8000-0000000000f3";
  b.db.vocab_collections.push({ id: COL, name: "Les vêtements", source_language: "fr", target_language: "de", user_id: "aaaaaaaa-0000-4000-8000-000000000001", created_at: new Date().toISOString() });
  let n = 500; vet.forEach(m => b.db.vokabeln.push({ id: n++, begriff: m[1], bedeutung: m[2], sprache: "Les vêtements", collection_id: COL, source_language: "fr", target_language: "de", level: 0, next: day(0) }));
  const FK = "11111111-aaaa-4aaa-8aaa-0000000000f3";
  b.db.klausuren.push({ id: FK, fach: "Französisch", thema: "Klausur", datum: day(5), themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: ["Les vêtements"], topics_migrated: true });
  const { ctx, page } = await open(b, { viewport: { width: 390, height: 844 } }); await login(page);
  const noScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  // Klausur-Modus steht oben im Dashboard
  await page.waitForSelector(".dsh-exams");
  assert.ok(await page.evaluate(() => document.querySelector(".dsh-now").getBoundingClientRect().top < document.querySelector(".dsh-exams").getBoundingClientRect().top), "erst „Jetzt dran“, dann die Klausuren");
  await page.evaluate(() => {
    window.__said = []; speechSynthesis.speak = u => window.__said.push(u.text);
    // simulierte Spracherkennung: „hört“ window.__hear
    window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { setTimeout(() => this.onresult({ results: [[{ transcript: window.__hear }]] }), 30); } stop() {} abort() {} };
  });
  await go(page, `#/klausur/${FK}?tab=spiele`); await page.waitForSelector("[data-lektion]");
  await page.click("[data-lektion]"); await page.waitForSelector(".les-body");
  const types = await page.evaluate(() => LES.items.map(x => x.type));
  for (const t of ["pic", "mc", "pairs", "gap", "build", "listen", "speak"]) assert.ok(types.includes(t), "Aufgabentyp " + t + ": " + types);
  const total = types.length; let first = true; const seen = new Set();
  for (let g = 0; g < 40; g++) {
    const st = await page.evaluate(() => LES.done ? null : (({ type, correct, target, tiles, left }) => ({ type, correct, target, tiles, left: left && left.map(x => String(x.id)), retry: !!LES.items[LES.i].retry }))(LES.items[LES.i]));
    if (!st) break;
    if (!seen.has(st.type)) { seen.add(st.type); assert.ok(await noScroll(), "kein Querscrollen bei " + st.type); await shot(page, "les-" + st.type); }
    if (first && st.type !== "pairs") {   // absichtlich falsch
      first = false;
      if (st.target) await page.click("#les_skip"); else { await page.click(`[data-lo="${(st.correct + 1) % 2}"]`); await page.click("#les_check"); }
      await page.waitForSelector(".les-foot.bad"); await page.click("#les_next"); continue;
    }
    if (st.type === "speak") {
      await page.evaluate(() => { window.__hear = "bonjour tout le monde"; }); await page.click("#les_mic");
      await page.waitForFunction(() => /nicht ganz/.test(document.querySelector(".les-heard").textContent));   // 1. Versuch daneben: keine Strafe
      await page.evaluate(t => { window.__hear = t.toLowerCase(); }, st.target); await page.click("#les_mic");
    } else if (st.type === "pairs") {
      for (const id of st.left) { await page.click(`[data-lp="l|${id}"]`); assert.ok(await page.$(`.les-pair.on[data-lp="l|${id}"]`), "Auswahl sichtbar markiert"); await page.click(`[data-lp="r|${id}"]`); }
    } else if (st.target) {
      const toks = await page.evaluate(t => LESSON.tokens(t), st.target); const used = [];
      for (const w of toks) { const i = st.tiles.findIndex((x, k) => x === w && !used.includes(k)); used.push(i); await page.click(`[data-lt="${i}"]`); }
      await page.click("#les_check");
    } else { await page.click(`[data-lo="${st.correct}"]`); await page.click("#les_check"); }
    await page.waitForSelector(".les-foot.ok"); await page.click("#les_next");
  }
  await page.waitForSelector(".les-done");
  const res = await page.evaluate(() => ({ items: LES.items.length, right: LES.right, xp: LES.xp }));
  assert.equal(res.items, total + 1, "falsche Aufgabe kam am Ende noch einmal");
  assert.equal(res.right, total - 1);
  assert.ok((await page.evaluate(() => window.__said)).length >= 1, "Sprachausgabe benutzt");
  await shot(page, "les-ende");
  await page.evaluate(() => Api.idle());
  const xp = b.db.einstellungen.find(x => x.key === "lektion_xp");
  assert.ok(xp && Object.values(xp.value)[0] === res.xp, "XP gespeichert");
  // „Kann gerade nicht hören“: Hör-Aufgaben fallen weg, kein Fehler, keine Wiederholung
  await page.click("#les_again"); await page.waitForSelector(".les-body");
  await page.evaluate(() => { const i = LES.items.findIndex(x => x.type === "listen"); LES.i = i; LES.ui = {}; route(); });
  await page.waitForSelector("#les_noaudio"); const before = await page.evaluate(() => ({ total: LES.total, right: LES.right }));
  await page.click("#les_noaudio"); await page.waitForTimeout(200);
  const after = await page.evaluate(() => ({ listen: LES.items.slice(LES.i).some(x => x.type === "listen"), total: LES.total, wrong: LES.wrongFirst, retry: LES.items.some(x => x.retry) }));
  assert.ok(!after.listen && after.wrong === 0 && !after.retry, "ohne Strafe ausgelassen");
  assert.ok(after.total < before.total);
  // Tastatur: Ziffer wählt, Enter prüft
  await page.evaluate(() => { const i = LES.items.findIndex(x => x.type === "mc"); LES.i = i; LES.done = false; LES.ui = {}; route(); });
  await page.waitForSelector(".les-opt"); const corr = await page.evaluate(() => LES.items[LES.i].correct);
  await page.keyboard.press(String(corr + 1)); await page.keyboard.press("Enter"); await page.waitForSelector(".les-foot.ok");
  await ctx.close();
});

await scenario("Push-Erinnerungen: Gerät anmelden, Hinweis ohne Server, Probe-Nachricht, abmelden", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b, { viewport: { width: 390, height: 844 } }); await login(page);
  // Browser-Push simulieren (im Test läuft die App über file://, dort gibt es keinen echten Push-Dienst)
  await page.evaluate(() => {
    window.pushSupported = () => true; Notification.requestPermission = async () => "granted";
    let sub = null;
    const mk = () => ({ endpoint: "https://push.test/geraet-1", toJSON() { return { endpoint: this.endpoint, keys: { p256dh: "BPub", auth: "Auth" } }; }, async unsubscribe() { sub = null; return true; } });
    window.pushReg = async () => ({ pushManager: { getSubscription: async () => sub, subscribe: async o => { if (!(o.applicationServerKey instanceof Uint8Array) || o.applicationServerKey.length !== 65) throw new Error("Schlüssel"); sub = mk(); return sub; } } });
    PUSH.checked = false;
  });
  await go(page, "#/einstellungen"); await page.waitForSelector("#pu_on");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "kein Querscrollen");
  await page.click("#pu_on"); await page.waitForSelector("#pu_off");
  assert.ok((await page.textContent("#push_card")).includes("Server-Teil"), "Hinweis: Funktion noch nicht eingerichtet");
  await page.evaluate(() => Api.idle());
  const subs = b.db.einstellungen.find(x => x.key === "push_subs");
  assert.ok(subs && subs.value.length === 1 && subs.value[0].endpoint === "https://push.test/geraet-1" && subs.value[0].keys.auth === "Auth", "Gerät gespeichert");
  // jetzt mit eingerichteter Funktion: Probe-Nachricht
  b.push = true; await page.click("#pu_test"); await page.waitForTimeout(400);
  assert.deepEqual(b.pushCalls.at(-1), { mode: "test", endpoint: "https://push.test/geraet-1" });
  // Dashboard-Hinweis verschwindet, wenn angemeldet
  await go(page, "#/dashboard"); await page.waitForSelector(".dsh-streak"); assert.ok(!(await page.$(".dsh-hint")), "kein Hinweis mehr");
  await go(page, "#/einstellungen"); await page.waitForSelector("#pu_off"); await page.click("#pu_off"); await page.waitForSelector("#pu_on");
  await page.evaluate(() => Api.idle());
  assert.equal(b.db.einstellungen.find(x => x.key === "push_subs").value.length, 0, "abgemeldet");
  await ctx.close();
});

await scenario("Mathe ohne Tippen: Videos abhaken, Graphen-Quiz, Papier-Modus; Noten antippen; neue Handy-Leiste", async () => {
  const b = new MockBackend({ packs: true });
  const day = n => iso(n);
  const MK = "11111111-aaaa-4aaa-8aaa-0000000000m9";
  b.db.klausuren.push({ id: MK, fach: "Mathe", thema: "Graphen", datum: day(8), themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: [], topics_migrated: true });
  const { ctx, page } = await open(b, { viewport: { width: 390, height: 844 } }); await login(page);
  await page.waitForFunction(() => (setting("packs_done", {}) || {})["mathe-potenz-2"] && !PACKS_RUNNING, null, { timeout: 15000 });
  const noScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  // Handy-Leiste
  assert.deepEqual(await page.$$eval("#mnav a", a => a.map(x => { const c = x.cloneNode(true); c.querySelectorAll(".nbadge").forEach(n => n.remove()); return c.textContent.trim(); })), ["Start", "Fächer", "Vokabeln", "Noten"]);
  // Klausur-Modus Mathe: Start → Video zuerst
  await go(page, "#/klausur/" + MK); await page.waitForSelector(".km-now"); assert.ok(await noScroll());
  assert.ok((await page.textContent(".km-now")).includes("Video: Potenzen"), "Empfehlung: erst das Video");
  await go(page, "#/klausur/" + MK + "?tab=videos"); await page.waitForSelector("[data-vid]"); assert.ok(await noScroll(), "Videos ohne Querscrollen");
  assert.ok(await page.$('.vid-a[href="https://www.youtube.com/watch?v=0mZzbYLarGQ"]'), "Lehrerschmidt-Video dabei");
  await shot(page, "m-01-videos");
  const xp0 = await page.evaluate(() => xpToday());
  await page.click('[data-vid="Oo7gFQoG16c"]'); await page.waitForSelector('.vid.seen [data-vid="Oo7gFQoG16c"]');
  await page.evaluate(() => Api.idle());
  assert.ok(b.db.einstellungen.find(x => x.key === "videos_gesehen").value.Oo7gFQoG16c, "abgehakt gespeichert");
  assert.equal(await page.evaluate(() => xpToday()), xp0 + 5, "+5 XP");
  assert.ok((await page.textContent(".vid-count")).startsWith("1/"));
  // Graphen-Quiz
  await go(page, "#/klausur/" + MK + "?tab=themen"); await page.waitForSelector('[data-game="graph"]'); await page.click('[data-game="graph"]');
  await page.waitForSelector("svg.graph path.curve"); assert.ok(await noScroll(), "Quiz ohne Querscrollen"); await shot(page, "m-02-graph");
  for (let i = 0; i < 8; i++) { await page.waitForSelector("[data-gq]"); const c = await page.evaluate(() => GAME.q.correct); await page.click(`[data-gq="${c}"]`); await page.waitForSelector("#gq_next"); await page.click("#gq_next"); }
  await page.waitForSelector(".done-mark"); assert.ok((await page.textContent("#view")).includes("8 von 8 richtig"));
  assert.ok((await page.getAttribute("#gm_back", "href")).endsWith("?tab=themen"), "zurück zu den Aufgaben");
  // Papier-Modus: Aufgabe auf Papier, Lösung zeigen, selbst bewerten
  const sub = await page.evaluate(id => subsOfExam(id).find(s => /Klausur-Training/.test(s.title)).id, MK);
  await page.evaluate(id => startTraining({ mode: "topic", subtopic_id: id, from: "klausur" }), sub);
  for (let g = 0; g < 10; g++) {   // bis zur ersten Rechenaufgabe (MC-Aufgaben direkt beantworten)
    await page.waitForSelector("#oa_show, [data-pick]");
    if (await page.$("#oa_show")) break;
    await page.click('[data-pick="0"]'); await page.click("#ch_check"); await page.click("#ch_next");
  }
  assert.ok(!(await page.$("textarea#oa")), "kein Tippen nötig"); assert.ok(await page.$(".paper"));
  await shot(page, "m-03-papier");
  await page.click("#oa_show"); await page.waitForSelector(".paper-rate [data-rate]");
  assert.ok((await page.textContent(".solution")).length > 10, "Lösung mit Rechenweg");
  await page.click('.paper-rate [data-rate="1"]'); await page.waitForSelector("#oa_next");
  await page.evaluate(() => Api.idle());
  assert.ok(b.db.learning_events.some(e => e.type === "self_assessment" && e.subtopic_id === sub && +e.result === 1), "Selbstbewertung gespeichert");
  await page.evaluate(async () => { await tsFinish("abandoned", true); TS = null; tsSave(); await Api.idle(); });
  // Noten: Punkte antippen
  await go(page, "#/noten"); await page.waitForSelector(".add-box summary"); assert.ok(!(await page.$eval(".add-box", d => d.open)), "Formular erst auf Tippen"); await page.click(".add-box summary"); await page.waitForSelector("[data-npt]"); assert.ok(await noScroll(), "Noten ohne Querscrollen");
  await page.click('[data-npt="13"]'); assert.equal(await page.inputValue("#n_pt"), "13");
  await page.click("#n_add"); await page.waitForTimeout(400);
  assert.ok(b.db.noten.some(n => +n.punkte === 13), "Note gespeichert");
  await shot(page, "m-04-noten");
  await ctx.close();
});

await scenario("Grammatik-Drill: Stiefel-Regel, Runde mit Fehler + Wiederholung, selbst schreiben mit Akzent, „Wo hakt's?“, Tabellen-Challenge", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b, { viewport: { width: 390, height: 844 } }); await login(page);
  const noScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  await go(page, "#/drill"); await page.waitForSelector(".dr-topic"); assert.equal(await page.$$eval(".dr-topic", x => x.length), 7, "6 Themen + Probe-Arbeit"); assert.ok(await noScroll());
  await go(page, "#/drill/stiefel"); await page.waitForSelector(".dr-cheat"); assert.ok(await noScroll(), "Merk-Karte ohne Querscrollen");
  assert.equal(await page.$$eval(".dr-bg .in", x => x.length), 4, "je, tu, il, ils im Stiefel");
  assert.equal(await page.textContent(".dr-bg .c1 mark"), "è"); assert.equal(await page.$(".dr-bg .c4 mark"), null, "nous ohne Markierung");
  assert.equal(await page.$$eval(".dr-chg tbody tr", x => x.length), 5);
  await page.click(".dr-verb summary"); assert.equal(await page.$$eval(".dr-verb[open] .dr-tab tr.boot", x => x.length), 4);
  await shot(page, "dr-01-stiefel");
  {
    // Rechner im Dunkelmodus: App bleibt hell, keine dunklen Balken mit dunkler Schrift
    const d = await open(b, { viewport: { width: 1390, height: 900 }, colorScheme: "dark" }); await login(d.page);
    await go(d.page, "#/drill/stiefel"); await d.page.waitForSelector(".dr-cheat");
    const bg = await d.page.$eval(".dr-bg .c1", e => getComputedStyle(e).backgroundColor); assert.equal(bg, "rgb(255, 241, 214)", "Stiefel-Feld bleibt hell");
    await shot(d.page, "dr-01b-desktop-dunkel"); await d.ctx.close();
  }
  // Neu: erst Einführung (3 Schritte), dann erste Übung
  await page.click('a.dr-go[href="#/drill/stiefel?intro=1"]'); await page.waitForSelector(".dr-intro"); await shot(page, "dr-01c-intro1");
  await page.click("#dri_next"); await page.waitForSelector(".dr-intro .dr-bg"); await page.click("#dri_next"); await page.waitForSelector(".dr-how");
  assert.ok(await noScroll(), "Einführung ohne Querscrollen"); await shot(page, "dr-01d-intro3");
  await page.click(".dr-intro [data-drstart]"); await page.waitForSelector(".dr-q");
  // Runde: erste Aufgabe absichtlich falsch, Rest richtig; Anfänger-Stufen: Endung einsetzen / Bausteine
  let k = 0, guard = 0; const fmts = new Set();
  while (guard++ < 40) {
    const st = await page.evaluate(() => DRL.done ? null : { fmt: DRL.items[DRL.i].fmt, answer: DRL.items[DRL.i].answer, blocks: DRL.items[DRL.i].blocks, retry: !!DRL.items[DRL.i].retry });
    if (!st) break; fmts.add(st.fmt);
    if (!st.retry) assert.ok(["ending", "build"].includes(st.fmt), "neu → Endung oder Bausteine, nicht gleich alles: " + st.fmt);
    assert.ok(await page.$(".dr-spick[open]"), "Spickzettel offen");
    assert.equal(await page.$("[data-dracc]"), null, "keine Akzent-Knöpfe bei Endung/Bausteinen");
    if (st.fmt === "build") {
      if (k === 0) { await page.click('[data-drs="0"]'); await page.click(`[data-dre="${st.blocks.ends.findIndex(e => st.blocks.stems[0] + e !== st.answer)}"]`); }
      else { const si = st.blocks.stems.findIndex(s => st.blocks.ends.some(e => s + e === st.answer)); await page.click(`[data-drs="${si}"]`); await page.click(`[data-dre="${st.blocks.ends.findIndex(e => st.blocks.stems[si] + e === st.answer)}"]`); }
    } else { await page.fill("#dr_in", k === 0 ? "xyz" : st.answer); if (k === 1) await shot(page, "dr-02a-endung"); }
    await page.click("#dr_check"); await page.waitForSelector(k === 0 ? ".les-foot.bad" : ".les-foot.ok");
    if (k === 0) await shot(page, "dr-02-fehler");
    k++; await page.click("#dr_next");
  }
  await page.waitForSelector(".les-done"); assert.ok(fmts.has("ending"));
  const r = await page.evaluate(() => ({ n: DRL.items.length, total: DRL.total, right: DRL.right }));
  assert.equal(r.n, r.total + 1, "Fehler kam in der Runde noch einmal"); assert.equal(r.right, r.total - 1);
  assert.ok(await page.$(".les-done .dr-heat"), "Wo hakt's? am Ende");
  await page.evaluate(() => Api.idle()); await page.waitForTimeout(1500); await page.evaluate(() => Api.idle());
  const saved = b.db.einstellungen.find(x => x.key === "drill"); assert.ok(saved && Object.keys(saved.value.stiefel).length === 12, "Lernstand gespeichert");
  // Stufe 2: Bausteine antippen (Stamm + Endung)
  await page.evaluate(() => { const all = Object.assign({}, setting("drill", {})); all.stiefel = {}; for (const it of DRILL.items("stiefel")) all.stiefel[it.key] = { b: 1, r: 1, w: 0 }; STATE.settings.drill = all; });
  await page.click("#dr_again"); await page.waitForSelector(".dr-blocks");
  const bl = await page.evaluate(() => DRL.items[0]); assert.equal(bl.fmt, "build"); assert.equal(bl.blocks.stems.length, 2);
  { const si = bl.blocks.stems.findIndex(s => bl.blocks.ends.some(e => s + e === bl.answer)); await page.click(`[data-drs="${si}"]`); await page.click(`[data-dre="${bl.blocks.ends.findIndex(e => bl.blocks.stems[si] + e === bl.answer)}"]`); }
  assert.equal(await page.textContent(".dr-gap"), bl.answer, "Lücke zeigt zusammengebaute Form"); assert.ok(await noScroll()); await shot(page, "dr-02c-bausteine");
  await page.click("#dr_check"); await page.waitForSelector(".les-foot.ok");
  await page.evaluate(() => { DRL.done = true; route(); }); await page.waitForSelector("#dr_again");
  // Stufe 3: selbst schreiben mit Spickzettel – fehlender Akzent zählt noch, nur der passende Akzent-Knopf, Tipp
  await page.evaluate(() => { const all = Object.assign({}, setting("drill", {})); all.stiefel = {}; for (const it of DRILL.items("stiefel")) all.stiefel[it.key] = { b: it.key === "acheter:0" ? 2 : 5, r: 3, w: 0 }; STATE.settings.drill = all; });
  await page.click("#dr_again"); await page.waitForSelector(".dr-q");
  let typ = await page.evaluate(() => DRL.items.find(i => i.key === "acheter:0")); assert.equal(typ.fmt, "form");
  while ((await page.evaluate(() => DRL.items[DRL.i].key)) !== "acheter:0") { await page.fill("#dr_in", await page.evaluate(() => DRL.items[DRL.i].answer)); await page.click("#dr_check"); await page.click("#dr_next"); }
  assert.deepEqual(await page.$$eval("[data-dracc]", x => x.map(b => b.textContent)), ["è"], "nur der Buchstabe, den man braucht");
  await page.click("#dr_tip"); await page.waitForSelector(".dr-hint"); assert.ok(!(await page.textContent(".dr-hint")).includes("achète"));
  await page.fill("#dr_in", "achete"); await page.click("#dr_check"); await page.waitForSelector(".les-foot.ok");
  assert.ok((await page.textContent(".les-foot")).includes("Akzent"), "Hinweis auf Akzent"); await shot(page, "dr-02b-akzent");
  await page.click("#dr_next");
  // gut gelernt → schweres Format, Akzent-Knopf
  await page.evaluate(() => { const all = Object.assign({}, setting("drill", {})); all.stiefel = {}; for (const it of DRILL.items("stiefel")) all.stiefel[it.key] = { b: it.key === "acheter:0" ? 3 : 5, r: 3, w: 0 }; STATE.settings.drill = all; DRL.done = true; route(); });
  await page.click("#dr_again"); await page.waitForSelector(".dr-q");
  typ = await page.evaluate(() => DRL.items.find(i => i.key === "acheter:0")); assert.ok(["satz", "um"].includes(typ.fmt), typ.fmt);
  while ((await page.evaluate(() => DRL.items[DRL.i].key)) !== "acheter:0") { await page.fill("#dr_in", await page.evaluate(() => DRL.items[DRL.i].answer)); await page.click("#dr_check"); await page.click("#dr_next"); }
  assert.equal(await page.$(".dr-spick"), null, "ab hier ohne Spickzettel");
  await page.fill("#dr_in", "ach"); await page.click('[data-dracc="è"]'); await page.type("#dr_in", "te");
  assert.equal(await page.inputValue("#dr_in"), "achète"); await page.click("#dr_check"); await page.waitForSelector(".les-foot.ok");
  await shot(page, "dr-03-schreiben");
  // Tabellen-Challenge
  await go(page, "#/drill/stiefel?challenge=préférer"); await page.waitForSelector("[data-drc]"); assert.ok(await noScroll(), "Challenge ohne Querscrollen");
  const forms = await page.evaluate(() => DRILL.VERBS["préférer"].forms);
  for (let p = 0; p < 6; p++) await page.fill(`[data-drc="${p}"]`, p === 3 ? "préfèrons" : forms[p]);
  await page.click("#drc_check"); await page.waitForSelector("input.bad"); assert.equal(await page.textContent("tr:nth-child(4) .dr-sol"), "préférons", "Fehler zeigt richtige Form");
  await page.fill('[data-drc="3"]', "préférons"); await page.click("#drc_check"); await page.waitForSelector(".fb.ok");
  assert.ok((await page.textContent(".fb.ok")).includes("Bestzeit"));
  await shot(page, "dr-04-challenge");
  await ctx.close();
});

await scenario("Probe-Arbeit: 20 Aufgaben ohne Hilfe, Zurück, Abgeben, Note und Korrektur, Ergebnis gespeichert", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b, { viewport: { width: 390, height: 844 } }); await login(page);
  const noScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  await go(page, "#/drill"); await page.waitForSelector(".dr-testc"); await page.click(".dr-testc");
  await page.waitForSelector("#drt_start"); await shot(page, "drt-01-start"); await page.click("#drt_start"); await page.waitForSelector("#drt_in");
  assert.equal(await page.$("#dr_tip"), null, "keine Tipps"); assert.ok(await noScroll());
  const n = await page.evaluate(() => DRT.items.length); assert.equal(n, 20);
  for (let i = 0; i < n; i++) {
    const a = await page.evaluate(() => DRT.items[DRT.i].answer);
    // 2 falsch, 1 nur Akzent falsch
    const val = i < 2 ? "xyz" : i === 2 ? a.normalize("NFD").replace(/[̀-ͯ]/g, "") : a;
    await page.fill("#drt_in", val);
    if (i === 3) { await page.click("#drt_back"); assert.equal(await page.inputValue("#drt_in"), await page.evaluate(() => DRT.given[2]), "Zurück behält Antwort"); await page.click("#drt_next"); }
    assert.equal(await page.$(".les-foot.ok, .les-foot.bad"), null, "keine Rückmeldung während der Arbeit");
    if (i === 5) await shot(page, "drt-02-aufgabe");
    await page.press("#drt_in", "Enter");
  }
  await page.waitForSelector(".dr-res");
  const R = await page.evaluate(() => DRT.result);
  const acc = await page.evaluate(() => DRT.items[2].answer !== DRT.items[2].answer.normalize("NFD").replace(/[̀-ͯ]/g, ""));
  assert.equal(R.pts, acc ? 17.5 : 18); assert.equal(R.note, 2);
  assert.equal(await page.textContent(".fx-title"), "Note 2");
  assert.equal(await page.$$eval(".dr-ri.wrong", x => x.length), 2); assert.ok(await noScroll());
  await shot(page, "drt-03-note");
  await page.evaluate(() => Api.idle()); await page.waitForTimeout(800); await page.evaluate(() => Api.idle());
  const h = b.db.einstellungen.find(x => x.key === "drill_tests"); assert.equal(h.value.length, 1); assert.equal(h.value[0].note, 2);
  await page.click('a[href="#/drill"]'); await page.waitForSelector(".dr-testc"); assert.ok((await page.textContent(".dr-testc")).includes("zuletzt Note 2"));
  await ctx.close();
});

await scenario("Mathe-Kurs: Kurs-Schritte, Merkzettel, Runde mit allen Antwortarten, Modi Leicht/Schwer, Probe-Klausur mit Note, Potenz-Blitz", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b, { viewport: { width: 390, height: 844 } }); await login(page);
  const noScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  // eine Aufgabe über die Oberfläche beantworten (richtig oder absichtlich falsch)
  const answer = async (it, right) => {
    if (it.kind === "chip" || it.kind === "graph") return page.click(`[data-mkc="${right ? it.answer : (it.answer + 1) % it.opts.length}"]`);
    const f = v => String(v).replace(".", ",");
    if (it.kind === "num") return page.fill('[data-mkin="0"]', right ? f(it.answer) : "12345");
    if (it.kind === "pair") { for (let k = 0; k < it.answer.length; k++) await page.fill(`[data-mkin="${k}"]`, !right && k === 0 ? "99" : f(it.answer[k])); return; }
    if (it.kind === "text") return page.fill('[data-mkin="0"]', right ? it.answer[0] : "x");
    if (it.kind === "nums") { if (right && !it.answer.length) return page.click("[data-mknone]"); const v = right ? it.answer : [777]; for (let k = 0; k < v.length; k++) await page.fill(`[data-mkin="${k}"]`, f(v[k])); }
  };
  const waitOk = async (sel) => { await page.waitForSelector(".les-foot.ok, .les-foot.bad"); if (await page.$(".les-foot.bad")) throw new Error("richtig gewertet als falsch: " + JSON.stringify(await page.evaluate(s => { const R = s === "R" ? MKR : null; const it = R.items[R.i]; return { key: it.key, kind: it.kind, prompt: it.prompt, ans: it.answer, given: R.ui.given }; }, "R"))); };
  const answerSel = async (it, right) => { await answer(it, right); };
  // Checkliste als Startseite
  await go(page, "#/mathe"); await page.waitForSelector(".ck-area");
  assert.equal(await page.$$eval(".ck-row", x => x.length), 15, "14 Punkte + Material"); assert.ok(await noScroll()); await shot(page, "ck-01-liste");
  await page.click('.ck-row[href="#/mathe/ck-8"]'); await page.waitForSelector(".ck-learn");
  assert.ok((await page.textContent(".ck-learn")).includes("p-q-Formel")); assert.ok((await page.textContent(".ck-paper")).includes("S. 14, Nr. 9"), "Buchaufgaben stehen da");
  assert.ok(await noScroll()); await shot(page, "ck-02-punkt8");
  await page.click('[data-ckst="8:mid"]'); await page.waitForSelector('[data-ckst="8:mid"].on');
  await page.click("[data-mkstart]"); await page.waitForSelector(".mk-q");
  for (let i = 0; i < 10; i++) { const it = await page.evaluate(() => MKR.done ? null : MKR.items[MKR.i]); if (!it) break; assert.equal(it.kind, "nums"); if (i === 0) assert.ok(await page.$(".mk-paper"), "Hinweis: auf Papier rechnen"); await answer(it, true); if (i === 0) await shot(page, "ck-03-nullstelle"); await page.click("#mk_check"); await waitOk(); await page.click("#mk_next"); }
  await page.waitForSelector(".les-done"); await page.click('.les-endbtn a'); await page.waitForSelector(".ck-learn");
  await page.click('[data-ckst="8:ok"]'); await page.waitForSelector('[data-ckst="8:ok"].on');
  await page.evaluate(() => Api.idle()); await page.waitForTimeout(800); await page.evaluate(() => Api.idle());
  assert.equal(b.db.einstellungen.find(x => x.key === "mathe_check").value["8"], "ok");
  // GeoGebra-Eingabe (Text), Graph-Aufgaben (Funktion oder nicht), Wertetabelle
  for (const nr of ["11", "2", "4", "9", "13"]) {
    await go(page, "#/mathe/ck-" + nr); await page.waitForSelector("[data-mkstart]"); await page.click("[data-mkstart]"); await page.waitForSelector(".mk-q");
    for (let i = 0; i < 3; i++) { const it = await page.evaluate(() => MKR.items[MKR.i]); if (it.kind === "text") await page.fill('[data-mkin="0"]', it.answer[0]); else await answer(it, true); if (i === 0) await shot(page, "ck-04-punkt" + nr); await page.click("#mk_check"); await waitOk(); await page.click("#mk_next"); }
  }
  await go(page, "#/mathe/ck-X"); await page.waitForSelector(".ck-pack"); await page.check('[data-ckpack="Geodreieck"]'); await page.waitForTimeout(300);
  assert.equal(await page.$("[data-mkstart]"), null, "Material: keine Übung");
  // Extra-Kurs Potenzfunktionen bleibt erreichbar
  await go(page, "#/mathe"); await page.waitForSelector(".ck-extra"); await page.click(".ck-extra summary"); await page.click('.ck-extra .mk-step[href="#/mathe/gesetze"]'); await page.waitForSelector(".mk-rules");
  assert.ok((await page.textContent(".mk-sheet")).includes("Exponenten addieren")); assert.ok(await page.$(".mk-steps li"), "Beispiel mit Lösungsweg"); await shot(page, "mk-02-thema");
  // Normal: Runde, erste falsch, Tipp vorhanden
  await page.click("[data-mkstart]"); await page.waitForSelector(".mk-q"); assert.ok(await page.$("#mk_tip")); assert.equal(await page.$(".mk-help"), null);
  let k = 0, guard = 0; const kinds = new Set();
  while (guard++ < 30) {
    const it = await page.evaluate(() => MKR.done ? null : MKR.items[MKR.i]); if (!it) break; kinds.add(it.kind);
    await answer(it, k > 0); if (k === 1) await shot(page, "mk-03-aufgabe");
    if (await page.$("#mk_check[disabled]")) throw new Error("Prüfen gesperrt: " + JSON.stringify(it) + " given=" + JSON.stringify(await page.evaluate(() => MKR.ui.given)));
    await page.click("#mk_check"); if (k === 0) await page.waitForSelector(".les-foot.bad"); else await waitOk();
    if (k === 0) { assert.ok(await page.$(".les-foot .mk-steps li"), "Lösungsweg nach Fehler"); await shot(page, "mk-04-fehler"); }
    k++; await page.click("#mk_next");
  }
  await page.waitForSelector(".les-done"); assert.ok(kinds.has("num") && kinds.has("pair"), [...kinds].join());
  const R = await page.evaluate(() => ({ right: MKR.right, total: MKR.total, n: MKR.items.length })); assert.equal(R.right, R.total - 1); assert.equal(R.n, R.total + 1, "Fehler kam nochmal");
  await page.evaluate(() => Api.idle()); await page.waitForTimeout(1500); await page.evaluate(() => Api.idle());
  assert.ok(b.db.einstellungen.find(x => x.key === "mathe_kurs"), "Lernstand gespeichert");
  // Lösungsmengen (nums) und Graph auch prüfen
  for (const topic of ["gleich", "graph", "trafo"]) {
    await go(page, "#/mathe/" + topic); await page.waitForSelector("[data-mkstart]"); await page.click("[data-mkstart]"); await page.waitForSelector(".mk-q");
    for (let i = 0; i < 3; i++) { const it = await page.evaluate(() => MKR.items[MKR.i]); await answer(it, true); await page.click("#mk_check"); await waitOk(); if (topic === "graph" && i === 0) await shot(page, "mk-05-graph"); if (topic === "gleich" && i === 0) await shot(page, "mk-05-gleichung"); await page.click("#mk_next"); }
  }
  // Leicht: Merkzettel + Lösungsweg; Schwer: keine Hilfen
  await go(page, "#/mathe/negativ"); await page.waitForSelector(".mode-card"); await page.click('[data-lmode="ma:leicht"]'); await page.waitForSelector('[data-lmode="ma:leicht"].on');
  await page.click("[data-mkstart]"); await page.waitForSelector(".mk-help[open]"); await page.click("#mk_steps"); await page.waitForSelector(".mk-steps.box"); await shot(page, "mk-06-leicht");
  let it = await page.evaluate(() => MKR.items[MKR.i]); await answer(it, true); await page.click("#mk_check"); await waitOk();
  assert.equal(await page.evaluate(() => MKR.right), 0, "mit Lösungsweg zählt nicht");
  await go(page, "#/mathe/negativ"); await page.waitForSelector(".mode-card"); await page.click('[data-lmode="ma:schwer"]'); await page.waitForSelector('[data-lmode="ma:schwer"].on');
  await page.click("[data-mkstart]"); await page.waitForSelector(".mk-q"); assert.equal(await page.$("#mk_tip"), null); assert.equal(await page.$(".mk-help"), null); assert.equal(await page.$("#mk_steps"), null);
  // Probe-Klausur: eine falsch
  await go(page, "#/mathe/test"); await page.waitForSelector("#mkt_start"); await page.click("#mkt_start"); await page.waitForSelector(".mk-q");
  const n = await page.evaluate(() => MKT.items.length);
  for (let i = 0; i < n; i++) { it = await page.evaluate(() => MKT.items[MKT.i]); await answer(it, i !== 0); assert.equal(await page.$(".les-foot.ok, .les-foot.bad"), null, "keine Rückmeldung"); await page.click("#mkt_next"); }
  await page.waitForSelector(".dr-res"); const ex = await page.evaluate(() => MKT.result);
  if (ex.pts !== n - 1) throw new Error("Probe-Klausur falsch gewertet: " + JSON.stringify(await page.evaluate(() => MKT.items.map((x, k) => ({ key: x.key, kind: x.kind, ans: x.answer, given: (MKT.ui[k] || {}).given, ok: MKT.result.res[k] })).filter((x, k) => k > 0 && !x.ok)))); assert.equal(ex.note, await page.evaluate(n => MK.grade(Math.round((n - 1) / n * 100)), n));
  assert.ok(await noScroll()); await shot(page, "mk-07-note");
  await page.evaluate(() => Api.idle()); await page.waitForTimeout(800); await page.evaluate(() => Api.idle());
  assert.equal(b.db.einstellungen.find(x => x.key === "mathe_tests").value.length, 1);
  // Potenz-Blitz
  await go(page, "#/mathe/blitz"); await page.waitForSelector("#mkb_start"); await page.click("#mkb_start"); await page.waitForSelector(".mk-q");
  for (let i = 0; i < 3; i++) { it = await page.evaluate(() => MKB.it); await answer(it, true); if (it.kind !== "chip") await page.click("#mkb_ok"); await page.waitForTimeout(80); }
  assert.equal(await page.evaluate(() => MKB.score), 3); await shot(page, "mk-08-blitz");
  await page.evaluate(() => { MKB.end = Date.now(); }); await page.waitForSelector(".mk-blres"); assert.equal((await page.textContent(".mk-big")).trim(), "3");
  await ctx.close();
});

await scenario("Französisch-Kurs: Modus Schwer – nur aus dem Kopf, keine Hilfen, Akzent zählt; Kurs-Schritte", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b, { viewport: { width: 390, height: 844 } }); await login(page);
  await go(page, "#/drill"); await page.waitForSelector(".mode-card"); assert.equal(await page.$$eval(".mk-step", x => x.length), 7, "6 Themen + Probe-Arbeit");
  await page.click('[data-lmode="fr:schwer"]'); await page.waitForSelector('[data-lmode="fr:schwer"].on'); await shot(page, "fr-01-kurs-schwer");
  await go(page, "#/drill/stiefel"); await page.evaluate(() => { STATE.settings.drill = { stiefel: { "acheter:0": { b: 0, r: 0, w: 0 } } }; route(); });
  await page.waitForSelector("[data-drstart]"); await page.click("[data-drstart]"); await page.waitForSelector(".dr-q");
  const it = await page.evaluate(() => DRL.items[0]); assert.ok(["satz", "um"].includes(it.fmt), it.fmt);
  assert.equal(await page.$(".dr-spick"), null); assert.equal(await page.$("#dr_tip"), null); assert.ok(await page.$(".mode-b"));
  const acc = await page.evaluate(() => DRL.items.find(i => /[éè]/.test(i.answer)));
  while ((await page.evaluate(() => DRL.items[DRL.i].key)) !== acc.key) { await page.fill("#dr_in", await page.evaluate(() => DRL.items[DRL.i].answer)); await page.click("#dr_check"); await page.click("#dr_next"); }
  await page.fill("#dr_in", acc.answer.normalize("NFD").replace(/[̀-ͯ]/g, "")); await page.click("#dr_check"); await page.waitForSelector(".les-foot.bad");
  assert.ok((await page.textContent(".les-foot")).includes("Akzent"), "Akzent zählt im Schweren Modus"); await shot(page, "fr-02-schwer");
  await ctx.close();
});

await scenario("Klausur geschrieben: Knopf im Klausur-Modus, Note eintragen, verschwindet aus Übersicht und Menü, Checkliste bleibt zum Wiederholen", async () => {
  const b = new MockBackend(); const day = n => iso(n);
  const MK1 = "11111111-aaaa-4aaa-8aaa-0000000000m9";
  b.db.klausuren.push({ id: MK1, fach: "Mathe", thema: "Funktionen", datum: day(0), themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: [], topics_migrated: true });
  const { ctx, page } = await open(b, { viewport: { width: 390, height: 844 } }); await login(page);
  await page.waitForSelector(`.dsh-ex[href="#/klausur/${MK1}"]`);
  assert.ok(await page.evaluate(() => upcomingKL().some(k => /Mathe/.test(k.fach))));
  await go(page, "#/klausur/" + MK1); await page.waitForSelector("#km_written"); await shot(page, "kg-01-knopf");
  await page.click("#km_written"); await page.waitForSelector("#rb_note");
  assert.ok((await page.textContent(".rb-note")).includes("Note noch offen"), "Rückblick mit offener Note"); await shot(page, "kg-02-geschrieben");
  await page.click("#rb_note"); await page.waitForSelector('.modal [data-pt="11"]'); await page.keyboard.press("Escape"); await page.waitForSelector(".modal", { state: "detached" });
  await page.evaluate(() => Api.idle()); await page.waitForTimeout(800); await page.evaluate(() => Api.idle());
  assert.ok(b.db.einstellungen.find(x => x.key === "kl_geschrieben").value[MK1], "gespeichert");
  assert.equal(b.db.klausuren.find(k => k.id === MK1).datum, day(0), "Datum unverändert, nichts gelöscht");
  await go(page, "#/dashboard"); await page.waitForSelector(".dsh"); assert.equal(await page.$(`.dsh-ex[href="#/klausur/${MK1}"]`), null, "nicht mehr in der Übersicht");
  await go(page, "#/mathe"); await page.waitForSelector(".ck-done"); assert.ok(await page.$(".ck-row"), "Checkliste bleibt"); await shot(page, "kg-03-checkliste");
  // Vertippt: Die Note lässt sich auf derselben Seite ändern, in der Klausur und in den Noten
  for (const p of [8, 9]) { await go(page, "#/klausur/" + MK1); await page.click("#rb_note"); await page.click(`.modal [data-pt="${p}"]`); await page.click("#pt_save"); await page.waitForFunction(p => klById("11111111-aaaa-4aaa-8aaa-0000000000m9").punkte === p && STATE.noten.some(n => n.punkte === p), p); }
  assert.deepEqual([b.db.klausuren.find(k => k.id === MK1).punkte, b.db.noten.filter(n => n.klausur_id === MK1).map(n => n.punkte)], [9, [9]], "eine Note, überall 9");
  await go(page, "#/klausur/" + MK1); await page.click('a[href="#/lernplan/' + MK1 + '"]'); await page.waitForSelector("#kd_result");
  await ctx.close();
});

await scenario("Inhalts-Paket „Mathe geschrieben“: heutige Mathe-Klausur wird markiert, spätere bleibt", async () => {
  const b = new MockBackend({ packs: true }); const day = n => iso(n);
  b.db.klausuren.push({ id: "11111111-aaaa-4aaa-8aaa-0000000000m7", fach: "Mathe", thema: "Funktionen", datum: day(0), themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: [], topics_migrated: true });
  b.db.klausuren.push({ id: "11111111-aaaa-4aaa-8aaa-0000000000m8", fach: "Mathe", thema: "2. Klausur", datum: day(30), themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: [], topics_migrated: true });
  const { ctx, page } = await open(b); await login(page);
  await page.waitForFunction(() => (setting("packs_done", {}) || {})["mathe-1-geschrieben"] && !PACKS_RUNNING, null, { timeout: 15000 });
  const r = await page.evaluate(() => ({ today: klDone("11111111-aaaa-4aaa-8aaa-0000000000m7"), later: klDone("11111111-aaaa-4aaa-8aaa-0000000000m8"), up: upcomingKL().map(k => k.id) }));
  assert.ok(r.today, "heutige markiert"); assert.ok(!r.later && r.up.includes("11111111-aaaa-4aaa-8aaa-0000000000m8"), "2. Klausur bleibt");
  await ctx.close();
});

await scenario("Handy: Fächer-Leiste, Fach-Seite, Fehlerheft aus Mathe und Drill – üben, bis die Fehler weg sind", async () => {
  const b = new MockBackend(); const day = n => iso(n);
  b.db.klausuren.push({ id: "11111111-aaaa-4aaa-8aaa-0000000000f3", fach: "Französisch", thema: "Klausur Nr. 1", datum: day(5), themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: [], topics_migrated: true });
  const { ctx, page } = await open(b, { viewport: { width: 390, height: 844 } }); await login(page);
  const noScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  assert.deepEqual(await page.$$eval("#mnav a", a => a.map(x => { const c = x.cloneNode(true); c.querySelectorAll(".nbadge").forEach(n => n.remove()); return c.textContent.trim(); })), ["Start", "Fächer", "Vokabeln", "Noten"]);
  await page.click('#mnav a[href="#/faecher"]'); await page.waitForSelector(".fa-list");
  assert.equal(await page.$eval(".fa-row b", e => e.textContent), "Französisch", "Fach mit nächster Klausur zuerst (in 5 Tagen)");
  assert.ok(await noScroll()); await shot(page, "fa-01-faecher");
  await page.click('.fa-row:has-text("Französisch")'); await page.waitForSelector(".km-hero");
  assert.equal(await page.textContent(".km-hero h1"), "Französisch");
  assert.equal(await page.getAttribute(".fl-list > :first-child", "href"), "#/klausur/11111111-aaaa-4aaa-8aaa-0000000000f3", "die nächste Klausur steht oben in der Fach-Liste");
  assert.ok(await page.$('.fl-list a[href="#/drill"]'), "Grammatik-Drill in der Fach-Liste"); assert.ok(await noScroll()); await shot(page, "fa-02-fach");
  await page.click('.fl-list a[href^="#/klausur/"]'); await page.waitForSelector('.km-tile[data-kmgo="drill"]'); assert.ok(await noScroll(), "Klausur-Seite ohne Querscrollen");
  // Mathe: eine Aufgabe falsch → Fehlerheft
  await go(page, "#/mathe/ck-8"); await page.waitForSelector("[data-mkstart]"); await page.click("[data-mkstart]"); await page.waitForSelector(".mk-q");
  const it = await page.evaluate(() => MKR.items[MKR.i]); await page.fill('[data-mkin="0"]', "777"); await page.click("#mk_check"); await page.waitForSelector(".les-foot.bad");
  // Drill: eine Aufgabe falsch
  await go(page, "#/drill/ce"); await page.evaluate(() => { STATE.settings.drill = { ce: { "ce:CD": { b: 0, r: 1, w: 0 } } }; route(); });
  await page.waitForSelector("[data-drstart]"); await page.click("[data-drstart]"); await page.waitForSelector("#dr_in");
  const dk = await page.evaluate(() => DRL.items[0].key); await page.fill("#dr_in", "falsch"); await page.click("#dr_check"); await page.waitForSelector(".les-foot.bad");
  await page.evaluate(() => fehlerFlush()); await page.evaluate(() => Api.idle());
  const fh = b.db.einstellungen.find(x => x.key === "fehlerheft").value; assert.deepEqual(fh.map(e => e.id).sort(), ["drill:" + dk, "mathe:" + it.key].sort());
  // Fehlerheft ansehen und Mathe-Fehler üben
  await go(page, "#/fehler"); await page.waitForSelector(".fe-group"); assert.equal(await page.$$eval(".fe-row", x => x.length), 2); assert.ok(await noScroll()); await shot(page, "fa-03-fehlerheft");
  await page.click('[data-fepractice="mathe"]'); await page.waitForSelector(".mk-q");
  const n = await page.evaluate(() => MKR.items.length); assert.ok(n >= 5);
  for (let i = 0; i < n; i++) { const x = await page.evaluate(() => MKR.done ? null : MKR.items[MKR.i]); if (!x) break; const f = v => String(v).replace(".", ","); if (x.kind === "nums") { if (!x.answer.length) await page.click("[data-mknone]"); else for (let k = 0; k < x.answer.length; k++) await page.fill(`[data-mkin="${k}"]`, f(x.answer[k])); } await page.click("#mk_check"); await page.waitForSelector(".les-foot.ok"); await page.click("#mk_next"); }
  assert.ok(!(await page.evaluate(() => fehlerAll().some(e => e.src === "mathe"))), "Mathe-Fehler nach richtigem Lösen weg");
  // Drill-Fehler über ✓ „Kann ich jetzt“ erledigen
  await go(page, "#/fehler"); await page.waitForSelector(".fe-ok"); await page.click(".fe-ok"); await page.waitForSelector("text=Keine offenen Fehler");
  await ctx.close();
});

await scenario("Eigene Checkliste: Foto vom Themenzettel → KI-Checkliste, selbst eintippen, Kann-ich; Rechenweg per Foto prüfen", async () => {
  const b = new MockBackend(); const day = n => iso(n);
  const FK = "11111111-aaaa-4aaa-8aaa-0000000000f4", DK = "11111111-aaaa-4aaa-8aaa-0000000000d4";
  b.db.klausuren.push({ id: FK, fach: "Französisch", thema: "Klausur Nr. 2", datum: day(12), themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: [], topics_migrated: true });
  b.db.klausuren.push({ id: DK, fach: "Deutsch", thema: "Lyrik", datum: day(20), themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: [], topics_migrated: true });
  const { ctx, page } = await open(b, { viewport: { width: 390, height: 844 } }); await login(page);
  const noScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==", "base64");
  // Start-Schritt „Checkliste anlegen“
  await go(page, "#/klausur/" + FK); await page.waitForSelector(".km-ask"); assert.ok(await page.$(".km-ask .kc-file"), "Checkliste-Aufforderung oben");
  await go(page, "#/klausur/" + FK + "?tab=checkliste"); await page.waitForSelector(".kc-file"); assert.ok(await noScroll()); await shot(page, "kc-01-anlegen");
  await page.setInputFiles("#kc_files", { name: "zettel.png", mimeType: "image/png", buffer: png });
  await page.click("#kc_ai"); await page.waitForSelector(".ck-row");
  assert.equal(b.lastAi.mode, "checklist"); assert.equal(b.lastAi.files[0].media_type, "image/jpeg", "Foto verkleinert als JPEG"); assert.equal(b.lastAi.fach, "Französisch");
  assert.equal(await page.$$eval(".ck-row", x => x.length), 3); assert.ok(await noScroll()); await shot(page, "kc-02-liste");
  await page.click(".ck-row"); await page.waitForSelector(".ck-learn"); assert.ok((await page.textContent(".ck-learn")).includes("je suis allé(e)"));
  assert.ok((await page.textContent(".ck-paper")).includes("S. 40, Nr. 2")); await shot(page, "kc-03-punkt");
  await page.click('[data-kcst="1:ok"]'); await page.waitForSelector('[data-kcst="1:ok"].on');
  // Punkt ohne Erklärung → KI erklärt
  await go(page, "#/klausur/" + FK + "?tab=checkliste&p=3"); await page.waitForSelector("#kc_explain"); await page.click("#kc_explain"); await page.waitForSelector(".ck-b h3");
  await page.evaluate(() => Api.idle()); await page.waitForTimeout(400); await page.evaluate(() => Api.idle());
  const c = b.db.einstellungen.find(x => x.key === "checklisten").value[FK]; assert.equal(c.st["1"], "ok"); assert.ok(c.items[2].learn.length >= 1);
  // Fach-Seite zeigt die Checkliste
  await go(page, "#/klausur/" + FK); await page.waitForSelector(".km-tile"); assert.ok((await page.textContent('.km-tile[data-kmgo="tab:checkliste"]')).includes("1 von 3"), "Stand der Checkliste auf der Klausur-Seite");
  // Deutsch: selbst eintippen (ohne KI)
  await go(page, "#/klausur/" + DK + "?tab=checkliste"); await page.waitForSelector("#kc_text");
  await page.fill("#kc_text", "Analyse:\n1. Metrum bestimmen\n2. Stilmittel erkennen\nSchreiben:\n3. Gedichtvergleich"); await page.click("#kc_textgo"); await page.waitForSelector(".ck-row");
  assert.deepEqual(await page.$$eval(".ck-area h2", x => x.map(e => e.textContent)), ["Analyse", "Schreiben"]);
  // Rechenweg-Check in einer Mathe-Runde
  await go(page, "#/mathe/ck-8"); await page.waitForSelector("[data-mkstart]"); await page.click("[data-mkstart]"); await page.waitForSelector(".mk-q");
  await page.fill('[data-mkin="0"]', "777"); await page.click("#mk_check"); await page.waitForSelector(".les-foot.bad");
  await page.click("[data-rw]"); await page.waitForSelector(".rw-pick"); await page.setInputFiles("#rw_file", { name: "heft.png", mimeType: "image/png", buffer: png });
  await page.waitForSelector(".rw-steps"); assert.equal(b.lastAi.mode, "workcheck"); assert.ok(/Nullstelle/.test(b.lastAi.exercise.question), b.lastAi.exercise.question);
  assert.equal(await page.$$eval(".rw-steps li.bad", x => x.length), 1); assert.ok(await noScroll()); await shot(page, "kc-04-rechenweg");
  await ctx.close();
});

await scenario("Klausurplan Nr. 2: 7 schriftliche Klausuren eingetragen, vorab angelegte Nr. 2 verschoben, nichts doppelt", async () => {
  const b = new MockBackend({ packs: true });
  b.db.klausuren.push({ id: "11111111-aaaa-4aaa-8aaa-0000000000e2", fach: "Englisch", thema: "Klausur Nr. 2 (E5-GK4, Sopko)", nr: 2, datum: "2026-12-03", themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: [], topics_migrated: true });
  b.db.klausuren.push({ id: "11111111-aaaa-4aaa-8aaa-0000000000d2", fach: "Deutsch", thema: "Lyrik", datum: "2026-12-17", themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: [], topics_migrated: true });
  const { ctx, page } = await open(b, { now: "2026-11-19T08:00:00" }); await login(page);
  await page.waitForFunction(() => (setting("packs_done", {}) || {})["klausurplan-2-ef"] && !PACKS_RUNNING, null, { timeout: 15000 });
  await page.evaluate(() => Api.idle());
  const kl = b.db.klausuren;
  const of = (f, d) => kl.filter(k => k.fach === f && k.datum === d);
  assert.equal(of("Physik", "2026-11-23").length, 1); assert.equal(of("Sport", "2026-12-08").length, 1); assert.equal(of("Erdkunde", "2026-12-16").length, 1);
  assert.equal(of("Mathe", "2026-12-22").length, 1); assert.equal(of("Französisch", "2027-01-08").length, 1);
  assert.ok(of("Mathe", "2026-12-22")[0].description.includes("5.–6. Stunde"));
  const en = kl.filter(k => k.fach === "Englisch" && k.nr === 2); assert.equal(en.length, 1, "Englisch Nr. 2 nicht doppelt"); assert.equal(en[0].datum, "2026-12-10", "Datum korrigiert");
  assert.equal(kl.filter(k => k.fach === "Deutsch" && k.datum === "2026-12-17").length, 1, "Deutsch am selben Tag schon da → nichts doppelt");
  assert.equal(kl.filter(k => ["Chemie", "SoWi", "Philosophie"].includes(k.fach) && k.nr === 2).length, 0, "mündliche Fächer ohne Klausur");
  assert.equal(b.db.neuigkeiten.length, 1);
  await ctx.close();
});

await scenario("Klausuren in mündlichen Fächern (Chemie, SoWi) werden ausgeblendet, nicht gelöscht", async () => {
  const b = new MockBackend();
  b.db.klausuren.push({ id: "11111111-aaaa-4aaa-8aaa-0000000000c2", fach: "Chemie", thema: "Klausur Nr. 2 (CH-GK2)", datum: "2027-11-20", themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: [], topics_migrated: true });
  b.db.klausuren.push({ id: "11111111-aaaa-4aaa-8aaa-0000000000s2", fach: "SoWi", thema: "Klausur Nr. 2 (SW-GK1)", datum: "2027-12-02", themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: [], topics_migrated: true });
  b.db.klausuren.push({ id: "11111111-aaaa-4aaa-8aaa-0000000000p2", fach: "Physik", thema: "Klausur Nr. 2 (PH-GK2)", datum: "2026-11-23", themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: [], topics_migrated: true });
  const { ctx, page } = await open(b, { viewport: { width: 390, height: 844 }, now: "2026-11-19T08:00:00" }); await login(page);
  const up = await page.evaluate(() => upcomingKL().map(k => k.fach));
  assert.ok(up.includes("Physik"), "Physik (schriftlich) bleibt"); assert.ok(!up.includes("Chemie") && !up.includes("SoWi"), "Chemie/SoWi weg: " + up);
  assert.equal(await page.$('.dsh-ex[href="#/klausur/11111111-aaaa-4aaa-8aaa-0000000000c2"]'), null);
  await go(page, "#/lernplan"); await page.waitForSelector(".lp-hidden"); assert.ok((await page.textContent(".lp-hidden")).includes("Chemie, SoWi"));
  await go(page, "#/faecher"); await page.waitForSelector(".fa-list"); assert.ok(!(await page.textContent(".fa-row:has-text('Chemie')")).includes("Klausur"), "Chemie ohne Klausur-Hinweis");
  assert.equal(b.db.klausuren.filter(k => ["Chemie", "SoWi"].includes(k.fach)).length, 2, "nichts gelöscht");
  await ctx.close();
});

await scenario("Immer Klausur-Seite statt Klausur-Modus, Checkliste-Aufforderung, Bearbeiten, Abhaken → Note eintragen, Auto-Weiter, Einstellungen", async () => {
  const b = new MockBackend({ autoWeiter: true }); const day = n => iso(n);
  const PK = "11111111-aaaa-4aaa-8aaa-0000000000p3";
  b.db.klausuren.push({ id: PK, fach: "Physik", thema: "Klausur Nr. 2 (PH-GK2)", nr: 2, datum: day(10), description: "Klausur Nr. 2 · 3.–4. Stunde · Raum folgt", themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: [], topics_migrated: true });
  const { ctx, page } = await open(b, { viewport: { width: 390, height: 844 } }); await login(page);
  const noScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  assert.ok(await page.evaluate(() => getComputedStyle(document.querySelector("button")).touchAction === "manipulation"), "kein Doppeltipp-Zoom");
  // Startseite: Checkliste fehlt
  await page.waitForSelector(".dsh-checks"); assert.ok((await page.textContent(".dsh-checks")).includes("Physik"));
  // Fach → Klausur oben in der Liste → Klausur-Seite (kein eigener Klausur-Modus mehr)
  await go(page, "#/fach/Physik"); await page.click('.fl-list a[href="#/klausur/' + PK + '"]'); await page.waitForSelector("#km_edit");
  assert.ok(page.url().includes("#/klausur/" + PK)); assert.equal(await page.textContent(".km-hero h1"), "Physik"); assert.ok((await page.textContent(".km-hero .eyebrow")).includes("09:50 Uhr"), "„3.–4. Stunde“ wird zur Uhrzeit");
  assert.equal(await page.$("text=Klausur-Modus"), null, "das Wort Klausur-Modus taucht nicht mehr auf");
  assert.ok(await page.$(".km-ask .kc-file"), "Aufforderung: Checkliste eintippen oder Foto"); assert.ok(await page.$(".fa-extras"), "Hausaufgaben und Noten auf derselben Seite");
  assert.ok(await noScroll()); await shot(page, "st-01-klausurseite");
  // Checkliste direkt auf der Startseite der Klausur eintippen
  await page.click(".km-ask summary"); await page.fill(".km-ask #kc_text", "Mechanik:\n1. Gleichförmige Bewegung\n2. Beschleunigung"); await page.click(".km-ask #kc_textgo"); await page.waitForSelector(".ck-row");
  // Punkt bearbeiten, hinzufügen, Übungsfragen, löschen
  await page.click(".ck-row"); await page.waitForSelector("#kc_edit"); await page.click("#kc_edit"); await page.waitForSelector("#ke_learn");
  await page.fill("#ke_learn", "# Formel\nStrecke durch Zeit\n= v = s / t\n- s = 100 m, t = 20 s\n- v = 5 m/s"); await page.fill("#ke_paper", "Formel auf den Merkzettel"); await page.click("#ke_save");
  await page.waitForSelector(".ck-f"); assert.equal(await page.textContent(".ck-f"), "v = s / t"); assert.equal(await page.$$eval(".ck-ex li", x => x.length), 2);
  await page.click("#kc_quiz"); await page.waitForSelector(".kc-q"); assert.equal(await page.$$eval(".kc-q", x => x.length), 3, "3 Übungsfragen von Claude");
  await page.click('.kc-q [data-kcq$=":0"]'); await page.waitForSelector(".kc-q .les-opt.right");
  await shot(page, "st-02-punkt");
  await go(page, "#/klausur/" + PK + "?tab=checkliste"); await page.waitForSelector("#kc_add"); await page.click("#kc_add"); await page.waitForSelector("#ke_short");
  await page.fill("#ke_short", "Kräfte"); await page.click("#ke_save"); await page.waitForSelector("#kc_del");
  await page.click("#kc_del"); await page.waitForSelector("#kc_add"); assert.equal(await page.$$eval(".ck-row", x => x.length), 2);
  // Bearbeiten: Raum nachtragen (Knopf oben auf der Fach-/Klausur-Seite)
  await go(page, "#/klausur/" + PK); await page.waitForSelector("#km_edit"); await page.click("#km_edit"); await page.waitForSelector("#ek_raum"); await page.fill("#ek_raum", "B12"); await page.click("#ek_save"); await page.waitForSelector(".km-hero"); await page.waitForTimeout(300);
  assert.ok((await page.textContent(".km-hero .eyebrow")).includes("B12"));
  // Abhaken → weg → Startseite: Note eintragen
  await page.click("#km_written"); await page.waitForSelector("#rb_note");
  await go(page, "#/dashboard"); await page.waitForSelector(".dsh-grades"); assert.equal(await page.$('.dsh-ex[href="#/klausur/' + PK + '"]'), null);
  await page.click('[data-klres="' + PK + '"]'); await page.waitForSelector(".modal"); await shot(page, "st-03-note");
  await page.click('.modal [data-pt="11"]'); await page.click('.modal .mf .btn.primary'); await page.waitForTimeout(500);
  await page.evaluate(() => Api.idle()); assert.equal(b.db.klausuren.find(k => k.id === PK).punkte, 11, "Note gespeichert");
  await go(page, "#/dashboard"); await page.waitForSelector(".dsh"); assert.equal(await page.$(".dsh-grades"), null, "Erinnerung weg, sobald die Note da ist");
  // Auto-Weiter im Grammatik-Drill
  await go(page, "#/drill/ce"); await page.evaluate(() => { STATE.settings.drill = { ce: { "ce:CD": { b: 2, r: 2, w: 0 } } }; route(); }); await page.waitForSelector("[data-drstart]"); await page.click("[data-drstart]"); await page.waitForSelector("#dr_in");
  const i0 = await page.evaluate(() => DRL.i); const ans = await page.evaluate(() => DRL.items[DRL.i].answer);
  await page.type("#dr_in", ans); await page.waitForFunction(i => DRL.i === i + 1, i0, { timeout: 4000 }); assert.equal(await page.evaluate(() => DRL.right), 1, "ohne Prüfen-Knopf weiter");
  // Auto-Weiter im Vokabeltrainer: richtig getippt → weiter ohne Prüfen
  await page.evaluate(() => startTraining({ mode: "vocab" })); await page.waitForFunction(() => TS && TS.status === "active");
  for (let g = 0; g < 20; g++) { const k = await page.evaluate(() => Engine.current(TS).kind); if (k === "vocab") break; const a = await page.evaluate(() => { const it = Engine.current(TS); const c = cardById(it.vocab_id); return Engine.vocabSides(c, it.direction).answers[0]; }); await page.fill("#vc", a); await page.click("#st_next"); }
  const v0 = await page.evaluate(() => TS.index); const va = await page.evaluate(() => { const it = Engine.current(TS); return Engine.vocabSides(cardById(it.vocab_id), it.direction).answers[0]; });
  await page.type("#va", va); await page.waitForFunction(i => TS.index > i, v0, { timeout: 4000 });
  await page.evaluate(async () => { await tsFinish("abandoned", true); TS = null; tsSave(); });
  // Einstellungen: Schalter
  await go(page, "#/einstellungen"); await page.waitForSelector('[data-settog="auto_weiter"]'); await page.click('[data-settog="auto_weiter"]'); await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => setting("auto_weiter", true)), false);
  await ctx.close();
});

await scenario("Physik-Lernplan: Checkliste Kinematik + Plan bis zur Klausur, Üben je Punkt, Fehler ins Fehlerheft, Probeklausur-Lösungen", async () => {
  const b = new MockBackend({ packs: true }); const day = n => iso(n);
  const PK = "11111111-aaaa-4aaa-8aaa-0000000000p9";
  b.db.klausuren.push({ id: PK, fach: "Physik", thema: "Klausur (PH-GK2, Huba)", nr: 2, datum: day(5), themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: [], topics_migrated: true });
  const { ctx, page } = await open(b, { viewport: { width: 390, height: 844 }, now: "2026-11-19T08:00:00" }); await login(page);
  await page.waitForFunction(() => (setting("packs_done", {}) || {})["physik-kinematik-1"] && !PACKS_RUNNING, null, { timeout: 15000 });
  await page.evaluate(() => Api.idle());
  const c = b.db.einstellungen.find(x => x.key === "checklisten").value[PK]; assert.equal(c.items.length, 19); assert.equal(c.plan.length, 6);
  await go(page, "#/klausur/" + PK); await page.waitForSelector(".kc-plan"); const noScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  assert.ok(/Lernplan|Crashkurs/.test(await page.textContent(".km-now")), "Empfehlung: Lernplan bzw. am Vorabend Crashkurs"); assert.equal(await page.$(".km-ask"), null, "Checkliste ist schon da");
  assert.ok(await noScroll()); await shot(page, "ph-01-seite");
  // Aufgabe im Plan abhaken
  await page.click(".kc-day[open] [data-kcplan]"); await page.waitForSelector(".kc-task.done");
  // Punkt 11 (Anhalteweg): Erklärung + Üben
  await go(page, "#/klausur/" + PK + "?tab=checkliste&p=11"); await page.waitForSelector(".ck-learn"); assert.ok((await page.textContent(".ck-learn")).includes("s_B = v² : (2a)"));
  await shot(page, "ph-02-punkt"); await page.click('[data-mkstart="kc:' + PK + ':11"]'); await page.waitForSelector(".mk-q");
  const it = await page.evaluate(() => MKR.items[MKR.i]); assert.ok(it.key.startsWith("ph:"), it.key); assert.ok(await page.$(".mk-paper"), "auf Papier rechnen");
  await page.fill('[data-mkin="0"]', "9999"); await page.click("#mk_check"); await page.waitForSelector(".les-foot.bad"); await shot(page, "ph-03-aufgabe");
  await page.evaluate(() => fehlerFlush()); await page.evaluate(() => Api.idle());
  assert.equal(b.db.einstellungen.find(x => x.key === "fehlerheft").value[0].fach, "Physik");
  await go(page, "#/fehler?fach=Physik"); await page.waitForSelector(".fe-group"); assert.ok((await page.textContent(".fe-sub")).includes("Kinematik"));
  await page.click('[data-fepractice="mathe:Physik"]'); await page.waitForSelector(".mk-q"); assert.ok(await page.evaluate(() => MKR.items.every(x => x.key.startsWith("ph:"))));
  // Physik-Training wie der Mathe-Kurs: Kachel → Bereiche → gemischt üben, Probe-Klausur mit Note, Blitz
  await go(page, "#/klausur/" + PK); await page.waitForSelector('.km-tile[data-kmgo="kurs:physik"]'); assert.ok(/10 Aufgaben|8 Aufgaben/.test(await page.textContent(".km-now")), "Empfehlung startet Übungen");
  await page.click('.km-tile[data-kmgo="kurs:physik"]'); await page.waitForSelector('[data-mkstart="ph-all"]'); assert.equal(await page.$$eval(".ku-ch", x => x.length), 7, "7 Kapitel"); assert.ok(await noScroll()); await shot(page, "ph-04-kurs");
  // Kapitel: Erklärung mit Diagrammen, Beispiel Schritt für Schritt, Labor, Videos, gelesen abhaken
  await go(page, "#/kurs/physik?k=diag"); await page.waitForSelector(".ku-sec"); assert.ok(await page.$$eval(".ku-sec svg.phf", x => x.length) >= 5, "Diagramme"); assert.ok(await page.$(".ku-matrix"), "Übersicht s-t/v-t/a-t");
  const ex0 = await page.$(".ku-ex"); assert.equal(await ex0.$$eval(".ku-steps li:not([hidden])", x => x.length), 0); await (await ex0.$("[data-kustep]")).click(); assert.equal(await ex0.$$eval(".ku-steps li:not([hidden])", x => x.length), 1, "ein Schritt aufgedeckt");
  const before = await page.textContent(".ku-lab-v"); await page.$eval('[data-labk="a"]', x => { x.value = "-2"; x.dispatchEvent(new Event("input")); }); assert.notEqual(await page.textContent(".ku-lab-v"), before, "Labor rechnet live"); assert.ok((await page.textContent(".ku-lab-v")).includes("verzögert"));
  assert.ok(await page.$$eval(".ku-side .ku-vid", x => x.length) >= 2, "Videos zum Kapitel"); assert.ok(await noScroll()); await shot(page, "ph-05-kapitel");
  await page.check("#ku_read"); await page.evaluate(() => Api.idle()); assert.ok(b.db.einstellungen.find(x => x.key === "kurs_gelesen").value["physik:diag"]);
  await go(page, "#/kurs/physik?k=merkblatt"); await page.waitForSelector(".ku-sheet"); assert.ok((await page.textContent(".ku-sheet")).includes("v² : (2a)")); await shot(page, "ph-06-merkblatt");
  await go(page, "#/kurs/physik?k=videos"); await page.waitForSelector(".vid-set"); assert.equal(await page.$$eval(".vid-set", x => x.length), 7);
  // Üben aus dem Kapitel: Aufgaben mit echtem Diagramm, zurück ins Kapitel
  await go(page, "#/kurs/physik?k=diag"); await page.waitForSelector(".ku-side [data-mkstart]"); await page.click('.ku-side [data-mkstart="ph-diag"]'); await page.waitForSelector(".mk-q");
  assert.ok(await page.evaluate(() => MKR.items.some(x => x.fig)), "Diagramm-Aufgaben"); assert.equal(await page.evaluate(() => mkUnit("ph-diag").back), "#/kurs/physik?k=diag");
  // Crashkurs: Input-Karten → Merke → 8 Aufgaben, Ergebnis gespeichert, weiter zum nächsten Block
  await go(page, "#/kurs/physik?k=crash"); await page.waitForSelector("#cr_go"); await page.click("#cr_go"); await page.waitForSelector(".ku-crash");
  assert.ok(await page.evaluate(() => document.body.classList.contains("focus")), "Fokus-Modus"); await shot(page, "ph-07-crash-karte");
  while (await page.$("#cr_next")) { await page.click("#cr_next"); await page.waitForTimeout(150); }
  assert.ok(await page.$(".ku-merke"), "Merke-Karte"); await page.click("#cr_quiz"); await page.waitForSelector(".mk-q");
  assert.equal(await page.evaluate(() => MKR.items.length), 8); assert.equal(await page.evaluate(() => mkUnit("crash:grund").back), "#/kurs/physik?k=crash");
  await page.evaluate(() => { MKR.right = 7; MKR.xp = 0; MKR.done = true; route(); }); await page.waitForSelector("#cr_cont"); await page.evaluate(() => Api.idle());
  assert.equal(b.db.einstellungen.find(x => x.key === "kurs_crash").value.physik.grund.r, 7); assert.ok((await page.getAttribute("#cr_cont", "href")).includes("s=gleich"), "weiter mit Block 2");
  await go(page, "#/mathe/physik"); await page.waitForFunction(() => location.hash === "#/kurs/physik");
  await go(page, "#/kurs/physik"); await page.waitForSelector('[data-mkstart="ph-all"]');
  await page.click('[data-mkstart="ph-all"]'); await page.waitForSelector(".mk-q"); assert.equal(await page.evaluate(() => MKR.items.length), 10);
  await go(page, "#/mathe/test?f=ph"); await page.waitForSelector("#mkt_start"); assert.ok((await page.textContent("h1")).includes("Physik")); await page.click("#mkt_start"); await page.waitForSelector(".mk-q");
  assert.ok(await page.evaluate(() => MKT.items.every(x => x.key.startsWith("ph:")) && MKT.items.length >= 10));
  await go(page, "#/mathe/blitz?f=ph"); await page.waitForSelector("#mkb_start"); await page.click("#mkb_start"); await page.waitForSelector(".mk-q"); assert.ok(await page.evaluate(() => MKB.it.key.startsWith("ph:")));
  await page.evaluate(() => { clearInterval(MKB.timer); MKB = null; });
  // Probeklausur: Lösungen eingeklappt
  await go(page, "#/klausur/" + PK + "?tab=checkliste&p=P"); await page.waitForSelector(".kc-spoil"); assert.ok(!(await page.$eval(".kc-spoil", d => d.open)), "Lösungen erst nach dem Schreiben");
  await ctx.close();
});

await scenario("Erdkunde + Englisch: Lernkurse passend zum Unterricht, Fachbegriffe/Vokabeln eintippen, Probe-Klausur", async () => {
  const b = new MockBackend({ packs: true });
  const { ctx, page } = await open(b, { viewport: { width: 1280, height: 860 }, now: "2026-12-03T15:00:00" }); await login(page);
  await page.waitForFunction(() => typeof upcomingKL === "function" && upcomingKL().some(k => k.fach === "Erdkunde"), null, { timeout: 15000 });
  const ek = await page.evaluate(() => upcomingKL().find(k => k.fach === "Erdkunde").id);
  await go(page, "#/klausur/" + ek); await page.waitForSelector('.km-tile[data-kmgo="kurs:erdkunde"]');
  assert.ok(await page.$('.km-tile[data-kmgo="kurs-terms:erdkunde"]'), "Kachel Fachbegriffe"); assert.ok(/Lernplan/.test(await page.textContent(".km-now")), "Empfehlung aus dem Lernplan");
  await page.click('.km-tile[data-kmgo="kurs:erdkunde"]'); await page.waitForSelector(".ku-path"); assert.equal(await page.$$eval(".ku-ch", x => x.length), 7);
  assert.ok((await page.textContent(".ku-path")).includes("Himalaya") && !(await page.textContent(".ku-path")).includes("Vulkanismus"), "Endogene Kräfte statt Naturrisiken");
  assert.ok(await page.$(".ku-today .ku-tgo"), "Lernplan mit Sprung-Knöpfen");
  await go(page, "#/kurs/erdkunde?k=himalaya"); await page.waitForSelector(".ku-terms"); assert.ok(await page.$$eval("svg.eks", x => x.length) >= 2, "Skizze + Fließdiagramm"); assert.ok((await page.textContent(".ku-terms")).includes("Krustenverdickung"));
  // Fachbegriffe eintippen
  await go(page, "#/kurs/erdkunde?k=begriffe"); await page.waitForSelector('[data-mkstart="ku:erdkunde:begriffe"]'); await page.click('[data-mkstart="ku:erdkunde:begriffe"]'); await page.waitForSelector(".mk-word");
  const it = await page.evaluate(() => MKR.items[MKR.i]); assert.equal(it.kind, "word");
  await page.fill(".mk-word", it.answer[0].toLowerCase()); await page.click("#mk_check"); await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => MKR.right), 1, "klein geschrieben zählt");
  await page.evaluate(() => { MKR = null; });
  assert.equal(await page.evaluate(() => mkUnit("crash:erdkunde:himalaya").back), "#/kurs/erdkunde?k=crash");
  await go(page, "#/mathe/test?f=ek"); await page.waitForSelector("#mkt_start"); assert.ok((await page.textContent("h1")).includes("Erdkunde")); await page.click("#mkt_start"); await page.waitForSelector(".mk-q");
  assert.ok(await page.evaluate(() => MKT.items.length >= 12 && MKT.items.every(x => x.key.startsWith("ek:"))));
  await page.evaluate(() => { MKT = null; });
  await go(page, "#/kurs/erdkunde?k=merkblatt"); await page.waitForSelector(".ku-az"); assert.ok(await page.$$eval(".ku-az div", x => x.length) >= 45, "Fachbegriffe A–Z");
  await shot(page, "ek-01-merkblatt");
  // Englisch: Kurs zur Textanalyse
  await go(page, "#/kurs/englisch"); await page.waitForSelector(".ku-path"); assert.equal(await page.$$eval(".ku-ch", x => x.length), 5);
  assert.ok((await page.textContent(".ku-tools")).includes("Vokabeln"), "Englisch: Vokabeln statt Fachbegriffe");
  await go(page, "#/kurs/englisch?k=ana"); await page.waitForSelector(".ku-sec"); assert.ok((await page.textContent(".ku-main")).includes("foul-smelling smoke"), "Beispiele aus dem Text");
  await page.click('.ku-side [data-mkstart="ku:englisch:ana"]'); await page.waitForSelector(".mk-q"); assert.ok(await page.evaluate(() => MKR.items.every(x => x.key.startsWith("en:"))));
  await page.evaluate(() => { MKR = null; });
  await go(page, "#/mathe/test?f=en"); await page.waitForSelector("#mkt_start"); assert.ok((await page.textContent("h1")).includes("Englisch"));
  await ctx.close();
});

/* ---------- Klausurtraining, Klausurtag, Speichern ohne Netz (ausgedachter Beispielkurs) ---------- */
const TK = "11111111-aaaa-4aaa-8aaa-0000000000b1";
function mitTraining(b, datum, aendern) {
  const raw = JSON.parse(readFileSync(new URL("./kurs-beispiel.json", import.meta.url), "utf8"));
  const a = (id, titel, min, punkte) => ({ id, titel, quelle: "Testblatt", min, punkte, teile: [{ n: "a", q: "Bestimmen Sie x mit x + 1 = 3.", felder: [{ typ: "zahl", l: "x", a: 2, fehler: [[4, "Du hast addiert statt abgezogen."]] }], hilfe: ["Zieh auf beiden Seiten 1 ab."], weg: [["x + 1 = 3", "Ansatz", "− 1"], ["x = 2"]] }] });
  raw.chapters[0].sec.push({ h: "Befehle", tbl: [["Gesucht", "Ansatz aufs Blatt", "Befehl"], ["Schnittpunkte zweier Graphen", "f(x) = g(x)", "Löse(f(x)=g(x), x) oder Schneide(f, g)"]] }, { h: "Operatoren", tbl: [["Operator", "Bedeutung", "Aufschreiben"], ["bestimmen, ermitteln", "Ergebnis mit Weg", "Ansatz und Rechnung"]] });
  const training = { titel: "Klausurtraining", bloecke: [{ id: "b1", titel: "Eins", aufgaben: [a("t1", "Kurz", 5, ["1"]), Object.assign(a("t2", "Mittel", 12, ["1", "2"]), { mit: true })] }, { id: "b2", titel: "Zwei", aufgaben: [a("t3", "Lang", 20, ["2"])] }] };
  b.db.klausuren.push({ id: TK, fach: "Biologie", thema: "Zelle", datum, uhrzeit: "11:45", themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: [], topics_migrated: true });
  Object.assign(raw, { klausur_id: TK, datum, training }); if (aendern) aendern(raw, b.db.klausuren.at(-1)); b.db.einstellungen.push({ key: "kursdb_beispiel-bio", value: raw });
}
const bisDb = async (b, key, fn) => { for (let i = 0; i < 40; i++) { if (fn(einst(b, key))) return true; await new Promise(r => setTimeout(r, 100)); } return false; };

await scenario("Klausurtraining: Rückmeldung zum Fehler, Hinweis, Neuladen behält alles, Abhaken, Runde nach Zeit", async () => {
  const b = new MockBackend(); mitTraining(b, "2027-03-12");
  const { ctx, page } = await open(b, { viewport: { width: 390, height: 800 }, now: "2027-03-10T16:00:00" }); await login(page);
  const breit = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  assert.match(await page.textContent(".dsh-now"), /Aufgabe 2: Mittel/, "die wichtigste Aufgabe steht im Tagesplan ganz oben");
  await go(page, "#/training/beispiel-bio"); await page.waitForSelector(".tr-hero"); assert.ok(await breit(), "Übersicht ohne Querscrollen");
  assert.match(await page.getAttribute(".tr-hero-a .btn.primary", "href"), /a=t2$/, "zuerst die Aufgabe, die zwei offene Punkte übt");
  await page.click(".tr-hero-a .btn.primary"); await page.waitForSelector(".tr-sheet"); assert.ok(await breit(), "Aufgabe ohne Querscrollen");
  // Hilfen: Befehle ganz zu sehen (auch am Handy), Operator antippen erklärt, was verlangt ist
  await page.click(".ggb summary"); assert.deepEqual(await page.$$eval(".ggb .tr-tb code", x => x.map(e => e.textContent)), ["Löse(f(x)=g(x), x)", "Schneide(f, g)"]);
  assert.ok(await page.$$eval(".ggb .tr-tb code", x => x.every(e => e.getBoundingClientRect().right <= innerWidth - 16)), "kein Befehl abgeschnitten");
  await page.click(".tr-op"); assert.match(await page.textContent(".tr-opx"), /Ergebnis mit Weg/);
  const feld = ".tr-feld input", stand = () => einst(b, "kurs_training") || {};
  await page.fill(feld, "4"); await page.click(".tr-pr"); assert.match(await page.textContent(".tr-fb"), /addiert statt abgezogen/, "Rückmeldung passt zum Fehler");
  // Abgleich im Hintergrund: Eingetipptes und Rückmeldung bleiben stehen
  await page.fill(feld, "3"); await page.click(".tr-pr"); await page.evaluate(() => route({ still: true })); assert.equal(await page.inputValue(feld), "3"); assert.match(await page.textContent(".tr-fb"), /Noch nicht richtig/);
  await page.reload(); await page.waitForSelector(".tr-sheet"); assert.equal(await page.inputValue(feld), "3", "nach dem Neuladen noch da");
  await page.click("[data-hilfe]"); assert.match(await page.textContent(".tr-hl"), /beiden Seiten/);
  await page.fill(feld, "2"); await page.click(".tr-pr"); await page.waitForSelector(".tr-teil.ok"); assert.ok(await page.isVisible(".tr-heft"), "richtig → Musteraufschrieb zum Vergleichen");
  await page.click('[data-fertig="ok"]'); assert.ok(await bisDb(b, "kurs_training", v => v && (v["beispiel-bio:t2"] || {}).s === "ok"), "gespeichert");
  // Runde nach Zeit: nur, was hineinpasst; am Ende die Zusammenfassung
  await go(page, "#/training/beispiel-bio"); await page.waitForSelector('[data-runde="10"]'); await page.click('[data-runde="10"]'); await page.waitForSelector(".tr-sheet");
  assert.match(await page.textContent(".tr-cnt"), /Runde: 1 von 1/); assert.match(await page.textContent("h1"), /Kurz/, "10 Minuten → die kurze Aufgabe");
  await page.click('[data-fertig="ok"]'); assert.match(await page.textContent('[data-fertig="ok"]'), /Trotzdem/, "nicht aus Versehen abhaken"); assert.ok(!stand()["beispiel-bio:t1"]);
  await page.click('[data-fertig="nochmal"]'); await page.waitForSelector(".tr-rende"); assert.match(await page.textContent(".tr-rende"), /kommt noch einmal dran/);
  assert.equal(stand()["beispiel-bio:t1"].s, "nochmal"); assert.equal(stand()["beispiel-bio:t2"].s, "ok", "der andere Haken bleibt"); await shot(page, "tr-01-runde");
  await ctx.close();
});

await scenario("Übungsrunde: Begriff verwechselt → sagt, wozu die Antwort gehört, und fragt denselben noch einmal", async () => {
  const b = new MockBackend(); mitTraining(b, "2027-03-12");   // der Lernplan des Beispielkurses endet an diesem Tag
  const { ctx, page } = await open(b, { viewport: { width: 390, height: 800 }, now: "2027-03-10T16:00:00" }); await login(page);
  await page.waitForFunction(() => STATE.loaded && kursById("beispiel-bio")); await page.evaluate(() => mkStart("ku:beispiel-bio:zelle")); await page.waitForSelector(".mk-q");
  const setze = art => page.evaluate(a => { const k = Object.keys(MK.GEN).find(x => x.startsWith("kd.beispiel-bio:" + a + "_")); MKR.items = [1, 2, 3, 4].map(() => MK.make(k, 1)); MKR.i = 0; MKR.ui = {}; MKR.retries = {}; route(); const o = MKR.items[0]; return { prompt: o.prompt, falsch: o.opts ? o.opts.findIndex((_, i) => i !== o.answer) : 0, von: o.von ? Object.values(o.von) : o.andere.map(t => t[0]) }; }, art);
  const nochmal = () => page.evaluate(() => { const r = MKR.items.filter(x => x.retry); return r.length === 1 && r[0].prompt === MKR.items[0].prompt; });
  const d = await setze("def"); await page.waitForTimeout(150); await page.click('[data-mkc="' + d.falsch + '"]'); await page.click("#mk_check"); await page.waitForSelector(".mk-verw");
  const t = await page.textContent(".mk-verw"); assert.ok(d.von.some(x => t.includes("„" + x + "“")), t); assert.ok(await nochmal(), "derselbe Begriff kommt wieder"); await shot(page, "ue-01-verwechselt");
  const w = await setze("beg"); await page.waitForTimeout(150); await page.fill("[data-mkin]", w.von[0]); await page.click("#mk_check"); await page.waitForSelector(".mk-verw");
  assert.ok((await page.textContent(".mk-verw")).includes(w.von[0])); assert.ok(await nochmal(), "auch beim Eintippen");
  assert.ok(await bisDb(b, "fehlerheft", v => Array.isArray(v) && v.length === 2), "beide im Fehlerheft"); await ctx.close();
});

await scenario("Klausurtag: Karte mit Uhrzeit, Tasche packen, Merkblatt, danach abhaken", async () => {
  const b = new MockBackend(); mitTraining(b, "2027-03-12");
  const { ctx, page } = await open(b, { viewport: { width: 390, height: 800 }, now: "2027-03-12T07:05:00" }); await login(page);
  const karte = await page.textContent(".dsh-now.heute"); assert.ok(karte.includes("Biologie-Klausur") && karte.includes("11:45"), "Klausur von heute mit Uhrzeit");
  assert.ok(await page.$('.dsh-now.heute a[href="#/kurs/beispiel-bio?k=merkblatt"]'), "Merkblatt einen Tipp entfernt"); await shot(page, "kt-01-morgens");
  await page.click("[data-pack]"); await page.waitForSelector("[data-pk]"); const n = await page.$$eval("[data-pk]", x => x.length);
  for (let i = 0; i < n; i++) await page.click('[data-pk="' + i + '"]');
  assert.equal(await page.$$eval('[data-pk][aria-checked="true"]', x => x.length), n); await page.click("#pk_ok"); await page.waitForSelector(".modal", { state: "detached" });
  await page.waitForFunction(() => document.querySelector("[data-pack]").textContent.includes("✓")); await page.waitForTimeout(300);
  assert.ok(b.db.klausuren.find(k => k.id === TK).mitnehmen.every(x => x.done), "Packliste gespeichert");
  // Vor dem Ende fragt der Knopf nach: Ein versehentlicher Tipp hakt nichts ab
  await page.evaluate(() => { window.confirm = t => { window.gefragt = t; return false; }; }); await page.click("[data-klfertig]"); await page.waitForTimeout(200);
  assert.ok(await page.evaluate(() => /abhaken\?/.test(window.gefragt || "")), "Rückfrage"); assert.ok(await page.$(".dsh-now.heute [data-pack]"), "alles noch da"); assert.ok(!einst(b, "kl_geschrieben"), "nichts gespeichert");
  await page.evaluate(() => { window.confirm = () => { throw new Error("nach der Klausur keine Rückfrage"); }; });
  // Nach der letzten Klausurstunde: nur noch abhaken, kein „Lies vorher …“
  await page.clock.setFixedTime(new Date("2027-03-12T14:00:00")); await page.evaluate(() => route()); await page.waitForTimeout(200);
  const nachher = await page.textContent(".dsh-now.heute"); assert.ok(/Hast du sie geschrieben/.test(nachher) && !/Lies vorher/.test(nachher), nachher); assert.ok(!(await page.$(".dsh-now.heute [data-pack]")), "Tasche nicht mehr nötig");
  await page.click("[data-klfertig]"); await page.waitForSelector(".dsh-now.heute", { state: "detached" }); assert.ok(await bisDb(b, "kl_geschrieben", v => v && v[TK]), "abgehakt");
  await ctx.close();
});

await scenario("Vorabend: Merkblatt gelesen und Tasche stehen im Plan, „Später“ lässt einen Schritt ruhen", async () => {
  const b = new MockBackend(); mitTraining(b, "2027-03-12");
  const { ctx, page } = await open(b, { now: "2027-03-11T21:30:00" }); await login(page);
  const plan = () => page.evaluate(() => todayPlan().items.map(i => i.kind + (i.done ? "✓" : "")));
  const vorher = await plan(); assert.ok(vorher.indexOf("sheet") >= 0 && vorher.indexOf("sheet") < vorher.indexOf("training"), "nach 21 Uhr zuerst Merkblatt und Tasche: " + vorher);
  await go(page, "#/kurs/beispiel-bio?k=merkblatt"); await page.click("#ku_gelesen"); await page.waitForSelector(".dsh"); assert.ok((await plan()).includes("sheet✓"), "gelesen zählt im Plan");
  await page.evaluate(() => { planSetzen("training:" + "11111111-aaaa-4aaa-8aaa-0000000000b1", "spaeter", addDays(todayISO(), 3)); route(); }); assert.ok(!(await plan()).some(x => x.startsWith("training")), "zurückgestellt");
  await ctx.close();
});

await scenario("„Weiß ich noch nicht“ lässt die Themen-Frage nur ruhen, wenn sie vor der Klausur wiederkommt; „Serie retten“ startet eine Lektion", async () => {
  const b = new MockBackend(); b.db.klausuren = [{ id: "11111111-aaaa-4aaa-8aaa-0000000000f1", fach: "Französisch", thema: "", datum: "2027-03-12", nr: 2, themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: [], topics_migrated: true }];
  const { ctx, page } = await open(b, { viewport: { width: 390, height: 800 }, now: "2027-03-10T16:00:00" }); await login(page);
  assert.match(await page.textContent(".dsh-now"), /Festlegen, was in Französisch drankommt/); assert.ok(!(await page.$("[data-planspaeter]")), "zwei Tage vorher nicht mehr wegzulegen");
  await page.evaluate(() => { klById("11111111-aaaa-4aaa-8aaa-0000000000f1").datum = "2027-03-20"; route(); }); await page.waitForSelector("[data-planspaeter]"); await page.click("[data-planspaeter]"); await page.waitForTimeout(200);
  assert.ok(!(await page.evaluate(() => todayPlan().items.map(i => i.kind))).some(k => ["mock", "final"].includes(k)), "ohne Themen keine Probeklausur");
  await go(page, "#/fortschritt"); await page.click(".mo-go"); await page.waitForFunction(() => typeof LES !== "undefined" && LES && LES.items.length); await ctx.close();
});

await scenario("Ohne Netz: Haken bleiben auf dem Gerät, übersehen nichts und kommen später nach", async () => {
  const b = new MockBackend(); mitTraining(b, "2027-03-12");
  const { ctx, page } = await open(b, { now: "2027-03-10T16:00:00" }); await login(page);
  await go(page, "#/training/beispiel-bio?a=t1"); await page.waitForSelector(".tr-sheet"); b.offline = true;
  await page.click('[data-fertig="nochmal"]'); await page.waitForFunction(() => spZahl() > 0 && !/a=t1/.test(location.hash)); assert.ok(!einst(b, "kurs_training"), "noch nicht auf dem Server");
  await go(page, "#/training/beispiel-bio"); await page.waitForSelector(".tr-hero"); assert.equal(await page.evaluate(() => (setting("kurs_training", {})["beispiel-bio:t1"] || {}).s), "nochmal", "hier gilt es sofort");
  // Inzwischen hat ein anderes Gerät eine andere Aufgabe abgehakt: beides muss am Ende da sein
  b.db.einstellungen.push({ key: "kurs_training", value: { "beispiel-bio:t3": { s: "ok", d: "2027-03-10" } }, updated: "2027-03-10T15:05:00Z" });
  b.offline = false; await page.evaluate(() => window.dispatchEvent(new Event("online")));
  assert.ok(await bisDb(b, "kurs_training", v => v && v["beispiel-bio:t1"] && v["beispiel-bio:t3"]), "nachgereicht, ohne das andere Gerät zu überschreiben");
  await page.waitForFunction(() => spZahl() === 0); await ctx.close();
});

await scenario("Ohne Netz gelernt: Nach dem Wiederöffnen steht alles da, und beim langen Nachreichen springt nichts zurück", async () => {
  const b = new MockBackend(); b.db.lernlog = []; b.db.hausaufgaben = Array.from({ length: 6 }, (_, i) => ({ id: "o" + i, aufgabe: "Aufgabe " + i, fach: "Mathe", faellig: iso(1), dauer: 5, prio: "Mittel", done: false, typ: "hausaufgabe" }));
  const { ctx, page } = await open(b); await login(page); await page.waitForFunction(() => !SYNCING && STATE.syncedAt); b.offline = true;
  const neuOeffnen = async () => { await page.reload(); await page.waitForFunction(() => STATE.loaded && STATE.offline); }, fertig = () => page.evaluate(() => STATE.hw.filter(h => h.done).length);
  await neuOeffnen(); await go(page, "#/aufgaben"); for (let i = 0; i < 6; i++) { await page.click('[data-done="o' + i + '"]'); await page.waitForFunction(n => STATE.hw.filter(h => h.done).length === n, i + 1); }
  // Wechsel zu einer anderen App: Das iPhone räumt die Seite danach oft weg
  await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
  await neuOeffnen(); assert.equal(await fertig(), 6, "auch nach dem Wiederöffnen erledigt"); const n = await page.evaluate(() => Api.pending); assert.ok(n >= 12, "wartet auf dem Gerät: " + n);
  // Wieder Netz, aber langsam: Das Nachreichen dauert länger als 10 Sekunden
  b.langsam = 1500; b.offline = false; await go(page, "#/dashboard"); await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await page.waitForFunction(() => /Änderungen werden synchronisiert/.test((document.querySelector(".notice") || {}).textContent)); let min = 6;
  for (let i = 0; i < 200 && await page.evaluate(() => SYNCING || Api.pending || !STATE.syncedAt); i++) { min = Math.min(min, await fertig()); await page.waitForTimeout(200); }
  assert.equal(Math.min(min, await fertig()), 6, "kein Haken springt zurück"); assert.equal(b.db.hausaufgaben.filter(h => h.done).length, 6); assert.equal(b.db.lernlog.filter(l => l.art === "aufgabe").length, 6, "Lernzeit nur einmal"); await ctx.close();
});

await scenario("Vier Haken, dann die App sofort zu: Beim nächsten Öffnen sind alle da, die Lernzeit zählt einmal", async () => {
  const b = new MockBackend(); b.db.lernlog = []; b.db.hausaufgaben = Array.from({ length: 4 }, (_, i) => ({ id: "o" + i, aufgabe: "Aufgabe " + i, fach: "Mathe", faellig: iso(1), dauer: 5, prio: "Mittel", done: false, typ: "hausaufgabe" }));
  const { ctx, page } = await open(b); await login(page); await page.waitForFunction(() => !SYNCING && STATE.syncedAt); await go(page, "#/aufgaben"); b.langsam = 400;
  for (let i = 0; i < 4; i++) await page.click('[data-done="o' + i + '"]'); await page.close(); await new Promise(r => setTimeout(r, 600)); b.langsam = 0;
  const neu = await ctx.newPage(); await neu.route("**/*", r => b.handle(r)); await neu.goto(APP + "#/aufgaben"); await neu.waitForFunction(() => STATE.loaded && !SYNCING && STATE.syncedAt && !Api.pending);
  assert.equal(await neu.evaluate(() => STATE.hw.filter(h => h.done).length), 4, "auf dem Bildschirm"); assert.equal(b.db.hausaufgaben.filter(h => h.done).length, 4, "auf dem Server");
  assert.equal(b.db.lernlog.filter(l => l.art === "aufgabe").length, 4, "jede Lernzeit genau einmal"); assert.equal(await neu.evaluate(() => localStorage.getItem("lc_unterwegs")), null, "nichts mehr unterwegs"); await ctx.close();
});

await scenario("App mitten im Speichern weggewischt, am anderen Gerät weitergemacht: Beim Wiederöffnen gilt der neuere Stand", async () => {
  const b = new MockBackend(); b.db.hausaufgaben = ["o0", "o1"].map(id => ({ id, aufgabe: "Aufgabe " + id, fach: "Mathe", faellig: iso(1), dauer: 5, prio: "Mittel", done: false, typ: "hausaufgabe" }));
  const { ctx, page } = await open(b); await login(page); await page.waitForFunction(() => !SYNCING && STATE.syncedAt);
  const zu = async p => { await p.close(); await new Promise(r => setTimeout(r, 1000)); b.langsam = 0; };   // Abgeschicktes kommt trotzdem an
  const auf = async hash => { const p = await ctx.newPage(); await p.route("**/*", r => b.handle(r)); await p.goto(APP + hash); await p.waitForFunction(() => STATE.loaded && !SYNCING && STATE.syncedAt && !Api.pending); return p; };
  // Eine Übung läuft, die App wird weggewischt, das andere Gerät macht sie fertig
  await go(page, "#/vokabeln"); await page.click('[data-vlearn="fr"]'); await page.waitForFunction(() => TS && TS.status === "active" && Api.pending === 0); await page.evaluate(() => Api.idle());
  const id = await page.evaluate(() => TS.id), zeile = () => b.db.training_sessions.find(s => s.id === id); b.langsam = 700; await page.evaluate(() => { tsSync(); tsSync(); }); await zu(page);
  assert.equal(zeile().status, "active", "angekommen"); Object.assign(zeile(), { status: "completed", active_seconds: 1500, state: null, completed_at: new Date().toISOString() });
  const p2 = await auf("#/aufgaben"); assert.deepEqual([zeile().status, zeile().active_seconds], ["completed", 1500], "bleibt fertig"); assert.ok(!(await p2.evaluate(() => tsActive())), "auch hier fertig");
  // Zwei Haken, App zu. Der erste war abgeschickt, das andere Gerät nimmt ihn zurück; der zweite ging nie raus. Eine Stunde später wieder auf
  b.langsam = 700; await p2.click('[data-done="o0"]'); await p2.waitForFunction(() => JSON.parse(localStorage.getItem("lc_unterwegs") || "[]").some(x => /eq\.o0/.test(x.path) && x.los));
  await p2.click('[data-done="o1"]'); await zu(p2); const h = i => b.db.hausaufgaben.find(x => x.id === i);
  assert.deepEqual([h("o0").done, h("o1").done], [true, false], "nur der erste kam an"); h("o0").done = false;
  await ctx.addInitScript(() => { const w = JSON.parse(localStorage.getItem("lc_unterwegs") || "[]"); w.forEach(x => { x.ts -= 36e5; if (x.los) x.los -= 36e5; }); if (w.length) localStorage.setItem("lc_unterwegs", JSON.stringify(w)); });
  await auf("#/aufgaben"); assert.deepEqual([h("o0").done, h("o1").done], [false, true], "zurückgenommen bleibt zurückgenommen, der zweite kommt nach"); await ctx.close();
});

await scenario("Handy ohne Netz, am iPad weitergelernt: Der ältere Stand vom Handy setzt nichts zurück", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b); await login(page); await page.waitForFunction(() => !SYNCING && STATE.syncedAt);
  await go(page, "#/vokabeln"); await page.click('[data-vlearn="fr"]'); await page.waitForFunction(() => TS && TS.status === "active" && Api.pending === 0); await page.evaluate(() => Api.idle()); b.offline = true;
  const ids = await page.evaluate(() => { const k = [...new Set(TS.items.map(i => i.vocab_id))].slice(0, 3).map(x => cardById(x)); k.slice(0, 2).forEach(c => applyVocabResult(c, "correct", "x", { kind: "vocab", direction: "forward" })); markCardKnown(k[2]); tsSync(); return [TS.id, ...k.map(c => c.id)]; });
  await page.evaluate(() => Api.idle()); const v = i => b.db.vokabeln.find(x => x.id === ids[i]), s = b.db.training_sessions.find(x => x.id === ids[0]), n = b.db.learning_events.length;
  // Am iPad: das erste Wort später noch einmal geübt, die Übung beendet
  const spaeter = new Date(Date.now() + 6e4).toISOString(); Object.assign(v(1), { reps: 7, last_reviewed_at: spaeter }); Object.assign(s, { status: "completed", correct_count: 9, state: null, completed_at: spaeter });
  b.offline = false; await page.evaluate(() => Api.flush()); await page.waitForFunction(() => Api.pending === 0);
  assert.deepEqual([v(1).reps, v(1).last_reviewed_at], [7, spaeter], "der neuere Stand bleibt"); assert.ok(v(2).reps >= 1 && v(2).last_reviewed_at < spaeter, "das zweite Wort kommt an"); assert.equal(v(3).level, 5, "„Kann ich schon“ kommt an");
  assert.deepEqual([s.status, s.correct_count], ["completed", 9], "die Übung bleibt fertig"); assert.equal(b.db.learning_events.length, n + 2, "beide Antworten zählen");
  await page.evaluate(() => init(true)); await page.waitForFunction(() => !SYNCING && !tsActive()); await page.evaluate(() => Api.idle()); assert.equal(s.status, "completed");
  // Am Handy ohne Netz abgebrochen: gilt nur, wenn die Übung nicht schon am iPad fertig wurde
  for (const fertig of [true, false]) {
    b.offline = false; await page.evaluate(() => freeStartModal()); await page.waitForSelector("#fk_ref"); await page.waitForFunction(() => tsActive() && Api.pending === 0); await page.evaluate(() => Api.idle()); b.offline = true;
    const id = await page.evaluate(async () => { const x = TS.id; await tsFinish("abandoned", true); await Api.idle(); return x; }), z = b.db.training_sessions.find(x => x.id === id); assert.equal(z.status, "active");
    if (fertig) Object.assign(z, { status: "completed", active_seconds: 1500 });
    b.offline = false; await page.evaluate(() => Api.flush()); await page.waitForFunction(() => Api.pending === 0); assert.equal(z.status, fertig ? "completed" : "abandoned"); if (fertig) assert.equal(z.active_seconds, 1500);
  }
  await ctx.close();
});

await scenario("„Ich hatte recht“ ohne Netz: Die eigene Antwort bleibt, auch wenn das iPad das Wort danach übt", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b); await login(page); await page.waitForFunction(() => !SYNCING && STATE.syncedAt);
  await go(page, "#/vokabeln/" + b.db.vocab_collections.find(c => c.name === "Unité 1").id); await page.click('[data-vdir="forward"]'); await menue(page, '[data-vstart="vocab"]'); await page.click("#vs_go"); await page.waitForSelector("#va");
  await page.waitForFunction(() => Api.pending === 0); await page.evaluate(() => Api.idle()); b.offline = true; const id = await page.evaluate(() => TS.items[TS.index].vocab_id), v = b.db.vokabeln.find(x => x.id === id);
  await page.fill("#va", "meine eigene Antwort"); await page.click("#va_check"); await page.waitForSelector(".fb.bad"); await page.click("#va_override"); await page.waitForTimeout(200); await page.evaluate(() => Api.idle());
  const spaeter = new Date(Date.now() + 6e4).toISOString(); Object.assign(v, { reps: 7, last_reviewed_at: spaeter });
  b.offline = false; await page.evaluate(() => Api.flush()); await page.waitForFunction(() => Api.pending === 0);
  assert.deepEqual([v.reps, v.last_reviewed_at], [7, spaeter], "der neuere Lernstand bleibt"); assert.ok((v.alternatives || []).includes("meine eigene Antwort"), "die eigene Antwort ist da"); await ctx.close();
});

await scenario("Kaputter Speicher auf dem Gerät: Die App startet trotzdem und speichert", async () => {
  for (const [puffer, weg] of [["5", "[null]"], ['{"a":1}', "5"], ["[null]", '{"a":1}'], ['"abc"', "kein json"], ["null", '[{"method":"PATCH"}]']]) {
    const b = new MockBackend(); const { ctx, page } = await open(b); await login(page); await page.waitForFunction(() => !SYNCING && STATE.syncedAt); await page.evaluate(() => Api.idle());
    await page.evaluate(([p, w]) => { localStorage.setItem("lc_outbox", p); localStorage.setItem("lc_unterwegs", w); }, [puffer, weg]); await page.reload(); await page.waitForFunction(() => STATE.loaded && !SYNCING && STATE.syncedAt);
    const n = b.db.lernlog.length; await page.evaluate(() => logAdd("aufgabe", 1, 5, "Mathe")); await page.evaluate(() => Api.idle()); await page.waitForFunction(() => Api.pending === 0); assert.equal(b.db.lernlog.length, n + 1, puffer + " / " + weg); await ctx.close();
  }
});

await scenario("Freie Lernzeit ohne Netz: Fach und Lernzeit kommen beide an", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b); await login(page); await page.waitForFunction(() => !SYNCING && STATE.syncedAt);
  await page.evaluate(() => freeStartModal()); await page.waitForSelector("#fk_ref"); await page.waitForFunction(() => Api.pending === 0); await page.evaluate(() => Api.idle()); b.offline = true;
  const id = await page.evaluate(() => TS.id), kl = await page.$eval("#fk_ref", s => [...s.options].map(o => o.value).find(v => v)); await page.evaluate(() => { tsSync(); tsSync(); });
  await page.selectOption("#fk_ref", kl); await page.evaluate(() => { TS.started_at -= 9e5; }); await page.click("#fk_done"); await page.evaluate(() => Api.idle()); assert.ok(await page.evaluate(() => Api.pending) <= 6, "Puffer bleibt klein");
  b.offline = false; await page.evaluate(() => Api.flush()); await page.waitForFunction(() => Api.pending === 0); const z = b.db.training_sessions.find(s => s.id === id);
  assert.equal(z.exam_id, kl, "Klausur"); assert.match(z.label, /^Lernzeit · /); assert.equal(z.status, "completed"); assert.ok(z.active_seconds >= 890, "Lernzeit: " + z.active_seconds); await ctx.close();
});

await scenario("Lange ohne Netz geübt: Der Puffer bleibt klein, und am Ende zählt der letzte Stand der Übung", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b); await login(page); await page.waitForFunction(() => !SYNCING && STATE.syncedAt);
  await go(page, "#/vokabeln"); await page.click('[data-vlearn="fr"]'); await page.waitForFunction(() => TS && TS.status === "active" && Api.pending === 0); await page.evaluate(() => Api.idle()); b.offline = true;
  const r = await page.evaluate(async () => { for (let i = 1; i <= 40; i++) { TS.label = "Stand " + i; tsSync(); } await Api.idle(); return { wartet: Api.pending, id: TS.id }; });
  assert.ok(r.wartet <= 2, "höchstens zwei Einträge für dieselbe Übung: " + r.wartet);
  b.offline = false; await page.evaluate(() => Api.flush()); await page.waitForFunction(() => Api.pending === 0);
  assert.equal(b.db.training_sessions.find(s => s.id === r.id).state.label, "Stand 40", "der letzte Stand gilt"); await ctx.close();
});

await scenario("Mehr als 1000 Lernereignisse: Auch die neuesten sind nach dem Laden da", async () => {
  const b = new MockBackend(); b.db.learning_events = Array.from({ length: 1010 }, (_, i) => ({ id: "e" + String(i).padStart(4, "0"), type: "vocabulary_correct", result: 1, vocab_id: 1, created_at: new Date(Date.now() - (1010 - i) * 6e4).toISOString() }));
  const { ctx, page } = await open(b); await login(page); await page.waitForFunction(() => !SYNCING && STATE.syncedAt);
  const da = await page.evaluate(() => ES.events.map(e => e.id).filter(id => /^e\d{4}$/.test(id))); assert.equal(da.length, 1010, "alle geladen"); assert.ok(da.includes("e1009"), "auch das neueste"); await ctx.close();
});

await scenario("Server gestört (402): Ohne Netz Gelerntes wartet, bis er wieder antwortet", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b); await login(page); await page.waitForFunction(() => !SYNCING && STATE.syncedAt); await go(page, "#/aufgaben");
  const echt = b.handle.bind(b); let zu = true; b.handle = r => zu && r.request().url().includes("supabase") ? r.fulfill({ status: 402, contentType: "application/json", body: '{"message":"exceed_quota"}' }) : echt(r);
  await page.click('[data-done="h1"]'); await page.evaluate(() => Api.idle()); assert.ok(await page.evaluate(() => Api.pending) >= 1, "wartet auf dem Gerät");
  await page.reload(); await page.waitForFunction(() => STATE.loaded && STATE.offline); assert.ok(!/einrichten/.test(await page.textContent("#view")), "keine Einrichtung nötig");
  zu = false; await page.evaluate(() => Api.flush()); await page.waitForFunction(() => Api.pending === 0); assert.ok(b.db.hausaufgaben.find(h => h.id === "h1").done, "nachgereicht"); await ctx.close();
});

await scenario("Vokabeln: Wer die Lösung so eintippt, wie sie dasteht, bekommt „Richtig“, auch mit „Automatisch weiter“", async () => {
  const b = new MockBackend({ autoWeiter: true }); b.db.vokabeln = [{ id: 900, begriff: "l'artiste", bedeutung: "der Künstler / die Künstlerin" }, { id: 901, begriff: "alors", bedeutung: "gut, also" }].map(v => Object.assign({ sprache: "Unité 1", level: 0, next: iso(0) }, v));
  const { ctx, page } = await open(b); await login(page); await page.waitForFunction(() => !SYNCING && STATE.syncedAt);
  await page.evaluate(() => { for (const id of [900, 901]) Object.assign(cardById(id), { reps: 2, interval_days: 2, next_review_at: "2026-01-01T00:00:00.000Z" }); startTraining({ mode: "vocab", direction: "forward" }); });
  for (const n of [1, 2]) {
    await page.waitForFunction(() => document.getElementById("va") && UI.phase !== "feedback");
    const [id, s] = await page.evaluate(() => { const it = Engine.current(TS); return [it.vocab_id, cardById(it.vocab_id).bedeutung]; });
    await page.type("#va", s, { delay: 110 }); await page.waitForFunction(id => ES.events.some(e => e.vocab_id === id), id);
    assert.equal(await page.evaluate(id => ES.events.find(e => e.vocab_id === id).result, id), 1, n + ". Wort: " + s);
  }
  await ctx.close();
});

await scenario("Langsames Netz: Nach „Kann ich“ und am Ende einer Runde geht es sofort weiter, ein Doppeltipp zählt nur einmal", async () => {
  const b = new MockBackend(); mitTraining(b, "2027-03-12");
  const { ctx, page } = await open(b, { viewport: { width: 390, height: 800 }, now: "2027-03-10T16:00:00" }); await login(page);
  await go(page, "#/training/beispiel-bio?a=t1"); await page.waitForSelector(".tr-sheet"); b.langsam = 1200;
  assert.ok(await page.evaluate(() => { document.querySelector('[data-fertig="nochmal"]').click(); return new Promise(r => setTimeout(() => r(!/a=t1/.test(location.hash)), 300)); }), "schon bei der nächsten Aufgabe");
  assert.ok(!einst(b, "kurs_training"), "der Server hat es da noch nicht");
  await page.evaluate(() => mkStart("ku:beispiel-bio:zelle")); await page.waitForSelector(".mk-q");
  await page.evaluate(() => { MKR.items = [MKR.items.find(x => x.opts) || MK.make("kd.beispiel-bio:quiz_zelle", 1)]; MKR.i = 0; MKR.ui = {}; route(); }); await page.waitForTimeout(150);
  await page.evaluate(() => document.querySelectorAll(".les-opt")[MKR.items[0].answer].click()); await page.click("#mk_check"); await page.waitForSelector("#mk_next");
  const vorher = await page.evaluate(() => xpTotal()); await page.evaluate(() => { const n = document.getElementById("mk_next"); n.click(); n.click(); }); await page.waitForSelector(".les-done", { timeout: 800 });
  assert.equal(await page.evaluate(v => xpTotal() - v - MKR.xp, vorher), 0, "XP nur einmal");
  b.langsam = 0; await page.waitForFunction(() => spZahl() === 0); assert.equal(einst(b, "kurs_training")["beispiel-bio:t1"].s, "nochmal"); assert.equal(einst(b, "xp_total"), await page.evaluate(() => xpTotal())); await ctx.close();
});

const V1 = (n, o) => Array.from({ length: n }, (_, i) => Object.assign({ id: 700 + i, begriff: "le mot" + "abcdefghijklmnopqrstuvwxyz"[i], bedeutung: "das Wort " + "abcdefghijklmnopqrstuvwxyz"[i], sprache: "Leçon 1", level: 0, next: iso(0) }, o));
await scenario("Abhaken: Wort und Sammlung, Rückgängig, Zahlen, Klausur, neues Wort bleibt offen, wieder öffnen, zweites Gerät", async () => {
  const b = new MockBackend(); b.db.vokabeln.push(...V1(6)); Object.assign(b.db.vokabeln.find(v => v.id === 701), { level: 2, reps: 2, correct_count: 3, interval_days: 5, next_review_at: "2026-01-01T00:00:00.000Z" }); const { ctx, page } = await open(b, { viewport: { width: 390, height: 844 } }); await login(page); await page.waitForFunction(() => !SYNCING && STATE.syncedAt);
  const col = b.db.vocab_collections.find(c => c.name === "Leçon 1").id, da = () => page.evaluate(() => activeCards().filter(v => +v.id >= 700).map(v => +v.id).sort()), rot = () => page.evaluate(() => navBadge("vokabeln"));
  const stand = JSON.stringify(b.db.vokabeln.find(v => v.id === 701));
  await go(page, "#/vokabeln/" + col); await page.click('[data-fertig="701"]'); await page.waitForSelector(".toast-b"); assert.deepEqual(await da(), [700, 702, 703, 704, 705]);
  assert.ok(!(await page.$('[data-fertig="701"]')), "steht nicht mehr bei den offenen"); await page.click('[data-vsicht="fertig"]'); assert.equal(await page.getAttribute('[data-fertig="701"]', "aria-checked"), "true");
  await page.click('[data-fertig="701"]'); assert.equal((await da()).length, 6, "noch einmal antippen öffnet es wieder"); await page.click(".toast-b"); assert.equal((await da()).length, 5, "Rückgängig"); await page.waitForFunction(() => spZahl() === 0);
  assert.deepEqual(einst(b, "vok_fertig"), { s: {}, w: { 701: 1 } }); assert.equal(JSON.stringify(b.db.vokabeln.find(v => v.id === 701)), stand, "Lernstand unberührt");
  // Die ganze Sammlung
  const vorher = await rot(); await menue(page, "#col_fertig"); assert.deepEqual(await da(), []); assert.notEqual(await rot(), vorher, "die Zahl am Reiter sinkt"); await go(page, "#/vokabeln");
  assert.ok(!(await page.$$eval(".tile .tn", x => x.map(e => e.textContent))).includes("Leçon 1"), "keine Kachel mehr"); assert.match(await page.textContent("#vok_fertig"), /Abgehakt · 1 Sammlung/);
  assert.deepEqual(await page.evaluate(() => todayPlan().items.filter(x => JSON.stringify(x).includes("Leçon 1"))), [], "nicht im Tagesplan"); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "kein Querscrollen");
  await page.evaluate(async id => { const c = colById(id), r = await Api.insert("vokabeln", { begriff: "tout neuf", bedeutung: "ganz neu", collection_id: id, sprache: c.name, source_language: "fr", target_language: "de", level: 0, next: todayISO(), created_at: new Date(Date.now() + 1000).toISOString() }); STATE.vo.push(normVO(r)); bump(); route(); }, col);
  assert.equal(await page.evaluate(() => activeCards().filter(v => v.begriff === "tout neuf").length), 1, "ein neues Wort ist offen"); assert.ok((await page.$$eval(".tile .tn", x => x.map(e => e.textContent))).includes("Leçon 1"), "und die Sammlung wieder da");
  await page.evaluate(() => startTraining({ mode: "vocab", collection_id: ES.collections.find(c => c.name === "Leçon 1").id, direction: "forward" })); await page.waitForFunction(() => TS && TS.items.length);
  assert.deepEqual(await page.evaluate(() => [...new Set(TS.items.map(i => cardById(i.vocab_id).begriff))]), ["tout neuf"], "die Runde fragt nur Offenes"); await page.evaluate(async () => { await tsFinish("abandoned", true); }); await page.waitForFunction(() => spZahl() === 0);
  // Anderes Gerät: derselbe Stand, dort wieder öffnen
  const p2 = await ctx.newPage(); await p2.route("**/*", r => b.handle(r)); await p2.goto(APP + "#/vokabeln/" + col); await p2.waitForFunction(() => STATE.loaded && !SYNCING && STATE.syncedAt); assert.equal(await p2.evaluate(c => cardsOf(c).filter(istFertig).length, col), 6);
  await menue(p2, "#col_fertig"); await p2.waitForTimeout(100); await menue(p2, "#col_fertig"); assert.equal(await p2.evaluate(c => offene(cardsOf(c)).length, col), 7, "alles wieder offen"); await p2.waitForFunction(() => spZahl() === 0);
  assert.deepEqual(einst(b, "vok_fertig"), { s: {}, w: {} }); assert.equal(JSON.stringify(b.db.vokabeln.find(v => v.id === 701)), stand, "genau da, wo es war");
  // Für die Klausur zählt Abgehaktes als gelernt
  const z = await p2.evaluate(c => { const k = { id: "kx", fach: "Französisch", datum: addDays(todayISO(), 9), vokabel_lektionen: ["Leçon 1"], vocab_collection_ids: [c] }; STATE.kl.push(k); bump(); const a = examPaket(k); sammlungFertigSetzen(c, true); const n = examPaket(k); return [examVocab(k).length, a.left, n.left, n.done]; }, col);
  assert.deepEqual(z, [7, 6, 0, true], "Klausur-Paket"); await ctx.close();
});

await scenario("Schnell-Check: umdrehen, Kann ich, Noch nicht, zurück, dann genau die offenen lernen", async () => {
  const b = new MockBackend(); b.db.vokabeln.push(...V1(3)); const { ctx, page } = await open(b, { viewport: { width: 390, height: 844 } }); await login(page); await page.waitForFunction(() => !SYNCING && STATE.syncedAt);
  const col = b.db.vocab_collections.find(c => c.name === "Leçon 1").id; await go(page, "#/vokabeln/" + col); await page.click('a[href$="?check=1"]'); await page.waitForSelector("#vc_card");
  assert.ok(!(await page.$("#vc_ja")), "erst umdrehen"); await page.click("#vc_card"); const eins = await page.evaluate(() => VC.ids[0]); await page.click("#vc_ja"); assert.ok(await page.evaluate(id => istFertig(cardById(id)), eins));
  await page.click("#vc_back"); assert.ok(!(await page.evaluate(id => istFertig(cardById(id)), eins)), "zurück nimmt den Haken weg"); await page.click("#vc_um"); await page.click("#vc_ja");
  await page.keyboard.press("Space"); await page.keyboard.press("ArrowLeft"); await page.click("#vc_um"); await page.click("#vc_edit"); await page.fill("#e_tr", "geändert"); await page.click("#e_save"); await page.waitForFunction(() => !document.getElementById("mbg"));
  assert.ok((await page.textContent("#vc_card")).includes("geändert"), "Karte zeigt die Änderung"); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); await page.click("#vc_nein"); await page.waitForSelector("#vc_lernen");
  await page.waitForFunction(() => spZahl() === 0); assert.deepEqual(einst(b, "vok_fertig").w, { [eins]: 1 }, "nur eins abgehakt"); const nein = await page.evaluate(() => VC.nein.slice().sort());
  await page.click("#vc_lernen"); await page.waitForFunction(() => TS && TS.status === "active"); assert.deepEqual(await page.evaluate(() => [...new Set(TS.items.map(i => String(i.vocab_id)))].sort()), nein); await playRoundUI(page); await page.waitForSelector(".done-mark");
  assert.ok((await page.textContent("#fxStage")).includes("Runde geschafft")); await ctx.close();
});

await scenario("In der Runde: Wort ändern, Getipptes bleibt, Akzent antippen, abhaken; im Prüfungsmodus nicht", async () => {
  const b = new MockBackend(); b.db.vokabeln.push(...V1(3, { level: 2, reps: 2, interval_days: 2, next_review_at: "2026-01-01T00:00:00.000Z" })); const { ctx, page } = await open(b, { viewport: { width: 390, height: 844 } }); await login(page); await page.waitForFunction(() => !SYNCING && STATE.syncedAt);
  const col = b.db.vocab_collections.find(c => c.name === "Leçon 1").id, jetzt = () => page.evaluate(() => { const it = Engine.current(TS); return { id: String(it.vocab_id), kind: it.kind }; });
  await page.evaluate(c => { cardsOf(c).forEach(v => Object.assign(v, { reps: 2, interval_days: 2, next_review_at: "2026-01-01T00:00:00.000Z" })); bump(); startTraining({ mode: "vocab", collection_id: c, direction: "reverse" }); }, col); await page.waitForSelector("#va"); const w = await jetzt();
  assert.ok(!(await page.$("#fxStage .vk-ton")), "Vorlesen würde die Lösung verraten"); await page.fill("#va", "tt"); await page.evaluate(() => document.getElementById("va").setSelectionRange(1, 1)); await page.click('[data-akz="ê"]'); assert.equal(await page.inputValue("#va"), "têt", "Akzent an der Schreibmarke");
  await page.click("#kk_edit"); await page.fill("#e_term", "la tête"); await page.fill("#e_tr", "der Kopf"); await page.click("#e_save"); await page.waitForFunction(() => !document.getElementById("mbg")); assert.equal((await jetzt()).id, w.id, "dieselbe Karte");
  assert.equal((await page.textContent(".term")).trim(), "der Kopf"); assert.equal(await page.inputValue("#va"), "têt", "Getipptes ist noch da"); await page.fill("#va", "la tête"); await page.click("#va_check"); await page.waitForSelector(".fb.ok"); assert.ok(await page.$(".fx-card.fb-ok")); await page.click("#va_next");
  await page.waitForFunction(id => String(Engine.current(TS).vocab_id) !== id, w.id); const z = await jetzt(); await page.click("#kk_fertig"); await page.waitForFunction(id => String(Engine.current(TS).vocab_id) !== id, z.id); assert.ok(await page.evaluate(id => istFertig(cardById(id)), z.id));
  await playRoundUI(page); await page.waitForSelector(".done-mark"); assert.equal(await page.evaluate(id => TS.answers.filter(a => String(TS.items[a.index].vocab_id) === id && a.verdict).length, z.id), 0, "nicht mehr gefragt");
  await page.evaluate(c => { TS = null; startTraining({ mode: "exam", collection_id: c, direction: "reverse" }); }, col); await page.waitForTimeout(400); assert.ok(!(await page.$("#kk_edit")), "Prüfungsmodus ohne Hilfen"); await ctx.close();
});

await scenario("Abhaken ist überall umkehrbar; Schnell-Check geht weiter; leere Runde fragt nicht nach; Tippziele groß genug", async () => {
  const b = new MockBackend(); b.db.vokabeln.push(...V1(6)); const { ctx, page } = await open(b, { viewport: { width: 390, height: 844 } }); await login(page); await page.waitForFunction(() => !SYNCING && STATE.syncedAt);
  const col = b.db.vocab_collections.find(c => c.name === "Leçon 1").id, fertig = id => page.evaluate(id => istFertig(cardById(id)), id), dran = () => page.evaluate(() => String(Engine.current(TS).vocab_id));
  await page.evaluate(c => { cardsOf(c).forEach(v => Object.assign(v, { reps: 2, interval_days: 2, next_review_at: "2026-01-01T00:00:00.000Z" })); bump(); startTraining({ mode: "vocab", collection_id: c, direction: "reverse" }); }, col);
  // In der Runde: Rückgängig holt die Karte zurück
  await page.waitForSelector("#kk_fertig"); const w = await dran(); await page.click("#kk_fertig"); await page.waitForFunction(id => String(Engine.current(TS).vocab_id) !== id, w); assert.ok(await fertig(w));
  const lage = await page.evaluate(() => { const t = document.getElementById("toast").getBoundingClientRect(), f = document.querySelector(".fx-actions").getBoundingClientRect(); return t.bottom <= f.top + 1; }); assert.ok(lage, "Meldung liegt nicht auf den Knöpfen");
  await page.click(".toast-b"); await page.waitForFunction(id => String(Engine.current(TS).vocab_id) === id, w); assert.ok(!(await fertig(w))); assert.equal(await page.evaluate(() => Engine.roundProgress(TS).doneWords), 0);
  // Noch nichts beantwortet: Eine andere Runde startet ohne Rückfrage
  const alt = await page.evaluate(() => TS.id); await page.evaluate(c => startTraining({ mode: "vocab", collection_id: c, direction: "forward" }), col); await page.waitForFunction(id => TS && TS.id !== id && TS.status === "active", alt); assert.ok(!(await page.$("#rp_new")));
  await page.fill("#va", "falsch"); await page.click("#va_check"); await page.waitForSelector("#vc"); await page.waitForTimeout(120); assert.ok(await page.evaluate(() => { const y = [...document.querySelectorAll(".fb [data-akz]")].map(b => b.getBoundingClientRect()); return !y.length || (y.every(r => r.top === y[0].top) && y[0].bottom <= document.querySelector(".fx-actions").getBoundingClientRect().top); }), "Akzente in einer Zeile, über der Fußleiste");
  await page.evaluate(c => startTraining({ mode: "vocab", collection_id: c }), col); await page.waitForSelector("#rp_new"); await page.click("#mclose"); await page.evaluate(() => { TS = null; tsSave(); });
  // Fenster „Wort ändern“: Abbrechen zeigt den Weg zurück
  await go(page, "#/vokabeln/" + col); await page.click('[data-editvo="700"]'); await page.click("#e_known"); await page.click("#e_cancel"); assert.ok(await fertig("700")); await page.click(".toast-b"); assert.ok(!(await fertig("700")), "Rückgängig nach Abbrechen");
  // Schnell-Check verlassen und wiederkommen, auch nach dem Neuladen
  await go(page, "#/vokabeln/" + col + "?check=1"); for (let i = 0; i < 2; i++) { await page.click("#vc_um"); await page.click("#vc_nein"); } const nein = await page.evaluate(() => VC.nein.slice()); await go(page, "#/vokabeln/" + col); await page.reload(); await page.waitForFunction(() => typeof STATE !== "undefined" && !SYNCING && STATE.syncedAt);
  await go(page, "#/vokabeln/" + col + "?check=1"); await page.waitForSelector("#vc_card"); assert.match(await page.textContent(".vc-h"), /3 von 6/); assert.deepEqual(await page.evaluate(() => VC.nein), nein); await page.click("#vc_neu"); assert.match(await page.textContent(".vc-h"), /1 von 6/);
  // Wieder öffnen: Die Liste bleibt aufgeklappt, der Name steht in der Meldung
  await page.evaluate(() => activeCols().slice(0, 3).forEach(c => sammlungFertigSetzen(c.id, true))); await go(page, "#/vokabeln"); await page.click("#vok_fertig summary"); const vor = await page.$$eval("[data-fertigauf]", x => x.length);
  const hoch = await page.$$eval("#vok_fertig .btn, #vok_fertig a.li-main, .vl-head .seg button", x => x.map(e => Math.round(e.getBoundingClientRect().height))); assert.ok(hoch.every(h => h >= 36), "Tippziele: " + hoch);
  await page.click("[data-fertigauf]"); assert.equal(await page.$$eval("[data-fertigauf]", x => x.length), vor - 1); assert.ok(await page.evaluate(() => document.getElementById("vok_fertig").open), "bleibt offen"); assert.match(await page.textContent("#toast"), /„.+“ wieder offen/);
  await ctx.close();
});

await scenario("Abgehaktes bleibt weg: laufende Runde, Spiele, Gemischt, Tagesplan, Auswahl, Fortschritt, Escape, gelöschtes Wort", async () => {
  const b = new MockBackend(); b.db.vokabeln.push(...V1(9)); const { ctx, page } = await open(b, { viewport: { width: 390, height: 844 } }); await login(page); await page.waitForFunction(() => !SYNCING && STATE.syncedAt);
  const col = b.db.vocab_collections.find(c => c.name === "Leçon 1").id, offenZu = () => page.evaluate(() => sammlungFertigSetzen(STATE.vo.find(v => +v.id === 700).collection_id, false));
  const reif = () => page.evaluate(c => { cardsOf(c).forEach(v => Object.assign(v, { reps: 2, interval_days: 2, next_review_at: "2026-01-01T00:00:00.000Z" })); bump(); }, col), start = cfg => page.evaluate(c => { TS = null; startTraining(Object.assign({ direction: "reverse", force: true }, c)); }, Object.assign({ mode: "vocab", collection_id: col }, cfg));
  const dran = () => page.evaluate(() => { const i = TS && TS.status === "active" && Engine.current(TS); return i ? String(i.vocab_id) : null; });
  // Laufende Runde: im Fenster abgehakt, danach Escape → nächstes Wort, das alte kommt nicht wieder
  await reif(); await start(); await page.waitForSelector("#va"); const w = await dran(); await page.click("#kk_edit"); await page.click("#e_known"); await page.keyboard.press("Escape"); await page.waitForFunction(id => String(Engine.current(TS).vocab_id) !== id, w);
  // Pause, zwei Wörter in der Liste abgehakt, eins gelöscht, weiter
  const rest = await page.evaluate(() => TS.items.slice(TS.index + 1).map(i => String(i.vocab_id))); await go(page, "#/vokabeln/" + col); await page.click('[data-fertig="' + rest[0] + '"]'); await page.click('[data-fertig="' + rest[1] + '"]');
  await page.evaluate(id => dbDelete("vokabeln", cardById(id).id), rest[2]); await go(page, "#/trainer/session"); await page.waitForSelector("#fxStage"); if (await page.$("#ts_resume")) await page.click("#ts_resume"); await page.waitForSelector("#va"); await playRoundUI(page); await page.waitForSelector(".done-mark");
  const gefragt = await page.evaluate(() => TS.answers.filter(a => a.verdict).map(a => String(TS.items[a.index].vocab_id))); for (const id of [w, ...rest.slice(0, 3)]) assert.ok(!gefragt.includes(id), id + " nicht mehr gefragt"); assert.equal(new Set(gefragt).size, 5);
  const ende = await page.textContent(".rs"); assert.match(ende, /8Wörter, 3 abgehakt/); assert.match(ende, /5sofort richtig/);
  // Alles abgehakt und trotzdem gestartet: dann kommen die Wörter auch
  await page.evaluate(c => sammlungFertigSetzen(c, true), col); await start({ extra: true }); await page.waitForSelector("#va"); assert.ok(await dran(), "Trotzdem üben geht"); await page.evaluate(() => { TS = null; tsSave(); });
  // Spiele, Lektion, Fortschritt
  assert.equal(await page.evaluate(c => gameCards(c).length, col), 0); await go(page, "#/spiele"); assert.ok(!(await page.$('#gm_col option[value="' + col + '"]')), "nicht in der Spielauswahl");
  await go(page, "#/fortschritt"); await page.waitForSelector(".kpis"); const f = await page.evaluate(() => ({ t: document.getElementById("view").textContent, neu: activeCards().filter(Engine.isNew).length, breite: [...document.querySelectorAll(".stackbar i")].reduce((a, i) => a + parseFloat(i.style.width), 0) }));
  assert.match(f.t, new RegExp(f.neu + " noch neu · 8 abgehakt")); assert.ok(Math.abs(f.breite - 100) < 0.5, "Balken ohne Lücke: " + f.breite);
  // Gemischt zur Klausur: nur ihre Wörter, auch wenn alle abgehakt sind. Nie gelernt, aber abgehakt = bereit
  const k = await page.evaluate(c => { const k = upcomingKL().find(x => !isVocabTest(x)); k.vokabel_lektionen = [colById(c).name]; bump(); return k.id; }, col); await start({ mode: "mixed", collection_id: undefined, exam_id: k });
  assert.deepEqual(await page.evaluate(c => TS.items.filter(i => i.vocab_id != null && cardById(i.vocab_id).collection_id !== c).length, col), 0, "keine Wörter aus anderen Fächern");
  assert.ok(await page.evaluate(c => { TS = null; tsSave(); cardsOf(c).forEach(v => Object.assign(v, { reps: 0, next_review_at: null, last_reviewed_at: null, status: "new" })); bump(); return collectionMastery(c) > 0.5; }, col), "abgehakt zählt für die Bereitschaft");
  // Tagesplan: Zahl sinkt mit einzelnen Haken, die Reihenfolge bleibt
  await offenZu(); await reif(); await page.evaluate(() => { upcomingKL().forEach(k => { k.vokabel_lektionen = []; }); bump(); }); const plan = () => page.evaluate(() => { const p = todayPlan(); return { titel: (p.items.find(i => i.kind === "vocab") || {}).title, done: (p.items.find(i => i.kind === "vocab") || {}).done, folge: p.items.map(i => i.key) }; }), p1 = await plan();
  await page.evaluate(c => fertigSetzen(cardsOf(c).slice(0, 5), true), col); const p2 = await plan(); assert.equal(parseInt(p1.titel) - parseInt(p2.titel), 5, p1.titel + " → " + p2.titel); assert.deepEqual(p2.folge, p1.folge);
  // Alles abgehakt: Der heute geschaffte Schritt bleibt als erledigt stehen, ohne Übung heute fällt er weg. Ein fälliges Wort wieder geöffnet: Er ist sofort wieder da
  await page.evaluate(() => { activeCols().forEach(c => sammlungFertigSetzen(c.id, true)); }); const p3 = await plan(); assert.deepEqual([p3.titel, p3.done], ["Vokabeln geübt", true]); await page.evaluate(() => { ES.sessions = ES.sessions.filter(s => s.mode !== "vocab"); localStorage.removeItem("lc_plan_" + todayISO()); bump(); }); assert.equal((await plan()).titel, undefined); await go(page, "#/spiele"); assert.match(await page.textContent("#view"), /Alle Wörter abgehakt/);
  await page.evaluate(c => fertigSetzen(cardsOf(c).slice(0, 1), false), col); assert.match((await plan()).titel, /^1 fällige Vokabel/); await page.evaluate(() => { activeCols().forEach(c => sammlungFertigSetzen(c.id, false)); });
  // Vokabeltest: Die Lernrunde fragt nur Offenes. Zuordnung mit einem abgehakten Wort entfällt
  const test = await page.evaluate(c => { const v = cardsOf(c); fertigSetzen(v.slice(0, 5), true); const k = upcomingKL()[0]; Object.assign(k, { thema: "Vokabeltest: Probe", description: "Vokabeltest", vokabel_lektionen: [colById(c).name], datum: addDays(todayISO(), 3) }); bump(); TS = null; startTraining({ mode: "test", exam_id: k.id, force: true }); return { zu: v.slice(0, 5).map(x => String(x.id)), dran: [...new Set(TS.items.map(i => String(i.vocab_id)))] }; }, col);
  assert.ok(test.dran.length > 0 && !test.dran.some(id => test.zu.includes(id)), JSON.stringify(test)); assert.deepEqual(await page.evaluate(c => { const v = cardsOf(c), m = Engine.makeMatching(v.slice(5, 8), "reverse"); TS.abgehakt = []; const vorher = entfallen(m); fertigSetzen([v[5]], true); return [vorher, entfallen(m)]; }, col), [false, true]);
  // Richtig beantwortet und dann abgehakt ist trotzdem „sofort richtig“
  assert.deepEqual(await page.evaluate(() => { const s = { index: 0, items: [{ vocab_id: "a" }], prog: { a: { need: 3, got: 1, wrong: 0 }, b: { need: 1, got: 0, wrong: 0 } } }; Engine.roundAfter(s, { vocab_id: "a" }, "known"); Engine.roundAfter(s, { vocab_id: "b" }, "known"); return [s.prog.a.echt, s.prog.b.echt]; }), [1, 0]);
  await page.evaluate(() => { TS = null; tsSave(); });
  // Auswahl aus dem Schnell-Check: Die Zusammenfassung zählt nur diese Wörter
  await offenZu(); const ids = await page.evaluate(c => cardsOf(c).slice(0, 2).map(v => String(v.id)), col); await start({ collection_id: undefined, ids, ref_col: col }); await page.waitForSelector("#va"); await playRoundUI(page); await page.waitForSelector(".done-mark"); assert.ok(!/noch etwas offen/.test(await page.textContent("#fxStage")), "Auswahl ist fertig"); assert.equal(await page.$("#sm_again"), null);
  await ctx.close();
});

await scenario("Vokabeln: Hat sich viel angesammelt, gibt es jeden Tag ein Paket mit 20 Wörtern", async () => {
  const b = new MockBackend(); for (let i = 0; i < 60; i++) b.db.vokabeln.push({ id: 500 + i, begriff: "le mot " + i, bedeutung: "das Wort " + i, sprache: "Unité 1", level: 2, next: "2026-01-01" });
  b.db.vokabeln.slice(-60).forEach(v => { v.interval_days = 2; v.reps = 2; v.next_review_at = "2026-01-01T00:00:00.000Z"; });
  const { ctx, page } = await open(b, { viewport: { width: 390, height: 800 } }); await login(page);
  await go(page, "#/vokabeln"); await page.waitForSelector(".vl-lang"); const t = await page.textContent("#view");
  assert.match(t, /Heute: 20 Wörter wiederholen/); assert.match(await page.textContent('[data-vlearn="fr"]'), /Paket für heute: 20 Wörter/, "derselbe Umfang auf dem großen Knopf");
  await page.click('[data-vlearn="fr"]'); await page.waitForFunction(() => TS && TS.status === "active"); assert.equal(await page.evaluate(() => new Set(TS.queue ? TS.queue.map(x => x.vocab_id) : TS.items.map(x => x.vocab_id)).size), 20, "die Runde hat genau 20 Wörter");
  await ctx.close();
});

await scenario("Rechenteile: Fehlerheft je Begriff, Noten nur einmal, Teilaufgaben, Checklisten-Namen, Ferien", async () => {
  const b = new MockBackend(); const { ctx, page } = await open(b, { now: "2026-12-22T18:00:00" }); await login(page);
  // Steht der Begriff nicht mehr im Kurs, gibt es keinen Knopf, der nichts tut
  await go(page, "#/fehler"); assert.ok(await page.evaluate(() => { const key = Object.keys(MK.GEN).find(k => FE_SAMMEL.test(k)); if (key) fehlerAdd({ src: "mathe", key, fach: "Testfach", prompt: "Alte Frage", answer: "gibt es nicht mehr", given: "?" }); return !!key; }), "Begriffe sind angemeldet");
  await go(page, "#/fehler?fach=Testfach"); const heft = await page.textContent("#view"); assert.ok(/Alte Frage/.test(heft) && /keine Übung mehr/.test(heft), heft.slice(0, 400));
  assert.equal(await page.$("[data-fepractice]"), null, "kein Knopf ohne Wirkung"); await page.click("[data-feok]"); await page.waitForSelector("[data-feok]", { state: "detached" });
  const r = await page.evaluate(() => {
    fehlerAdd({ src: "mathe", key: "x:beg_zelle", fach: "Biologie", prompt: "A?", answer: "Zellkern", given: "?" }); fehlerAdd({ src: "mathe", key: "x:beg_zelle", fach: "Biologie", prompt: "B?", answer: "Vakuole", given: "?" }); fehlerAdd({ src: "mathe", key: "x:beg_zelle", fach: "Biologie", prompt: "B?", answer: "Vakuole", given: "?" });
    const zwei = fehlerAll().map(e => [e.answer, e.n]); fehlerResolve("mathe", "x:beg_zelle", "Vakuole"); const eins = fehlerAll().map(e => e.answer);
    return { zwei, eins, noten: notenEinmal([{ id: 1, klausur_id: "k" }, { id: 2, klausur_id: "k" }, { id: 3 }, { id: 4 }]).map(n => n.id), neueste: [0, 1].map(d => { const z = [{ id: "a", klausur_id: "k", datum: "2026-11-10" }, { id: "b", klausur_id: "k", datum: "2026-11-24" }]; return notenEinmal(d ? z.reverse() : z).map(n => n.id).join(); }),
      zeit: ["08:15", "11:45–13:20", "5.–6. Stunde", ""].map(u => klZeit({ uhrzeit: u, description: "", thema: "" })),
      teile: [bkTeile("(a) eins (b) zwei (c) drei").length, bkTeile("Setze x (a) ein").length, bkTeile("f(x) = 2 und g(x) = 3").length],
      kurz: [ckKurz({ short: "Ich kann Null…", title: "Ich kann Nullstellen berechnen" }), ckKurz({ short: "Nullstellen", title: "Ich kann Nullstellen berechnen" })],
      frei: ["2026-12-22", "2026-12-23", "2027-01-06", "2027-01-07"].map(schulfrei), schule: naechsterSchultag().iso };
  });
  assert.deepEqual(r.zwei, [["Zellkern", 1], ["Vakuole", 2]], "jeder Begriff zählt für sich"); assert.deepEqual(r.eins, ["Zellkern"], "nur der richtig gelöste verschwindet");
  assert.deepEqual(r.noten, [2, 3, 4], "eine Klausur zählt nur einmal"); assert.deepEqual(r.neueste, ["b", "b"], "die neueste Zeile zählt, egal wie die Liste sortiert ist"); assert.deepEqual(r.zeit, ["08:15 Uhr", "11:45–13:20 Uhr", "5.–6. Stunde", ""], "die eingetragene Uhrzeit, nicht der Stundenbeginn"); assert.deepEqual(r.teile, [3, 1, 1]); assert.deepEqual(r.kurz, ["", "Nullstellen"], "abgeschnittene Namen fallen weg");
  assert.deepEqual(r.frei, ["", "Weihnachtsferien", "Weihnachtsferien", ""]); assert.equal(r.schule, "2027-01-07", "der nächste Schultag liegt nach den Ferien");
  await ctx.close();
});

/* ---------- Funde vom Gegenlesen (22.12.2026) ---------- */
const TERMIN = { id: "11111111-aaaa-4aaa-8aaa-0000000000b2" };
const aufgabenLinks = page => page.$$eval('#view a[href*="?a="]', x => [...new Set(x.map(a => a.getAttribute("href").split("?a=")[1]))].sort());

await scenario("Klausurtraining: Alle offenen Aufgaben stehen da, auch eine Woche vorher, ohne Klausur in der App und nach einer Verlegung", async () => {
  for (const [fall, tag, aendern] of [["eine Woche vorher", "05"], ["Klausur nicht in der App", "05", (r, k) => { r.klausur_id = ""; k.fach = "Kunst"; }], ["am Vortag", "11"]]) {
    const b = new MockBackend(); mitTraining(b, "2027-03-12", aendern);
    const { ctx, page } = await open(b, { viewport: { width: 390, height: 800 }, now: "2027-03-" + tag + "T16:00:00" }); await login(page);
    await go(page, "#/training/beispiel-bio"); await page.waitForSelector(".tr-hero"); assert.deepEqual(await aufgabenLinks(page), ["t1", "t2", "t3"], fall);
    assert.ok(!(await page.$$eval("#view h2, #view h3", x => x.some(h => h.nextElementSibling && /^H[23]$/.test(h.nextElementSibling.tagName)))), "keine leere Überschrift: " + fall); await ctx.close();
  }
  // In der App verlegt, im Kurs steht noch der alte Tag → überall zählt der neue
  const b = new MockBackend(); mitTraining(b, "2027-03-12", (r, k) => { k.datum = "2027-03-18"; });
  const { ctx, page } = await open(b, { viewport: { width: 390, height: 800 }, now: "2027-03-10T16:00:00" }); await login(page);
  for (const h of ["#/training/beispiel-bio", "#/buch/beispiel-bio"]) { await go(page, h); await page.waitForTimeout(200); const t = await page.textContent("#view"); assert.ok(!/12\. März|(^|\D)2\s*Tage|übermorgen/i.test(t) && /18\. März|8\s*Tage/.test(t), h + " nennt noch den alten Termin: " + t.slice(0, 200)); }
  assert.deepEqual(await page.evaluate(() => { const c = kursById("beispiel-bio"), p = kursPlan(c); return [p.at(-1).d, p.at(-1).title, p.length === c.plan.length, kursTag(c, "2027-03-11"), kursTag(c, "")]; }), ["2027-03-18", "Klausurtag", true, "2027-03-17", ""], "der Lernplan wandert mit, der letzte Tag bleibt der Klausurtag");
  // Zeitknöpfe funktionieren auch auf der Kurs-Seite
  await go(page, "#/kurs/beispiel-bio"); await page.waitForSelector('[data-runde="10"]'); await page.click('[data-runde="10"]'); await page.waitForSelector(".tr-sheet"); assert.match(await page.evaluate(() => location.hash), /^#\/training\/beispiel-bio\?a=/);
  await ctx.close();
});

await scenario("Klausurtraining: Hochzahl-Taste, Runde über Mitternacht, Ende der Runde beginnt oben", async () => {
  const b = new MockBackend(); mitTraining(b, "2027-03-12", r => { r.training.bloecke[0].aufgaben[0].teile[0].felder = [{ typ: "term", l: "f(x) =", a: "2*x^2+3" }]; });
  const { ctx, page } = await open(b, { viewport: { width: 390, height: 700 }, now: "2027-03-10T23:40:00" }); await login(page);
  await go(page, "#/training/beispiel-bio?a=t1"); await page.waitForSelector(".tr-feld input"); const inp = ".tr-feld input", hoch = '[data-ins="²"]';
  await page.fill(inp, "2"); await page.click(hoch); assert.equal(await page.inputValue(inp), "2x²", "nach einer Zahl kommt x²"); await page.fill(inp, "2x"); await page.click(hoch); assert.equal(await page.inputValue(inp), "2x²"); await page.fill(inp, "(x+1)"); await page.click(hoch); assert.equal(await page.inputValue(inp), "(x+1)²");
  await page.fill(inp, "2"); await page.click(hoch); await page.type(inp, "+3"); await page.click(".tr-pr"); await page.waitForSelector(".tr-teil.ok");
  await go(page, "#/training/beispiel-bio"); await page.waitForSelector('[data-runde="25"]'); await page.click('[data-runde="25"]'); await page.waitForSelector(".tr-sheet");
  await page.clock.setSystemTime(new Date("2027-03-11T00:20:00")); await page.evaluate(() => route()); assert.match(await page.textContent(".tr-cnt"), /Runde: 1 von/, "nach Mitternacht läuft die Runde weiter");
  await page.evaluate(() => { STELLEN.set("#/training/beispiel-bio", 900); }); for (let n = 0; n < 5 && !(await page.$(".tr-rende")); n++) { const h = await page.evaluate(() => location.hash); await page.click('[data-fertig="nochmal"]'); await page.waitForFunction(v => location.hash !== v, h); await page.waitForTimeout(100); }
  assert.ok(await page.$(".tr-rende"), "Zusammenfassung"); assert.equal(await page.evaluate(() => scrollY), 0, "das Ende der Runde ist zu sehen");
  await page.clock.setSystemTime(new Date("2027-03-11T09:00:00")); await page.evaluate(() => route()); assert.ok(!(await page.$(".tr-rende")), "am nächsten Morgen ist die alte Runde weg"); await ctx.close();
});

await scenario("Taschenrechner: Enter und Esc gelten nur dem Rechner, nicht der Aufgabe dahinter", async () => {
  const b = new MockBackend(); mitTraining(b, "2027-03-12"); const { ctx, page } = await open(b, { now: "2027-03-10T16:00:00" }); await login(page);
  await go(page, "#/training/beispiel-bio?a=t1"); await page.waitForSelector(".tr-sheet"); await page.evaluate(() => RECHNER.open()); await page.waitForSelector(".rk.on"); await page.fill(".rk-in", "2+3"); await page.press(".rk-in", "Enter");
  assert.match(await page.textContent(".rk"), /5/); await page.press(".rk-in", "Escape"); await page.waitForTimeout(200); assert.ok(!(await page.$(".rk.on")), "Rechner zu"); assert.match(await page.evaluate(() => location.hash), /a=t1/, "die Aufgabe bleibt offen");
  // Trainer: nach einer Antwort steht „Weiter“ bereit. Enter im Rechner darf es nicht auslösen
  await go(page, "#/dashboard"); await page.evaluate(() => startTraining({ mode: "vocab", direction: "forward", count: 5 })); await page.waitForFunction(() => TS && TS.status === "active"); await page.waitForTimeout(300); const wo = () => page.evaluate(() => TS.index + "/" + JSON.stringify(UI).length); const vorher = await wo();
  await page.evaluate(() => RECHNER.open()); await page.waitForSelector(".rk.on"); await page.click('.rk [data-k="7"]'); await page.keyboard.press("Enter"); await page.waitForTimeout(200); assert.equal(await wo(), vorher, "die Karte ist noch dieselbe"); await ctx.close();
});

await scenario("Tagesplan: Der Schritt „Vokabeln“ übt genau die angekündigten Wörter, Klausur-Wörter in einer Runde", async () => {
  const b = new MockBackend(); b.db.klausuren.length = 0; const wort = (id, deck, reps) => b.db.vokabeln.push(Object.assign({ id, begriff: "le mot " + id, bedeutung: "das Wort " + id, sprache: deck, level: reps ? 2 : 0, next: "2027-03-01" }, reps ? { interval_days: 2, reps: 2, next_review_at: "2027-03-01T00:00:00.000Z" } : {}));
  for (let i = 0; i < 40; i++) wort(600 + i, "Klausurwörter", i < 30); for (let i = 0; i < 45; i++) wort(700 + i, "Unité 9", true);
  b.db.klausuren.push(Object.assign({ fach: "Französisch", thema: "Unité 9", datum: "2027-03-20", themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: ["Klausurwörter"], topics_migrated: true }, TERMIN));
  const { ctx, page } = await open(b, { now: "2027-03-10T16:00:00" }); await login(page);
  const schritt = art => page.evaluate(a => { const i = todayPlan().items.find(x => x.kind === a); return i && { title: i.title, paket: i.paket }; }, art);
  const runde = async art => { await page.evaluate(a => startPlanItem(todayPlan().items.find(x => x.kind === a)), art); await page.waitForFunction(() => TS && TS.status === "active"); const r = await page.evaluate(() => { const ids = [...new Set(TS.items.map(x => String(x.vocab_id)))], plan = new Set(planCards().map(v => String(v.id))); return { n: ids.length, neu: ids.filter(i => Engine.isNew(cardById(i))).length, imPlan: ids.filter(i => plan.has(i)).length }; }); await page.evaluate(() => { tsFinish("abandoned"); }); await go(page, "#/dashboard"); return r; };
  const v = await schritt("vocab"), rv = await runde("vocab"); assert.equal(rv.n, v.paket, "so viele wie angekündigt: " + v.title); assert.equal(rv.imPlan, rv.n, "nur Karten aus dem Tagesplan, keine Klausur-Wörter");
  const e = await schritt("examvocab"), re = await runde("examvocab"), [neu, alt] = e.title.match(/\d+/g).map(Number); assert.deepEqual([re.neu, re.n - re.neu], [neu, alt], e.title); assert.equal(neu, 8, "neue Wörter werden nicht verdrängt"); assert.ok(neu + alt <= 25, "passt in eine Runde"); await ctx.close();
});

await scenario("Schule: Aufgabe für den ersten Tag nach den Ferien steht am letzten Schultag da, in den Ferien erst kurz vorher", async () => {
  const b = new MockBackend(); b.db.hausaufgaben = [{ id: "h9", aufgabe: "Atlas mitbringen", fach: "Erdkunde", faellig: "2027-01-07", dauer: 10, prio: "Mittel", done: false, typ: "hausaufgabe" }];
  const { ctx, page } = await open(b, { now: "2026-12-22T14:30:00" }); await login(page); const karte = () => page.textContent(".dsh-school"); const am = async t => { await page.clock.setSystemTime(new Date(t)); await page.evaluate(() => route()); await page.waitForTimeout(100); return karte(); };
  assert.match(await karte(), /Atlas mitbringen/, "letzter Schultag"); const f = await am("2026-12-28T12:00:00"); assert.ok(!/Atlas mitbringen/.test(f) && /1 weitere Aufgabe/.test(f), f); assert.match(await am("2027-01-04T12:00:00"), /Atlas mitbringen/, "drei Tage vorher"); await ctx.close();
});

await scenario("Noten: von Hand eingetragene Klausurnote wird mit der Klausur verbunden, Punkte-Knöpfe am iPad groß genug, Haken im Fenster", async () => {
  const b = new MockBackend(); b.db.klausuren.push(Object.assign({ fach: "Englisch", thema: "Short Stories", datum: "2026-10-13", themen: [], material: [], mitnehmen: [], punkte: null, vokabel_lektionen: [], topics_migrated: true, halbjahr: "EF.1" }, TERMIN));
  b.db.noten.push({ id: "n1", fach: "Englisch", art: "klausur", halbjahr: "EF.1", quartal: 2, punkte: 8, gewicht: 1, datum: "2026-11-24", notiz: "aus dem Gedächtnis", klausur_id: null });
  const { ctx, page } = await open(b, { viewport: { width: 820, height: 1180 }, now: "2026-12-21T16:00:00" }); await login(page);
  await page.evaluate(id => resultModal(klById(id)), TERMIN.id); await page.waitForSelector("#ptsel"); assert.equal(await page.textContent("#ptsel .on"), "8", "die eigene Eintragung ist schon gewählt"); await page.click('#ptsel [data-pt="9"]'); await page.click("#pt_save"); await page.waitForSelector(".modal", { state: "detached" }); await page.waitForTimeout(300);
  const n = b.db.noten.filter(x => x.fach === "Englisch" && x.art === "klausur"); assert.equal(n.length, 1, "eine Zeile statt zwei"); assert.deepEqual([n[0].punkte, n[0].klausur_id, n[0].datum], [9, TERMIN.id, "2026-10-13"]);
  await go(page, "#/noten"); await page.evaluate(() => { document.querySelector(".add-box").open = true; }); const w = await page.$$eval("[data-npt]", x => x.map(e => e.getBoundingClientRect().width)); assert.equal(w.length, 16); assert.ok(Math.min(...w) >= 40, "schmalster Knopf " + Math.min(...w));
  await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(100); const h = await page.$$eval("[data-npt]", x => x.map(e => e.getBoundingClientRect().width)); assert.ok(Math.min(...h) >= 40, "auch am Handy, schmalster " + Math.min(...h)); await page.setViewportSize({ width: 820, height: 1180 });
  // Freistunde oder Schulstunde öffnen: Der Haken erscheint sofort im Fenster
  await page.evaluate(() => { STATE.hw.forEach(h => { h.faellig = todayISO(); }); openModal("Test", hwRow(STATE.hw[0])); }); await page.click("#overlay [data-done]"); await page.waitForSelector("#overlay .check.done"); await page.click("#overlay [data-done]"); await page.waitForSelector("#overlay .check:not(.done)"); await ctx.close();
});

await scenario("Zwei Geräte und langsames Laden: kein Haken geht verloren", async () => {
  const b = new MockBackend(); mitTraining(b, "2027-03-12"); const now = "2027-03-10T16:00:00"; const A = await open(b, { now }), B = await open(b, { now }); await login(A.page); await login(B.page);
  await Promise.all([A, B].map(async (g, i) => { await go(g.page, "#/training/beispiel-bio?a=t" + (i + 1)); await g.page.waitForSelector(".tr-sheet"); })); await Promise.all([A, B].map(g => g.page.click('[data-fertig="nochmal"]')));
  assert.ok(await bisDb(b, "kurs_training", v => v && v["beispiel-bio:t1"] && v["beispiel-bio:t2"]), "beide Haken auf dem Server"); await A.page.evaluate(() => refreshData("test")); assert.ok(await A.page.evaluate(() => !!setting("kurs_training", {})["beispiel-bio:t2"]), "und der vom anderen Gerät kommt an"); await B.ctx.close();
  // Seite neu geöffnet, Netz langsam: Filip hakt schon ab, während im Hintergrund noch geladen wird
  const p = A.page; await p.waitForFunction(() => spZahl() === 0); b.langsam = 900; await p.reload(); await p.waitForFunction(() => typeof STATE !== "undefined" && STATE.loaded, null, { timeout: 15000 }); await p.evaluate(() => { setSetting("kurs_training", Object.assign({}, setting("kurs_training", {}), { "beispiel-bio:t3": { s: "ok", d: todayISO() } })); });
  await p.waitForTimeout(3500); assert.ok(await p.evaluate(() => !!setting("kurs_training", {})["beispiel-bio:t3"]), "auf dem Gerät noch da"); b.langsam = 0; assert.ok(await bisDb(b, "kurs_training", v => ["t1", "t2", "t3"].every(t => v["beispiel-bio:" + t])), "alle drei auf dem Server"); await A.ctx.close();
});

await scenario("Übungsrunde am kleinen iPhone: Nach „Weiter“ beginnt die nächste Frage oben", async () => {
  const b = new MockBackend(); mitTraining(b, "2027-03-12"); const { ctx, page } = await open(b, { viewport: { width: 375, height: 600 }, now: "2027-03-10T16:00:00" }); await login(page); await page.waitForFunction(() => STATE.loaded && kursById("beispiel-bio"));
  await page.evaluate(() => { mkStart("ku:beispiel-bio:zelle"); const k = "kd.beispiel-bio:quiz_zelle"; MKR.mode = "leicht"; MKR.items = [1, 2, 3].map(() => MK.make(k, 1)); MKR.i = 0; MKR.ui = {}; route(); }); await page.waitForSelector(".les-opt"); await page.waitForTimeout(150);
  await page.evaluate(() => { const o = MKR.items[0]; document.querySelectorAll(".les-opt")[o.opts.findIndex((_, i) => i !== o.answer)].click(); }); await page.click("#mk_check"); await page.waitForSelector("#mk_next"); await page.evaluate(() => window.scrollTo(0, 9999)); await page.click("#mk_next"); await page.waitForTimeout(200);
  assert.ok(await page.evaluate(() => { const r = document.querySelector(".mk-q").getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; }), "die Frage ist zu sehen"); await ctx.close();
});

await browser.close();
console.log(`\n${passed} bestanden, ${failed} fehlgeschlagen.`);
process.exit(failed ? 1 : 0);

// Unit-Tests der Lern-Engine · Ausführen: node --test tests/engine.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../js/engine.js");

const NOW = new Date("2026-10-02T18:00:00").getTime();
const DAY = E.DAY;

/* ---------- Antwortprüfung ---------- */
test("Antwort: Groß-/Kleinschreibung, Leerzeichen, Satzzeichen egal", () => {
  const v = E.answerVariants("Guten Tag");
  assert.equal(E.checkAnswer("  guten   TAG. ", v, "de").verdict, "correct");
});
test("Antwort: akzeptierte Alternativen (Komma, Semikolon, Schrägstrich, Alternativen-Feld)", () => {
  const v = E.answerVariants("gelingen, schaffen; erfolgreich sein", ["hinkriegen"]);
  for (const a of ["gelingen", "schaffen", "erfolgreich sein", "hinkriegen"]) assert.equal(E.checkAnswer(a, v, "de").verdict, "correct", a);
  assert.equal(E.checkAnswer("versuchen", v, "de").verdict, "wrong");
});
test("Antwort: Klammerinhalt ist optional", () => {
  const v = E.answerVariants("die Zukunft (Zeit)");
  assert.equal(E.checkAnswer("die Zukunft", v, "de").verdict, "correct");
  assert.equal(E.checkAnswer("die Zukunft Zeit", v, "de").verdict, "correct");
});
test("Antwort: fehlender deutscher Artikel = fast richtig, falscher französischer Artikel = falsch", () => {
  assert.equal(E.checkAnswer("Zukunft", E.answerVariants("die Zukunft"), "de").verdict, "almost");
  assert.equal(E.checkAnswer("le gare", E.answerVariants("la gare"), "fr").verdict, "wrong");
  assert.equal(E.checkAnswer("la gare", E.answerVariants("la gare"), "fr").verdict, "correct");
});
test("Antwort Französisch: Artikel fehlt = falsch, gleiches Geschlecht (une/la, un/le, des/les) = richtig", () => {
  assert.equal(E.checkAnswer("casquette", E.answerVariants("une casquette"), "fr").verdict, "wrong");
  assert.equal(E.checkAnswer("la casquette", E.answerVariants("une casquette"), "fr").verdict, "correct");
  assert.equal(E.checkAnswer("le casquette", E.answerVariants("une casquette"), "fr").verdict, "wrong");
  assert.equal(E.checkAnswer("le short", E.answerVariants("un short"), "fr").verdict, "correct");
  assert.equal(E.checkAnswer("les chaussures", E.answerVariants("des chaussures"), "fr").verdict, "correct");
  assert.equal(E.checkAnswer("un anorak", E.answerVariants("l'anorak"), "fr").verdict, "correct");
  assert.equal(E.checkAnswer("des anorak", E.answerVariants("l'anorak"), "fr").verdict, "wrong");
});
test("Antwort: englisches „to“ beim Verb ist optional", () => {
  assert.equal(E.checkAnswer("resolve", E.answerVariants("to resolve"), "en").verdict, "correct");
});
test("Antwort: fehlende Akzente und kleine Tippfehler = fast richtig", () => {
  assert.equal(E.checkAnswer("reussir", E.answerVariants("réussir"), "fr").verdict, "almost");
  assert.equal(E.checkAnswer("Bahnhoof", E.answerVariants("der Bahnhof"), "de").verdict, "wrong", "Artikel fehlt UND Tippfehler → nicht großzügig");
  assert.equal(E.checkAnswer("der Bahnhoof", E.answerVariants("der Bahnhof"), "de").verdict, "almost");
});
test("Antwort: kurze Wörter ohne Tippfehler-Toleranz, leere Antwort falsch", () => {
  assert.equal(E.checkAnswer("bon", E.answerVariants("bin"), "fr").verdict, "wrong");
  assert.equal(E.checkAnswer("", E.answerVariants("bonjour"), "fr").verdict, "wrong");
});
test("Antwort: typografische Apostrophe werden vereinheitlicht", () => {
  assert.equal(E.checkAnswer("l’avenir", E.answerVariants("l'avenir"), "fr").verdict, "correct");
});

/* ---------- Spaced Repetition ---------- */
test("SRS (FSRS): richtig verlängert die Abstände über die Tage, falsch setzt zurück", () => {
  let c = { reps: 0, interval_days: 0, last_reviewed_at: null };
  let t = NOW; const gaps = [];
  for (let i = 0; i < 4; i++) { c = Object.assign(c, E.srsSchedule(c, "correct", t)); const g = E.calDays(t, new Date(c.next_review_at).getTime()); gaps.push(g); t = new Date(c.next_review_at).getTime() + 9 * 3600e3; }
  assert.ok(gaps.every((g, i) => i === 0 || g > gaps[i - 1]), "wachsende Abstände: " + gaps);
  assert.equal(c.correct_count, 4); assert.equal(c.reps, 4);
  const S = c.interval_days, D = c.ease;
  c = Object.assign(c, E.srsSchedule(c, "wrong", t));
  assert.ok(c.interval_days < S / 2, "Stabilität bricht ein"); assert.ok(c.ease > D, "Wort gilt als schwerer");
  assert.equal(c.reps, 0); assert.equal(c.lapses, 1); assert.equal(c.incorrect_count, 1);
  assert.equal(new Date(c.next_review_at).getTime(), t + 10 * 60000, "falsch → in 10 Minuten wieder fällig");
});
test("SRS: Fälligkeit liegt auf Tagesbeginn, Lernstand folgt der Stabilität", () => {
  const r = E.srsSchedule({ reps: 0, last_reviewed_at: null }, "correct", NOW);
  assert.equal(new Date(r.next_review_at).getHours(), 0);
  assert.equal(r.mastery, E.masteryFromInterval(r.interval_days));
  assert.equal(E.masteryFromInterval(0), 0); assert.equal(E.masteryFromInterval(7), 60); assert.equal(E.masteryFromInterval(90), 100);
  assert.equal(E.stageOf({ reps: 0 }).key, "new");
  assert.equal(E.stageOf(Object.assign({ last_reviewed_at: "x" }, r)).key, "learning");
  assert.equal(E.stageOf({ reps: 5, last_reviewed_at: "x", interval_days: 40, ease: 14, last_result: "correct" }).key, "long");
});
test("SRS: Warteschlange – fällige (zuletzt falsche zuerst) vor neuen, Limit für neue", () => {
  const cards = [
    { id: 1, reps: 2, last_reviewed_at: "x", next_review_at: new Date(NOW - 3 * DAY).toISOString(), last_result: "correct" },
    { id: 2, reps: 0, last_reviewed_at: "x", next_review_at: new Date(NOW - 1 * DAY).toISOString(), last_result: "wrong" },
    { id: 3, reps: 4, last_reviewed_at: "x", next_review_at: new Date(NOW + 5 * DAY).toISOString() },
    ...Array.from({ length: 15 }, (_, i) => ({ id: 10 + i, reps: 0 }))
  ];
  const q = E.buildVocabQueue(cards, { now: NOW, limit: 20 });
  assert.deepEqual(q.slice(0, 2).map(c => c.id), [2, 1]);
  assert.ok(!q.some(c => c.id === 3), "nicht fällige Karte bleibt draußen");
  assert.equal(q.filter(c => c.id >= 10).length, E.SRS.newPerSession);
  const err = E.buildVocabQueue(cards, { now: NOW, mode: "errors" });
  assert.deepEqual(err.map(c => c.id), [2]);
});

/* ---------- Session & Timer ---------- */
test("Timer: zeitbasiert, Pausen zählen nicht, Reload-sicher", () => {
  const s = E.createSession({ mode: "exam", items: [{ key: "a" }, { key: "b" }], timeLimitS: 45 * 60, now: NOW });
  assert.equal(E.remainingMs(s, NOW + 5 * 60000), 40 * 60000);
  E.pause(s, NOW + 5 * 60000);
  assert.equal(E.remainingMs(s, NOW + 30 * 60000), 40 * 60000, "während der Pause steht die Zeit");
  const restored = JSON.parse(JSON.stringify(s));                       // wie nach einem Reload aus localStorage
  E.resume(restored, NOW + 30 * 60000);
  assert.equal(E.remainingMs(restored, NOW + 35 * 60000), 35 * 60000);
  assert.equal(E.isExpired(restored, NOW + 71 * 60000), true);
});
test("Session: Abschluss nach Ablauf endet am Zeitlimit; Auswertung zählt nur erste Versuche", () => {
  const s = E.createSession({ mode: "vocab", items: [{ key: "a", kind: "vocab" }, { key: "b", kind: "vocab" }], timeLimitS: 600, now: NOW });
  E.recordAnswer(s, { result: 0 }, NOW + 1000); E.requeue(s, 1); E.advance(s);
  E.recordAnswer(s, { result: 1 }, NOW + 2000); E.advance(s);
  E.recordAnswer(s, { result: 1 }, NOW + 3000); E.advance(s);   // Wiederholung von a
  assert.equal(s.items.length, 3);
  E.finish(s, NOW + 3600 * 1000);
  const sum = E.summary(s, NOW + 3600 * 1000);
  assert.equal(sum.total, 2); assert.equal(sum.correct, 1); assert.equal(sum.wrong, 1); assert.equal(sum.score, 0.5);
  assert.equal(sum.activeSeconds, 600, "Zeit endet am Limit");
  assert.equal(s.status, "completed");
  E.finish(s, NOW + 7200 * 1000, "abandoned"); assert.equal(s.status, "completed", "abgeschlossene Session bleibt abgeschlossen");
});

/* ---------- Mastery ---------- */
const ev = (daysAgo, result, type = "exercise_correct", difficulty = 2) => ({ type, result, difficulty, created_at: new Date(NOW - daysAgo * DAY).toISOString() });
test("Mastery: ohne Daten null, wenige Versuche vorsichtig, viele Versuche voll", () => {
  assert.equal(E.subtopicMastery([], NOW).score, null);
  assert.equal(E.subtopicMastery([ev(0, 1)], NOW).score, 25);
  assert.equal(E.subtopicMastery([ev(0, 1), ev(0, 1), ev(0, 1), ev(0, 1)], NOW).score, 100);
});
test("Mastery: neuere Ergebnisse zählen mehr", () => {
  const improving = E.subtopicMastery([ev(0, 1), ev(0, 1), ev(1, 0), ev(1, 0)], NOW).score;
  const worsening = E.subtopicMastery([ev(0, 0), ev(0, 0), ev(1, 1), ev(1, 1)], NOW).score;
  assert.ok(improving > 50 && worsening < 50, improving + " / " + worsening);
});
test("Mastery: Vergessen nach Pause, Fehler der letzten 14 Tage gezählt", () => {
  const fresh = E.subtopicMastery([ev(1, 1), ev(1, 1), ev(1, 1), ev(1, 0)], NOW);
  const old = E.subtopicMastery([ev(13, 1), ev(13, 1), ev(13, 1), ev(13, 0)], NOW);
  assert.ok(old.score < fresh.score); assert.ok(old.explanation.some(x => /nicht geübt/.test(x)));
  assert.equal(fresh.recentErrors, 1);
});
test("Bereitschaft: null ohne Übung, sonst gewichteter Ø inkl. ungeübter Themen", () => {
  const subs = [{ id: "a", priority: 2 }, { id: "b", priority: 2 }];
  assert.equal(E.examReadiness(subs, () => null).score, null);
  const r = E.examReadiness(subs, id => id === "a" ? 80 : null);
  assert.equal(r.score, 40); assert.equal(r.withData, 1); assert.equal(r.total, 2);
});

/* ---------- Lernplan ---------- */
test("Planer: schwache Themen der nahen Prüfung vor starken; Prüfungsnähe zählt", () => {
  const exams = { e1: { id: "e1", fach: "Englisch", datum: E.isoDay(NOW + 8 * DAY), punkte: null }, e2: { id: "e2", fach: "Deutsch", datum: E.isoDay(NOW + 40 * DAY), punkte: null } };
  const topics = { t1: { id: "t1", exam_id: "e1", title: "Short Story", priority: 2 }, t2: { id: "t2", exam_id: "e2", title: "Gespräch", priority: 2 } };
  const subs = [{ id: "np", topic_id: "t1", title: "Narrative Perspective", difficulty: 2 }, { id: "str", topic_id: "t1", title: "Structure", difficulty: 2 }, { id: "g", topic_id: "t2", title: "Sprechakte", difficulty: 2 }];
  const m = { np: { score: 42, attempts: 6, recentErrors: 3, daysSince: 1 }, str: { score: 83, attempts: 6, recentErrors: 0, daysSince: 1 }, g: { score: 42, attempts: 6, recentErrors: 3, daysSince: 1 } };
  const p = E.prioritize({ now: NOW, subtopics: subs, topicById: id => topics[id], examById: id => exams[id], masteryOf: id => m[id] });
  const score = id => p.find(x => x.subtopic.id === id).score;
  assert.equal(p[0].subtopic.id, "np", "schwach + nahe Prüfung zuerst");
  assert.ok(score("np") > 2 * score("g"), "gleiche Schwäche, aber Prüfung erst in 40 Tagen → deutlich später");
  assert.ok(score("np") > score("str"), "gleiche Prüfung, sicheres Thema → später");
  assert.ok(p[0].reasons.includes("Prüfung in 8 Tagen"));
});
test("Tagesplan: Budget wird eingehalten, Vokabeln zuerst", () => {
  const pri = [1, 2, 3, 4, 5].map(i => ({ subtopic: { id: "s" + i, title: "S" + i }, topic: { title: "T" }, exam: { fach: "Englisch" }, days: 8, score: 0.5, reasons: [] }));
  const plan = E.dailyPlan({ budgetMin: 30, vocabDue: [{ name: "Unité 4", count: 25 }], priorities: pri, troubleCount: 3 });
  assert.equal(plan.items[0].kind, "vocab"); assert.equal(plan.items[0].minutes, 10);
  assert.ok(plan.planned <= 30, String(plan.planned));
});

/* ---------- Übungen ---------- */
test("Übungen: Multiple Choice, Zuordnung, Übersetzung", () => {
  assert.equal(E.checkExercise({ type: "multiple_choice", options: ["a", "b"], correct_index: 1 }, 1).result, 1);
  assert.equal(E.checkExercise({ type: "matching", options: [["a", "1"], ["b", "2"]] }, [0, 0]).result, 0.5);
  assert.equal(E.checkExercise({ type: "translation", expected_answer: "the house" }, "The house.").result, 1);
  assert.equal(E.checkExercise({ type: "translation", expected_answer: "the house is big" }, "the home is large").result, null, "lange Sätze nicht automatisch als falsch werten");
  assert.equal(E.checkExercise({ type: "free_text" }, "...").result, null);
  assert.equal(E.withHints(1, 2), 0.7);
});
test("Lernrichtung: Abfrage folgt der gewählten Richtung", () => {
  const card = { id: 1, begriff: "bonjour", bedeutung: "guten Tag", source_language: "fr", target_language: "de" };
  assert.equal(E.vocabSides(card, "forward").prompt, "bonjour");
  const rev = E.vocabSides(card, "reverse");
  assert.equal(rev.prompt, "guten Tag"); assert.equal(rev.lang, "fr");
  assert.equal(E.checkAnswer("Bonjour", rev.answers, rev.lang).verdict, "correct");
});
test("Vokabel-Übungsformen: MC enthält genau eine richtige Antwort", () => {
  const pool = ["a", "b", "c", "d", "e"].map((x, i) => ({ id: i, begriff: x, bedeutung: x.toUpperCase() }));
  const mc = E.makeMC(pool[0], pool, "forward", () => 0.3);
  assert.equal(mc.options.length, 4); assert.equal(mc.options[mc.correct_index], "A");
});
test("Sprache aus Sammlungsnamen (Altdaten)", () => {
  assert.equal(E.guessLanguage("Unité 1"), "fr");
  assert.equal(E.guessLanguage("Leçon 3"), "fr");
  assert.equal(E.guessLanguage("Unit 4"), "en");
  assert.equal(E.guessLanguage("Unit4"), "en");
  assert.equal(E.guessLanguage("Englisch"), "en");
  assert.equal(E.guessLanguage("Mathe-Begriffe"), null);
});
test("Streak: zählt Tage in Folge, heute optional", () => {
  const days = [0, 1, 2, 4].map(d => E.isoDay(NOW - d * DAY));
  assert.equal(E.streak(days, NOW), 3);
  assert.equal(E.streak(days.slice(1), NOW), 2);
});

/* ---------- Vokabeltest ---------- */
const tcard = (id, o) => Object.assign({ id, begriff: "w" + id, bedeutung: "b" + id, reps: 0, last_reviewed_at: null, next_review_at: null, last_result: null }, o || {});
test("Vokabeltest: neue Karten werden bis zum Vortag verteilt", () => {
  assert.equal(E.testNewQuota(42, 4), 14);   // Sa–Mo je 14, Di nur Wiederholung
  assert.equal(E.testNewQuota(42, 1), 42);   // morgen Test → alles heute
  assert.equal(E.testNewQuota(42, 0), 42);
  assert.equal(E.testNewQuota(0, 4), 0);
});
test("Vokabeltest: Warteschlange = fällige (falsche zuerst) + Tagesanteil neuer Karten", () => {
  const cards = [];
  for (let i = 0; i < 30; i++) cards.push(tcard(i));
  cards.push(tcard("d1", { reps: 1, last_reviewed_at: NOW - DAY, next_review_at: new Date(NOW - 3600e3).toISOString(), last_result: "correct" }));
  cards.push(tcard("d2", { reps: 0, last_reviewed_at: NOW - DAY, next_review_at: new Date(NOW - 60e3).toISOString(), last_result: "wrong" }));
  cards.push(tcard("later", { reps: 1, last_reviewed_at: NOW - 3600e3, next_review_at: new Date(NOW + DAY).toISOString(), last_result: "correct" }));
  const q = E.testQueue(cards, { now: NOW, daysLeft: 4 });
  assert.equal(q[0].id, "d2"); assert.equal(q[1].id, "d1");
  assert.equal(q.length, 2 + 10);
  assert.ok(!q.some(c => c.id === "later"));
});
test("Vokabeltest: am letzten Tag kommt jede Karte dran, die heute noch nicht abgefragt wurde", () => {
  const cards = [
    tcard("sec", { reps: 2, last_reviewed_at: NOW - 2 * DAY, next_review_at: new Date(NOW + DAY).toISOString(), last_result: "correct" }),
    tcard("weak", { reps: 1, last_reviewed_at: NOW - 2 * DAY, next_review_at: new Date(NOW + DAY).toISOString(), last_result: "almost" }),
    tcard("done", { reps: 2, last_reviewed_at: NOW - 60e3, next_review_at: new Date(NOW + DAY).toISOString(), last_result: "correct" }),
    tcard("neu")
  ];
  const ids = E.testQueue(cards, { now: NOW, daysLeft: 1 }).map(c => c.id);
  assert.deepEqual(ids, ["neu", "weak", "sec"]);
});
test("Vokabeltest: Bereitschaft = Anteil der Karten, die 2× hintereinander richtig waren", () => {
  const s = E.testStatus([tcard(1, { reps: 2, last_reviewed_at: NOW, last_result: "correct" }), tcard(2, { reps: 1, last_reviewed_at: NOW, last_result: "correct" }), tcard(3, { reps: 0, last_reviewed_at: NOW, last_result: "wrong" }), tcard(4)]);
  assert.deepEqual([s.total, s.secure, s.seen, s.unseen, s.wrong, s.score], [4, 1, 3, 1, 1, 25]);
  assert.equal(E.testStatus([tcard(1)]).score, null);
});
test("Vokabeltest: Wiederholung spätestens am Tag vor dem Test, frühestens morgen", () => {
  const testDay = "2026-10-07";
  const far = new Date(E.startOfDay(NOW) + 10 * DAY).toISOString();
  assert.equal(new Date(E.testCap(far, testDay, NOW)).getTime(), E.startOfDay(new Date("2026-10-07T00:00:00").getTime()) - DAY);
  const soon = new Date(E.startOfDay(NOW) + DAY).toISOString();
  assert.equal(E.testCap(soon, testDay, NOW), soon);
  const tomorrowTest = new Date(E.startOfDay(NOW) + DAY);
  assert.equal(new Date(E.testCap(far, tomorrowTest.getTime(), NOW)).getTime(), E.startOfDay(NOW) + DAY);
});
test("Liste einfügen: übliche Trenner, Nummerierung, Bindestriche im Wort bleiben", () => {
  const r = E.parseVocabList("1. la gare – der Bahnhof\nest-ce que\tFrageformel\npeut-être = vielleicht\nréussir ; gelingen; schaffen\n• le copain / la copine - der Freund / die Freundin\n\nnur ein Wort");
  assert.deepEqual(r.items.map(x => x.begriff), ["la gare", "est-ce que", "peut-être", "réussir", "le copain / la copine"]);
  assert.deepEqual(r.items.map(x => x.bedeutung), ["der Bahnhof", "Frageformel", "vielleicht", "gelingen; schaffen", "der Freund / die Freundin"]);
  assert.deepEqual(r.skipped, ["nur ein Wort"]);
});

/* ---------- FSRS-6 gegen die Referenz-Implementierung (py-fsrs) ---------- */
test("FSRS-6: Stabilität, Schwierigkeit und Intervall stimmen mit py-fsrs überein", () => {
  const ref = require("./fsrs-reference.json");
  let n = 0;
  ref.cases.forEach((steps, ci) => {
    let mem = null;
    steps.forEach((st, i) => {
      mem = E.fsrsStep(mem, st.g, st.gap);
      assert.ok(Math.abs(mem.S - st.S) < 1e-6 * Math.max(1, st.S), `Fall ${ci} Schritt ${i}: S ${mem.S} ≠ ${st.S}`);
      assert.ok(Math.abs(mem.D - st.D) < 1e-6, `Fall ${ci} Schritt ${i}: D ${mem.D} ≠ ${st.D}`);
      assert.equal(Math.min(365, Math.max(1, Math.round(E.fsrsInterval(mem.S)))), Math.min(365, st.ivl));
      n++;
    });
  });
  assert.ok(n > 150);
});
test("FSRS-6: nach S Tagen 90 % Abrufwahrscheinlichkeit", () => {
  assert.ok(Math.abs(E.fsrsRetrievability(10, 10) - 0.9) < 1e-9);
  assert.ok(E.fsrsRetrievability(20, 10) < 0.9 && E.fsrsRetrievability(5, 10) > 0.9);
});
test("FSRS-Planung: falsch = in 10 Minuten wieder, richtig = ganze Tage, Obergrenze für Tests", () => {
  const card = { reps: 0, last_reviewed_at: null };
  const ok = E.srsSchedule(card, "correct", NOW);
  assert.equal(ok.interval_days, 2.31); assert.equal(new Date(ok.next_review_at).getTime(), E.startOfDay(NOW) + 2 * DAY);
  assert.ok(ok.ease >= 10, "FSRS-Kennzeichnung");
  const bad = E.srsSchedule(Object.assign({}, card, ok), "wrong", NOW + 2 * DAY);
  assert.equal(new Date(bad.next_review_at).getTime(), NOW + 2 * DAY + 10 * 60000);
  assert.equal(bad.lapses, 1); assert.equal(bad.reps, 0);
  const capped = E.srsSchedule(Object.assign({}, card, ok), "correct", NOW + 2 * DAY, { cap: E.startOfDay(NOW) + 3 * DAY });
  assert.equal(new Date(capped.next_review_at).getTime(), E.startOfDay(NOW) + 3 * DAY);
  const retry = E.srsSchedule(Object.assign({}, card, bad), "correct", NOW + 2 * DAY + 600000, { retry: true });
  assert.equal(retry.correct_count, bad.correct_count, "Wiederholung in der Runde zählt nicht doppelt");
});
test("FSRS: alte SM-2-Karten werden sinnvoll übernommen", () => {
  const m = E.memoryOf({ reps: 3, last_reviewed_at: "2026-09-01", interval_days: 12, ease: 2.5, last_result: "correct" });
  assert.equal(m.S, 12); assert.ok(m.D > 4 && m.D < 6);
});

/* ---------- Lernrunde (Successive Relearning) ---------- */
function playRound(cards, answers) {
  const r = E.buildRound(cards, { direction: "reverse" });
  const s = E.createSession({ mode: "vocab", items: r.items, now: NOW }); s.prog = r.prog;
  const log = [];
  let guard = 0;
  while (s.index < s.items.length && guard++ < 500) {
    const it = E.current(s);
    if (it.kind === "vocab_study") { log.push("S" + it.vocab_id); E.roundAfter(s, it, "studied"); }
    else { const ok = answers(it, log); log.push((ok ? "+" : "-") + it.vocab_id); E.roundAfter(s, it, ok ? "correct" : "wrong"); }
    E.advance(s);
  }
  return { s, log };
}
test("Lernrunde: neues Wort = ansehen, dann 3× richtig mit wachsendem Abstand; Runde endet", () => {
  const cards = [tcard("n1"), tcard("r1", { reps: 2, last_reviewed_at: "x" }), tcard("r2", { reps: 2, last_reviewed_at: "x" })];
  const { s, log } = playRound(cards, () => true);
  assert.equal(log.filter(x => x === "+n1").length, 3, "neues Wort 3× abgerufen");
  assert.equal(log.filter(x => x === "+r1").length, 1, "Wiederholung 1×");
  assert.ok(log.indexOf("Sn1") < log.indexOf("+n1"), "erst ansehen, dann abrufen");
  assert.deepEqual(E.roundProgress(s), { need: 5, got: 5, left: 0, words: 3, doneWords: 3 });
});
test("Lernrunde: Fehler → später erneut aus dem Kopf, mit Abstand, bis richtig", () => {
  const cards = Array.from({ length: 10 }, (_, i) => tcard("r" + i, { reps: 2, last_reviewed_at: "x" }));
  let firstTry = true;
  const { s, log } = playRound(cards, it => { if (it.vocab_id === "r0" && firstTry) { firstTry = false; return false; } return true; });
  const i1 = log.indexOf("-r0"), i2 = log.indexOf("+r0");
  assert.ok(i2 - i1 >= 6, "Wiederholung erst nach mehreren anderen Karten: " + (i2 - i1));
  assert.equal(s.prog.r0.wrong, 1); assert.equal(E.roundProgress(s).left, 0);
});
test("Korrektur: falsche Buchstaben werden markiert", () => {
  const parts = E.diffParts("reusir", "réussir");
  assert.equal(parts.map(p => p.text).join(""), "réussir");
  assert.deepEqual(parts.filter(p => !p.ok).map(p => p.text), ["é", "s"]);
  assert.deepEqual(E.diffParts("", "la gare"), [{ text: "la gare", ok: false }]);
});
test("Vokabeltest: erwartete Trefferquote = Abrufwahrscheinlichkeit am Testtag", () => {
  const testDay = NOW + 4 * DAY;
  const fresh = E.srsSchedule({ reps: 0 }, "correct", NOW);
  const strong = { reps: 5, last_reviewed_at: new Date(NOW).toISOString(), interval_days: 60, ease: 13, last_result: "correct" };
  const s = E.testStatus([Object.assign({ id: 1 }, fresh), Object.assign({ id: 2 }, strong), tcard(3)], testDay);
  assert.equal(s.secure, 1, "nur das stabile Wort sitzt sicher");
  const exp = Math.round((E.recallProbability(fresh, testDay) + E.recallProbability(strong, testDay)) / 3 * 100);
  assert.equal(s.expected, exp); assert.ok(s.expected > 50 && s.expected < 70, s.expected);
});

/* ---------- Klausur-Fahrplan ---------- */
const kinds = o => E.examRoadmap(o).map(s => s.kind);
test("Fahrplan: eine Woche vorher, ohne Themen → festlegen, üben, Probeklausur 4 Tage vorher, nacharbeiten, Vortag locker", () => {
  assert.deepEqual(kinds({ daysLeft: 7, hasTopics: false, mockDoneDaysAgo: null }),
    ["setup", "learn", "learn", "learn", "mock", "review", "learn", "final", "exam"]);
});
test("Fahrplan: wenig Zeit → Probeklausur sofort; am Vortag keine mehr", () => {
  assert.deepEqual(kinds({ daysLeft: 3, hasTopics: true, mockDoneDaysAgo: null }), ["mock", "review", "final", "exam"]);
  assert.deepEqual(kinds({ daysLeft: 2, hasTopics: true, mockDoneDaysAgo: null }), ["mock", "final", "exam"]);
  assert.deepEqual(kinds({ daysLeft: 1, hasTopics: true, mockDoneDaysAgo: null }), ["final", "exam"]);
});
test("Fahrplan: Probeklausur geschrieben → am nächsten Tag nacharbeiten, keine zweite", () => {
  assert.deepEqual(kinds({ daysLeft: 3, hasTopics: true, mockDoneDaysAgo: 1, reviewDone: false }), ["review", "learn", "final", "exam"]);
  assert.deepEqual(kinds({ daysLeft: 3, hasTopics: true, mockDoneDaysAgo: 1, reviewDone: true }), ["learn", "learn", "final", "exam"]);
  assert.ok(!E.examRoadmap({ daysLeft: 6, hasTopics: true, mockDoneDaysAgo: 0 }).some(s => s.kind === "mock" && s.day > 0), "keine zweite Probeklausur");
});
test("Fahrplan: Probeklausur heute geschrieben → heute abgehakt, morgen nacharbeiten", () => {
  assert.deepEqual(kinds({ daysLeft: 4, hasTopics: true, mockDoneDaysAgo: 0, reviewDone: false }), ["mock", "review", "learn", "final", "exam"]);
});
test("Lernrunde beide Richtungen: jedes Wort in beide Richtungen richtig, sonst nicht fertig", () => {
  const cards = [tcard("n1"), tcard("r1", { reps: 2, last_reviewed_at: "x" }), tcard("r2", { reps: 2, last_reviewed_at: "x" })];
  const r = E.buildRound(cards, { direction: "both" });
  const s = E.createSession({ mode: "vocab", items: r.items, now: NOW }); s.prog = r.prog;
  const seen = {}; let guard = 0;
  while (s.index < s.items.length && guard++ < 200) {
    const it = E.current(s);
    assert.ok(it.direction === "forward" || it.direction === "reverse", "immer konkrete Richtung");
    if (it.kind === "vocab_study") E.roundAfter(s, it, "studied");
    else { (seen[it.vocab_id] = seen[it.vocab_id] || new Set()).add(it.direction); E.roundAfter(s, it, "correct"); }
    E.advance(s);
  }
  for (const id of ["n1", "r1", "r2"]) assert.equal(seen[id].size, 2, id + " in beide Richtungen abgefragt");
  assert.equal(E.roundProgress(s).left, 0);
});

/* ---------- Leichte Wörter / „Kann ich schon“ ---------- */
test("Sehr leichte Wörter werden erkannt, normale nicht", () => {
  const c = (b, m) => ({ begriff: b, bedeutung: m, source_language: "fr" });
  for (const [b, m] of [["bonjour", "guten Tag"], ["cool", "cool"], ["moderne", "modern"], ["élégant / élégante", "elegant"], ["beige", "beige"], ["orange", "orange"], ["Merci", "danke"]]) assert.ok(E.isTrivial(c(b, m)), b);
  for (const [b, m] of [["le pantalon", "die Hose"], ["classique", "klassisch"], ["le prix", "der Preis"], ["chic", "schick"], ["rose", "rosa"], ["acheter", "kaufen"]]) assert.ok(!E.isTrivial(c(b, m)), b);
});
test("Kann ich schon: Langzeit, nächste Kontrolle in 60 Tagen", () => {
  const p = E.markKnown({ reps: 0 }, NOW);
  assert.equal(p.interval_days, 60); assert.equal(E.stageOf(Object.assign({ last_reviewed_at: "x" }, p)).key, "long");
  assert.equal(new Date(p.next_review_at).getTime(), E.startOfDay(NOW) + 60 * DAY);
});
test("Lernrunde: „Kenne ich schon“ beendet das Wort sofort, ohne weitere Abfragen", () => {
  const cards = [tcard("n1"), tcard("n2")];
  const r = E.buildRound(cards, { direction: "forward" });
  const s = E.createSession({ mode: "vocab", items: r.items, now: NOW }); s.prog = r.prog;
  let guard = 0; const asked = [];
  while (s.index < s.items.length && guard++ < 100) {
    const it = E.current(s);
    if (it.kind === "vocab_study") E.roundAfter(s, it, it.vocab_id === "n1" ? "known" : "studied");
    else { asked.push(it.vocab_id); E.roundAfter(s, it, "correct"); }
    E.advance(s);
  }
  assert.ok(!asked.includes("n1")); assert.ok(asked.includes("n2"));
  assert.equal(E.roundProgress(s).left, 0);
});

/* ---------- Französisch: Konjugation & Pronomen ---------- */
const G = require("../js/fr-grammar.js");
test("Konjugation: j' vor Vokal, Stamm + Endung, Sonderformen", () => {
  const t = G.tasks(["acheter", "porter", "aller", "avoir", "coûter"]);
  const find = (verb, fr) => t.find(x => x.verb === verb && x.pr.fr === fr);
  assert.equal(find("acheter", "je").answer, "j'achète");
  assert.equal(find("acheter", "nous").answer, "nous achetons");
  assert.equal(find("porter", "je").answer, "je porte");
  assert.equal(find("aller", "ils").answer, "ils vont");
  assert.equal(find("avoir", "je").answer, "j'ai");
  assert.equal(find("acheter", "on").answer, "on achète");
  assert.ok(!find("coûter", "je"), "je coûte gibt es nicht als Aufgabe");
  assert.deepEqual(G.split("acheter", 3), { stem: "achet", ending: "ons", form: "achetons" });
  assert.equal(G.split("acheter", 0).stem, "achèt");
});
test("Verb-Puzzle: richtige Teile immer auswählbar, Prüfung erkennt Fehler und Varianten", () => {
  for (const task of G.tasks()) {
    const pz = G.puzzle(task, () => 0.5);
    pz.rows.forEach(r => assert.ok(r.options.includes(r.correct), task.answer + " " + r.key));
    const pick = Object.fromEntries(pz.rows.map(r => [r.key, r.correct]));
    assert.equal(G.checkPuzzle(task, pick).text, task.answer); assert.ok(G.checkPuzzle(task, pick).ok);
  }
  const task = G.tasks(["acheter"]).find(x => x.pr.fr === "nous");
  const bad = G.checkPuzzle(task, { pronoun: "nous", stem: "achet", ending: "ez" });
  assert.ok(!bad.ok); assert.equal(bad.parts.ending, false); assert.equal(bad.parts.stem, true);
  const pay = G.tasks(["payer"]).find(x => x.pr.fr === "je");
  assert.ok(G.checkPuzzle(pay, { pronoun: "je", stem: "pay", ending: "e" }).ok, "je paye geht auch");
});

/* ---------- Lektion (Duolingo-Stil) ---------- */
const L = require("../js/lesson.js");
test("Lektion: Sätze passen zu ihren Lücken und Wörtern", () => {
  const VET = require("fs").readFileSync(__dirname + "/../js/content-packs.js", "utf8");
  for (const s of L.SENTENCES) {
    assert.ok(s.fr.includes(s.gap), "Lücke im Satz: " + s.fr);
    assert.ok(!s.opts.includes(s.gap), "Lösung nicht doppelt: " + s.fr);
    assert.ok(VET.includes('["' + s.key + '"'), "Wort aus der Sammlung: " + s.key);
  }
});
test("Lektion: gemischte Aufgaben, jede lösbar; Satz bauen prüft ohne Satzzeichen/Großschreibung", () => {
  const VET = require("fs").readFileSync(__dirname + "/../js/content-packs.js", "utf8");
  const words = [...VET.matchAll(/\["([^"]+)", "([^"]+)"\]/g)].slice(0, 51).map((m, i) => ({ id: i, begriff: m[1], bedeutung: m[2] }));
  let seed = 7; const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const ls = L.buildLesson({ cards: words, speech: true, rng });
  const types = new Set(ls.map(x => x.type));
  for (const t of ["pic", "mc", "pairs", "gap", "build", "listen"]) assert.ok(types.has(t), "Typ " + t);
  for (const x of ls) {
    if (x.opts) assert.ok(x.correct >= 0, x.type + " hat richtige Antwort");
    if (x.tiles) { const tl = x.tiles.slice(); L.tokens(x.target).forEach(w => { const i = tl.indexOf(w); assert.ok(i >= 0, "Kachel fehlt: " + w); tl.splice(i, 1); }); }
    if (x.type === "pairs") assert.equal(new Set(x.right.map(r => r.text)).size, 5);
  }
  assert.ok(L.checkBuild(["je", "porte", "un", "pantalon", "noir"], "Je porte un pantalon noir."));
  assert.ok(!L.checkBuild(["porte", "je", "un", "pantalon", "noir"], "Je porte un pantalon noir."));
  assert.deepEqual(L.buildLesson({ cards: words.slice(0, 3) }), [], "zu wenig Wörter → keine Lektion");
});
test("Lektion: Lücke ist ein ganzes Wort an der ersten Stelle im Satz", () => {
  for (const s of L.SENTENCES) {
    const i = s.fr.indexOf(s.gap);
    const before = s.fr[i - 1] || " ", after = s.fr[i + s.gap.length] || " ";
    assert.ok(/[\s'’]/.test(before) && /[\s.,!?]/.test(after), "Lücke mitten im Wort: " + s.fr);
  }
});

/* ---------- Schreib-Check & Nachsprechen ---------- */
const C = require("../js/fr-check.js");
test("Schreib-Check: Elision, Genus, Angleichung, Konjugation, Akzente – Satzanfang bleibt groß", () => {
  const f = t => C.check(t).map(e => [e.wrong, e.fix, e.kind]);
  assert.deepEqual(f("Je achète une robe vert."), [["Je achète", "J'achète", "elision"], ["vert", "verte", "agree"]]);
  assert.deepEqual(f("Nous achète un robe."), [["achète", "achetons", "verb"], ["un robe", "une robe", "gender"]]);
  assert.deepEqual(f("des baskets blanche"), [["blanche", "blanches", "agree"]]);
  assert.deepEqual(f("Ca coute tres cher."), [["Ca", "Ça", "accent"], ["coute", "coûte", "accent"], ["tres", "très", "accent"]]);
  assert.deepEqual(f("Tu porte un pull verte."), [["porte", "portes", "verb"], ["verte", "vert", "agree"]]);
});
test("Schreib-Check: korrekter Text ohne Fehlalarm (auch je vous aime, marron, je paye)", () => {
  const ok = "Hier, je suis allée au magasin avec ma mère. J'ai acheté un pull bleu et une casquette noire. Le pull est très confortable : il coûte 20 euros. Elle porte une robe rouge et des baskets blanches. Je vous aime. Des chaussures marron. Je paye. Nous allons au magasin. Vous essayez la jupe ?";
  assert.deepEqual(C.check(ok), []);
  assert.equal(C.wordCount("J'ai un pull."), 4);
});
test("Nachsprechen: kleine Erkennungsfehler zählen, falsche Wörter nicht", () => {
  assert.ok(L.speechOk(["je porte un pantalon noir"], "Je porte un pantalon noir."));
  assert.ok(L.speechOk(["xyz", "la robe"], "la robe"), "eine der Alternativen reicht");
  assert.ok(!L.speechOk(["le pull"], "la jupe"));
  const VET = require("fs").readFileSync(__dirname + "/../js/content-packs.js", "utf8");
  const words = [...VET.matchAll(/\["([^"]+)", "([^"]+)"\]/g)].slice(0, 51).map((m, i) => ({ id: i, begriff: m[1], bedeutung: m[2] }));
  const ls = L.buildLesson({ cards: words, speech: true, mic: true });
  assert.equal(ls.filter(x => x.type === "speak").length, 2); assert.ok(ls.length <= 14);
});

/* ---------- Alle App-Dateien sind gültiges JavaScript ---------- */
test("Syntax: jede Datei in js/ und sw.js lässt sich parsen", () => {
  const fs = require("fs"), vm = require("vm"), path = require("path");
  const dir = path.join(__dirname, "../js");
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith(".js")).map(x => path.join(dir, x)).concat([path.join(__dirname, "../sw.js")]))
    assert.doesNotThrow(() => new vm.Script(fs.readFileSync(f, "utf8"), { filename: f }), f);
});
test("Antworten: Alle angezeigten Lösungen auf einmal getippt gelten, eine falsche dabei nicht", () => {
  const ok = (a, l, s) => E.checkAnswer(a, E.answerVariants(l), s).verdict;
  assert.equal(ok("der Künstler / die Künstlerin", "der Künstler / die Künstlerin", "de"), "correct"); assert.equal(ok("die Künstlerin/der Künstler", "der Künstler / die Künstlerin", "de"), "correct");
  assert.equal(ok("gut, also", "gut, also", "de"), "correct"); assert.equal(ok("gelingen; schaffen", "gelingen, schaffen; erfolgreich sein", "de"), "correct");
  assert.notEqual(ok("der Künstler / das Bild", "der Künstler / die Künstlerin", "de"), "correct"); assert.notEqual(ok("gut, aber", "gut, also", "de"), "correct"); assert.notEqual(ok("/", "gut, also", "de"), "correct"); assert.notEqual(ok("4/3", "3/4", "de"), "correct");
});
test("sw.js: Jede Datei der Liste gibt es, und jede Datei aus index.html steht in der Liste", () => {   // fehlt eine, wird das Update nie fertig
  const fs = require("fs"), path = require("path"), da = f => path.join(__dirname, "..", f);
  const liste = JSON.parse(/const SHELL=(\[.*?\])/.exec(fs.readFileSync(da("sw.js"), "utf8"))[1]), html = fs.readFileSync(da("index.html"), "utf8");
  liste.forEach(f => assert.ok(f === "./" || fs.existsSync(da(f)), f + " fehlt")); assert.equal(new Set(liste).size, liste.length, "nichts doppelt");
  [...html.matchAll(/(?:src|href)="((?:js|css)\/[^"]+)"/g)].forEach(m => assert.ok(liste.includes("./" + m[1]), m[1] + " fehlt in SHELL"));
});
test("Icons: Jedes Icon aus index.html, Manifest und Mitteilungen gibt es, in der angegebenen Größe und offline", () => {
  const fs = require("fs"), path = require("path"), da = f => path.join(__dirname, "..", f), lies = f => fs.readFileSync(da(f), "utf8"), html = lies("index.html"), sw = lies("sw.js"), liste = JSON.parse(/const SHELL=(\[.*?\])/.exec(sw)[1]);
  const icons = [...html.matchAll(/<link rel="(?:icon|apple-touch-icon)"[^>]*sizes="(\d+)x\d+"[^>]*href="([^"]+)"/g)].map(m => [m[2], +m[1]]).concat(JSON.parse(lies("manifest.webmanifest")).icons.map(i => [i.src, parseInt(i.sizes, 10)]));
  assert.equal(icons.length, 5); [...(html + sw).matchAll(/(?:icon|badge):"([^"]+\.png)"/g)].forEach(m => icons.push([m[1], 192]));
  icons.forEach(([f, px]) => { const b = fs.readFileSync(da(f)); assert.equal(b.toString("latin1", 1, 4), "PNG", f); assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [px, px], f); assert.ok(liste.includes("./" + f), f + " fehlt in SHELL"); });
  assert.equal(fs.readFileSync(da("apple-touch-icon.png"))[25], 2, "ohne Durchsichtigkeit, sonst zeigt das iPhone schwarze Ecken");
});
test("Version in index.html passt zum Cache-Namen in sw.js", () => {
  const fs = require("fs"), path = require("path");
  const v = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8").match(/const APP_VERSION="(\d+)"/)[1];
  assert.match(fs.readFileSync(path.join(__dirname, "../sw.js"), "utf8"), new RegExp('const CACHE="lc-v' + v + '"'), "beim Update beide erhöhen");
});
test("Keine doppelten globalen const/let-Namen über index.html und js/ (sonst startet die App nicht)", () => {
  const fs = require("fs"), path = require("path"), vm = require("vm");
  const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  inline.forEach((src, i) => assert.doesNotThrow(() => new vm.Script(src, { filename: "index.html#script" + i })));
  const files = [...html.matchAll(/<script src="(js\/[^"]+)"><\/script>/g)].map(m => fs.readFileSync(path.join(__dirname, "..", m[1]), "utf8"));
  const seen = {};
  inline.concat(files).forEach((src, i) => [...src.matchAll(/^(?:const|let)\s+([A-Za-z_$][\w$]*)/gm)].forEach(m => { assert.ok(!seen[m[1]], "doppelt: " + m[1]); seen[m[1]] = true; }));
});

/* ---------- Grammatik-Drill ---------- */
const DR = require("../js/drill.js");
test("Drill: Stiefel-Verben richtig konjugiert, Stiefel = je/tu/il/ils", () => {
  assert.deepEqual(DR.BOOT, [0, 1, 2, 5]);
  for (const [v, d] of Object.entries(DR.VERBS)) d.forms.forEach((f, p) => {
    const stem = d.stems[d.boot.includes(p) ? 0 : 1];
    assert.equal(stem + d.end[p], f, v + " " + p);
  });
  assert.equal(DR.pron(0, "achète"), "j'"); assert.equal(DR.pron(0, "préfère"), "je");
  assert.deepEqual(DR.parts("acheter", 0), { pre: "ach", ch: "è", post: "t", end: "e", inBoot: true });
});
test("Drill: jede Aufgabe hat 3 falsche, eindeutige Ablenker – y-Variante zählt als richtig", () => {
  for (const t of DR.TOPICS) for (const it of DR.items(t.id)) {
    const d = DR.distractors(it, () => 0.5);
    assert.ok(d.length >= 3 || (it.options && d.length === it.options.length - 1), it.key);
    assert.ok(!d.includes(it.answer) && !d.includes(DR.altOf(it)), it.key + ": " + d);
  }
  const ess = DR.items("stiefel").find(i => i.key === "essayer:5");
  assert.equal(DR.check("essayent", ess.answer, ess), "ok");
  assert.equal(DR.check("achètons", "achetons"), "accent"); assert.equal(DR.check("achetez", "achetons"), "wrong");
});
test("Drill: ce/cet/cette/ces, quel…, beau/bel/belle", () => {
  const n = w => DR.NOUNS.find(x => x.w === w);
  assert.equal(DR.demo(n("acteur")), "cet"); assert.equal(DR.demo(n("CD")), "ce"); assert.equal(DR.demo(n("amie")), "cette"); assert.equal(DR.demo(n("films")), "ces");
  assert.equal(DR.quel(n("acteur")), "quel"); assert.equal(DR.quel(n("chaussures")), "quelles"); assert.equal(DR.quel(n("films")), "quels");
  const b = DR.items("beau").find(i => i.key === "vieux:avion"); assert.equal(b.answer, "vieil");
  assert.equal(DR.items("beau").find(i => i.key === "nouveau:maison").answer, "nouvelle");
});
test("Drill: Runde startet mit den schwächsten, alles wird geschrieben; Fehler setzt zurück", () => {
  let st = {}; ["acheter:0", "acheter:1"].forEach(k => { st = DR.learn(st, k, true); st = DR.learn(st, k, true); });
  const r = DR.round("stiefel", st, 30, () => 0.5);
  assert.equal(r.length, 30); assert.ok(r.slice(0, 28).every(i => i.box === 0), "ungeübte zuerst");
  assert.ok(r.every(i => i.type === "type"), "keine Auswahl mehr");
  assert.equal(r.find(i => i.key === "acheter:5").fmt, "ending", "neu → erst nur die Endung"); assert.equal(r.find(i => i.key === "acheter:5").answer, "ent");
  assert.equal(r.find(i => i.key === "acheter:0").fmt, "form", "Box 2 → selbst schreiben mit Spickzettel"); assert.ok(r.find(i => i.key === "acheter:0").lenient);
  const vs = DR.round("stiefel", {}, 12).map(i => i.verb); assert.deepEqual([...new Set(vs)].sort(), ["acheter", "essayer"], "ein Verb nach dem anderen");
  st = DR.learn(st, "acheter:0", false); assert.equal(st["acheter:0"].b, 0);
  const bp = DR.byPerson("stiefel", st); assert.equal(bp.length, 6); assert.equal(bp[0].pct, 67);
});

test("Drill: Formate – Satz, Umformen, Fehler finden, Passé composé – passen zur Lösung", () => {
  let n = 1; const rng = () => ((n = (n * 9301 + 49297) % 233280) / 233280);
  const all = DR.TOPICS.flatMap(t => DR.items(t.id));
  for (const it of all) for (const lv of [0, 1, 2, 3, 3, 3]) {
    const v = DR.variant(it, lv, rng);
    assert.equal(v.type, "type"); assert.equal((v.prompt.match(/___/g) || []).length, 1, v.prompt);
    assert.ok(v.answer && DR.FMT[v.fmt], it.key);
    if (v.wrong) { assert.notEqual(v.wrong, v.answer); assert.notEqual(v.wrong, DR.altOf(it)); }
    if (v.fmt === "um") assert.ok(v.from && !v.from.endsWith(" " + v.answer), v.from);
    if (/J'___|j'___/.test(v.prompt)) assert.ok(/^[aeiouéèh]/.test(v.answer), v.prompt + " " + v.answer);
    if (/\b[Jj]e ___/.test(v.prompt)) assert.ok(!/^[aeiouéè]/.test(v.answer), v.prompt + " " + v.answer);
    if (it.verb && v.fmt === "form") assert.ok(v.hint && !v.hint.includes(v.answer), "Tipp verrät nicht die Lösung: " + v.hint);
    if (v.fmt === "ending") { assert.equal(v.stem + v.answer, v.full); assert.ok(/^[a-z]+$/.test(v.answer), "Endung ohne Akzent"); }
    if (v.fmt === "build") assert.ok(v.blocks.stems.some(st => v.blocks.ends.some(e => st + e === v.answer)), "Lösung aus Bausteinen baubar");
    assert.equal(!!v.lenient, lv <= 2, "Akzent nur am Anfang großzügig");
  }
  const pc = DR.variant(DR.items("pc").find(i => i.key === "pc:mettre:3"), 3, rng); assert.equal(pc.answer, "avons mis"); assert.ok(pc.prompt.startsWith("Hier, "));
});
test("Drill: Probe-Arbeit mischt alle Themen, 20 Aufgaben, Note nach Prozent", () => {
  const t = DR.testRound({}, () => 0.3);
  assert.equal(t.length, 20); assert.equal(new Set(t.map(x => x.topic + x.key)).size, 20);
  assert.deepEqual([...new Set(t.map(x => x.topic))].sort(), ["beau", "ce", "mettre", "pc", "quel", "stiefel"]);
  assert.ok(t.every(x => x.type === "type" && !x.hint && !x.lenient && !x.spick && !["ending", "build"].includes(x.fmt)));
  assert.deepEqual([100, 92, 85, 70, 55, 40, 10].map(DR.grade), [1, 1, 2, 3, 4, 5, 6]);
  const it = k => DR.items("stiefel").find(i => i.key === k);
  assert.deepEqual(DR.accentsFor(it("acheter:0")), ["è"]); assert.deepEqual(DR.accentsFor(it("payer:0")), []); assert.deepEqual(DR.accentsFor(DR.items("ce")[0]), []);
});

/* ---------- Lern-Modus & Mathe-Kurs ---------- */
test("Drill-Modus: leicht immer mit Hilfen, schwer nur aus dem Kopf", () => {
  assert.deepEqual([0, 1, 2, 3, 5].map(b => DR.levelFor(b, "leicht")), [0, 1, 2, 2, 2]);
  assert.deepEqual([0, 1, 2, 3, 5].map(b => DR.levelFor(b, "schwer")), [3, 3, 3, 3, 4]);
  assert.deepEqual([0, 1, 2, 3, 5].map(b => DR.levelFor(b, "normal")), [0, 1, 2, 3, 4]);
  const hard = DR.round("stiefel", {}, 12, Math.random, "schwer");
  assert.ok(hard.every(i => !i.spick && !i.lenient && !i.hint && ["satz", "um"].includes(i.fmt)), "schwer: keine Hilfen");
  const easy = DR.round("stiefel", { "acheter:0": { b: 5, r: 5, w: 0 } }, 30, Math.random, "leicht");
  assert.ok(easy.every(i => i.spick && i.lenient), "leicht: immer Spickzettel");
});
const MKK = require("../js/mathekurs.js"); const GF = require("../js/mathe.js").GRAPH_FUNCS;
test("Mathe-Kurs: jede erzeugte Aufgabe ist mit ihrer eigenen Lösung richtig", () => {
  let seed = 3; const rng = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (const t of MKK.TOPICS) for (const k of MKK.types(t.id)) for (const l of [0, 1, 2]) for (let i = 0; i < 40; i++) {
    const x = MKK.make(k, l, rng, GF);
    const g = x.kind === "num" ? MKK.fmt(x.answer) : x.kind === "pair" ? x.answer.map(MKK.fmt) : x.kind === "nums" ? (x.answer.length ? x.answer.map(MKK.fmt) : "none") : x.answer;
    assert.ok(MKK.check(x, g), k + " " + x.prompt); assert.ok(x.prompt && x.rule && x.steps.length, k);
    if (x.kind === "chip" || x.kind === "graph") assert.ok(x.opts[x.answer], k);
  }
});
test("Mathe-Kurs: Eingaben – Komma, Bruch, Minus, gerundet, keine Lösung", () => {
  assert.equal(MKK.parseNum("0,5"), 0.5); assert.equal(MKK.parseNum("−3"), -3); assert.equal(MKK.parseNum("1/8"), 0.125); assert.equal(MKK.parseNum("x=4"), 4); assert.ok(isNaN(MKK.parseNum("abc")));
  assert.ok(MKK.check({ kind: "num", answer: 1 / 3 }, "0,33")); assert.ok(!MKK.check({ kind: "num", answer: 0.125 }, "0,1"));
  const sq = { kind: "nums", answer: [3, -3] };
  assert.ok(MKK.check(sq, ["-3", "3"])); assert.ok(!MKK.check(sq, ["3", ""])); assert.ok(!MKK.check(sq, "none"));
  assert.ok(MKK.check({ kind: "nums", answer: [] }, "none")); assert.ok(MKK.check({ kind: "nums", answer: [-2] }, ["", "−2"]));
  assert.ok(MKK.check({ kind: "pair", answer: [2, -1] }, ["2", "-1"])); assert.ok(!MKK.check({ kind: "pair", answer: [2, -1] }, ["-2", "-1"]));
  assert.equal(MKK.answerText({ kind: "nums", answer: [3, -3] }), "L = {−3; 3}");
});
test("Mathe-Kurs: Runde enthält jeden Aufgabentyp, Probe-Klausur deckt alle Themen ab, Fortschritt", () => {
  const r = MKK.round("gesetze", {}, 1, 10, Math.random, GF);
  assert.equal(r.length, 10); assert.deepEqual([...new Set(r.map(x => x.key))].sort(), MKK.types("gesetze").sort());
  const e = MKK.exam(Math.random, GF); assert.ok(e.length >= 12 && e.length <= 14);
  assert.deepEqual([...new Set(e.map(x => x.topic))].sort(), MKK.TOPICS.map(t => t.id).sort());
  let st = {}; for (const k of MKK.types("werte")) for (let i = 0; i < 3; i++) st = MKK.learn(st, k, true);
  assert.equal(MKK.progress("werte", st), 100); st = MKK.learn(st, "werte:f", false); assert.equal(st["werte:f"].b, 1); assert.ok(MKK.progress("werte", st) < 100);
});

/* ---------- Checkliste 1. Klausur Mathe ---------- */
const MCK = require("../js/mathe-check.js");
test("Checkliste: 14 Punkte + Material, jeder Punkt mit Erklärung; alle Übungs-Typen existieren", () => {
  assert.equal(MCK.ITEMS.length, 15); assert.deepEqual(MCK.ITEMS.map(i => String(i.nr)), ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "X"]);
  for (const it of MCK.ITEMS) { assert.ok(it.title && it.short && it.learn.length, it.nr); it.keys.forEach(k => assert.ok(MKK.GEN[k] || k === "graph:pick", k)); }
  assert.ok(MCK.ITEMS.filter(i => i.nr !== "X").every(i => i.keys.length), "jeder Punkt hat Übungen");
  assert.ok(MCK.item(8).learn.some(b => /p-q/.test(b.h)), "p-q-Formel erklärt");
});
test("Checkliste: alle neuen Aufgaben sind mit ihrer Lösung richtig, ohne NaN, ohne doppelte Antworten", () => {
  let seed = 11; const rng = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (const k of new Set(MCK.ITEMS.flatMap(i => i.keys))) for (const l of [0, 1, 2]) for (let i = 0; i < 40; i++) {
    const x = MKK.make(k, l, rng, GF);
    const g = x.kind === "num" ? MKK.fmt(x.answer) : x.kind === "pair" ? x.answer.map(MKK.fmt) : x.kind === "nums" ? (x.answer.length ? x.answer.map(MKK.fmt) : "none") : x.kind === "text" ? x.answer[0] : x.answer;
    assert.ok(MKK.check(x, g), k + ": " + x.prompt);
    assert.ok(!/NaN|undefined/.test(x.prompt + x.steps.join() + (x.opts || []).join()), k + ": " + x.prompt);
    if (x.opts) assert.equal(new Set(x.opts).size, x.opts.length, k);
  }
});
test("Checkliste: GeoGebra-Eingabe tolerant (Leerzeichen, f(x)=, Komma), aber Klammern zählen", () => {
  const t = { kind: "text", answer: ["1/(x+1)"] }; assert.ok(MKK.check(t, " f(x) = 1 / (x + 1) ")); assert.ok(!MKK.check(t, "1/x+1"));
  const w = { kind: "text", answer: ["sqrt(x+3)"] }; assert.ok(MKK.check(w, "Wurzel(x+3)")); assert.ok(!MKK.check(w, "sqrt(x)+3"));
  assert.ok(MKK.check({ kind: "text", answer: ["0.5x^2-3"] }, "0,5x^2 - 3"));
  assert.equal(MCK.lin(1, -3), "x − 3"); assert.equal(MCK.quad(2, -1, 0), "2x² − x"); assert.equal(MCK.vertex(-1, -2, 3), "−(x + 2)² + 3");
  const ex = MKK.exam(Math.random, GF, MCK.EXAM_CK); assert.ok(ex.length >= 12 && ex.length <= 16); assert.ok(ex.every(x => /^ck:|^eigen:/.test(x.key)));
});

test("Vokabeln: alte Wörter (≥ 14 Tage nicht gesehen) werden zum Auffrischen beigemischt, Reihenfolge zufällig", () => {
  const now = Date.parse("2026-11-06T10:00:00Z"); const iso = d => new Date(now - d * 864e5).toISOString();
  const due = [1, 2, 3, 4, 5].map(i => ({ id: "d" + i, reps: 2, last_result: "correct", next_review_at: iso(1), last_reviewed_at: iso(3), stability: 2 }));
  const old = [1, 2, 3, 4].map(i => ({ id: "o" + i, reps: 5, last_result: "correct", next_review_at: new Date(now + 30 * 864e5).toISOString(), last_reviewed_at: iso(20 + i), stability: 40 }));
  const recent = { id: "r", reps: 5, last_result: "correct", next_review_at: new Date(now + 30 * 864e5).toISOString(), last_reviewed_at: iso(3), stability: 40 };
  const q = E.buildVocabQueue(due.concat(old, [recent]), { now, limit: 20, refresh: 3 });
  assert.equal(q.filter(c => c.id.startsWith("o")).length, 3, "3 alte zum Auffrischen"); assert.ok(!q.some(c => c.id === "r"), "kürzlich gesehene nicht");
  assert.equal(E.buildVocabQueue(due.concat(old), { now, limit: 20 }).filter(c => c.id.startsWith("o")).length, 0, "ohne refresh wie bisher");
  const wrong = Object.assign({}, due[4], { id: "w", last_result: "wrong" });
  let seed = 5; const rng = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const sh = E.buildVocabQueue(due.concat([wrong]), { now, limit: 20, shuffle: true, rng });
  assert.equal(sh[0].id, "w", "Falsche bleiben vorne"); assert.equal(sh.length, 6);
  assert.equal(E.buildVocabQueue(due.concat(old), { now, limit: 4, refresh: 3 }).length, 4, "Limit bleibt");
});

/* ---------- Physik Kinematik ---------- */
const PHY = require("../js/physik.js");
test("Physik: Checkliste der Lehrkraft (18 Punkte + Probeklausur), alle Aufgaben mit ihrer Lösung richtig", () => {
  assert.equal(PHY.ITEMS.length, 19); assert.ok(PHY.ITEMS.filter(i => i.nr !== "P").every(i => i.keys.length && i.learn.length));
  PHY.ITEMS.flatMap(i => i.keys).forEach(k => assert.ok(MKK.GEN[k], k));
  let seed = 9; const rng = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (const k of Object.keys(PHY.G)) for (const l of [0, 1, 2]) for (let i = 0; i < 40; i++) {
    const x = MKK.make(k, l, rng, []); const g = x.kind === "num" ? MKK.fmt(x.answer) : x.answer;
    assert.ok(MKK.check(x, g), k + ": " + x.prompt); assert.ok(!/NaN|undefined|Infinity/.test(x.prompt + x.steps.join()), k);
  }
  const an = MKK.make("ph:anhalt", 0, () => 0, []); assert.ok(an.steps[0].includes("km/h ="), "erst in m/s umrechnen");
  PHY.TOPICS.flatMap(x => x.keys).concat(PHY.EXAM.flat(), PHY.BLITZ).forEach(k => assert.ok(MKK.GEN[k], k));
  const ex = MKK.exam(Math.random, [], PHY.EXAM); assert.ok(ex.length >= 10 && ex.every(x => x.key.startsWith("ph:")));
  assert.equal(PHY.PLAN[PHY.PLAN.length - 1].d, "2026-11-23"); assert.ok(PHY.PLAN.every(d => d.tasks.every(t => !t.nr || PHY.ITEMS.some(i => i.nr === t.nr))));
});

test("Physik-Lernkurs: Kapitel passen zu den Übungen, Diagramme sauber, Videos, Merkblatt", () => {
  const PK = require("../js/physik-kurs.js");
  assert.deepEqual(PK.CH.map(c => c.id), PHY.TOPICS.map(t => t.id), "jedes Kapitel hat seinen Übungsbereich");
  const nrs = PK.CH.flatMap(c => c.nrs); PHY.ITEMS.filter(i => i.nr !== "P").forEach(i => assert.ok(nrs.includes(i.nr), "Checklistenpunkt " + i.nr + " in einem Kapitel"));
  PK.CH.forEach(c => { assert.ok(c.vids.length >= 2 && c.vids.every(v => /^[\w-]{11}$/.test(v.id)), c.id + " Videos"); assert.ok(c.pit.length >= 2 && c.sec.length >= 3, c.id);
    c.sec.forEach(s => { [s.fig].concat(s.figs || []).filter(Boolean).forEach(f => assert.ok(!/NaN|undefined/.test(PK.svg(f)), c.id + " " + s.h)); if (s.ex) assert.ok(s.ex.steps.length && s.ex.a); }); });
  let seed = 3; const rng = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  Object.keys(PHY.G).forEach(k => { for (let i = 0; i < 25; i++) { const t = MKK.make(k, 1, rng, []); if (t.fig) assert.ok(!/NaN|undefined/.test(PK.svg(t.fig)), k); } });
  ["ph:st_ablesen", "ph:vt_abschnitt", "ph:graphtyp", "ph:treff_diag"].forEach(k => assert.ok(MKK.make(k, 1, rng, []).fig, k + " zeigt ein Diagramm"));
  assert.ok(PK.SHEET.length >= 6 && PK.matrix().includes("<svg"));
  { const [lo, hi, st] = PK.axis(0, 23, 4); assert.ok(lo <= 0 && hi >= 23 && st > 0); }
});

test("Erdkunde-Lernkurs Endogene Kräfte: Fachbegriffe eintippen, Generatoren, Plan, Videos", () => {
  const EK = require("../js/erdkunde.js");
  assert.ok(EK.wordOk(["Asthenosphäre"], "astenosphaere"), "ein Tippfehler ok");
  assert.ok(EK.wordOk(["Slab Pull", "Plattenzug"], "slab-pull") && EK.wordOk(["Subduktion"], " SUBDUKTION "));
  const M = { answer: ["asymmetrisch"], kind: "word", andere: [["symmetrisch", "gleichberechtigt"], ["Dialog", "Gespräch", "Zwiegespräch"]] };
  assert.ok(MKK.check(M, "Asymmetrisch") && MKK.check(M, "asymetrisch"), "Tippfehler bleibt erlaubt"); assert.ok(!MKK.check(M, "symmetrisch"), "ein anderer Begriff ist kein Tippfehler"); assert.ok(!MKK.check(M, "Dialog"));
  assert.ok(MKK.check({ answer: ["Schneide", "Schnittpunkt"], kind: "word", andere: [["Schnittpunkt", "gemeinsamer Punkt"]] }, "Schnittpunkt"), "ausdrücklich erlaubte Antwort gilt");
  assert.ok(!EK.wordOk(["Magma"], "Mama"), "kurze Wörter exakt"); assert.ok(!EK.wordOk(["Magma"], ""));
  assert.deepEqual(EK.CH.map(c => c.id), ["lok", "drift", "kraefte", "grenzen", "himalaya", "nepal", "klausur"], "passend zum Unterricht");
  let seed = 11; const rng = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const keys = new Set(EK.CH.flatMap(c => c.keys).concat(EK.EXAM.flat(), EK.BLITZ));
  keys.forEach(k => { assert.ok(MKK.GEN[k], k); for (let i = 0; i < 30; i++) { const t = MKK.make(k, i % 3, rng, []);
    const g = t.kind === "chip" ? t.answer : t.kind === "word" ? t.answer[0] : String(t.answer).replace(".", ",");
    assert.ok(MKK.check(t, g), k + " richtig erkannt"); if (t.kind === "chip") assert.equal(new Set(t.opts).size, t.opts.length, k + " keine doppelten Optionen"); } });
  const w = MKK.make("ek:beg_kraefte", 0, rng, []); assert.equal(w.kind, "word"); assert.ok(/beginnt mit/.test(w.ask), "Leicht: Anfangsbuchstabe als Hilfe");
  assert.equal(MKK.answerText(w), w.answer[0]);
  const hima = EK.CH.find(c => c.id === "himalaya"); assert.ok(JSON.stringify(hima).includes("50 Mio") && JSON.stringify(hima).includes("5 cm"), "Zahlen aus dem Arbeitsblatt");
  assert.ok(EK.CH.every(c => c.terms.length >= 7 && c.vids.length >= 1 && c.vids.every(v => /^[\w-]{11}$/.test(v.id)) && c.pit.length >= 2));
  assert.equal(EK.PLAN[EK.PLAN.length - 1].d, "2026-12-16"); assert.ok(EK.PLAN[0].d <= "2026-12-02", "Start früh");
  assert.ok(EK.PLAN.every(d => d.tasks.every(t => !t.ch && !t.unit || EK.CH.some(c => c.id === (t.ch || t.unit)))));
  Object.values(EK.svgs).forEach(s => assert.ok(s.startsWith("<svg") && !/NaN|undefined/.test(s)));
});

test("Englisch-Kurs Text analysis: Vokabeln eintippen, Stilmittel, Linking words, Plan", () => {
  const EN = require("../js/englisch.js");
  let seed = 3; const rng = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const keys = new Set(EN.CH.flatMap(c => c.keys).concat(EN.EXAM.flat(), EN.BLITZ));
  keys.forEach(k => { assert.ok(MKK.GEN[k], k); for (let i = 0; i < 30; i++) { const t = MKK.make(k, i % 3, rng, []);
    const g = t.kind === "chip" ? t.answer : t.kind === "word" ? t.answer[0] : String(t.answer);
    assert.ok(MKK.check(t, g), k); if (t.kind === "chip") assert.equal(new Set(t.opts).size, t.opts.length, k); } });
  const v = MKK.make("en:beg_topic", 1, rng, []); assert.equal(v.kind, "word"); assert.ok(/Englisch/.test(v.prompt), "deutsch → englisch eintippen");
  assert.ok(MKK.check({ kind: "word", answer: ["planned obsolescence", "designed obsolescence"] }, "Planned Obsolescense"), "ein Tippfehler bei langen Wörtern");
  assert.ok(JSON.stringify(EN.CH[0]).includes("Afua Hirsch") && JSON.stringify(EN.CH[0]).includes("2–5 cedis"), "Fakten aus dem Text");
  assert.equal(EN.PLAN[EN.PLAN.length - 1].d, "2026-12-10");
  assert.ok(EN.CH.every(c => c.vids.every(x => /^[\w-]{11}$/.test(x.id))));
});

test("Kurse aus der Datenbank: Format prüfen, bauen, Aufgaben, Grafiken, Kurswahl", () => {
  const KD = require("../js/kurs-db.js"); const MKK = require("../js/mathekurs.js"); const fs = require("node:fs"), path = require("node:path");
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, "kurs-beispiel.json"), "utf8"));
  assert.deepEqual(KD.validate(raw), [], "Beispielkurs ist gültig");
  const c = KD.build(raw);
  { const r2 = JSON.parse(JSON.stringify(raw)), t0 = r2.chapters[0].terms; r2.chapters[0].sec[0].drill = [t0[1][0]]; r2.chapters[0].sec[1].drill = 2;
    const c2 = KD.build(r2); assert.deepEqual(c2.chapters[0].sec[0].drill, [{ d: t0[1][1], a: [t0[1][0]].concat(t0[1].slice(2)) }]); assert.equal(c2.chapters[0].sec[1].drill.length, 2);
    r2.chapters[0].sec[0].frage = { q: "Was?", a: "ja", wrong: ["nein"] }; r2.chapters[0].sec[1].frage = [{ q: "Lücke …", a: ["Wort", "Wörter"], why: "darum" }]; r2.chapters[0].sec[1].mehr = true;
    const c3 = KD.build(r2); assert.deepEqual(c3.chapters[0].sec[0].frage, [{ q: "Was?", a: "ja", wrong: ["nein"], why: undefined }]); assert.equal(c3.chapters[0].sec[1].frage[0].a[1], "Wörter"); assert.equal(c3.chapters[0].sec[1].mehr, true);
    r2.chapters[0].sec[1].frage = [{ q: "ohne falsche", a: "x" }]; assert.ok(/frage/.test(KD.validate(r2).join(" "))); delete r2.chapters[0].sec[1].frage;
    r2.chapters[0].sec[0].ordnen = { q: "Ordne", items: ["a", "b", "c"] }; r2.chapters[0].sec[0].paare = { items: [["l1", "r1"], ["l2", "r2"]] }; r2.crash = false; r2.plan.forEach(p => p.tasks = p.tasks.filter(t => !t.crash).concat([{ t: "Begriffe lernen", lernen: r2.chapters[0].id }]));
    assert.deepEqual(KD.validate(r2), []); const c4 = KD.build(r2); assert.equal(c4.noCrash, true); assert.equal(c4.chapters[0].sec[0].ordnen.items.length, 3);
    r2.chapters[0].sec[0].ordnen = { q: "zu kurz", items: ["a"] }; assert.ok(/ordnen/.test(KD.validate(r2).join(" "))); delete r2.chapters[0].sec[0].ordnen;
    { const mk = (p, a) => ({ kind: "word", prompt: p, answer: [a] }); const sp = MKK.spread([mk("1", "x"), mk("2", "x"), mk("3", "y"), mk("4", "z")]); assert.ok(sp.every((t, i) => !i || !MKK.sameTask(sp[i - 1], t)), "gleiche Lösung nie direkt hintereinander");
      const KBm = require("../js/kurs-begriffe.js"); const T = ["a", "b", "c", "d"].map(t => ({ t })); assert.deepEqual(KBm.pack(T, { a: 3, b: 0, c: 2 }, 2).items.map(x => x.t), ["c", "b"]); assert.equal(KBm.pack(T, { a: 3, b: 3, c: 3, d: 3 }, 2).repeat, true); assert.equal(KBm.nextStage(1, true), 2); assert.equal(KBm.nextStage(0, false), 0); }
    r2.chapters[0].sec[0].drill = ["gibt es nicht"]; assert.ok(/drill/.test(KD.validate(r2).join(" "))); }
  assert.equal(c.id, "beispiel-bio"); assert.equal(c.qf, c.id); assert.ok(c.terms && c.db); assert.equal(c.unit("zelle"), "ku:beispiel-bio:zelle"); assert.equal(c.termKey("diff"), "kd.beispiel-bio:beg_diff");
  const keys = new Set(c.chapters.flatMap(ch => ch.keys).concat(c.examKeys.flat(), c.blitzKeys)); assert.ok(keys.size >= 9);
  let s = 5; const rng = () => (s = (s * 16807) % 2147483647) / 2147483647;
  keys.forEach(k => { assert.ok(MKK.GEN[k], "Generator " + k); for (let i = 0; i < 15; i++) { const t = MKK.make(k, i % 3, rng, []); assert.ok(t.prompt && !/\{|NaN|undefined/.test(t.prompt + t.steps.join(" ")), k);
    const sol = t.kind === "chip" ? t.answer : t.kind === "word" ? t.answer[0] : String(t.answer).replace(".", ","); assert.ok(MKK.check(t, sol), k + " eigene Lösung"); } });
  const v = MKK.make("kd.beispiel-bio:t_zelle_vergr", 1, rng, []); assert.equal(v.kind, "num"); assert.ok([20, 40, 50, 60, 100, 150, 200, 400, 600].includes(v.answer), "Zufallszahlen eingesetzt");
  assert.ok(MKK.exam(rng, [], c.examKeys).length >= 6, "Probe-Klausur"); assert.deepEqual(c.crSheet, { zelle: [0], diff: [1] });
  const gf = c.chapters.flatMap(ch => ch.sec).map(x => x.gfx || "").join(""); assert.ok((gf.match(/<svg/g) || []).length === 4 && !/NaN|undefined/.test(gf), "Fließdiagramm, Balken, Graph, Skizze"); assert.equal(c.sheetFigs.length, 1);
  assert.ok(c.chapters.every(ch => ch.sec.every(x => !x.svg)), "rohes SVG wird nie direkt angezeigt");
  // Rechenausdrücke
  assert.equal(KD.expr("2x^2 - 3(x+1)", { x: 3 }), 6); assert.equal(KD.expr("sqrt(16) + max(1, 2)"), 6); assert.equal(KD.fill("{a} · {b} = {a*b/2}", { a: 3, b: 5 }), "3 · 5 = 7,5");
  assert.throws(() => KD.expr("alert(1)")); assert.throws(() => KD.expr("constructor")); assert.throws(() => KD.expr("1 +"));
  // Unsichere Skizzen werden abgelehnt
  ["<svg><script>alert(1)</script></svg>", '<svg onload="x()"></svg>', '<svg><a href="https://x"><text>x</text></a></svg>', "<svg><foreignObject></foreignObject></svg>", '<svg><image href="x"/></svg>', "<div>x</div>", '<svg><rect style="fill:url(https://x)"/></svg>']
    .forEach(x => assert.equal(KD.cleanSvg(x), "", x));
  assert.ok(KD.cleanSvg('<svg viewBox="0 0 10 10"><rect width="5" height="5" fill="#f00"/></svg>').startsWith('<svg class="eks"'));
  // Fehlerhafte Kurse: klare Meldungen statt Absturz
  const bad = JSON.parse(JSON.stringify(raw)); bad.chapters[0].terms = []; bad.plan[3].d = "2027-03-13"; bad.chapters[1].vids = [{ id: "kurz", t: "x" }]; bad.plan[0].tasks[0].ch = "gibtsnicht";
  const errs = KD.validate(bad).join(" | "); assert.ok(/terms/.test(errs) && /Klausurtag/.test(errs) && /vids/.test(errs) && /gibtsnicht/.test(errs), errs);
  assert.throws(() => KD.build(bad)); assert.deepEqual(KD.validate(null), ["Kein Kurs-Objekt"]);
  // Aus den Einstellungen: kaputte und abgeschaltete Kurse werden übersprungen, gültige gemerkt
  const warn = console.warn; console.warn = () => {};
  const st = { kursdb_a: raw, kursdb_b: bad, kursdb_c: Object.assign({}, raw, { id: "aus-kurs", aus: true }), anderes: 1 };
  const list = KD.fromSettings(st); console.warn = warn; assert.equal(list.length, 1); assert.equal(KD.fromSettings(st)[0], list[0], "gemerkt");
  // Kurswahl: nächste Klausur vor fest eingebautem Kurs, vergangene zuletzt; Klausur-Bindung
  const fix = { id: "fest", fach: "Biologie" }, alt = { id: "alt", fach: "Biologie", datum: "2026-01-10", klausur_id: "k1" }, neu = { id: "neu", fach: "Biologie", datum: "2027-03-12", klausur_id: "k2" };
  assert.equal(KD.choose([fix, alt, neu], "Biologie", "2026-12-02").id, "neu"); assert.equal(KD.choose([fix, alt], "Biologie", "2026-12-02").id, "fest"); assert.equal(KD.choose([alt], "Biologie", "2026-12-02").id, "alt");
  assert.equal(KD.choose([fix, alt, neu], "Biologie", "2026-12-02", "k1").id, "alt"); assert.equal(KD.choose([fix, neu], "Biologie", "2026-12-02", "k3").id, "fest"); assert.equal(KD.choose([neu], "Chemie", "2026-12-02"), null);
});

/* ---------- Taschenrechner (js/rechner.js) ---------- */
const RK = require("../js/rechner.js");
test("Rechner: Punkt vor Strich, Klammern, Komma und Punkt", () => {
  assert.equal(RK.calc("2+3×4"), 14);
  assert.equal(RK.calc("(2+3)*4"), 20);
  assert.equal(RK.calc("1,5 + 2.5"), 4);
  assert.equal(RK.calc("255 ÷ 4,5").toFixed(2), "56.67");
  assert.equal(RK.calc("142,5 − 210"), -67.5);
});
test("Rechner: Potenzen und Vorzeichen wie in der Schule (−3² = −9, (−3)² = 9)", () => {
  assert.equal(RK.calc("−3²"), -9);
  assert.equal(RK.calc("(−3)²"), 9);
  assert.equal(RK.calc("9×(−2)²+27×(−2)"), -18);
  assert.equal(RK.calc("2^3^2"), 512);
  assert.equal(RK.calc("2^−1"), 0.5);
  assert.equal(RK.calc("−5×1,2²+5×1,2+2").toFixed(10), "0.8000000000");
});
test("Rechner: Wurzel, pq-Formel, π und stillschweigendes Mal", () => {
  assert.equal(RK.calc("3+√(9−8)"), 4);
  assert.equal(RK.calc("√16"), 4);
  assert.equal(RK.calc("2π").toFixed(6), (2 * Math.PI).toFixed(6));
  assert.equal(RK.calc("2(3+1)"), 8);
  assert.equal(RK.calc("(1+2)(3+4)"), 21);
  assert.equal(RK.calc("0,5+√(0,25+6)"), 3);
});
test("Rechner: Sinus/Kosinus in Bogenmaß und Grad, saubere Nullen", () => {
  assert.equal(RK.calc("sin(π)"), 0);
  assert.equal(RK.calc("cos(π)"), -1);
  assert.equal(RK.calc("sin(90)", { deg: true }), 1);
  assert.equal(RK.calc("cos(90)", { deg: true }), 0);
  assert.equal(RK.calc("2×sin(π÷2)+5"), 7);
  assert.throws(() => RK.calc("tan(90)", { deg: true }));
});
test("Rechner: Ans und Fehlermeldungen statt falscher Zahlen", () => {
  assert.equal(RK.calc("Ans×2", { ans: 21 }), 42);
  assert.throws(() => RK.calc("Ans+1"));
  assert.throws(() => RK.calc("5÷0"));
  assert.throws(() => RK.calc("√(−4)"));
  assert.throws(() => RK.calc("(2+3"));
  assert.throws(() => RK.calc("2+3)"));
  assert.throws(() => RK.calc("2++"));
  assert.throws(() => RK.calc("alert(1)"));
  assert.throws(() => RK.calc("1,2,3"));
});
test("Rechner: Anzeige mit Komma und ohne Rundungsreste", () => {
  assert.equal(RK.fmt(0.1 + 0.2), "0,3");
  assert.equal(RK.fmt(-18), "−18");
  assert.equal(RK.fmt(255 / 4.5), "56,66666667");
  assert.equal(RK.fmt(1298), "1298");
});


/* ---------- Lernbuch (js/kurs-buch.js) ---------- */
test("Lernbuch: Abschnitte werden eingeordnet, Aufgaben-Überschriften gelesen", () => {
  const BK = require("../js/kurs-buch.js");
  assert.equal(BK.kindOf({ h: "Trainingsblatt Transformationen Level 1 · Nr. 2", ex: { q: "a", steps: ["b"], a: "c" } }), "aufgabe");
  assert.equal(BK.kindOf({ h: "Muster 1 – Nullstellen", ex: { q: "a", steps: ["b"], a: "c" } }), "beispiel");
  assert.equal(BK.kindOf({ h: "Satz vom Nullprodukt", t: "x" }), "erklaerung");
  assert.equal(BK.kindOf({ h: "Satz vom Nullprodukt", t: "x", art: "aufgabe" }), "aufgabe");
  assert.deepEqual(BK.taskInfo({ h: "Trainingsblatt Transformationen Level 1 · Nr. 2" }), { src: "Trainingsblatt Transformationen", stufe: "Level 1", nr: "2", extra: "" });
  const t = BK.taskInfo({ h: "Lerntheke Ganzrationale Funktionen · Standardaufgabe Nr. 9 b)" }); assert.equal(t.nr, "9 b"); assert.equal(t.extra, "");
  const sp = BK.splitChapter({ sec: [{ h: "Erklärung", t: "x" }, { h: "Aufgabe 1", ex: { q: "a", steps: ["b"], a: "c" } }, { h: "Muster 1 – A", ex: { q: "a", steps: ["b"], a: "c" } }] });
  assert.deepEqual(sp.erkl.map(x => x.i), [0, 2]); assert.deepEqual(sp.aufg.map(x => x.i), [1]);
});
test("Lernbuch: Seiten füllen, Kapitel beginnen links, nichts geht verloren", () => {
  const BK = require("../js/kurs-buch.js");
  assert.deepEqual(BK.paginate([300, 300, 300, 100], 700), [[0, 1], [2, 3]]);
  assert.deepEqual(BK.paginate([900, 100], 700), [[0], [1]]);
  const parts = [{ id: "k:a", opener: true, heights: [400, 400, 400] }, { id: "a:a", heights: [200] }, { id: "k:b", opener: true, heights: [100] }];
  const L = BK.layout(parts, 700, { pageOffset: 2, parity: true });
  assert.equal(L.start["k:a"], 3); assert.equal(L.start["k:b"] % 2, 1, "Kapitelanfang auf linker Seite");
  assert.equal(L.pages.filter(p => p.part === 0).reduce((n, p) => n + p.blocks.length, 0), 3);
  const L1 = BK.layout(parts, 700, { pageOffset: 2, parity: false }); assert.ok(!L1.pages.some(p => p.blank));
});
test("Kurs-DB: buch-Flag wird nur bei true durchgereicht", () => {
  const KD = require("../js/kurs-db.js"); const MKK = require("../js/mathekurs.js"); const fs = require("node:fs"), path = require("node:path");
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, "kurs-beispiel.json"), "utf8"));
  assert.equal(KD.build(raw).buch, false);
  assert.equal(KD.build(Object.assign({}, raw, { buch: true })).buch, true);
  assert.equal(KD.build(Object.assign({}, raw, { buch: "ja" })).buch, false);
});

test("Inhalts-Pakete: Zeilen mit verschiedenen Spalten werden getrennt eingefügt (kein 400 „All object keys must match“)", () => {
  const mcRow = { id: "1", type: "multiple_choice", question: "a", options: ["x", "y"], correct_index: 0, solution: "s" };
  const openRow = { id: "2", type: "free_text", question: "b", solution: "s" };
  const mc2 = { id: "3", type: "multiple_choice", question: "c", options: ["x"], correct_index: 0, solution: "s" };
  const g = E.groupByShape([mcRow, openRow, mc2]);
  assert.equal(g.length, 2, "zwei Formen");
  for (const part of g) { const keys = new Set(part.map(r => Object.keys(r).sort().join("|"))); assert.equal(keys.size, 1, "innerhalb einer Gruppe gleiche Schlüssel"); }
  assert.equal(g.reduce((n, p) => n + p.length, 0), 3, "keine Zeile geht verloren");
  assert.deepEqual(E.groupByShape([]), []);
  assert.equal(E.groupByShape([openRow, Object.assign({}, openRow, { id: "9" })]).length, 1);
  // die echten Pakete mischen beide Formen → ohne Gruppieren wäre das ein einziger Insert mit ungleichen Schlüsseln
  const src = require("fs").readFileSync(__dirname + "/../js/content-packs.js", "utf8");
  assert.ok(src.includes("Engine.groupByShape(missing)"), "ensureExercises gruppiert");
});

test("Buch: Bilder hängen an ihrer Aufgabe, Operatoren werden erkannt", () => {
  const BK = require("../js/kurs-buch.js");
  const T = (h) => ({ s: { h, ex: { q: "q", steps: ["s"], a: "a" } }, i: 0 });
  const F = (h, extra) => ({ s: Object.assign({ h, plot: { fns: ["x"], x: [0, 1] } }, extra || {}), i: 0 });
  // Kontrolle → Lösung, Bild zu … → Aufgabe, Bild vor der ersten Aufgabe → an der ersten
  const g = BK.groupTasks([F("Aus Trainingsblatt: Graph lesen"), T("Trainingsblatt A · Nr. 1"), F("Kontrolle zu Nr. 1 (a)"), T("Trainingsblatt A · Nr. 2"), F("Bild zu Level 2 · Nr. 2"), F("Bild zu Level 2 · Nr. 2 (d)", { bild: "loesung" })]);
  assert.equal(g.tasks.length, 2); assert.equal(g.orphans.length, 0);
  assert.deepEqual(g.tasks[0].figs.map(f => f.role), ["aufgabe", "loesung"]);
  assert.deepEqual(g.tasks[1].figs.map(f => f.role), ["aufgabe", "loesung"]);
  assert.equal(BK.groupTasks([F("Kontrolle zu X")]).orphans.length, 1);
  // Operatoren (in Reihenfolge des Auftretens, höchstens drei)
  const ops = BK.operatorsIn("Berechnen Sie ... Bestimme die Nullstellen und begründe dein Ergebnis. Gib den Term an. Skizziere.").map(o => o.name);
  assert.deepEqual(ops, ["berechnen", "bestimmen, ermitteln", "begründen, nachweisen, zeigen"]);
  assert.deepEqual(BK.operatorsIn("Beschreiben Sie, wie der Graph aus f hervorgeht. Geben Sie eine Gleichung an.").map(o => o.name), ["beschreiben", "angeben, nennen"]);
  assert.deepEqual(BK.operatorsIn("Der Graph zeigt die Funktion f.").length, 0);
  assert.equal(BK.operatorsIn("Berechne f(2).")[0].write, "Ansatz, alle Rechenschritte, Ergebnis");
});

test("Funktionsgraph: Kurven werden am Rand abgeschnitten, nicht flachgedrückt", () => {
  const KD = require("../js/kurs-db.js");
  const svg = KD.plot({ fns: ["x^2"], x: [-3, 3], y: [0, 4] });
  assert.ok(svg.includes("<svg"), "svg entsteht");
  // alle Kurvenpunkte liegen im Zeichenfeld, es gibt keine waagerechte Linie am oberen Rand
  const pts = [...svg.matchAll(/<polyline class="ln c1" points="([^"]+)"/g)].flatMap(m => m[1].split(" ").map(p => p.split(",").map(Number)));
  assert.ok(pts.length > 10);
  const ys = pts.map(p => p[1]); const top = Math.min.apply(null, ys);
  assert.equal(ys.filter(y => Math.abs(y - top) < 0.05).length <= 2, true, "höchstens die zwei Schnittpunkte am oberen Rand");
  // Pole (1/x) werden nicht durch eine senkrechte Linie verbunden → zwei getrennte Linienzüge
  const hy = KD.plot({ fns: ["1/x"], x: [-2, 2], y: [-4, 4] });
  assert.ok((hy.match(/<polyline class="ln c1"/g) || []).length >= 2);
});

test("Lernbuch: Aufgaben haben stabile Haken-Schlüssel und Checklisten-Punkte; Punkt ist ✅, wenn alle Aufgaben fertig sind", () => {
  const BK = require("../js/kurs-buch.js");
  const mk = (h, extra) => ({ s: Object.assign({ h, ex: { q: "Berechnen Sie x.", steps: ["a"], a: "b" } }, extra || {}), i: 0 });
  // Schlüssel = Kapitel + Überschrift; doppelte Überschrift bekommt #2 (Schlüssel bleiben eindeutig)
  const g = BK.groupTasks([mk("Trainingsblatt A Level 1 · Nr. 1"), mk("Trainingsblatt A Level 1 · Nr. 1"), mk("Trainingsblatt A Level 1 · Nr. 2")], "kap");
  assert.deepEqual(g.tasks.map(t => t.key), ["kap|Trainingsblatt A Level 1 · Nr. 1", "kap|Trainingsblatt A Level 1 · Nr. 1#2", "kap|Trainingsblatt A Level 1 · Nr. 2"]);
  // Punkt-Zuordnung: einzeln, Liste oder keine
  assert.deepEqual(BK.pointsOf({ punkt: "6" }), ["6"]);
  assert.deepEqual(BK.pointsOf({ punkt: ["7", 8] }), ["7", "8"]);
  assert.deepEqual(BK.pointsOf({}), []);
  // ein Kurs mit drei Aufgaben: zwei gehören zu Punkt 6, eine zu Punkt 6 und 7
  const c = { id: "k1", chapters: [{ id: "n", sec: [mk("Trainingsblatt N Level 1 · Nr. 1", { punkt: "6" }).s, mk("Trainingsblatt N Level 1 · Nr. 2", { punkt: "6" }).s, mk("Trainingsblatt N Level 1 · Nr. 3", { punkt: ["6", "7"] }).s] }] };
  const keys = BK.allTasks(c).map(t => t.key);
  assert.equal(keys.length, 3);
  assert.deepEqual(BK.tasksByPoint(c)["6"], keys); assert.deepEqual(BK.tasksByPoint(c)["7"], [keys[2]]);
  const done = {}; assert.equal(BK.pointDone(c, "6", done), false);
  done[BK.doneKey("k1", keys[0])] = "2026-12-19"; done[BK.doneKey("k1", keys[1])] = "2026-12-19";
  assert.equal(BK.pointDone(c, "6", done), false, "zwei von drei reichen nicht");
  assert.equal(BK.pointDone(c, "7", done), false);
  done[BK.doneKey("k1", keys[2])] = "2026-12-19";
  assert.equal(BK.pointDone(c, "6", done), true); assert.equal(BK.pointDone(c, "7", done), true);
  assert.equal(BK.pointDone(c, "3", done), null, "Punkt ohne Aufgaben: nicht entscheidbar, bleibt unberührt");
  // Haken eines anderen Kurses zählen nicht
  assert.equal(BK.pointDone(c, "6", { [BK.doneKey("anderer", keys[0])]: "x" }), false);
});

/* ---------- Gemerkte Aufgaben (js/merken.js) ---------- */
test("Merken: Formelzeichen werden zu normalem Text", () => {
  const MR = require("../js/merken.js");
  [["\\f{π}{4}", "π/4"], ["sin(x − \\f{π}{4})", "sin(x − π/4)"], ["\\f{1}{2}x", "(1/2)x"], ["\\f{3 + (−1)}{2} = 1", "(3 + (−1))/2 = 1"], ["x_{1,2} = −\\f{p}{2} ± \\w{(\\f{p}{2})^{2} − q}", "x₁,₂ = −p/2 ± √((p/2)² − q)"], ["5x^{−2} − 3", "5x⁻² − 3"], ["**fett** und `f(x) = 2^x`", "fett und f(x) = 2^x"], ["", ""], [null, ""]]
    .forEach(([a, b]) => assert.equal(MR.plain(a), b));
});
test("Merken: Themenbereich, Reihenfolge und Text zum Kopieren", () => {
  const MR = require("../js/merken.js"), TR = require("../js/kurs-training.js"), BK = require("../js/kurs-buch.js"), KD = require("../js/kurs-db.js"); const raw = JSON.parse(require("fs").readFileSync(__dirname + "/kurs-beispiel.json", "utf8"));
  const kap = raw.chapters[0], teil = (n, x) => Object.assign({ n, q: "Frage " + n, fx: "f(x) = x^{2}", felder: [{ typ: "wahl", l: "Richtung", o: ["links", "rechts"], a: 1 }, { typ: "zahl", l: "Wert =", a: 2 }], weg: [["x = \\f{π}{2}", "Randnotiz", ": 2"]] }, x);
  raw.training = { titel: "Klausurtraining", bloecke: [{ id: "b1", titel: "Eins", aufgaben: [{ id: "x1", titel: "Erste", quelle: "Blatt 1", min: 5, kap: kap.id, punkte: ["3"], text: "Aufgabentext", teile: [teil("a"), teil("b", { thema: "Verschiebung" })] }, { id: "x2", titel: "Zweite", quelle: "Blatt 2", min: 5, bereich: "Eigener Bereich", teile: [teil("a")] }] }] };
  const c = KD.build(raw), map = {}; map[MR.keyT(c.id, "x2", "a")] = { d: "2026-12-20" }; map[MR.keyT(c.id, "x1", "b")] = { d: "2026-12-20", a: "Richtung: links", n: "Warum?" }; map[MR.keyT(c.id, "gibtsnicht", "a")] = { d: "2026-12-20" }; map["anderer-kurs:t:x1:a"] = { d: "2026-12-20" };
  const l = MR.list(c, map); assert.deepEqual(l.map(x => x.thema), ["Verschiebung", "Zweite"], "Kurs-Reihenfolge, Unbekanntes und andere Kurse fehlen");
  assert.deepEqual(MR.gruppen(l).map(g => g.bereich), [c.chapters[0].short, "Eigener Bereich"]);
  const eins = MR.text(c, [l[0]], "22.12.2026"); [/Hilf mir bitte bei dieser Aufgabe/, /Klausur ist am 22\.12\.2026/, /Thema: Verschiebung \(Punkt 3 auf dem Zettel\)/, /„Erste“, Teil b/, /f\(x\) = x²/, /eingetippt: Richtung: links/, /verstehe ich nicht: Warum\?/, /x = π\/2 {3}\| : 2 {3}\(Randnotiz\)/].forEach(r => assert.match(eins, r)); assert.doesNotMatch(eins, /undefined|\\f|\{/);
  const zwei = MR.text(c, l); assert.match(zwei, /=== Aufgabe 2 von 2 ===/); assert.equal(MR.text(c, []), "");
  assert.equal(MR.antwort(raw.training.bloecke[0].aufgaben[0].teile[0], i => [1, " 2,5 "][i]), "Richtung: rechts; Wert: 2,5"); assert.equal(MR.antwort(raw.training.bloecke[0].aufgaben[0].teile[0], () => null), "");
  const b = BK.allTasks(c)[0]; if (b) { const x = MR.info(c, MR.keyB(c.id, b.key)); assert.equal(x.art, "b"); assert.ok(x.frage && x.bereich); }
  assert.equal(TR.all(c).length, 2);
});

/* ---------- Klausurtraining (js/kurs-training.js) ---------- */
test("Training: Zahlen, Listen, Punkte und Terme werden so gelesen, wie man sie tippt", () => {
  const TR = require("../js/kurs-training.js"); const nah = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + " ≠ " + b);
  [["−1,5", -1.5], ["-1.5", -1.5], ["1/2", 0.5], ["-3/2", -1.5], ["1 1/2", 1.5], ["2π", 2 * Math.PI], ["7π/4", 7 * Math.PI / 4], ["pi", Math.PI], ["x1 = 4", 4], ["f(0) = 2", 2], ["≈ 1,31", 1.31], ["2 m", 2], ["13,65 °C", 13.65], ["20,25 mm/Tag", 20.25], ["7:30", 7.5], ["7:30 Uhr", 7.5], ["15 Uhr", 15], ["½", 0.5]].forEach(([t, v]) => nah(TR.num(t), v));
  ["", "abc", "x", "1;2"].forEach(t => assert.ok(isNaN(TR.num(t)), t));
  const eine = (t, v) => assert.ok(TR.lists(t).some(l => l.length === v.length && l.every((x, i) => Math.abs(x - v[i]) < 1e-9)), t + " → " + JSON.stringify(TR.lists(t)));
  eine("0; 4; −4", [0, 4, -4]); eine("0, 4, -4", [0, 4, -4]); eine("0,4,-4", [0, 4, -4]); eine("0,5 und -1,5", [0.5, -1.5]); eine("x1=0, x2=4 und x3=-4", [0, 4, -4]); eine("x₁ = 0,5; x₂ = −1,5", [0.5, -1.5]); eine("L = {0; 2}", [0, 2]); eine("±2", [2, -2]); eine("1,5±2,5", [4, -1]); eine("0 2 -2", [0, 2, -2]); eine("7:30 bis 11:00 und 18:30 bis 22:00", [7.5, 11, 18.5, 22]);
  assert.deepEqual(TR.points("N₁(0 | 0) und N₂(2|0)"), [[0, 0], [2, 0]]); assert.deepEqual(TR.points("(6,83|2,76)"), [[6.83, 2.76]]); assert.deepEqual(TR.points("(6.83, 2.76)"), [[6.83, 2.76]]); assert.deepEqual(TR.points("(1;3)"), [[1, 3]]); assert.equal(TR.points("0; 2"), null);
  ["2(x-3)^4-1,5", "g(x) = 2 · (x − 3)⁴ − 1,5", "-1.5+2*(x-3)^4", "2(x−3)⁴−3/2"].forEach(t => assert.ok(TR.sameTerm(TR.term(t), "2*(x-3)^4-1.5"), t));
  ["sin(x − 1)", "y = sin(x-1)", "1·sin(x-1)"].forEach(t => assert.ok(TR.sameTerm(TR.term(t), "sin(x-1)"), t)); assert.ok(TR.sameTerm(TR.term("2sin(2(x−π/2))+1"), "-2*sin(2*x)+1")); assert.ok(TR.sameTerm(TR.term("½x³ − 1"), "0.5*x^3-1"));
  ["sin x", "2(x-3", "", "hallo"].forEach(t => assert.equal(TR.term(t), null, t));
});
test("Training: Rückmeldungen passen zum Fehler", () => {
  const TR = require("../js/kurs-training.js"); const z = { typ: "zahlen", l: "Nullstellen", a: [0, 4, -4], fehler: [[[0, 4, 8], "Letzter Faktor!"]] };
  assert.equal(TR.check(z, "-4;0;4").ok, true); assert.equal(TR.check(z, "0;4;8").msg, "Letzter Faktor!"); assert.match(TR.check(z, "0;4").msg, /fehlt aber noch eine Lösung/); assert.match(TR.check(z, "4;-4").msg, /Auch die 0/);
  assert.match(TR.check({ typ: "zahlen", a: [0.5, -1.5] }, "0,5; 1,5").msg, /Vorzeichen/); assert.equal(TR.check(z, "(0|0);(4|0);(-4|0)").ok, true, "Nullstellen als Punkte zählen, mit Hinweis"); assert.equal(TR.check(z, "").leer, true); assert.equal(TR.check(z, "?").unlesbar, true);
  const p = { typ: "punkte", l: "S", a: [[1, 3], [2, 0]] }; assert.equal(TR.check(p, "(2|0) und (1|3)").ok, true); assert.match(TR.check(p, "1; 2").msg, /Gefragt sind aber Punkte/); assert.match(TR.check(p, "(1|3)").msg, /fehlt/); assert.match(TR.check(p, "(3|1) (0|2)").msg, /vertauscht/); assert.match(TR.check(p, "(1|0) (2|5)").msg, /y-Wert/);
  assert.match(TR.check({ typ: "zahl", a: 6 }, "-6").msg, /Vorzeichen/); assert.equal(TR.check({ typ: "zahl", a: 1.306, tol: 0.011 }, "1,31").ok, true); assert.equal(TR.check({ typ: "zahl", a: 6.8333, tol: 0.06, zeit: true }, "6:50").ok, true); assert.match(TR.check({ typ: "zahl", a: 6.8333, tol: 0.06, zeit: true }, "6,83").msg, /Uhrzeit/);
  const w = { typ: "wahl", o: ["a", "b", "c"], a: 1, nein: { 0: "nicht a" }, tipp: "Tipp" }; assert.equal(TR.check(w, 1).ok, true); assert.equal(TR.check(w, 0).msg, "nicht a"); assert.equal(TR.check(w, "2").msg, "Tipp"); assert.equal(TR.check(w, null).leer, true);
  assert.match(TR.check({ typ: "term", a: "sin(x)+2" }, "sin x + 2").msg, /Klammer/);
});
test("Training: Formeltext wird sicher zu HTML, Daten werden geprüft und durchgereicht", () => {
  const TR = require("../js/kurs-training.js"), KD = require("../js/kurs-db.js"); const raw = JSON.parse(require("fs").readFileSync(__dirname + "/kurs-beispiel.json", "utf8"));
  assert.equal(TR.fmt("x^{2} < 3 & **fett**"), "x<sup>2</sup> &lt; 3 &amp; <b>fett</b>"); assert.match(TR.fmt("\\f{1}{2}"), /class="mf"><span>1<\/span><span>2<\/span>/); assert.match(TR.fmt("\\w{(\\f{p}{2})^{2} − q}"), /class="mw".*class="mp">\(.*<sup>2<\/sup>/); assert.ok(!/<img/.test(TR.fmt("<img src=x onerror=1>")));
  assert.equal(KD.build(raw).training, undefined); assert.equal(TR.has(KD.build(raw)), false);
  const a = (id, extra) => Object.assign({ id, titel: "T", quelle: "Q", min: 5, teile: [{ n: "a", q: "f(x) = 0?", felder: [{ typ: "zahl", l: "x", a: 2, fehler: [[3, "nö"]] }], weg: [["x = 2"]] }] }, extra);
  const t = { titel: "Klausurtraining", bloecke: [{ id: "b1", titel: "Eins", tag: "2026-12-20", aufgaben: [a("x1"), a("x2")] }, { id: "b2", titel: "Zwei", aufgaben: [a("x3")] }] };
  const c = KD.build(Object.assign({}, raw, { training: t })); assert.deepEqual(TR.validate(c.training, c), []); assert.deepEqual(TR.all(c).map(x => [x.nr, x.a.id, x.b.id]), [[1, "x1", "b1"], [2, "x2", "b1"], [3, "x3", "b2"]]);
  const st = m => y => m[y.id] || ""; assert.equal(TR.next(c, st({})).a.id, "x1"); assert.equal(TR.next(c, st({ x1: "ok" }), "x1").a.id, "x2"); assert.equal(TR.next(c, st({ x1: "nochmal", x2: "ok" }), "x2").a.id, "x3", "erst Offenes"); assert.equal(TR.next(c, st({ x1: "nochmal", x2: "ok", x3: "ok" }), "x3").a.id, "x1", "dann Nochmal"); assert.equal(TR.next(c, st({ x1: "ok", x2: "ok", x3: "ok" })), null);
  const bad = f => { const k = JSON.parse(JSON.stringify(t)); f(k); return TR.validate(k, c).join(" "); };
  assert.match(bad(k => k.bloecke[1].aufgaben[0].id = "x1"), /doppelt/); assert.match(bad(k => k.bloecke[0].aufgaben[0].kap = "gibtsnicht"), /gibt es nicht/); assert.match(bad(k => k.bloecke[0].aufgaben[0].teile[0].felder[0].fehler = [[2, "nö"]]), /falsche Rückmeldung/); assert.match(bad(k => k.bloecke[0].aufgaben[0].teile[0].q = "\\f{1}{2"), /Klammern/); assert.match(bad(k => k.bloecke[0].aufgaben[0].buch = ["x|y"]), /im Buch nicht gefunden/);
});
test("Training: das Wichtigste zuerst, Runde nach Zeit, Operatoren, Zeitspannen", () => {
  const TR = require("../js/kurs-training.js"); const a = (id, min, punkte) => ({ id, titel: id, quelle: "Q", min, punkte, teile: [] });
  const c = { training: { bloecke: [{ id: "b1", titel: "Eins", aufgaben: [a("x1", 5, ["1"]), a("x2", 12, ["1", "2"])] }, { id: "b2", titel: "Zwei", aufgaben: [a("x3", 20, ["2"]), a("x4", 8, ["3"])] }] } };
  const ids = (m, sp) => TR.wichtig(c, y => m[y.id] || "", sp).map(e => e.x.a.id);
  assert.deepEqual(ids({}), ["x2", "x1", "x3", "x4"], "zwei offene Punkte zählen mehr, sonst der Reihe nach"); assert.deepEqual(ids({ x1: "ok", x3: "ok" }), ["x2", "x4"], "Gleichstand → der Reihe nach"); assert.deepEqual(ids({ x2: "ok" }), ["x4", "x1", "x3"], "Punkt 3 hat noch keine sichere Aufgabe, 1 und 2 schon je eine");
  assert.deepEqual(ids({ x2: "nochmal" }, y => y.id === "x2"), ["x1", "x3", "x4", "x2"], "heute schon zurückgestellt → ans Ende"); assert.deepEqual(ids({ x1: "ok", x2: "ok", x3: "ok", x4: "ok" }), []);
  const l = TR.wichtig(c, () => ""); const r = min => TR.runde(l, min).map(e => e.x.a.id); assert.deepEqual(r(10), ["x1"]); assert.deepEqual(r(25), ["x2", "x1", "x4"]); assert.deepEqual(r(45), ["x2", "x1", "x3", "x4"]); assert.deepEqual(r(3), ["x1"], "passt nichts, dann die kürzeste"); assert.deepEqual(TR.runde([], 10), []);
  const ops = TR.operatoren({ chapters: [{ sec: [{ tbl: [["Operator", "Bedeutung", "Aufschreiben"], ["angeben, nennen", "nur das Ergebnis", "…"], ["bestimmen", "mit Weg", "…"]] }] }] }); assert.equal(ops.length, 2);
  const f = t => TR.findeOperatoren(t, ops).map(x => t.slice(x.von, x.bis) + x.op); assert.deepEqual(f("Geben Sie die Nullstellen an. Bestimmen Sie den Grad."), ["Geben0", "Bestimmen1"]); assert.deepEqual(f("Geben Sie den Wert ein."), [], "„geben … ein“ ist nicht „angeben“"); assert.deepEqual(f("Man kann den Grad bestimmen."), []);
  const z = { typ: "zahlen", a: [7.5, 11], tol: 0.2, zeit: true }; ["zwischen 7:30 und 11:00 Uhr", "von 7:30 bis 11:00", "ab ungefähr 7:30 bis circa 11:00 Uhr", "7:30–11:00"].forEach(t => assert.equal(TR.check(z, t).ok, true, t));
  const eng = Object.assign({}, z, { tol: 0.02 }); ["7.30 bis 11.00 Uhr", "7,30; 11,00", "7.30 und 11"].forEach(t => assert.equal(TR.check(eng, t).ok, true, t)); assert.equal(TR.check(eng, "7.40; 11.00").ok, false);
});
test("Training: Uhrzeit mit Punkt oder Komma zählt als Uhrzeit, eine Dezimalzahl bekommt den Hinweis", () => {
  const TR = require("../js/kurs-training.js"), f = { typ: "zahl", a: 6.8333, tol: 0.06, zeit: true, fehler: [[6.5, "abgerundet"], [7.3833, "83 Minuten"]] };
  ["6:50", "6.50", "6,50", "6.50 Uhr", " 6 : 50 "].forEach(t => assert.equal(TR.check(f, t).ok, true, t));
  assert.match(TR.check(f, "6,83").msg, /Schreib sie noch als Uhrzeit/); assert.equal(TR.check(f, "6.30").msg, "abgerundet"); assert.equal(TR.check(f, "6,5").msg, "abgerundet"); assert.equal(TR.check(f, "7.23").msg, "83 Minuten"); assert.equal(TR.check(f, "7.10").ok, false);
  assert.equal(TR.check({ typ: "zahl", a: 15, tol: 0.06, zeit: true }, "15.00").ok, true); assert.equal(TR.check({ typ: "zahl", a: 6.5, tol: 0.01 }, "6,50").ok, true, "ohne Uhrzeit bleibt es eine Dezimalzahl");
});
test("Graph: eigene Teilstriche, halbe Kästchen und Flächen", () => {
  const KD = require("../js/kurs-db.js"); const p = { fns: ["-x^2/6+4.5"], x: [0, 6], y: [0, 5] };
  const n = s => (s.match(/class="gr s"/g) || []).length; assert.equal(n(KD.plot(p)), 0); assert.ok(n(KD.plot(Object.assign({ sub: 2, xs: 1, ys: 1 }, p))) >= 10); assert.match(KD.plot(Object.assign({ flaechen: [{ x: [0, 2], y: [0, 3.83] }] }, p)), /<rect class="fl"/);
});

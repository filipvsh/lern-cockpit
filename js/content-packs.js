/* =====================================================================
   LERN-COCKPIT · INHALTS-PAKETE
   Einmalige Aktualisierungen der Lerndaten, die beim Start laufen
   (Merker in „einstellungen“: packs_done). Nur INSERT und PATCH.
   Ein Paket, dessen Voraussetzung fehlt (z. B. keine Mathe-Klausur
   eingetragen), läuft beim nächsten Start erneut.
   ===================================================================== */
const VETEMENTS = [
  // les styles
  ["cool", "cool"], ["sportif / sportive", "sportlich"], ["chic", "schick"], ["élégant / élégante", "elegant"], ["moderne", "modern"],
  ["simple", "einfach"], ["classique", "klassisch"], ["original / originale", "originell"], ["décontracté / décontractée", "locker"], ["confortable", "bequem"],
  // les noms
  ["le pantalon", "die Hose"], ["le jean", "die Jeans"], ["le pull", "der Pullover"], ["le t-shirt", "das T-Shirt"], ["la chemise", "das Hemd"],
  ["la jupe", "der Rock"], ["la robe", "das Kleid"], ["l'anorak", "die Jacke"], ["des chaussures", "die Schuhe"], ["des baskets", "die Turnschuhe"],
  ["une casquette", "die Kappe"], ["un short", "die Shorts"], ["un manteau", "der Mantel"],
  // faire du shopping
  ["acheter", "kaufen"], ["chercher", "suchen"], ["essayer", "anprobieren"], ["payer", "bezahlen"], ["coûter", "kosten"],
  ["le prix", "der Preis"], ["le magasin", "das Geschäft"], ["cher / chère", "teuer"], ["pas cher / pas chère", "nicht teuer, günstig"],
  // les verbes
  ["porter", "tragen"], ["mettre", "anziehen"], ["aimer", "mögen"], ["préférer", "vorziehen"], ["aller", "gehen"], ["vouloir", "wollen"], ["avoir", "haben"],
  // les couleurs (m / f)
  ["rouge", "rot"], ["jaune", "gelb"], ["vert / verte", "grün"], ["bleu / bleue", "blau"], ["gris / grise", "grau"], ["noir / noire", "schwarz"],
  ["blanc / blanche", "weiß"], ["rose", "rosa"], ["violet / violette", "lila"], ["marron", "braun"], ["orange", "orange"], ["beige", "beige"]
];
const VET_NAME = "Les vêtements";
const MUSIQUE = [
  // la musique et les gens
  ["la musique", "die Musik"], ["la chanson", "das Lied"], ["le chanteur / la chanteuse", "der Sänger / die Sängerin"], ["le musicien / la musicienne", "der Musiker / die Musikerin"],
  ["le groupe", "die Band"], ["le / la fan", "der Fan"], ["le public", "das Publikum"], ["l'artiste (m./f.)", "der Künstler / die Künstlerin"],
  // le concert
  ["le concert", "das Konzert"], ["le festival", "das Festival"], ["la scène", "die Bühne"], ["la tournée", "die Tournee"], ["le billet", "die Eintrittskarte"], ["applaudir", "klatschen, applaudieren"], ["avoir le trac", "Lampenfieber haben"],
  // la chanson
  ["l'album (m.)", "das Album"], ["le tube", "der Hit"], ["les paroles (f.)", "der Liedtext"], ["la mélodie", "die Melodie"], ["le rythme", "der Rhythmus"], ["la voix", "die Stimme"],
  ["le refrain", "der Refrain"], ["le couplet", "die Strophe"], ["le clip", "das Musikvideo"],
  // les instruments
  ["l'instrument (m.)", "das Instrument"], ["la guitare", "die Gitarre"], ["la batterie", "das Schlagzeug"], ["le piano", "das Klavier"], ["le violon", "die Geige"], ["la basse", "der Bass"],
  ["le micro", "das Mikrofon"], ["le casque", "der Kopfhörer"], ["les écouteurs (m.)", "die Ohrhörer"],
  // les genres
  ["le genre musical", "die Musikrichtung"], ["le rap", "der Rap"], ["le rock", "der Rock"], ["la pop", "der Pop"], ["la musique classique", "die klassische Musik"], ["la playlist", "die Playlist"], ["le streaming", "das Streaming"],
  // les verbes
  ["écouter de la musique", "Musik hören"], ["chanter", "singen"], ["danser", "tanzen"], ["jouer de la guitare", "Gitarre spielen"], ["jouer du piano", "Klavier spielen"],
  ["composer", "komponieren"], ["enregistrer", "aufnehmen"], ["sortir un album", "ein Album herausbringen"], ["télécharger", "herunterladen"],
  // donner son avis
  ["fort / forte", "laut"], ["doux / douce", "sanft"], ["triste", "traurig"], ["joyeux / joyeuse", "fröhlich"], ["entraînant / entraînante", "mitreißend"],
  ["mon chanteur préféré", "mein Lieblingssänger"], ["ma chanson préférée", "mein Lieblingslied"], ["ça me plaît", "das gefällt mir"], ["j'adore", "ich liebe (es)"], ["je déteste", "ich hasse (es)"],
  ["ça me donne envie de danser", "das macht mir Lust zu tanzen"], ["la chanson parle de …", "das Lied handelt von …"]
];
const MUS_NAME = "La musique";

const upcomingExam = re => upcomingKL().filter(k => !isVocabTest(k) && re.test(k.fach)).sort((a, b) => a.datum < b.datum ? -1 : 1)[0] || null;
async function ensureTopic(k, title) {
  let t = topicsOfExam(k.id).find(x => x.title.toLowerCase() === title.toLowerCase());
  if (!t) t = (await dbInsert("topics", { title, exam_id: k.id, subject_id: subjectId(k.fach), priority: 3, status: "active" })).row;
  else if (t.status !== "active") await dbPatch("topics", t.id, { status: "active" });
  return t;
}
async function ensureSub(t, title, sort) {
  let s = subsOfTopic(t.id).find(x => x.title.toLowerCase() === title.toLowerCase());
  if (!s) s = (await dbInsert("subtopics", { topic_id: t.id, title, difficulty: 2, sort })).row;
  return s;
}
/** Übungen anlegen, die es (am Fragetext erkannt) noch nicht gibt */
async function ensureExercises(st, rows) {
  const missing = rows.filter(r => !exercisesOf(st.id).some(e => e.question === r.question))
    .map(r => Object.assign({ id: Engine.uuid(), subtopic_id: st.id, difficulty: 2, source: "ai", created_at: new Date().toISOString() }, r));
  if (!missing.length) return;
  // Multiple-Choice- und offene Aufgaben haben verschiedene Spalten → je Form ein eigener Insert
  for (const part of Engine.groupByShape(missing)) { await Api.insert("exercises", part); ES.exercises.push(...part); }
}
const mc = (question, options, correct_index, solution) => ({ type: "multiple_choice", question, options, correct_index, solution });
const open_ = (question, solution, type) => ({ type: type || "free_text", question, solution });


const PACKS = [
  { id: "vetements-1809", label: "Vokabeln „Les vêtements“", run: async () => {
    let col = ES.collections.find(c => c.name.toLowerCase() === VET_NAME.toLowerCase());
    if (!col) col = (await dbInsert("vocab_collections", { name: VET_NAME, source_language: "fr", target_language: "de", subject_id: subjectId("Französisch"), description: "Mindmap 18.09.26" })).row;
    const have = new Set(cardsOf(col.id).map(v => Engine.normalize(v.begriff)));
    const rows = VETEMENTS.filter(([b]) => !have.has(Engine.normalize(b))).map(([b, m]) => ({ begriff: b, bedeutung: m, sprache: col.name, collection_id: col.id, source_language: "fr", target_language: "de", subject_id: col.subject_id || null, level: 0, next: todayISO(), alternatives: [] }));
    if (rows.length) { const r = await Api.insert("vokabeln", rows); (Array.isArray(r) && r.length ? r : rows).forEach(x => STATE.vo.push(normVO(x))); }
    return rows.length + " Vokabeln";
  } },
  { id: "vetements-fix-1", label: "Vokabeln „Les vêtements“ korrigiert", run: async () => {
    // préférer stand mit einer Zusatzbedeutung drin, die nicht auf dem Blatt steht
    const col = ES.collections.find(c => c.name.toLowerCase() === VET_NAME.toLowerCase()); if (!col) return true;
    const v = cardsOf(col.id).find(x => x.begriff === "préférer" && x.bedeutung !== "vorziehen");
    if (v) await dbPatch("vokabeln", v.id, { bedeutung: "vorziehen" });
    return true;
  } },
  { id: "musique-fr", label: "Vokabeln „La musique“", run: async () => {
    let col = ES.collections.find(c => c.name.toLowerCase() === MUS_NAME.toLowerCase());
    if (!col) col = (await dbInsert("vocab_collections", { name: MUS_NAME, source_language: "fr", target_language: "de", subject_id: subjectId("Französisch"), description: "Thema Musik (Dez. 2026)" })).row;
    const have = new Set(cardsOf(col.id).map(v => Engine.normalize(v.begriff)));
    const rows = MUSIQUE.filter(([b]) => !have.has(Engine.normalize(b))).map(([b, m]) => ({ begriff: b, bedeutung: m, sprache: col.name, collection_id: col.id, source_language: "fr", target_language: "de", subject_id: col.subject_id || null, level: 0, next: todayISO(), alternatives: [] }));
    if (rows.length) { const r = await Api.insert("vokabeln", rows); (Array.isArray(r) && r.length ? r : rows).forEach(x => STATE.vo.push(normVO(x))); }
    const k = upcomingExam(/^Französisch$/);
    if (k && !(k.vokabel_lektionen || []).some(x => String(x).toLowerCase() === MUS_NAME.toLowerCase())) await saveKL(k, { vokabel_lektionen: (k.vokabel_lektionen || []).concat([MUS_NAME]) });
    return rows.length + " Vokabeln";
  } },
  { id: "fahrschule-weg", label: "Fahrschule archiviert", run: async () => {
    // Fahrschule wird nicht mehr gebraucht: Sammlungen ins Archiv (Lernstand bleibt, nichts gelöscht)
    const fs = ES.collections.filter(c => /^Fahrschule\b/i.test(c.name) && !isArchived(c.id));
    for (const c of fs) await setArchived(c.id, true);
    return fs.length ? plural(fs.length, "Sammlung", "Sammlungen") : true;
  } },
  { id: "englisch-archiv", label: "Englisch archiviert", run: async () => {
    if (upcomingExam(/^Englisch$/)) return false;   // solange eine Englisch-Klausur ansteht, bleibt alles
    const en = ES.collections.filter(c => c.source_language === "en" && !isArchived(c.id));
    for (const c of en) await setArchived(c.id, true);
    return en.length ? plural(en.length, "Sammlung", "Sammlungen") : true;
  } },
  { id: "leichte-woerter", label: "Sehr leichte Wörter abgehakt", run: async () => {
    const easy = STATE.vo.filter(v => Engine.isNew(v) && Engine.isTrivial(v));
    easy.forEach(markCardKnown);
    return easy.length ? plural(easy.length, "Wort", "Wörter") : true;
  } },
  { id: "mathe-potenzfunktionen", label: "Mathe: Potenzfunktionen", run: async () => {
    const k = upcomingExam(/^Mathe$/); if (!k) return false;
    // alte Themen (z. B. Graphen, lineare Funktionen) pausieren – nicht löschen
    for (const t of topicsOfExam(k.id)) if (t.title !== "Potenzfunktionen" && t.status === "active") await dbPatch("topics", t.id, { status: "paused" });
    if (!/potenz/i.test(k.thema || "")) await saveKL(k, { thema: "Potenzfunktionen" });
    const t = await ensureTopic(k, "Potenzfunktionen");
    const s1 = await ensureSub(t, "Gerade Exponenten (x², x⁴, x⁶ …)", 0);
    await ensureExercises(s1, [
      mc("Welche Symmetrie hat f(x) = x⁴?", ["Achsensymmetrisch zur y-Achse", "Punktsymmetrisch zum Ursprung", "Keine Symmetrie"], 0, "Gerader Exponent → f(−x) = f(x) → achsensymmetrisch zur y-Achse."),
      mc("Wie verhält sich f(x) = x⁴ für x → +∞ und x → −∞?", ["Beide Male gegen +∞", "−∞ und +∞", "Gegen 0"], 0, "Gerader Exponent: links und rechts geht der Graph nach oben."),
      mc("Durch welche drei Punkte gehen alle Graphen y = xⁿ mit geradem n?", ["(−1|1), (0|0), (1|1)", "(−1|−1), (0|0), (1|1)", "(0|1), (1|1), (2|4)"], 0, "(−1)ⁿ = 1 bei geradem n."),
      open_("Vergleiche die Graphen von x² und x⁴: Was ist bei x⁴ anders?", "Gleiche Punkte (−1|1), (0|0), (1|1). Zwischen −1 und 1 ist x⁴ flacher (näher an der x-Achse), außerhalb steiler.")
    ]);
    const s2 = await ensureSub(t, "Ungerade Exponenten (x³, x⁵ …)", 1);
    await ensureExercises(s2, [
      mc("Welche Symmetrie hat f(x) = x⁵?", ["Punktsymmetrisch zum Ursprung", "Achsensymmetrisch zur y-Achse", "Keine Symmetrie"], 0, "Ungerader Exponent → f(−x) = −f(x) → punktsymmetrisch zum Ursprung."),
      mc("Wie verhält sich f(x) = x⁵ für x → −∞?", ["Gegen −∞", "Gegen +∞", "Gegen 0"], 0, "Ungerader Exponent: von links unten nach rechts oben."),
      mc("Durch welche Punkte gehen alle Graphen y = xⁿ mit ungeradem n?", ["(−1|−1), (0|0), (1|1)", "(−1|1), (0|0), (1|1)", "(0|0), (1|0), (2|8)"], 0, "(−1)ⁿ = −1 bei ungeradem n.")
    ]);
    const s3 = await ensureSub(t, "Negative Exponenten (x⁻¹, x⁻² …)", 2);
    await ensureExercises(s3, [
      open_("Schreib x⁻² als Bruch.", "x⁻² = 1/x²"),
      open_("Schreib 1/x³ als Potenz.", "1/x³ = x⁻³"),
      mc("Welche Definitionsmenge hat f(x) = x⁻¹?", ["ℝ ohne 0", "Alle reellen Zahlen", "Nur positive Zahlen"], 0, "Durch 0 darf man nicht teilen: x ≠ 0."),
      mc("Welche Asymptoten hat f(x) = 1/x²?", ["x-Achse und y-Achse", "Nur die x-Achse", "Keine"], 0, "Für x → ±∞ geht f gegen 0 (x-Achse), bei x → 0 gegen ∞ (y-Achse)."),
      mc("Welche Symmetrie hat f(x) = x⁻²?", ["Achsensymmetrisch zur y-Achse", "Punktsymmetrisch zum Ursprung", "Keine"], 0, "Exponent −2 ist gerade → achsensymmetrisch."),
      mc("Welche Symmetrie hat f(x) = x⁻³?", ["Punktsymmetrisch zum Ursprung", "Achsensymmetrisch zur y-Achse", "Keine"], 0, "Exponent −3 ist ungerade → punktsymmetrisch."),
      open_("Berechne 2⁻³.", "2⁻³ = 1/2³ = 1/8 = 0,125")
    ]);
    const s4 = await ensureSub(t, "Potenzgesetze & Umformen", 3);
    await ensureExercises(s4, [
      open_("Vereinfache x³ · x⁴.", "x³ · x⁴ = x⁷ (Exponenten addieren)"),
      open_("Vereinfache x⁵ : x².", "x⁵ : x² = x³ (Exponenten subtrahieren)"),
      open_("Vereinfache (x²)³.", "(x²)³ = x⁶ (Exponenten multiplizieren)"),
      open_("Vereinfache x⁻² · x⁵.", "x⁻² · x⁵ = x³"),
      mc("Was ist x⁰ (x ≠ 0)?", ["1", "0", "x"], 0, "Jede Zahl (außer 0) hoch 0 ist 1.")
    ]);
    const s5 = await ensureSub(t, "Strecken, Spiegeln, Verschieben", 4);
    await ensureExercises(s5, [
      mc("Was macht das Minus in f(x) = −2x⁴?", ["Spiegelt an der x-Achse (und streckt mit 2)", "Verschiebt nach links", "Spiegelt an der y-Achse"], 0, "Faktor −2: Spiegelung an der x-Achse und Streckung um 2."),
      open_("Wie liegt f(x) = (x − 3)⁴ + 1 im Vergleich zu x⁴?", "3 nach rechts und 1 nach oben verschoben. Der tiefste Punkt liegt bei (3|1)."),
      mc("f(x) = 0,5·x³ – was bewirkt der Faktor 0,5?", ["Stauchung (flacher)", "Streckung (steiler)", "Verschiebung nach unten"], 0, "Faktor zwischen 0 und 1 staucht den Graphen.")
    ]);
    return "Thema Potenzfunktionen";
  } },
  { id: "mathe-potenz-2", label: "Mathe: Klausur-Training", run: async () => {
    const k = upcomingExam(/^Mathe$/); if (!k) return false;
    const t = await ensureTopic(k, "Potenzfunktionen");
    const s = await ensureSub(t, "Klausur-Training (gemischt)", 5);
    await ensureExercises(s, [
      open_("Untersuche f(x) = −2x⁴: Symmetrie und Verhalten für x → +∞ und x → −∞.", "Exponent 4 ist gerade → achsensymmetrisch zur y-Achse.\nFaktor −2 ist negativ → nach unten geöffnet.\nx → +∞: f(x) → −∞\nx → −∞: f(x) → −∞"),
      open_("Gib Definitionsmenge und Wertemenge von f(x) = x⁻² an.", "x⁻² = 1/x² → durch 0 teilen geht nicht.\nD = ℝ \\ {0}\n1/x² ist immer positiv → W = ℝ⁺ (alle Zahlen > 0)"),
      open_("Vereinfache (2x³)².", "(2x³)² = 2² · (x³)² = 4 · x⁶ = 4x⁶"),
      open_("Vereinfache x⁻³ · x⁵ : x.", "x⁻³ · x⁵ = x² (Exponenten addieren: −3 + 5)\nx² : x = x¹ = x"),
      open_("Löse x⁴ = 81.", "x⁴ = 81 → x = ⁴√81 = 3\nGerader Exponent → auch die negative Zahl: x = −3\nL = {−3; 3}"),
      open_("Löse x³ = −8.", "Ungerader Exponent → genau eine Lösung, auch für negative Zahlen.\nx = ³√(−8) = −2\nL = {−2}"),
      open_("Löse x⁻² = 4.", "x⁻² = 1/x² = 4 → x² = 1/4 → x = ±1/2\nL = {−0,5; 0,5}"),
      open_("Berechne f(2) und f(−2) für f(x) = 3x⁻². Was fällt dir auf?", "f(2) = 3 · 1/2² = 3/4 = 0,75\nf(−2) = 3 · 1/(−2)² = 3/4 = 0,75\nGleiche Werte → passt zur Achsensymmetrie (gerader Exponent)."),
      open_("Beschreibe, wie der Graph von f(x) = −(x + 1)³ + 2 aus dem Graphen von x³ entsteht.", "1. Um 1 nach links verschoben (x + 1)\n2. An der x-Achse gespiegelt (Minus davor)\n3. Um 2 nach oben verschoben (+ 2)\nWendepunkt (Symmetriezentrum) bei (−1|2)."),
      open_("Gib eine Funktion der Form f(x) = a·x⁴ an, deren Graph durch den Punkt (1|3) geht.", "Punkt einsetzen: 3 = a · 1⁴ → a = 3\nf(x) = 3x⁴"),
      open_("Gib eine Funktion der Form f(x) = a·x³ an, deren Graph durch (2|−4) geht.", "−4 = a · 2³ = 8a → a = −0,5\nf(x) = −0,5x³"),
      mc("Welcher Punkt liegt auf dem Graphen von f(x) = x⁻¹?", ["(2|0,5)", "(2|−2)", "(0|0)", "(−1|1)"], 0, "1/2 = 0,5 → (2|0,5). Bei x = 0 ist f nicht definiert."),
      mc("Welche Funktion ist punktsymmetrisch zum Ursprung?", ["f(x) = x⁻³", "f(x) = x⁻²", "f(x) = x² + 1", "f(x) = (x − 1)³"], 0, "Ungerader Exponent ohne Verschiebung → punktsymmetrisch. (x − 1)³ ist verschoben."),
      mc("f(x) = x⁶ und g(x) = x² – welche Aussage stimmt für 0 < x < 1?", ["x⁶ < x²", "x⁶ > x²", "x⁶ = x²", "Kommt auf x an"], 0, "Zahlen zwischen 0 und 1 werden durch höhere Potenzen kleiner: 0,5⁶ ≈ 0,016 < 0,5² = 0,25.")
    ]);
    return "14 Klausur-Aufgaben";
  } },
  { id: "mathe-checkliste", label: "Mathe: Checkliste 1. Klausur", run: async () => {
    const k = upcomingExam(/^Mathe$/); if (!k) return false;
    // laut Checkliste kommen auch lineare und quadratische Funktionen dran → pausierte Themen wieder aktiv
    for (const t of topicsOfExam(k.id)) if (t.status === "paused") await dbPatch("topics", t.id, { status: "active" });
    if (!/quadrat/i.test(k.thema || "")) await saveKL(k, { thema: "Funktionen: linear, quadratisch, Potenzfunktionen (Checkliste)" });
    return "Checkliste mit 14 Punkten";
  } },
  { id: "mathe-1-geschrieben", label: "Mathe-Klausur geschrieben", run: async () => {
    // die 1. Mathe-Klausur (um den 3.–4.11.2026) ist geschrieben → aus „anstehend“ nehmen, nichts löschen
    const near = STATE.kl.filter(k => /^Mathe$/.test(k.fach) && k.datum && k.punkte == null && daysUntil(k.datum) <= 1 && daysUntil(k.datum) >= -21).sort((a, b) => a.datum < b.datum ? 1 : -1)[0];   // nur bis morgen – spätere Mathe-Klausuren bleiben
    if (!near) return true;
    await markKlDone(near);
    return "Mathe-Klausur als geschrieben markiert";
  } },
  { id: "klausurplan-2-ef", label: "Klausurplan Nr. 2 eingetragen", run: async () => {
    // Aushang „Klausur Nr. 2 · EF · 2026/27“ – nur Filips schriftliche Fächer (Kurs + Lehrkraft geprüft).
    // Chemie, SoWi, Philosophie sind bei ihm mündlich → keine Klausur. Räume „nn“ = noch offen, Uhrzeit nicht angegeben.
    const PLAN = [
      ["Physik", "2026-11-23", "3.–4. Stunde"], ["Sport", "2026-12-08", "3.–4. Stunde"], ["Englisch", "2026-12-10", "3.–4. Stunde"],
      ["Erdkunde", "2026-12-16", "3.–4. Stunde"], ["Deutsch", "2026-12-17", "3.–4. Stunde"], ["Mathe", "2026-12-22", "5.–6. Stunde"], ["Französisch", "2027-01-08", "3.–4. Stunde"]
    ];
    const t = todayISO(); let added = 0, moved = 0;
    for (const [fach, datum, std] of PLAN) {
      const desc = "Klausur Nr. 2 · " + std + " · Raum folgt (laut Aushang)";
      if (STATE.kl.some(k => k.fach === fach && k.datum === datum)) continue;                       // schon eingetragen
      // vorab angelegte „Nr. 2“ mit anderem Datum → nur das Datum korrigieren
      const pre = STATE.kl.find(k => k.fach === fach && k.punkte == null && !isVocabTest(k) && k.datum >= t && (+k.nr === 2 || /nr\.?\s*2\b/i.test(k.thema || "")));
      if (pre) { await saveKL(pre, { datum, description: pre.description || desc }); moved++; continue; }
      const base = { fach, thema: "Klausur Nr. 2 (" + (KURSE[fach] || fach) + (LEHRER[fach] ? ", " + LEHRER[fach] : "") + ")", datum, prep: "Nicht begonnen" };
      const ext = { nr: 2, kurs: KURSE[fach] || null, lehrer: LEHRER[fach] || null, halbjahr: hjOf(datum), dauer: 90, description: desc };
      if (engineReady()) Object.assign(ext, { subject_id: subjectId(fach), topics_migrated: true });
      let r; try { r = await sbInsert("klausuren", Object.assign({}, base, ext)); } catch (e) { if (e.network) throw e; r = await sbInsert("klausuren", base); }
      const k = normKL(Object.assign({}, r, ext)); k.description = desc; STATE.kl.push(k); added++;
    }
    try { await sbInsert("neuigkeiten", { titel: "Klausurplan Nr. 2 (EF) ist da – " + plural(added + moved, "Klausur", "Klausuren") + " eingetragen", datum: t, quelle: "Aushang" }); } catch (e) {}
    return added || moved ? plural(added + moved, "Klausur", "Klausuren") + " (Klausurplan Nr. 2)" : true;
  } },
  { id: "physik-kinematik-1", label: "Physik: Checkliste + Lernplan Kinematik", run: async () => {
    // Checkliste der Lehrkraft (TaskCards „beschleunigte Bewegung“ → Übung für die Klausur) + Lernplan bis 23.11.
    const k = STATE.kl.filter(x => x.fach === "Physik" && !isVocabTest(x) && x.punkte == null && x.datum >= todayISO()).sort((a, b) => a.datum < b.datum ? -1 : 1)[0];
    if (!k || typeof PHYS === "undefined") return false;
    const old = klCheck(k.id);
    const c = old && old.src !== "lehrer" ? Object.assign({}, old, { plan: old.plan || PHYS.PLAN }) : { title: "Checkliste Kinematik (HUBA)", fach: "Physik", src: "lehrer", items: PHYS.ITEMS, st: (old && old.st) || {}, plan: PHYS.PLAN, planDone: (old && old.planDone) || {}, d: todayISO() };
    await klCheckSave(k.id, c);
    return "Physik-Lernplan bis zur Klausur";
  } },
  { id: "franz-klausur", label: "Französisch-Klausur vorbereitet", run: async () => {
    const k = upcomingExam(/^Französisch$/); if (!k) return false;
    const col = ES.collections.find(c => c.name.toLowerCase() === VET_NAME.toLowerCase());
    if (col && !(k.vokabel_lektionen || []).some(x => String(x).toLowerCase() === col.name.toLowerCase())) await saveKL(k, { vokabel_lektionen: (k.vokabel_lektionen || []).concat([col.name]) });
    const t = await ensureTopic(k, "Klausur Französisch");
    const s1 = await ensureSub(t, "Texte schreiben (2 Texte)", 0);
    await ensureExercises(s1, [
      open_("Schreib eine kurze Mail (ca. 80 Wörter) an eine Freundin: Du warst shoppen. Was hast du gekauft, wie sieht es aus, was hat es gekostet?", "Salut Léa,\nHier, je suis allé(e) au magasin avec ma mère. J'ai acheté un pull bleu et une casquette noire. Le pull est très confortable et pas cher : il coûte 20 euros. La casquette est cool, mais un peu chère. J'aime beaucoup mon nouveau style décontracté !\nEt toi, tu aimes faire du shopping ?\nBises,\n…\n\nBausteine: Hier, je suis allé(e) … · J'ai acheté … · Il/Elle coûte … · Je préfère … · Et toi ?", "short_writing"),
      open_("Beschreib in 5–6 Sätzen, was eine Person trägt (Kleidung, Farben, Stil).", "Elle porte une robe rouge et des baskets blanches. Elle a aussi une casquette grise. Son style est sportif et moderne. Lui, il porte un jean bleu, une chemise blanche et un manteau noir. Il est très élégant.\n\nAchte auf die Angleichung: une robe verte, des baskets blanches.", "short_writing"),
      open_("Schreib einen Dialog im Geschäft (6–8 Zeilen): Du suchst etwas, probierst es an, fragst nach dem Preis und bezahlst.", "— Bonjour, je cherche un pantalon.\n— Quelle couleur ?\n— Noir, s'il vous plaît.\n— Voilà. Vous voulez l'essayer ?\n— Oui, merci. … Il est parfait. Il coûte combien ?\n— 35 euros.\n— D'accord, je le prends. Je peux payer par carte ?\n— Bien sûr. Merci et au revoir !", "short_writing")
    ]);
    const s2 = await ensureSub(t, "Hörverstehen (Listening)", 1);
    await ensureExercises(s2, [
      open_("Hörtraining: Spiele → „Hören“ mit der Sammlung „Les vêtements“. Die App spricht Französisch, du wählst die Bedeutung. Ziel: 15 Punkte.", "Tipps: Beim ersten Hören nur auf Schlüsselwörter achten (Kleidung, Farbe, Preis). Zahlen und Preise mitschreiben. Unbekanntes Wort? Aus dem Zusammenhang raten, nicht hängen bleiben.")
    ]);
    const s3 = await ensureSub(t, "Grammatik: Adjektive & Verben", 2);
    await ensureExercises(s3, [
      mc("une robe ___ (vert)", ["verte", "vert", "vertes"], 0, "Adjektiv richtet sich nach dem Nomen: la robe → feminin → verte."),
      mc("des chaussures ___ (blanc)", ["blanches", "blancs", "blanche"], 0, "Feminin Plural: blanc → blanches."),
      mc("un manteau ___ (noir)", ["noir", "noire", "noirs"], 0, "Maskulin Singular: noir."),
      mc("Je ___ un pull bleu. (acheter)", ["achète", "achete", "achètes"], 0, "acheter: j'achète (mit accent grave)."),
      mc("Nous ___ le jean. (préférer)", ["préférons", "préfèrons", "préfèrez"], 0, "préférer: nous préférons (é bleibt)."),
      mc("Tu ___ quoi ce soir ? (mettre)", ["mets", "met", "mettes"], 0, "mettre: je mets, tu mets, il met."),
      mc("Ça ___ combien ? (coûter)", ["coûte", "coûtes", "coûtent"], 0, "ça → 3. Person Singular: ça coûte.")
    ]);
    return "Texte, Hörverstehen, Grammatik";
  } }
  ,
  { id: "klausurnoten-1124", label: "Klausurnoten eingetragen", run: async () => {
    // Noten aus den zuletzt zurückbekommenen Arbeiten (Nov 2026): Punkte 0–15, 4- = 4, 3 = 8, 2 = 11
    if (!STATE.loaded) return false;
    const want = [["Französisch", 11, "Note 2"], ["Deutsch", 8, "Note 3"], ["Englisch", 8, "Note 3 (aus dem Gedächtnis – bitte prüfen)"], ["Mathe", 4, "Note 4-"]];
    let n = 0;
    for (const [fach, punkte, txt] of want) {
      const k = STATE.kl.filter(x => x.fach === fach && x.datum && x.datum <= todayISO() && x.punkte == null && daysUntil(x.datum) >= -30).sort((a, b) => a.datum < b.datum ? 1 : -1)[0] || null;
      if (!k && STATE.noten.some(x => x.fach === fach && x.art === "klausur" && x.datum >= "2026-11-01")) continue;     // gibt es schon
      const row = { fach, art: "klausur", halbjahr: "EF.1", quartal: quartalOf(k ? k.datum : todayISO()), punkte, gewicht: 1, datum: k ? k.datum : todayISO(), notiz: txt, klausur_id: k ? k.id : null };
      try {
        if (k) await saveKL(k, { punkte, prep: "Erledigt" });
        if (STATE.v2.noten) { const r = await sbInsert("noten", row); STATE.noten.push({ ...row, id: r.id }); }
        else { STATE.noten.push({ ...row, id: uid() }); lsSet("lc_noten", STATE.noten); }
        n++;
      } catch (e) { console.warn("Note", fach, e); return false; }
    }
    return n + " Noten";
  } }
];

let PACKS_RUNNING = false;
async function runContentPacks() {
  if (PACKS_RUNNING || STATE.engine !== "ready" || STATE.offline) return;
  PACKS_RUNNING = true;
  try {
    const done = Object.assign({}, setting("packs_done", {}) || {}); const news = [];
    for (const p of PACKS) {
      if (done[p.id]) continue;
      try { const r = await p.run(); if (r === false) continue; done[p.id] = todayISO(); if (typeof r === "string") news.push(p.label); }
      catch (e) { console.warn("Paket", p.id, e); }
    }
    if (Object.keys(done).length !== Object.keys(setting("packs_done", {}) || {}).length) { await setSetting("packs_done", done); await Api.idle(); bump(); }
    if (news.length) { toast("Neu in der App: " + news.slice(0, 2).join(" · ") + (news.length > 2 ? " +" + (news.length - 2) : "")); if (ROUTE.name !== "trainer" && !document.getElementById("mbg")) route(); }
  } finally { PACKS_RUNNING = false; }
}

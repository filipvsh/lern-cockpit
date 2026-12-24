# Lern-Cockpit – Hinweise für Claude

**Zuerst `docs/REGELN.md` lesen** (Regelbuch: Cockpit-Bezug, Checkliste vor jedem Lernplan, Lernplan-Bausteine, Wiederholung nach Klausuren, Noten). Das Regelbuch gilt immer.

Lern-SPA von Filip (EF, Gesamtschule Hattingen). Vanilla JS, kein Build-Schritt, Supabase-Backend (nur anon key).
Antworten an Filip auf Deutsch, kurz, mit Hinweis „unten auf der Startseite muss Version N stehen“.

## Neue Klausur = Daten, kein Code (seit Version 40)

**Für eine neue Klausur keine js-Datei mehr schreiben.** Kurs als JSON nach `docs/KURS-FORMAT.md` bauen,
mit `node tools/kurs-check.mjs` prüfen und mit `node tools/kurs-hochladen.mjs` in die Datenbank eintragen
(`einstellungen."kursdb_<id>"`). Kein Push, keine neue Version. Kurs-Dateien nicht ins Repo (öffentlich) –
Ablage `~/Documents/Lern-Cockpit/kurse/`. Ablauf Schritt für Schritt: Skill `klausur-lernseite`.
Code nur noch anfassen, wenn ein Baustein fehlt (dann `js/kurs-db.js` erweitern + Test + Version erhöhen).
Die fest eingebauten Kurse (Physik, Erdkunde, Englisch) bleiben als Altbestand.

## Klausur-Standard – was jeder Kurs enthält

Filip lernt am MacBook und am Handy. Eine Liste mit Aufgaben reicht nicht. Jede Klausur bekommt einen
**Lernkurs** wie Physik Kinematik (`js/physik-kurs.js` + `js/views-kurs.js`, Route `#/kurs/<id>`):

1. **Kapitel** (5–8), je Kapitel:
   - Lernziel („Du kannst …“) und die Punkte der Lehrer-Checkliste, die es abdeckt
   - Erklärung in kurzen Abschnitten mit **Formel-Kasten** und **Tabellen**
   - **Diagramme/Graphen** als SVG (`PK.svg`), nicht nur Text
   - **Beispiele Schritt für Schritt** zum Aufdecken (erst selbst auf Papier rechnen)
   - wo möglich ein **interaktives Labor** (Regler → Graphen live)
   - **typische Fehler** in der Klausur
   - „✍️ Ins Heft / aufs iPad“ (Heft-Aufgaben der Lehrkraft)
   - **YouTube-Videos** (2–4, deutsch, IDs per Websuche verifiziert, abhakbar)
   - Übungs-Button mit passenden Aufgaben-Generatoren
2. **Merkblatt**: alle Formeln, Diagramme, Regeln und Fehler auf einer druckbaren Seite (Drucken/PDF).
3. **Übungen**: Generatoren mit Zufallszahlen, **mit Diagrammen** (`fig`), Eintippen statt Multiple Choice,
   Lösungsweg bei Fehlern, Fehlerheft. Modi Leicht/Normal/Schwer.
4. **Probe-Klausur in der App** mit Note + **Blitz** (60 s).
5. **Lernplan** Tag für Tag bis zum Klausurtag, Checkliste der Lehrkraft mit Selbsteinschätzung,
   Lösungen der echten Probeklausur (eingeklappt).
6. Verknüpft mit der Klausur-Seite (`kmTiles`): Kacheln „Lernkurs“, „Merkblatt“, „Probe-Klausur“.

Quellen: Checkliste/Material der Lehrkraft (Foto, PDF, TaskCards-Board), sonst Lehrplan EF NRW.
Vorlage für Lernfächer (nicht Rechnen): `js/erdkunde.js` – Kapitel mit `terms` (Fachbegriffe, werden
**eingetippt**, Kind `word`), `quiz`, Skizzen (`svg`), Generatoren pro Kapitel, `plan` ab sofort bis zur Klausur
(Aufgaben mit `ch`/`unit`/`begriffe`/`exam`/`crash` werden zu Sprung-Knöpfen). **Früh anfangen**: Plan startet,
sobald der Termin bekannt ist; Vorabend = Crashkurs.
Neuen Kurs in `LERNKURSE()` (views-kurs.js) eintragen (Felder: id, fach, qf, exam/blitz-Links, unit(), all,
termKey(), examKeys, blitzKeys, testsKey, crSheet …). Klausur-Kacheln, Empfehlung, Fehlerheft, Probe-Klausur
(`#/mathe/test?f=<qf>`) und Crashkurs funktionieren dann automatisch. Videos zusätzlich in `VIDEO_SETS` (videos.js).

## Wiederholung, Noten, Lernbuch

- Reiter **Wiederholung** (`js/views-wiederholung.js`, Route `#/wiederholung`): Klausur-Archiv über Material, Fehleranalyse (Format in `docs/REGELN.md`), Lern-Modus. Daten in Einstellung `wiederholung`.
- Noten: Punkte 0–15; einmalige Einträge über Content-Packs (`klausurnoten-1124`).
- Kein Logo mehr oben links (seit Version 46). Fach → eine einheitliche Liste (`V.fach`): Klausur zuerst, dann Vokabeln, Fehlerheft, Hausaufgaben, Note, Infos, frühere Klausuren (`js/views-rueckblick.js`: Note, Lernplan von damals, Zusammenfassung).
- Lernbuch: Kurse mit `"buch": true` zeigen auf der Klausur-Seite „Was möchte ich üben?“ und öffnen ein Buch mit Doppelseiten (`js/kurs-buch.js` rechnet, `js/views-buch.js` zeigt, `css/buch.css` gestaltet; Route `#/buch/<kursId>?p=<Anker>`). Lernstand und IDs sind dieselben wie im Lernkurs.

- Klausurtraining: Kurse mit `"training"` zeigen auf der Klausur-Seite zuerst „Klausurtraining“ – ausgewählte Aufgaben der Lehrkraft, jede auf ihrer eigenen Seite, Ergebnis eintippen → sofort geprüft → Musteraufschrieb mit Randnotizen → „Kann ich“/„Nochmal üben“ (`js/kurs-training.js` prüft, `js/views-training.js` zeigt, `css/training.css` gestaltet; Route `#/training/<kursId>?a=<Aufgabe>`; Stand in `kurs_training`).
- Gemerkte Aufgaben: Knopf „🔖 Merken“ an jeder Teilaufgabe im Training und an jeder Aufgabe im Buch; Liste nach Themenbereich unter `#/gemerkt/<kursId>` mit „Text kopieren“ für den Chat. `js/merken.js` (Texte, getestet), `js/views-merken.js` (Anzeige), Stand `einstellungen.kurs_merk`.

## Tagesplan, Klausurtag, Speichern (seit Version 52)

- **Startseite = ein großer Knopf** (`dashNow` in app.js, Schritte aus `todayPlan`/`examMissionItems` in store.js). Mit Klausurtraining steht dort die
  konkrete Aufgabe, dazu die Zeitwahl 10/25/45 Minuten (`trRunden`). Reihenfolge kurz vor der Klausur: `TR.wichtig` (Punkte der Checkliste mit der größten Lücke zuerst).
  Am Vorabend kommen Merkblatt und Tasche dazu, nach 21 Uhr stehen sie vorn. Am Klausurtag zeigt `dashHeute` nur noch Uhrzeit, Merkblatt, Tasche und „Klausur geschrieben“.
- „Später“ und „Schon erledigt“ merkt sich `einstellungen.plan_merk`. Angefangene Übungen, die länger als 3 Stunden liegen, verdecken den Plan nicht mehr (`tsLiegt`).
- **Vokabeln in Tagespaketen:** Sind mehr als 20 fällig, gilt überall ein Paket von 20 (`vocabPaket`), neue Wörter kommen erst danach wieder dazu.
- **Abgehakt = „Kann ich schon“** (`istFertig`, `offene`, `fertigSetzen`, `sammlungFertigSetzen` in store.js): gilt überall gleich (Wortliste, Schnell-Check, Runde, Fenster „Wort ändern“). Das Wort
  kommt in keiner Runde, keinem Plan und keiner Zahl mehr vor, der Lernstand bleibt unberührt, und es ist jederzeit umkehrbar. Gespeichert in `einstellungen.vok_fertig = { s: { <Sammlung>: <Zeitpunkt> },
  w: { <Karte>: 1 | 0 } }`, das Wort geht vor. Wörter, die nach dem Zeitpunkt dazukommen, sind offen. Neue Zähler immer mit `offene(...)` oder `activeCards()` rechnen.
- **Vokabelseiten** stehen in `js/views-vokabeln.js`, Stile in `css/vokabeln.css`. Wortlisten immer mit `wortListe` + `bindWortliste` (Kreis = abhaken, Wort = ändern, Lautsprecher = vorlesen).
  Der Schritt übt genau die Karten, die er ankündigt: `planCards()` für den Tag, `examPaket(k)` für Klausur-Wörter (höchstens eine Runde, neue Wörter gehen vor).
- **Speichern** (`js/speichern.js`): `setSetting` gilt sofort, bleibt auf dem Gerät, bis der Server es hat, und wird dort mit dem Stand anderer Geräte
  zusammengeführt (Stand vorher, hier, dort; siehe `docs/ARCHITEKTUR.md`). Die Oberfläche wartet nie darauf; wer den Server wirklich braucht: `await Api.idle()`.
  Im App-Code nie direkt in die Tabelle `einstellungen` schreiben, sonst löscht ein Gerät dem anderen etwas.
- **Abgleich im Hintergrund:** zeichnet mit `route({ still: true })` neu, Eingetipptes, Lesestelle und aufgeklappte Kästen bleiben. Laden nur über `ladeAlles()`:
  Hat Filip inzwischen etwas geändert (`Api.nr`), wird das Geladene verworfen und neu geholt.
- **Klausur verlegt:** Tage bis zur Klausur nie aus `c.datum` rechnen, sondern mit `kursDatum(c)`; Lernplan und Blöcke über `kursPlan(c)` und `kursTag(c, tag)`, sie wandern mit.
- **Tasten:** Handler am Dokument fragen zuerst `tasteFrei(e)`. Sonst löst Enter im Taschenrechner oder in einem Fenster die Aufgabe dahinter aus.
- Fehlerheft: Begriffe und Quizfragen zählen je Lösung einzeln (`fehlerId`).
- Übungsrunde: Nach einer falschen Antwort erklärt `mkWarum` den Grund – passende Merkblatt-Zeile, typischer Fehler, bei Begriffen auch, womit sie verwechselt wurden (`mkVerwechselt`).
  Danach kommt die Aufgabe noch einmal: Begriffe genau gleich, Rechenaufgaben mit neuen Zahlen.

## Technik

- Neue js-Datei: in `index.html` (Reihenfolge beachten) **und** in `sw.js` SHELL eintragen.
- App-Icon (Doktorhut, von Filip ausgesucht am 24.12.2026): `tools/icon-bauen.mjs` zeichnet alle Größen. iPhone und iPad tauschen das Icon auf dem Homescreen nicht von selbst aus, dafür muss die App neu hinzugefügt werden.
- `APP_VERSION` in index.html == `CACHE="lc-vN"` in sw.js (Test prüft das) – bei jedem Update erhöhen.
  `sw.js` holt Dateien immer mit Rückfrage beim Server (`cache: "no-store"`/`"no-cache"`). Nicht entfernen: GitHub Pages lässt den Browser sonst 10 Minuten lang alte js-Dateien zur neuen Seite mischen.
- Neue Route: `V.<name>` + Bind-Funktion in der `bindPage`-Map in app.js, ggf. `OWN_HEADER`.
  Router kennt nur eine Unterebene (`ROUTE.sub`), mehr über `ROUTE.query`.
- Einstellungen über `setting()`/`setSetting()` (Tabelle einstellungen) – keine neuen Tabellen anlegen;
  falls doch nötig: SQL an Filip geben. Nur INSERT und PATCH, kein DELETE.
- Content-Packs (`js/content-packs.js`) laufen einmal; neue IDs auch in `tests/mock-backend.mjs` PACK_IDS.
- Tests: `npm test` (Unit + Migration), `node tests/e2e.mjs [Filter]` (Playwright, ~15 min; schneller: Szenarien einzeln und mehrere nebeneinander starten),
  `node tests/audit.mjs <ordner>` (Handy-Screenshots).
- Nie den privaten VAPID-Key committen.

# Lern-Cockpit · Architektur der Lern-Engine

```
UI            index.html        Shell, Designsystem (CSS), Schulseiten (Aufgaben, Stundenplan, Noten, Infos)
              js/views-vokabeln.js  Vokabeln: Heute, Sammlungen, Wortliste, Schnell-Check, Bearbeiten
              js/app.js         Anmeldung, Dashboard, Trainer-Start, Router, Start
              js/views-learn.js Lernplan, KI, Fortschritt, Einstellungen
              js/trainer.js     Trainings-Session: Darstellung + Steuerung
Business      js/engine.js      reine Logik: Antwortprüfung, Spaced Repetition, Timer, Lernstand, Planer
State         js/store.js       geladene Lerndaten, Selektoren (memoisiert), Tagesplan, Übernahme der Altdaten
              js/speichern.js   Einstellungen speichern: nur Geändertes senden, ohne Netz auf dem Gerät behalten
Daten         js/api.js         Supabase REST + Auth, Token-Erneuerung, Offline-Puffer, Snapshot
KI            js/ai.js          Client der Edge Function
              supabase/functions/ai-tutor  Kontext laden (RLS) → Claude → strukturiertes JSON
Datenbank     supabase/migrations          Schema, RLS, Übernahme, Absicherung
```

Es gibt keinen Build-Schritt. Die Dateien sind klassische Skripte mit festgelegter
Ladereihenfolge. `engine.js` läuft unverändert im Browser und in Node (Tests).

## Datenmodell

| Begriff im Konzept     | Tabelle                    | Hinweis                                                     |
|------------------------|----------------------------|-------------------------------------------------------------|
| User                   | `auth.users` + `profiles`  | `profiles.daily_minutes` = Zeitbudget des Tagesplans        |
| Subject                | `subjects`                 | aus Stundenplan/Prüfungen angelegt                          |
| Exam                   | `klausuren` (bestehend)    | + `user_id`, `subject_id`, `description`                    |
| Topic                  | `topics`                   | `exam_id` optional, `priority` 1–3, `status`                |
| Subtopic               | `subtopics`                | `mastery_score` ist ein Cache, Quelle sind die Ereignisse    |
| Exercise               | `exercises`                | MC, Freitext, Übersetzung, Zuordnung, kurze Schreibaufgabe  |
| Vocabulary             | `vokabeln` (bestehend)     | `begriff` = term, `bedeutung` = translation, + SRS-Felder   |
| Vocabulary Collection  | `vocab_collections`        | Ausgangs- und Zielsprache                                   |
| LearningEvent          | `learning_events`          | jede bewertete Antwort, KI-Korrektur, Prüfungsergebnis      |
| TrainingSession        | `training_sessions`        | Vokabel-Sessions sind Modus `vocab` mit `collection_id` und `direction` |

Alle neuen Tabellen haben `user_id default auth.uid()` und RLS. Verknüpfungen
dürfen nur auf eigene Elternzeilen zeigen. Das ist in `tests/migration.test.mjs`
mit zwei Konten gegen echtes Postgres geprüft.

## Nachvollziehbare Regeln

**Antwortprüfung.** Groß-/Kleinschreibung, Leerzeichen, Satzzeichen und
typografische Apostrophe spielen keine Rolle. Als richtig zählen auch:
- Alternativen aus der Übersetzung (`,` `;` `/`) und aus dem Alternativen-Feld
- eine Antwort ohne optionalen Klammerinhalt
- englische Verben ohne „to“

„Fast richtig“ (zählt, mit Hinweis) sind:
- fehlender deutscher Artikel
- fehlende Akzente
- ein Tippfehler ab 5 Zeichen, zwei ab 10 Zeichen

Falsch bleiben ein falscher Artikel bzw. ein falsches Genus und ein anderes Wort.
Mit „Ich hatte recht“ korrigierst du eine Bewertung. Die Antwort wird dann als
Alternative gespeichert.

**Spaced Repetition: FSRS-6.** Free Spaced Repetition Scheduler, Version 6,
Standardparameter (`Engine.FSRS`). Er ist im srs-benchmark an ~727 Mio.
Wiederholungen aus ~10 000 Anki-Sammlungen getestet: Log-Loss 0,366 mit
Standardparametern gegenüber 0,616 für Anki-SM-2. Unsere Umsetzung wird gegen
die Referenz py-fsrs 6.3.2 geprüft (`tests/fsrs-reference.json`, 40 Lernverläufe,
alle Werte exakt gleich).
- Grundgrößen: Stabilität S (nach S Tagen 90 % Abrufwahrscheinlichkeit),
  Schwierigkeit D (1–10), Abrufwahrscheinlichkeit R = (1 + f·t/S)^−w20.
- Bewertung: falsch = Again, fast richtig (Akzent/Artikel/Tippfehler) = Hard,
  richtig = Good.
- Nächste Wiederholung: bei R = 90 %, also nach S Tagen, gerundet auf ganze
  Tage, verfügbar ab Tagesbeginn. Falsch: in 10 Minuten wieder fällig.
- Tage werden als Kalendertage gezählt (wie Anki). Bei Wiederholungen am
  selben Tag greift die FSRS-Kurzzeitformel.
- Speicherung ohne neue Migration: `interval_days` = S, `ease` = D + 10.
  Werte ab 10 kennzeichnen FSRS. Alte SM-2-Karten werden beim ersten Abruf
  übernommen: S ≈ bisheriges Intervall, D aus der Leichtigkeit.
- Stufen für die Anzeige: Neu · Lernen (S < 3 Tage oder zuletzt falsch) ·
  Kurzzeit (< 10) · Gefestigt (< 30) · Langzeit (≥ 30 Tage).

**Lernrunde (Successive Relearning).** Nach Rawson & Dunlosky 2011 und
Karpicke & Roediger 2008:
- Neue Wörter: erst ansehen und einmal abschreiben (Studienkarte), dann
  3 richtige Abrufe aus dem Kopf. Zwischen den Abrufen liegen 4 bzw. 8 andere
  Karten.
- Wiederholungen: 1 richtiger Abruf.
- Fehler: Lösung mit markierten Buchstaben, einmal richtig abtippen (zählt
  nicht als Abruf), nach 7 anderen Karten erneut aus dem Kopf. Die Runde endet
  erst, wenn es richtig war (Pashler u. a. 2005: Rückmeldung mit Lösung).
- Pro Runde höchstens 25 Wörter und 8 neue. Pro Tag höchstens 10 neue Wörter.
  Danach „Fertig für heute“. Zusatzrunden sind freiwillig und nehmen die Wörter
  mit der niedrigsten Abrufwahrscheinlichkeit.
- Nur der erste Abruf eines Wortes je Runde erzeugt ein Lernereignis und zählt
  in der Statistik. Wiederholungen in der Runde aktualisieren nur das
  Gedächtnismodell.
- Ab 3 Fehlschlägen schlägt die App eine Merkhilfe vor (Notizfeld).

**Lernstand eines Unterthemas (0–100).** Grundlage ist der gewichtete
Durchschnitt der letzten 12 Ergebnisse:
- Neuere Ergebnisse zählen mehr (Faktor 0,8 pro Schritt).
- Schwere Übungen zählen mehr.
- Gewicht nach Herkunft: Prüfungssimulation ×1,5, KI-Korrektur ×1,2,
  Selbsteinschätzung ×0,6.

Zwei Abschläge:
- Unter 4 Versuchen wird anteilig gedämpft.
- Ab 4 Tagen ohne Übung gibt es −2 % pro Tag, höchstens −30 %.

Jede Übung liefert ein Ereignis. Eine Übung abzuschließen heißt **nicht**, dass
das Thema erledigt ist.

**Prüfungsbereitschaft.** Gewichteter Durchschnitt aller Unterthemen der
Prüfung. Ungeübte Unterthemen zählen mit 0 %. Die Gewichtung folgt der
Themenpriorität; gekoppelte Vokabel-Sammlungen fließen mit ein. Ohne eine
einzige Übung zeigt die App keine Zahl, sondern einen Hinweis.

**Planer.**
```
Priorität = (Bedarf·0,6 + Fehler + Pause + fehlende Daten) × Dringlichkeit × Relevanz
```
- Dringlichkeit = 1 / (1 + Tage bis zur Prüfung / 7)
- Relevanz = Themenpriorität × Schwierigkeit
- Wer heute schon 10 Minuten am selben Unterthema geübt hat, bekommt ×0,4.

Der Tagesplan verteilt das Zeitbudget:
1. zuerst Vokabeln (fällig + bis zu 10 neue; sind mehr als 20 fällig, ein Paket von 20)
2. dann die wichtigsten Unterthemen (10 Minuten, kurz vor der Prüfung 15)
3. dann Fehlertraining

Der Plan wird einmal pro Tag erstellt, damit er sich nicht umsortiert.
Fortschritt und Begründungen bleiben live.

**Timer.** Nie herunterzählen, immer rechnen:
```
vergangen = jetzt − Start − Pausen
```
Die Session wird bei jeder Änderung in `localStorage` gespeichert und an
`training_sessions` gemeldet. Nach einem Reload läuft sie mit der richtigen
Zeit weiter. Im Hintergrund pausieren normale Sessions nach 10 Minuten
rückwirkend; der Prüfungsmodus läuft weiter wie in einer echten Prüfung.

**Auftrag für heute (Dashboard).** Die App sagt, was heute dran ist, in
fester Reihenfolge:
1. Themen festlegen für jede Klausur der nächsten 21 Tage ohne Unterthemen
   (Themen-Assistent mit typischen EF-Themen je Fach)
2. Vokabeltests: Lernrunde, am Vortag zusätzlich Probetest
3. Klausurschritte: mit Lernkurs das Klausurtraining (die wichtigste offene
   Aufgabe) oder der Lernplan-Tag des Kurses, sonst aus `Engine.examRoadmap`
   Probeklausur, Nacharbeiten, Vortag. Am Vorabend dazu Merkblatt und Tasche
4. Übrige Unterthemen, Vokabeln und Fehlertraining aus dem Tagesplan

„Los“ startet den nächsten offenen Schritt. Nach jedem Schritt führt
„Weiter: …“ direkt zum nächsten. Wer mitten in einem Schritt abbricht, wird
darauf hingewiesen. Erinnerungen (Benachrichtigung) kommen zur eingestellten
Uhrzeit und um 20 Uhr, solange der Auftrag offen ist.

**Klausur-Fahrplan (`Engine.examRoadmap`).** Übungstests und verteiltes
Lernen haben die höchste Wirksamkeit (Dunlosky u. a. 2013):
- ohne Themen → zuerst festlegen
- ≥ 5 Tage vorher: üben
- 4 Tage vorher: Probeklausur unter Zeitdruck (bei weniger Zeit sofort, ab
  dem Vortag keine mehr)
- am Tag danach: die schwächsten Bereiche nacharbeiten
- am Vortag: 20 Minuten locker wiederholen

Probeklausur mit echter Aufgabe (Modus `mock`, gespeichert als `exam`):
- Aufgabe aus Buch, alter Klausur oder von Claude: Ein Auftrag wird kopiert
  und claude.ai geöffnet, ohne API-Schlüssel.
- Zeitlimit, Abgabe, danach Korrektur durch Claude (gleicher Weg) und
  ehrliche Einschätzung je Thema (gut/teils/schlecht).
- Die Einschätzung wird als `exam_result` gespeichert (Gewicht 1,5 im
  Lernstand) und bestimmt, was danach nachgearbeitet wird.

**Vokabeltest (fester Termin).** Ein Vokabeltest ist eine Prüfung in
`klausuren` (Thema beginnt mit „Vokabeltest:“, `description = 'Vokabeltest'`)
mit genau einer Sammlung in `vokabel_lektionen`. Keine zusätzliche Migration.
- Bereitschaft = erwartete Trefferquote: FSRS-Abrufwahrscheinlichkeit am
  Testtag, gemittelt über alle Wörter (neue zählen 0). „Sitzt“ = mindestens
  90 % am Testtag und zuletzt nicht falsch.
- Neue Karten pro Tag = noch nicht abgefragte ÷ (Tage bis zum Test − 1):
  bis zum Vortag sind alle Wörter mindestens einmal dran.
- Täglich dazu alle fälligen Karten (falsche zuerst); falsche kommen nach
  10 Minuten erneut.
- Wiederholungsabstände von Testkarten enden spätestens am Vortag
  (frühestens morgen), damit keine Karte über den Testtermin „springt“.
- Vortag und Testtag: jede Karte, die an diesem Tag noch nicht dran war.
- Probetest: alle Karten zufällig, Zeitlimit, keine Rückmeldung bis zum Ende,
  Ergebnisse zählen normal für die Wiederholungsplanung.
- Der Test steht im Tagesplan immer oben; seine Sammlung wird aus dem
  allgemeinen Vokabel-Posten herausgenommen (keine Doppelplanung).

## Robustheit

- **Schreibreihenfolge.** Alle Schreibvorgänge laufen in einer Kette. Ein PATCH
  kann deshalb nie vor seinem INSERT ankommen.
- **Offline-Puffer.** Fehlgeschlagene Schreibvorgänge (Netz, 5xx, 402, 408,
  429) kommen in einen Puffer und werden nachgereicht. Neue Zeilen haben vom
  Client erzeugte IDs, sodass Wiederholungen keine Duplikate erzeugen. Auch was
  gerade unterwegs ist, steht auf dem Gerät (`lc_unterwegs`), bis der Server
  geantwortet hat: Wird die App vorher geschlossen, geht es beim nächsten Öffnen
  raus. Ausgenommen sind Änderungen, die schon vor mehr als zehn Minuten
  abgeschickt waren, und Zwischenstände laufender Übungen. Sonst überschrieben
  sie, was ein anderes Gerät inzwischen gespeichert hat. Aus demselben Grund
  prüft der Server zwei Dinge: Zwischenstand und Abbruch ändern nur Übungen, die
  noch laufen, und ein Vokabelstand ersetzt keinen, der später geübt wurde
  (`dbStand`). Von einer laufenden
  Übung bleibt nur der neueste Stand im Puffer, sonst ist der Speicher nach zehn
  Minuten ohne Netz voll. Der Puffer wird nie unter
  einem anderen Konto gesendet.
- **Einstellungen** (`js/speichern.js`). Lernstand, Merkliste, Fehlerheft und
  Checklisten sind je eine Zeile in `einstellungen`. Eine Änderung gilt sofort
  und liegt in `lc_offen` auf dem Gerät, bis der Server sie hat. Vor dem
  Abschicken wird der Stand vom Server geholt und zusammengeführt: Was nur hier
  oder nur dort geändert wurde, bleibt beides; bei derselben Stelle gilt das
  Neuere; Zähler wie XP werden addiert. Ersetzt wird nur, wenn die Zeile noch
  denselben Zeitstempel hat (`updated=eq.…`), sonst noch einmal von vorn.
  Jedes Abschicken bekommt einen eigenen Stempel, der in `lc_offen` mit
  aufgeschrieben wird. Schließt Filip die App, bevor die Antwort da ist,
  erkennt sie beim nächsten Öffnen daran, dass die Änderung angekommen ist.
  Bekannte Grenze: Hat davor noch ein anderes Gerät gespeichert, können XP
  einmal doppelt zählen; verloren geht nichts.
- **Laden, während Filip schon tippt** (`ladeAlles`). Die App zeigt beim Öffnen
  sofort den letzten Stand und holt den neuen im Hintergrund. Hat sich seit
  Beginn des Ladens hier etwas geändert (`Api.nr` zählt jeden Schreibvorgang),
  wird das Geladene nicht übernommen, sondern neu geholt. Vorher wird der
  Offline-Puffer geleert. Nach langem Lernen ohne Netz dauert das: Solange er
  kleiner wird, wartet die App, sonst springt Gelerntes auf den alten Stand.
- **Offline-Start.** Der Stand auf dem Bildschirm liegt als Snapshot im Browser,
  auch das ohne Netz Gelernte. Die Zeit daran ist die vom letzten Abgleich mit
  dem Server. Ohne Verbindung startet die App damit und zeigt einen Hinweis
  statt einer leeren Seite.
- **Updates.** GitHub Pages erlaubt dem Browser, Dateien 10 Minuten lang ohne
  Rückfrage weiterzuverwenden. Der Service Worker fragt deshalb bei jeder Datei
  nach, sonst träfe die neue `index.html` auf alte js-Dateien. Eine neue Version
  wird ganz oder gar nicht übernommen: Kommt beim Installieren eine Datei nicht
  an, bleibt die alte vollständig liegen, und der Browser versucht es später noch
  einmal. Darum muss es jede Datei aus der Liste in `sw.js` geben (Test prüft das).
- **KI-Ausfälle.**
  - KI-Eingaben werden als Entwurf gespeichert, bevor die Anfrage rausgeht.
    Erst dann sagt die Fehlermeldung „Deine Eingabe ist gespeichert“.
  - Ohne KI fällt der Trainer auf Musterlösung plus Selbsteinschätzung zurück.

## Deutsch Extrem-Modus (`#/extrem/<Prüfung>`)

Klausurvorbereitung „Kommunikationsanalyse nach Watzlawick“. Die Inhalte
stehen in `js/deutsch-extrem-data.js`, Seite und Logik in
`js/views-deutsch.js`.

**Einrichtung beim ersten Öffnen** (nur INSERT, nichts wird gelöscht):
- Thema der Prüfung, falls noch keins da ist
- Unterthemen „Axiome“, „Absatz schreiben“, „Aufbau“, „Zitieren“
- `exercises` mit `source = 'ai'`: Karteikarten (`free_text`), Quiz und
  Zitieren (`multiple_choice`), Begriffe und Aufbau (`matching`), Absätze
  (`short_writing`)
- Vorhandene Übungen werden am Fragetext erkannt, nicht doppelt angelegt.

**Fortschritt** wird als `learning_events` gespeichert, mit `detail.extrem`
und `detail.mode`:
- `leitner`: Leitner-Box aus der Antwortfolge (richtig +1, falsch → Box 1)
- `quiz`, `zitieren`, `begriffe`, `aufbau`
- `absatz`: als `self_assessment`, Anteil der erfüllten Checkliste

Dadurch fließt er auch in den Lernstand der Unterthemen ein. Die Streak
zählt Tage mit Extrem-Ereignissen.

**Fahrplan-Haken und eingefügte Szenentexte** liegen in `einstellungen`
(`extrem_fahrplan_<id>`, `extrem_szenen_<id>`).

**Einstieg:**
- Lernplan-Karte
- Prüfungsseite
- Dashboard-Prüfungskarte

Erkannt wird die Deutsch-Prüfung an der ID oder an „Kommunikation“,
„Watzlawick“ oder „Gespräch“ im Thema.

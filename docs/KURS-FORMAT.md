# Lernkurs als Daten – Format (Version 1)

Seit Version 40 braucht eine neue Klausur **keinen Code und keine Veröffentlichung** mehr.
Ein Kurs ist eine JSON-Datei. Sie liegt in der Datenbank unter `einstellungen."kursdb_<id>"`.
Das Cockpit zeigt sie mit der normalen Kurs-Ansicht (`#/kurs/<id>`): Kapitel, Grafiken,
Fachbegriffe eintippen, Videos, Lernplan, Crashkurs, Merkblatt, Probe-Klausur, Blitz, Fehlerheft.

```
node tools/kurs-check.mjs     <kurs.json>     # prüfen (Fehler = Abbruch, Hinweise = nachbessern)
node tools/kurs-hochladen.mjs <kurs.json>     # eintragen + zurücklesen + Checkliste anlegen
```

- Vollständiges Beispiel: `tests/kurs-beispiel.json` (wird bei jedem Test geprüft).
- Die Kurs-Dateien selbst gehören **nicht** ins Repo (öffentlich!). Ablage: `~/Documents/Lern-Cockpit/kurse/`.
- Ändern = Datei ändern und erneut hochladen (ersetzt den Kurs, Lernstand bleibt). Ausblenden = `"aus": true`.

## Kopf

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `id` | ja | `a–z 0–9 -`, 2–30 Zeichen, z. B. `sport-ef-k2`. Nie ändern (Lernstand hängt daran). |
| `fach` | ja | genau wie in der Tabelle `klausuren` (`Sport`, `Englisch`, …) |
| `klausur_id` | empfohlen | `id` der Zeile in `klausuren` – bindet den Kurs an genau diese Klausur |
| `datum` | empfohlen | Klausurtag `JJJJ-MM-TT` (muss zu `klausuren.datum` passen; wird die Klausur später in der App verlegt, wandern Lernplan und Trainingstage von selbst mit) |
| `title`, `sub` | ja | Titel und Unterzeile |
| `termLabel` | nein | `"Vokabeln"` statt „Fachbegriffe“ (Sprachen) |
| `training` | nein | **Klausurtraining** (Version 50): wenige, ausgewählte Aufgaben in Blöcken, jede auf ihrer eigenen Seite (`#/training/<id>`). Aufbau unten im Abschnitt „Klausurtraining“. Auf der Klausur-Seite steht es dann ganz oben. |
| `buch` | nein | `true` = der Kurs bekommt das **Lernbuch** (Version 46): Auf der Klausur-Seite erscheint „Was möchte ich üben?“, dazu ein Buch mit Doppelseiten (`#/buch/<id>`). Alles andere bleibt gleich (Lernstand, IDs). |
| `termQ`, `termAsk`, `termRule`, `defQ` | nein | Fragetexte des Begriffe-Trainers, z. B. `"Wie heißt das auf Englisch?"` |

Seit Version 45 im Kopf möglich: `"crash": false` schaltet den Crashkurs für diesen Kurs ab (dann keine `crash`-Aufgabe im Plan), `"bauplan": "<Kapitel-id>"` zeigt auf der Kursseite die Kachel „So schreibst du“.
Im Plan: `{ "t": "…", "lernen": "<Kapitel-id>" }` (oder `true`) springt ins Begriffe-Lernen in Päckchen (erkennen → eintippen mit Hilfe → ohne Hilfe; Stand „kann ich / unsicher / neu“).

## `chapters` (2–10)

```json
{ "id": "zelle", "ico": "🔬", "title": "Aufbau der Zelle", "short": "Zelle",
  "goal": "Du benennst … und erklärst …", "nrs": ["1", "2"],
  "sec": [ … ], "terms": [ … ], "quiz": [ … ], "tasks": [ … ], "pit": [ … ], "vids": [ … ] }
```

- `id`: nur `a–z 0–9`. `nrs`: Nummern der Lehrer-Checkliste (`items`), die das Kapitel abdeckt.
- `sec` (mind. 2) – Abschnitte, jeder mit Überschrift `h` und beliebig vielen dieser Bausteine:

| Baustein | Inhalt |
|---|---|
| `t` | Text, `**fett**`, Zeilenumbruch `\n` – kurz halten |
| `f` | Merkkasten / Formel / Satzbaustein |
| `tbl` | Tabelle, erste Zeile = Kopf |
| `flow` | Fließdiagramm / Wirkungskette: `["Schritt", ["Schritt", "Zusatz"], …]` |
| `bars` | Balkendiagramm: `[["Name", Zahl, "Anzeige"]]`, Titel in `barsTitle` |
| `plot` | Funktionsgraph: `{ "fns": ["x^2", {"f": "2x+1", "label": "g"}], "x": [-3, 3], "y": [-1, 9], "xl", "yl", "title", "marks": [{"x","y","label"}], "xpi": true }` – Kurven werden am Rand sauber abgeschnitten (Pole werden nicht verbunden), Achsen laufen durch den Ursprung, Beschriftungen weichen den Kurven aus; `"xpi": true` setzt die Teilstriche bei Vielfachen von π/2 (Sinus-Bilder); lange Kurvennamen (> 9 Zeichen) kommen in eine Legende; `xs`/`ys` = Abstand der Teilstriche, `sub: 2` = halbe Kästchen dazwischen, `flaechen: [{ "x": [0, 2], "y": [0, 3] }]` = markiertes Rechteck, `w: 240` = kleines Bild (seit Version 50) |
| `svg` | eigene Skizze (nur Formen und Text; keine Links, Skripte, Bilder). `viewBox` ca. 420 breit, Schrift über Klassen `e-t` (fett), `e-s` (klein), Kästen `e-b1/2/3`, Pfeile `e-ar` |
| `ex` | Beispiel zum Aufdecken: `{ "q", "steps": [ … ], "a" }` |
| `drill` | Begriffe des Kapitels **direkt im Abschnitt eintippen** (Erklärung → Begriff, sofort richtig/falsch, Falsches kommt noch mal): `true` = alle, Zahl = die ersten n, oder Liste `["Begriff", …]` aus `terms` (seit Version 43) |
| `frage` | Mini-Frage(n) direkt im Abschnitt, sofort richtig/falsch: Auswahl `{ "q", "a": "richtig", "wrong": ["falsch", …], "why" }` oder eintippen/Lücke `{ "q", "a": ["Lösung", "Alternative"], "why" }`; eine oder eine Liste (seit Version 44) |
| `top: true` | Grafik des Abschnitts **über** dem Text zeigen (seit Version 44) |
| `mehr: true` | Abschnitt gehört nicht zum Lernweg: steht eingeklappt am Kapitelende unter „Vertiefen und Nachschlagen“ und fehlt im Crashkurs (seit Version 44) |
| `ordnen` | Reihenfolge antippen: `{ "q": "Bring … in die richtige Reihenfolge", "items": ["erstes", "zweites", …] }` (mind. 3, in richtiger Reihenfolge angeben; seit Version 45) |
| `paare` | Zuordnen links ↔ rechts: `{ "q": "…", "items": [["Begriff", "Erklärung"], …] }` (2–6 Paare; seit Version 45) |
| `tip` | 💡 Tipp / Eselsbrücke |
| `merk: true` | Grafik (flow/bars/svg) zusätzlich aufs Merkblatt |

**Aufbau eines Kapitels (seit 12/2026, Filips Wunsch):** kleine Schritte statt Text am Stück – ein Abschnitt = ein Bild oder ein Gedanke in höchstens 2–3 kurzen Sätzen, dann sofort `frage` oder `drill`. Erster Abschnitt „Darum geht's“, letzter „Das merkst du dir“. Alles Lange (Tabellen, Musterlösungen, Schreibübungen) mit `mehr: true`.

- `terms` (mind. 4): `["Begriff", "Erklärung", "Alternative", …]` – werden **eingetippt**.
  Sprachen: `["englisches Wort", "deutsche Bedeutung"]`; ein Emoji vorn in der Erklärung macht es bildlicher (`"🎸 Gitarre"`).
- `quiz` (mind. 3): `["Frage", "richtig", ["falsch", "falsch", …], "Begründung"]`.
- `tasks` (optional) – eigene Aufgaben:
  - `{ "type": "num", "q": "… {a} …", "a": "a*b", "vars": { "a": [2, 9], "b": { "pick": [5, 10] } }, "ask": "in m", "tol": 0.02, "rule": "…", "steps": ["{a} · {b} = {a*b}"] }`
    – `vars`: `[von, bis, Schritt]` oder `{pick: […]}`; `{…}` in Texten wird ausgerechnet. Rechenzeichen: `+ - * / ^ ( ) sqrt abs round min max`, `2x` = `2*x`, Dezimalpunkt.
  - `{ "type": "word", "q": "…", "a": ["Lösung", "Alternative"], "ask": "Begriff" }`
  - `{ "type": "chip", "q": "…", "a": "richtig", "wrong": ["falsch", "falsch"] }`
  - `id` je Aufgabe vergeben und nie ändern (sonst geht der Lernstand der Aufgabe verloren).
- `pit` (mind. 2): typische Fehler in der Klausur.
- `vids`: `[{ "id": "<11-stellige YouTube-ID>", "t": "Titel (Kanal)" }]` – nur geprüfte IDs, sonst leer lassen.

Aus den `terms` entstehen automatisch vier Lernmodi auf der Begriffe-Seite (`js/kurs-begriffe.js`, seit Version 41):
Eintippen, Karteikarten, Zuordnen und „Nur die schweren“. Der Stand der drei neuen Modi liegt nur auf dem Gerät.

## Lernbuch (`"buch": true`)

Das Buch entsteht aus den Kapiteln, ohne neue Felder: Abschnitte mit `ex` sind Beispiele, Abschnitte, deren Überschrift mit „Trainingsblatt“, „Lerntheke“, „Gruppenblatt“, „Aufgabe“ beginnt (oder „Kontrolle zu …“/„Bild zu …“ als zugehöriges Bild), sind Aufgaben; alles andere ist Erklärung. Optional legt `"art": "erklaerung" | "beispiel" | "aufgabe"` am Abschnitt selbst fest, was er ist. Pro Kapitel gibt es einen Erklärteil und einen Aufgabenteil, dazu den Anhang (Fachbegriffe, Videos, Merkblatt, Am Gerät rechnen, Probe). Bild-Abschnitte („Kontrolle zu …“/„Bild zu …“, nur ein Bild, keine Aufgabe) hängen im Buch an der Aufgabe davor: „Kontrolle …“ erscheint erst in der Lösung, „Bild zu …“ steht bei der Aufgabe; mit `"bild": "loesung"` bzw. `"bild": "aufgabe"` am Abschnitt lässt sich das festlegen. Unter jeder Aufgabe zeigt das Buch „Das verlangt der Operator“ (aus den Operator-Wörtern im Aufgabentext, Wortlaut wie im Kapitel „Operatoren“). Pro Aufgabe: `ex.steps` = Hinweise (ganze Sätze, einzeln aufdeckbar, ohne das Ergebnis zu verraten), `ex.a` = Lösung mit Lösungsweg – eine Zeile je Teil `(a) … → **Ergebnis**`, Fortsetzungszeilen mit zwei Leerzeichen; `**…**` hebt das Ergebnis hervor. `tip` steht im Buch in der Randspalte (bei Aufgaben als aufdeckbarer Hinweis), `f` als blauer Merke-Kasten.

**Aufgaben abhaken + Checkliste:** Jede Aufgabe im Buch hat ein Kästchen „Erledigt“ (gespeichert in `einstellungen.kurs_aufgaben` = `{ "<Kurs-ID>:<Kapitel-ID>|<Überschrift>": "JJJJ-MM-TT" }`; doppelte Überschriften bekommen `#2`). Am Abschnitt der Aufgabe: `"thema": "pq-Formel"` (Themenzeile über der Aufgabe: „Thema: pq-Formel · Zettel 6“) und `"punkt": "6"` oder `["7","8"]` (die Zettel-Punkte = Checklisten-Nr., zu denen die Aufgabe gehört). Regel: Ein Checklisten-Punkt wird ✅ „Kann ich“, sobald alle seine Aufgaben abgehakt sind; fehlt danach ein Haken, geht er von ✅ auf 🟡. Setzt man den Punkt in der Checkliste auf ✅, werden seine Aufgaben abgehakt; setzt man ihn zurück, bleiben die Aufgaben-Haken stehen. Punkte ohne Aufgaben bleiben von Hand. Ohne `thema`/`punkt` gibt es nur das Kästchen. Die Kursdaten müssen vor der App hochgeladen werden (ältere App-Versionen ignorieren die Felder).

## `training` (Klausurtraining, optional)

Für die letzten Tage vor der Klausur: 15–25 Aufgaben der Lehrkraft, zusammen höchstens 4 Stunden, die jeden Punkt der Checkliste abdecken. Nichts ausdenken – nur Blätter, Buch und alte Klausuren der Lehrkraft (`quelle` angeben).

```json
"training": { "titel": "Klausurtraining", "lehrkraft": "Frau/Herr …", "sub": "Aufgaben aus …", "offen": { "t": "Was fehlt und warum", "vid": "<Video-ID aus einem Kapitel>" },
  "bloecke": [ { "id": "b1", "titel": "Nullstellen von Hand", "sub": "optional", "tag": "2026-12-20", "aufgaben": [ {
    "id": "n1", "titel": "…", "quelle": "Trainingsblatt …, Nr. 5", "min": 12, "mit": false, "punkte": ["6"],
    "kap": "nullstellen", "buch": ["nullstellen|<Überschrift der Aufgabe im Kapitel>"], "vids": ["<ID>"],
    "text": "Aufgabentext", "plot": { … }, "bilder": [ { … } ],
    "merke": { "t": "…", "f": "Formel", "tbl": [["Kopf", "Kopf"], ["…", "…"]], "svg": "<svg …>", "t2": "…" },
    "teile": [ { "n": "a", "q": "Frage", "fx": "f(x) = …", "pkt": 2, "hilfe": ["Hinweis 1", "Hinweis 2"],
      "felder": [ { "typ": "zahlen", "l": "Nullstellen", "a": [0, 4, -4], "fehler": [[[0, 4], "Rückmeldung genau zu dieser falschen Antwort"]] } ],
      "weg": [["f(x) = 0", "Randnotiz"], ["12x − 3x^{3} = 0", "", ": 3"]], "plot": { … }, "auch": "andere richtige Wege" } ],
    "achten": ["Punkt zum Abhaken beim eigenen Aufschrieb"] } ] } ] }
```

- **Formelzeichen** in allen Texten: `\f{a}{b}` Bruch, `\w{…}` Wurzel, `^{…}` hoch, `_{…}` tief, `**fett**`, `` `Befehl` `` (im JSON den Backslash doppelt schreiben).
- **`mit`**: `true` = GeoGebra erlaubt, sonst „Ohne Hilfsmittel“. **`tag`**: Tag, an dem der Block dran ist. **`buch`**: dieselbe Aufgabe im Buch – „Kann ich“ hakt sie dort ab und zieht die Checkliste nach.
- **`felder`** (wird geprüft): `zahlen` (Menge, Reihenfolge egal), `zahl`, `punkte` (`[[x, y], …]`), `term` (Term in x, verglichen werden die Werte), `wahl` (`o` Auswahl, `a` Index, `nein: { "0": "…" }`, `tipp`). Dazu `tol` (erlaubte Abweichung), `zeit: true` (Uhrzeit), `pi: true` (π-Taste), `ph` (Beispiel im Feld). Gelesen werden auch `1/2`, `2π`, `7:30`, `x₁ = 4`, Einheiten.
- **`kriterien`** statt `felder` bei „Erklären/Begründen/Zeigen/Skizzieren“: Filip vergleicht mit der Lösung und hakt ab, was bei ihm steht.
- **`weg`**: Musteraufschrieb Zeile für Zeile: `[was auf dem Blatt steht, Randnotiz, Umformung]`. `schritt: true` zeigt `n` ohne Klammer, `kompakt`/`kompakt2` = kurze Teilaufgaben platzsparend.
- `kurs-check.mjs` prüft, dass jede richtige Antwort erkannt wird und jede Antwort aus `fehler` genau ihre Rückmeldung bekommt. Rechnungen trotzdem unabhängig nachrechnen.
- **Verständlich schreiben:** Unter dem Originaltext steht „**Das heißt:** …“ in einfachen Worten, jede Teilaufgabe hat mindestens einen Hinweis, neue Themen beginnen mit einer kurzen Seite mit Bild (eine Idee je Seite). Lange Aufgaben in kleine Teile mit höchstens zwei bis drei Feldern zerlegen.
- **Merken:** Jede Teilaufgabe hat den Knopf „🔖 Merken“. Daraus entsteht unter `#/gemerkt/<Kurs-ID>` eine Liste nach Themenbereich und ein Text zum Kopieren für den Chat (`js/merken.js`, `js/views-merken.js`, Stand in `einstellungen.kurs_merk`). Optional im Kurs: `"thema"` an der Teilaufgabe (genaues Thema, sonst der Titel der Aufgabe) und `"bereich"` an der Aufgabe (Themenbereich, sonst das Kapitel `kap`).
- Stand: `einstellungen.kurs_training` = `{ "<Kurs-ID>:<Aufgabe>": { "s": "ok" | "nochmal", "d": "JJJJ-MM-TT" } }`; Angefangenes nur auf dem Gerät. Aufgaben-`id` nie ändern.
- Im `plan` springt `"training": "b1"` zum Block, `"training": true` zur Übersicht.

## `sheet` (Merkblatt)

`[{ "h": "Überschrift", "ch": "<Kapitel-id>", "rows": [["links", "rechts"], …] }]` – **je Kapitel mindestens ein Block**
(er ist auch die Merke-Karte im Crashkurs).

## `plan` (Lernplan Tag für Tag)

```json
{ "d": "2026-12-05", "title": "Kapitel 3", "tasks": [
  { "t": "Kapitel 3 lesen", "ch": "ausdauer" }, { "t": "Kapitel 3 üben", "unit": "ausdauer" } ] }
```

Sprung-Knöpfe: `ch` (Kapitel öffnen) · `unit` (Kapitel üben; `beg-<id>` = nur Begriffe) · `begriffe` · `all` · `exam` · `crash` · `sheet` · `fehler` (jeweils `true`).
Pflicht: Tage aufsteigend, **letzter Tag = Klausurtag**, am Vorabend eine Aufgabe mit `crash: true`.
Regeln für den Inhalt (Start sofort, Puffertag, andere Klausuren beachten): `docs/REGELN.md`, Abschnitt 2–3.

## `items` (Checkliste der Lehrkraft, optional)

`[{ "nr": "1", "title": "Wortlaut der Lehrkraft", "short": "Nullstellen", "area": "Abschnitt", "paper": ["Heft-Aufgabe"] }]`
`short` (2–4 Wörter, empfohlen) ist der Name des Punkts auf der Checkliste und im Klausurtraining („Übt „Nullstellen“ …“). Ohne ihn steht dort „Punkt 1 vom Zettel“.
Beim Hochladen entsteht daraus die Checkliste zum Abhaken auf der Klausur-Seite (nur wenn dort noch keine ist).

## Technik

`js/kurs-db.js` prüft (`KD.validate`), baut (`KD.build`) und meldet die Aufgaben bei `MK.GEN` an
(Schlüssel `kd.<id>:beg_<Kap>`, `…:def_<Kap>`, `…:quiz_<Kap>`, `…:t_<Kap>_<Aufgabe>`).
`LERNKURSE()` in `js/views-kurs.js` hängt die Datenbank-Kurse an; `kursOfFach(fach, klausurId)` wählt
den Kurs zur Klausur. Ungültige Kurse werden übersprungen (Warnung in der Konsole), die App läuft weiter.

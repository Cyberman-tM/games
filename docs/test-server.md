# Testserver

Der Testserver spielt das ganze Spiel lokal, ohne Azure und ohne Kosten. Er ist für
Tests im Browser und für Videoaufnahmen da und wird nicht veröffentlicht.

| Datei | Aufgabe |
| --- | --- |
| [scripts/test-server.mjs](../scripts/test-server.mjs) | Liefert das Frontend aus und bildet die API nach |
| [scripts/replay.mjs](../scripts/replay.mjs) | Spielt eine exportierte Partie wieder ab |
| [scripts/npc-game.mjs](../scripts/npc-game.mjs) | Beispiel: Partie zwischen zwei NPCs vorbereiten und speichern |

Das optionale [Videowerkzeug](../scripts/video/README.md) nutzt die
Schnittstelle unter [Partie wiedergeben](#partie-wiedergeben) für Aufnahme und Schnitt.
Seine zusätzlichen Abhängigkeiten sind für den Testserver selbst nicht nötig.

## Starten und beenden

Nötig ist nur Node ab Version 22.13, ohne weitere Pakete. Im Ordner des Repos:

```powershell
node scripts/test-server.mjs 7072
```

- Ohne Angabe gilt Port 7072. Ein zweiter Wert setzt die Sekunden je Boggle-Durchgang,
  zum Beispiel `node scripts/test-server.mjs 7072 45`.
- Der Befehl kehrt nicht zurück. In Scripten im Hintergrund starten und warten, bis
  `Testserver: http://localhost:7072/frontend/` erscheint.
- Beenden mit Strg+C oder über den eigenen Prozess, nicht pauschal alle Node-Prozesse.
- Immer `localhost` schreiben, nicht `127.0.0.1`. Andere Geräte erreichen ihn nicht.

| Adresse | Inhalt |
| --- | --- |
| `http://localhost:7072/frontend/` | Spiel |
| `http://localhost:7072/api/…` | API wie in [BACKEND_CONTRACT.md](../BACKEND_CONTRACT.md) |
| `http://localhost:7072/api/replay/…` | Wiedergabe, gibt es nur hier |
| `http://localhost:7072/api/manage` | Admin-Seite, ohne Anmeldung |

Alles liegt im Arbeitsspeicher und ist nach dem Beenden weg. Änderungen am Frontend
gelten nach dem Neuladen der Seite, Änderungen in `api/data/` oder `scripts/` erst nach
einem Neustart. `frontend/config.js` bleibt unverändert, der Testserver liefert eine
eigene Konfiguration aus.

## Eine Seite direkt in den Raum bringen

Die Seite liest beim Laden ihre Sitzung aus `sessionStorage`. Der Eintrag gilt je Tab,
jede Seite braucht also ihre eigene. Mit Playwright, falls vorhanden:

```js
await page.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [storageKey, storageValue]);
await page.goto('http://localhost:7072/frontend/');
```

In der Konsole der Seite geht dasselbe mit `sessionStorage.setItem(…)` und
`location.reload()`. Der Schlüssel heißt `klingon-session`. Den fertigen Wert liefern
`load` bei der Wiedergabe und `sessions.json` beim Beispielscript. Er ist schon Text und
wird nicht noch einmal umgewandelt.

Für eine englische Oberfläche vor dem Laden `klingon-ui-language` in `localStorage` auf
`en` setzen.

## Partie wiedergeben

Grundlage ist eine Datei aus „Partie herunterladen“, beschrieben unter
[Export](../BACKEND_CONTRACT.md#export). Die Wiedergabe zeigt sie als Raum, den ein
Zuschauer sieht: Brett, Würfel, Punkte, Historie, Reaktionen, Austritte und Endstand.
Nichts wird neu entschieden, auch NPCs ziehen nicht selbst.

### Ablauf

1. Testserver starten und die Partie mit `load` laden.
2. Die Seite der Kamera mit `camera.storageKey` und `camera.storageValue` öffnen.
3. Warten, bis `status` `readyToRecord: true` meldet. Der Raum wartet auf den Start.
4. Aufnahme beginnen, dann `start` aufrufen. Vorher bewegt sich nichts.
5. Warten, bis `finished: true` gemeldet wird. Die Rangliste noch kurz stehen lassen.
6. Mit `timeline` lesen, wann jedes Ereignis zu sehen war.

```js
const replay = (command, input) => fetch(`http://localhost:7072/api/replay/${command}`, {
  method: 'POST',
  headers: {'content-type': 'application/json'},
  body: JSON.stringify(input ?? {})
}).then(response => response.json());

const game = JSON.parse(fs.readFileSync('game.json', 'utf8'));
const {camera} = await replay('load', {game, maxWaitMs: 5000});
// Seite der Kamera öffnen, auf readyToRecord warten, Aufnahme beginnen
await replay('start');
```

### Befehle

Es gibt immer nur eine geladene Partie. Alle Befehle antworten mit dem
[Status](#status), `load` und `restart` zusätzlich mit `camera`.

| Aufruf | Eingabe | Wirkung |
| --- | --- | --- |
| `POST /api/replay/load` | `{ game, maxWaitMs, speed, schedule, cameraName }` | Lädt die Partie und wartet. Ersetzt eine frühere. Nur `game` ist Pflicht, höchstens 20 MB. |
| `POST /api/replay/start` | – | Beginnt mit dem Start der Partie. |
| `POST /api/replay/pause` | – | Hält an. |
| `POST /api/replay/resume` | – | Setzt fort. |
| `POST /api/replay/step` | – | Zeigt sofort den nächsten Schritt und bleibt angehalten. Geht vor dem Start und in der Pause. |
| `POST /api/replay/restart` | `{ maxWaitMs, speed, schedule, cameraName }` | Zurück an den Anfang, wartet wieder auf `start`. Nicht genannte Einstellungen bleiben. |
| `POST /api/replay/speed` | `{ speed }` | Tempo, größer als 0 bis 100. `1` ist normal. |
| `GET /api/replay/status` | – | Aktueller Stand. |
| `GET /api/replay/timeline` | – | Status und in `steps` alle Schritte. |

`camera` enthält `url`, `storageKey`, `storageValue` und `participantId`. Nach
`restart` gilt dieselbe Sitzung weiter. Die Seite trotzdem neu laden, damit keine
Anzeige vom ersten Durchlauf übrig bleibt.

### Zeiten steuern

- `speed` ändert das Tempo der ganzen Wiedergabe.
- `maxWaitMs` kürzt lange Pausen: Zwischen zwei Schritten vergeht höchstens so viel.
- `schedule` legt fest, wann einzelne Schritte erscheinen. So folgt das Bild dem
  Kommentar. Die Zeiten zählen ab `start`, in Millisekunden bei Tempo 1.

```json
{ "schedule": [{ "sequence": 4, "timeMs": 12000 }, { "step": 9, "timeMs": 21500 }] }
```

`sequence` ist die Nummer eines Ereignisses im Export, `step` die Nummer eines Schritts
aus `timeline`. Beide Angaben müssen zeitlich aufsteigen. Schritte ohne eigene Zeit
verteilen sich dazwischen. Nach dem letzten festen Schritt gelten wieder die normalen
Abstände mit `maxWaitMs`.

Üblicher Weg: laden, `timeline` lesen, Kommentar samt Längen erzeugen, dann `restart` mit
`schedule` und aufnehmen.

### Status

| Feld | Bedeutung |
| --- | --- |
| `state` | `empty`, `ready` (wartet auf `start`), `playing`, `paused` oder `finished` |
| `readyToRecord` | Geladen, und die Kamera zeigt das Anfangsbild. |
| `finished` | Alle Schritte wurden gezeigt. |
| `cameraConnected`, `cameraUpToDate` | Die Seite der Kamera meldet sich, und sie hat das aktuelle Bild abgeholt. |
| `roomCode`, `gameKey`, `gameId` | Raum der Wiedergabe und Kennungen der Partie. |
| `step`, `stepCount` | Aktueller Schritt ab 0, vor dem Start `-1`, und Zahl der Schritte. |
| `current`, `next` | Gezeigter und nächster Schritt wie in `timeline`, sonst `null`. |
| `gameTimeMs` | Vergangene Zeit in der echten Partie. |
| `replayTimeMs`, `durationMs` | Stand und Länge der Wiedergabe bei Tempo 1. |
| `speed`, `maxWaitMs`, `hasSchedule` | Einstellungen. |
| `startedAt` | Uhrzeit von `start` oder dem ersten `step`. |

### Schritte

Jeder Schritt in `timeline` verändert das Bild. `type` ist `game_start`, ein Ereignis aus
dem Export wie `word` oder `game_end`, `reaction`, `departure` (jemand verlässt die
Partie) oder `hint_used` (Worthilfe).

| Feld | Bedeutung |
| --- | --- |
| `step`, `type` | Nummer und Art. |
| `sequence` | Ereignis im Export. Bei `reaction` das Ereignis, auf das reagiert wurde, bei `hint_used` der Zug dazu. |
| `participantId`, `displayName`, `reaction` | Wer, und bei `reaction` womit. |
| `gameTimeMs` | Zeit seit dem Beginn der echten Partie. |
| `replayTimeMs` | Geplante Zeit seit `start` bei Tempo 1. |
| `shownAt`, `shownAtMs` | Wann der Schritt gezeigt wurde: Uhrzeit und Abstand zu `startedAt`. Pausen zählen mit. |
| `seenAt`, `seenAtMs` | Wann die Kamera ihn abgeholt hat. Kurz danach ist er zu sehen. |

Für den Schnitt `seenAt` verwenden und die Uhrzeit des Aufnahmebeginns mitschreiben. Wer
es ganz genau braucht, wartet in der Seite auf
`.history-entry[data-sequence="4"]`, das gibt es für jedes Ereignis der Historie.

### Fehler

Fehler kommen als `{ "error": "…" }`.

| Code | Bedeutung |
| --- | --- |
| `400 replay_invalid_game`, `400 replay_unknown_format` | Die Datei ist keine Partie oder hat ein unbekanntes Format. |
| `400 replay_invalid_schedule`, `400 replay_invalid_speed`, `400 replay_invalid_wait`, `400 replay_invalid_camera_name` | Unbrauchbare Einstellung. Es ändert sich nichts. |
| `409 replay_not_loaded` | Noch keine Partie geladen. |
| `409 replay_already_started`, `409 replay_not_playing`, `409 replay_not_paused` | Der Befehl passt nicht zum Stand. |
| `409 replay_read_only` | Die Kamera wollte im Raum etwas ändern. |
| `413 request_too_large` | Mehr als 20 MB. |

### Grenzen der Wiedergabe

- Nicht im Export und deshalb nicht zu sehen: der Chat, Gravatare (stattdessen
  Initialen), der Spielführer und bei Boggle die Zahl der gefundenen Worte während
  eines Durchgangs. Die Meldungen von beq werden nachgebildet.
- Hände sieht ein Zuschauer nie. Sie stehen im Export.
- Zuschauer sind von Anfang an da. Wann sie kamen und gingen, steht nicht im Export.
- Verlässt jemand die Partie, während er am Zug ist, gilt schon davor der nächste als am Zug.
- Die Uhr der Seite läuft in Echtzeit. Bei anderem Tempo, gekürzten Pausen, `schedule`
  oder `pause` springt sie mit dem nächsten Schritt auf die richtige Zeit.
- Die Seite fragt nach einem neuen Bild etwa eine Sekunde lang nicht nach. Liegen
  Schritte näher beisammen, erscheinen sie gemeinsam.
- Dateien im alten Format `1` gehen auch. Dort erscheinen Reaktionen sofort mit dem Ereignis,
  und Ausgeschiedene gehen gleich nach ihrem letzten Zug, ohne Farbe und Avatar.
- Managed Avatare und eigene Motive lädt die Seite aus dem Internet.

## Neue Partie zwischen NPCs

[scripts/npc-game.mjs](../scripts/npc-game.mjs) legt einen Raum mit zwei NPCs an, startet
und beendet die Partie und speichert sie. In einem Arbeitsordner außerhalb des Repos:

```powershell
node <Pfad>/scripts/npc-game.mjs scrabble 6 7072
```

Die Angaben sind Spiel (`scrabble`, `dice`, `boggle`), Zahl der Worte bis zum Ende (bei
Boggle: der Durchgänge) und Port.

1. Das Script im Hintergrund starten und auf `sessions.json` warten. Sie enthält die
   Sitzungen `leader` (Spielführer) und `camera` (Zuschauer).
2. Beide Seiten im selben Browser öffnen und offen lassen. **Die NPCs denken im Browser
   des Spielführers.** Ohne seine Seite zieht keiner.
3. Am Ende schreibt das Script `game.json`. Diese Datei lässt sich danach beliebig oft
   wiedergeben.

- Der Spielführer ist immer Mitspieler. Das Script passt für ihn, er steht deshalb mit
  0 Punkten in der Rangliste.
- NPCs denken einige Sekunden nach, eine Partie läuft in Echtzeit.
- Steine, Würfel und Züge sind jedes Mal anders. Für gleichbleibende Bilder die gespeicherte
  Partie wiedergeben.
- Nach 15 Sekunden ohne Lebenszeichen gilt jemand als offline, nach 60 Sekunden verliert
  er seinen Platz. Eine offene Seite meldet sich von selbst.
- Namen dürfen auf dem Server nur einmal gleichzeitig vorkommen, höchstens 20 Zeichen.

## Pflege

- Maßgeblich ist die API in `api/`, siehe
  [Eine Spiellogik](../DECISIONS.md#eine-spiellogik). Ändern sich dort Regeln, Endpunkte
  oder Raumzustand, den Testserver mitziehen.
- Die [Wiedergabe im Spiel](game-rules.md#partie-ansehen) verwendet denselben Kern
  `frontend/replay/replay-core.mjs`.
- Ändert sich das Exportformat, gehören fünf Stellen zusammen:
  `api/GameFunctions.Export.cs`, `exportGame` im Testserver, `scripts/replay.mjs`,
  `frontend/replay/check-game.mjs` und der Abschnitt [Export](../BACKEND_CONTRACT.md#export).
  Unverträgliche Änderungen erhöhen `formatVersion`. Die lesbaren Formate stehen in
  `replay.mjs` und `check-game.mjs`.
- Neue Ereignisse und Felder in `check-game.mjs` eintragen, sonst lehnt das Spiel die Datei
  ab oder lässt das Feld weg. Neue Ereignisse außerdem in `EVENT_TYPES` in `replay-core.mjs`,
  sonst lehnt `load` die Partie ab.
- Neue Felder im Raumzustand, die das Frontend für Zuschauer braucht, muss `createPicture` in
  `replay-core.mjs` aus der Datei ableiten. Den Zustand bauen daraus der Testserver und
  `frontend/replay/room-state.mjs`.
- Die Befehle und Felder unter `/api/replay/` verwendet auch die Videoerstellung. Sie
  sollen gleich bleiben, das Innere darf sich ändern.

## Wenn etwas nicht geht

| Anzeichen | Ursache |
| --- | --- |
| `ECONNREFUSED` | Der Server läuft noch nicht oder auf einem anderen Port. |
| `EADDRINUSE` | Auf dem Port läuft schon etwas. Einen anderen nehmen. |
| `readyToRecord` bleibt `false` | Die Seite der Kamera ist nicht offen oder hat eine alte Sitzung. |
| NPC zieht nicht | Die Seite `leader` ist nicht offen oder nicht im Raum. |
| `401 invalid_session`, `404 room_not_found` | Die Sitzung stammt aus einem früheren Serverlauf oder einer früheren Wiedergabe. |
| `409 name_taken` | Der Name ist noch aktiv, einen anderen nehmen. |

Nicht prüfbar sind hier die echte GitHub-Anmeldung sowie Speicher und Limits in Azure.

# Backend-Vertrag

Die Schnittstelle gilt für Azure Functions und den lokalen Testserver.
[Spielregeln](docs/scrabble-rules.md) und [Regelcode](docs/rule-code-format.md)
sind separat beschrieben.

## Räume und Sessions

Alle folgenden REST-Pfade beginnen mit `/api`.

| Methode und Pfad | Eingabe und Ergebnis |
| --- | --- |
| `GET /rooms` | Ohne Namensfilter bis zu zehn offene Räume mit aktiven Teilnehmern. `?name=…` sucht nach einem passenden Raumnamen. |
| `POST /rooms` | Erstellt einen Raum mit `profile`, optionalem `roomName` und `rulesCode`. Der Ersteller wird Spieler und Spielführer. |
| `POST /rooms/{roomCode}/participants` | Beitritt mit `profile` und gewünschter `role`. Beim Start und während einer aktiven Partie vergibt der Server die Rolle `spectator`. |
| `GET /rooms/{roomCode}/state` | Liefert den Raumzustand. |
| `POST /rooms/{roomCode}/heartbeat` | Aktualisiert die Anwesenheit und liefert Versions- und Sequenzstände. |
| `POST /rooms/{roomCode}/leader` | Der Spielführer übergibt die Rolle mit `{ "participantId": "…" }` an einen Spieler. |
| `POST /rooms/{roomCode}/leave` | Beendet die eigene Teilnahme. |

Erstellen und Beitreten liefern `roomCode`, `participantId`, `sessionToken`,
`state`, `apiVersion` und `backendVersion`. Geschützte Raumaktionen erwarten
`Authorization: Bearer <sessionToken>`. Azure speichert einen Token-Hash.
Der lokale Testserver hält die Session-Daten im Arbeitsspeicher. Das Frontend
hält das Token für die laufende Session.

Raum- und Teilnehmernamen sind unter aktiven Räumen bzw. Teilnehmern eindeutig.
Der Raumname wird bei Bedarf aus dem sechsstelligen Raumcode erzeugt.
Spielernamen sind auf 30 Zeichen begrenzt. Standardmäßig gibt es sechs
aktive Spielerplätze. Für die Platzprüfung zählen die als online geltenden
Spieler. Zuschauer treten bestehenden Räumen bei und belegen keinen Spielerplatz.
Der Zustand kennzeichnet den Spielführer mit `participants[].isLeader`.

## Raumzustand und Synchronisation

`roomLifecycle` beschreibt den Raumlebenszyklus. Der separate `gameStatus`
wechselt für Scrabble von `waiting` über `active` zu `ended`. `gameId`
und `gameKey` können im Raumzustand leer sein. Die Scrabble-Historie verwendet
bei fehlender Kennung die Ersatzwerte `temporary` und `scrabble`.

`state` enthält unter anderem `version`, `participants`, `rulesCode`,
`currentTurnParticipantId`, `turnTimeLimitSeconds`, `turnDeadline`,
`startedAt`, `remainingTiles` und den Starterentwurf `starter`. Das
vollständige belegte Brett steht in `boardTiles`. Jeder Eintrag enthält
`row`, `column`, `consonant`, `face`, die Ereignisnummer `sequence`
und `isStarter`. Der Starterentwurf vor dem Start bleibt separat.
`participants` enthält je Teilnehmer `totalPoints` und `lastWordPoints`
aus der vollständigen Partiehistorie. `lastWordPoints` bezeichnet den
zuletzt gespeicherten Wortzug dieses Spielers. Passen und Zeitablauf ändern
diesen Wert nicht. Private Hände haben einen eigenen Endpunkt.

`initialHandShortage` ist bei einem Engpass ein Objekt mit `requiredTiles`
und `availableTiles`, sonst `null`. Die Vorschau im Warteraum berücksichtigt
alle noch im Raum geführten Spieler, auch wenn sie offline sind. Beim Start
wird der Bedarf erneut berechnet und ein Engpass für die Partie gespeichert.
Der Raum zeigt beim Warten und nach dem Start die benötigte und verfügbare
Steinzahl an. Anfangshände werden in Beitrittsreihenfolge bis zur eingestellten
Handgröße ausgeteilt, solange Steine verfügbar sind.

Der Client fragt etwa sekündlich den Signal-Blob ab. Der Heartbeat läuft
etwa alle fünf Sekunden. Er liefert `roomVersion`, `historySequence`,
`commentSequence` sowie Status- und Versionsfelder. Ohne Aktivität gilt
ein Teilnehmer nach etwa 15 Sekunden als offline. Bei einer höheren Version
lädt der Client den Zustand mit bis zu 200 Historienereignissen und
100 Kommentaren über `/state`. Ältere Einträge dürfen aus der Verlaufsliste
herausfallen. Für Brett, Punktestand und Zugprüfung verwendet der Server
die vollständige Partiehistorie.
Der CSV-Export enthält den geladenen Historienausschnitt mit Sequenz,
Spieler und Ereignis. Bei Wortzügen stehen die gebildeten Wörter und
der gespeicherte Zugwert in der Ereignisspalte, auch bei null Punkten.

Azure verwendet diese relativen Blob-Pfade:

```text
signals/{roomCode}.json
history/{roomCode}/{gameKey}/{gameId}/{sequence}.json
comments/{roomCode}/{sequence}.json
```

Der Signal-Blob enthält die Raumversion. Historienereignisse verwenden
`sequence`, `type`, `gameKey`, `gameId`, `actorId`, `createdAt` und
das ereignisspezifische Objekt `data`. Der lokale Testserver führt diese
Daten im Arbeitsspeicher.

## Scrabble

| Methode und Pfad | Eingabe und Ergebnis |
| --- | --- |
| `POST /rooms/{roomCode}/rules` | Der Spielführer speichert vor dem Start `rulesCode` und optional `turnTimeLimitMinutes`. Antwort ist der Raumzustand. |
| `POST /rooms/{roomCode}/starter` | Der Spielführer setzt vor dem Start das Starterwort mit `{ "word": "…" }`. Antwort ist der Raumzustand. |
| `POST /rooms/{roomCode}/start` | Der Spielführer startet einmal pro Raum, verteilt die Hände und aktiviert den ersten Zug. Antwort ist der Raumzustand. |
| `GET /rooms/{roomCode}/hand` | Liefert die eigene Hand als `{ tiles, granted }`. Ein Stein enthält `id`, `consonant` und `points`. |
| `POST /rooms/{roomCode}/actions` | Prüft oder beendet den aktuellen Zug. |
| `POST /rooms/{roomCode}/end` | Der Spielführer beendet die aktive Partie. Antwort ist der Raumzustand. |

Beim Erstellen ohne Regelcode gilt `AAAAAEAAQ`. Spielkennung `0` steht
für Scrabble. Der Regelcode legt die Anfangshandgröße fest. Das Zugzeitprofil
bestimmt die Dauer. Bei Profil `7` nimmt das Regelupdate einen separaten
Wert von einer bis sechzig Minuten an. Bei Raumerstellung, fehlendem Wert
oder dem API-Wert `0` gilt für dieses Profil eine Minute.

Der lokale Testserver prüft abgelaufene Deadlines unter anderem im
Sekundentakt. Azure prüft sie bei einer authentifizierten Anfrage an
`/state`, `/heartbeat` oder `/actions`. Beim Verarbeiten des Ablaufs
wird der Zug weitergegeben und ein `timeout`-Ereignis mit
`reason: "time_expired"` und `skippedParticipantId` gespeichert.

Das Starterwort darf höchstens elf klingonische Lautzeichen enthalten.
Mehrzeichen-Konsonanten zählen als ein Lautzeichen. Beim Start wird der
Entwurf als Ereignis `starter` mit null Punkten gespeichert. In einem Wortzug
muss bei belegtem Brett jede zusammenhängende Gruppe neu gelegter Steine
orthogonal an vorhandene Steine anschließen.

Ein Wortzug sendet `type: "validate_turn"` oder `type: "end_turn"` mit
`payload.tiles`. Die Liste enthält jeden neu gelegten Stein einmal mit
`id`, `row`, `column`, `face` und `consonant`. Die `id` stammt aus
`/hand`. Beide Backends prüfen Steinbesitz, eindeutige Stein-IDs und
belegbare Brettfelder. Das Backend rekonstruiert das
Brett aus der Partiehistorie und ermittelt darauf die vollständigen neu
gebildeten Wörter. Jeder neue Stein muss zu mindestens einem Wort gehören.
Jeder Antwort-Eintrag in `words` enthält `word` und die vollständige
Steinfolge in `tiles`. Ein Beispiel für eine Zugprüfung auf leerem Brett:

```json
{
  "type": "validate_turn",
  "payload": {
    "tiles": [
      { "id": "<Hand-ID für ch>", "row": 5, "column": 11, "consonant": "ch", "face": "ch" },
      { "id": "<Hand-ID für n>", "row": 5, "column": 12, "consonant": "n", "face": "a" }
    ]
  }
}
```

`validate_turn` liefert bei Erfolg `valid`, `word`, `words`, `points`
und `dictionaries`. Die Punktzahl stammt aus der Summe der einzelnen
Wortwerte gemäß [Punkteumfang](docs/rule-code-format.md#punkteumfang).
Bei bereits liegenden Steinen bestimmt das ursprüngliche Historienereignis
die Zuordnung zu eigenen Steinen, fremden Steinen oder Startersteinen.
`end_turn` speichert ein `word`-Ereignis, aktualisiert Hand
und Zugfolge und gibt den Raumzustand zurück. Ein Passzug sendet
`{ "type": "end_turn", "payload": { "emptyTurn": true } }` und speichert
`empty_turn`. Manuelles Spielende speichert `game_end` mit
`reason: "manual"`.

Die [Wortprüfung](docs/klingon-word-validation-proposal.md) verlangt für
zwei Lautzeichen einen Wörterbuchtreffer. `dictionaries` liefert je Wort
unter anderem `known`, `partOfSpeech`, `english`, `german`,
`wikiUrlEn` und `wikiUrlDe`. Bei einem Einzelwort kann der Historieneintrag
den Treffer zusätzlich in `data.dictionary` führen.

## Chat

`POST /api/rooms/{roomCode}/comments` nimmt `{ "text": "Qapla'!" }` an.
Nachrichten sind auf 500 Zeichen begrenzt. Die Antwort enthält `sequence`,
`displayName`, `color`, `text` und `createdAt`. Eine neue Nachricht
erhöht die Raumversion.

## Fehler

Fehlerantworten verwenden `{ "error": "<code>" }`. Das Frontend übersetzt
die Codes für die Anzeige. Beispiele sind `invalid_session`, `forbidden`,
`room_not_found`, `invalid_rules_code`, `round_already_started`,
`game_not_active`, `not_your_turn`, `word_must_connect`,
`invalid_word_form`, `tile_must_form_word`, `tile_not_in_hand`,
`history_unavailable` und `multiple_words_not_allowed`.

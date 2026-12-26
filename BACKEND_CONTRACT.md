# Backend-Vertrag

Die Schnittstelle gilt für Azure Functions.
[Spielregeln](docs/scrabble-rules.md) und [Regelcode](docs/rule-code-format.md)
sind separat beschrieben.

## Räume und Sessions

Alle folgenden REST-Pfade beginnen mit `/api`.

| Methode und Pfad | Eingabe und Ergebnis |
| --- | --- |
| `GET /rooms` | Ohne Namensfilter bis zu zehn offene Räume, in denen mindestens ein Mensch online ist. `?name=…` sucht nach einem passenden Raumnamen. |
| `POST /rooms` | Erstellt einen Raum mit `profile`, optionalem `roomName` und `rulesCode`. Der Ersteller wird Spieler und Spielführer. |
| `POST /rooms/{roomCode}/participants` | Beitritt mit `profile` und gewünschter `role`. Beim Start und während einer aktiven Partie vergibt der Server die Rolle `spectator`. |
| `GET /rooms/{roomCode}/state` | Liefert den Raumzustand. |
| `POST /rooms/{roomCode}/heartbeat` | Aktualisiert die Anwesenheit und liefert Versions- und Sequenzstände. |
| `POST /rooms/{roomCode}/leader` | Der Spielführer übergibt die Rolle mit `{ "participantId": "…" }` an einen Spieler. |
| `POST /rooms/{roomCode}/game` | Der Spielführer wählt mit `{ "gameKey": "scrabble" }` oder `{ "gameKey": "dice" }` den Spieltyp, solange keine Partie aktiv ist. NPCs blockieren den Spielwechsel nicht. NPCs können derzeit nur Scrabble spielen; vor einem Dice-Start müssen sie entfernt werden. Antwort ist der Raumzustand. |
| `POST /rooms/{roomCode}/leave` | Beendet die eigene Teilnahme und entfernt Spieler aus der Zugfolge. Wenn danach kein menschlicher Spieler oder Zuschauer online ist, wird der Raum auf `expired` gesetzt und alle Teilnehmerdaten werden entfernt. Die öffentliche Ergebnisliste führt ausgeschiedene Spieler der Partie samt Punkten weiter. |
| `GET /dictionary/words` | Öffentlich und ohne Raum-Token. Liefert `{ version, words, nounStems, verbStems }` mit sortierten, eindeutigen Wörterbuchformen sowie Nomen- und Verbstämmen. `version` und `ETag` sind der SHA-256-Inhaltshash aller drei Listen; passendes `If-None-Match` liefert `304`. |
| `GET /npc-catalog` | Öffentlich und ohne Raum-Token. Liefert `{ profiles }` mit Profil-ID, Anzeigenamen, Spezies, Geschlecht, Notiz, Avatar, spielbezogenen Fähigkeiten (`abilities`, Schlüssel sind `gameKey`-Werte), Wortpräferenzen und optionalen Ereignistexten (`messages`), aber nur Profile mit `isPublic: true`. `preferredPartsOfSpeech` priorisiert passende Züge und fällt auf andere zulässige Züge zurück. `messages` enthält je Ereignis einen Text oder eine Liste, aus der zufällig gewählt wird. Ausgelöst werden derzeit `pass` und `gameWon`, je NPC und Partie höchstens einmal als Chat-Kommentar. `ETag` unterstützt die Cache-Revalidierung. |
| `POST /rooms/{roomCode}/npcs` | Spielführer fügt in einem wartenden oder beendeten Scrabble-Raum ein festes NPC-Profil mit `{ "catalogId": "…" }` hinzu. Die Scrabble-Fähigkeit und Wortpräferenzen kommen aus dem NPC-Katalog. Für andere Spiele wird `npc_game_unsupported` zurückgegeben. Dieselbe Profil-ID darf im Raum nur einmal vorkommen. Antwort ist der Raumzustand. NPCs zählen zu den Spielerplätzen. |
| `DELETE /rooms/{roomCode}/npcs/{npcId}` | Spielführer entfernt einen NPC vor dem Start oder nach Spielende. Antwort ist der Raumzustand. |
| `GET /rooms/{roomCode}/npcs/{npcId}/hand` | Spielführer erhält die private Hand des NPCs. |
| `POST /rooms/{roomCode}/npcs/{npcId}/actions` | Spielführer sendet dieselbe `GameActionRequest`-Form wie an `/actions`, zum Beispiel `validate_turn` oder `end_turn`. Der Server prüft NPC-Identität, aktuelle Zugfolge, Handbesitz, Brett und Wortformen wie beim normalen Spielzug. |

Erstellen und Beitreten liefern `roomCode`, `participantId`, `sessionToken`,
`state`, `apiVersion` und `backendVersion`. Geschützte Raumaktionen erwarten
`Authorization: Bearer <sessionToken>`. Azure speichert einen Token-Hash.
Das Frontend
hält das Token im Arbeitsspeicher des Tabs. Ein Verbindungsabbruch
entfernt die serverseitige Sitzung nicht. Der nächste erfolgreiche
Heartbeat mit demselben Token aktualisiert die Anwesenheit. Bei einem
erneuten Beitritt ohne Token vergibt der Server eine neue Teilnehmerkennung.
Ein bestätigter Austritt macht das alte Token ungültig.

War 30 Minuten lang kein Mensch im Raum online, wird der Raum auf `expired`
gesetzt und alle Teilnehmerdaten werden entfernt. Alte Tokens liefern dann
`invalid_session`. Azure prüft das ohne eigenen Timer beim Abruf von
`GET /rooms` und löst pro Anfrage höchstens fünf Räume auf.

Derselbe Abruf löscht pro Anfrage die Inhalte eines aufgelösten Raums:
Historie, Kommentare, Signal und alle Raumdaten samt Namen. Übrig bleibt eine
Zeile mit `ContentDeleted`. Ein Beitritt über den alten Code liefert
`410 room_expired`. Ein gescheitertes Löschen wird beim nächsten Abruf wiederholt.

Verlässt der Spielführer den Raum, übernimmt der nächste menschliche Spieler
in der Zugreihenfolge, bevorzugt einer, der online ist. Gibt es keinen, bleibt
die Rolle frei, bis ein Mensch als Spieler beitritt. Eine laufende Partie ohne
menschliche Spieler endet mit `reason: "no_players"`.

Dasselbe gilt, wenn der Spielführer offline ist, also etwa 15 Sekunden keinen
Kontakt hatte. Azure prüft das bei `/state` und `/heartbeat` der anderen
Teilnehmer. Die Rolle wechselt nur zu einem Spieler, der online ist, und geht
bei der Rückkehr nicht automatisch zurück.

Raum- und Teilnehmernamen sind unter aktiven Räumen bzw. Teilnehmern eindeutig.
Der Raumname wird bei Bedarf aus dem sechsstelligen Raumcode erzeugt.
Spielernamen sind auf 20 Zeichen begrenzt. Standardmäßig gibt es sechs
aktive Spielerplätze. Für die Platzprüfung zählen die als online geltenden
Spieler und die NPCs, beim Beitritt ebenso wie beim Hinzufügen eines NPCs.
Zuschauer treten bestehenden Räumen bei und belegen keinen Spielerplatz.
Der Zustand kennzeichnet den Spielführer mit `participants[].isLeader`.

## Managed Avatars

`POST /managed/{id}/claim` erwartet `{ "claimCode": "…" }`. Azure antwortet
bei einem gültigen Claim mit `{ "profile": { … } }`. Das Profil enthält
den Managed Avatar für den späteren Raumbeitritt. Ein deaktivierter Eintrag
blockiert neue Claims. Mit einem bereits importierten Profil ist der Beitritt
weiterhin möglich.
Der [Import- und Bereitstellungsablauf](docs/managed-avatars.md) steht separat.

## Raumzustand und Synchronisation

`roomLifecycle` beschreibt den Raumlebenszyklus. Der separate `gameStatus`
wechselt in beiden Spieltypen von `waiting` über `active` zu `ended`. `gameKey`
bezeichnet den Spieltyp und `gameId` das gewählte Spiel im Raum.
Beim Wechsel des Spieltyps erhält der Raum eine neue `gameId` und den Status
`waiting`. Der Server lädt den Standardregelcode des gewählten Spiels.
Teilnehmer, Sitzungen und Chat bleiben im Raum. Brett, Starterentwurf,
Vorrat, Hände, Punkte, Zugzeit und die sichtbare Partiehistorie beginnen
leer. Frühere Ereignisse bleiben gespeichert. Die Historiensequenz läuft
raumweit weiter. Bei älteren Räumen kann `gameId` bis zum ersten Wechsel
leer sein.

Der Wechsel ist vor dem Start und nach Partieende möglich. Beim Start und
während einer laufenden Partie antwortet `/game` auf einen Wechselversuch
mit `409 game_switch_unavailable`. Die erneute Wahl des aktuellen Spieltyps
gibt den aktuellen Raumzustand zurück.

`state` enthält unter anderem `version`, `participants`, `rulesCode`,
`currentTurnParticipantId`, `turnTimeLimitSeconds`, `turnDeadline`,
`startedAt`, `remainingTiles` und den Starterentwurf `starter`. Das
vollständige belegte Brett steht in `boardTiles`. Jeder Eintrag enthält
`row`, `column`, `consonant`, `face`, die Ereignisnummer `sequence`,
`isStarter`, `vowel`, `dieId` und `alternateConsonant`. `isStarter` markiert Steine des
Scrabble-Starterworts. In Scrabble Dice enthält das Brett die bestätigten
Würfel aller Runden der Partie. Dort bezeichnet `dieId: "00"`
den Starterwürfel. Der Starterentwurf vor dem Start bleibt separat.
`participants` enthält je Teilnehmer `totalPoints` und `lastWordPoints`
aus der vollständigen Partiehistorie. `lastWordPoints` bezeichnet den
zuletzt gespeicherten Wortzug dieses Spielers. Passen und Zeitablauf ändern
diesen Wert nicht. Private Hände haben einen eigenen Endpunkt.
Die Wortprüfung akzeptiert vollständige Wörterbucheinträge, Ausnahmen und
Ableitungen aus bekannten Stämmen mit erlaubten Affixen. Ein gültiges
Silbenmuster allein reicht nicht aus. NPCs sind Spieler mit `isNpc: true`, der Fähigkeit des aktuellen Spiels in `npcDifficulty`, `npcCatalogId` und `npcPreferences`. Sie bleiben unabhängig
von Client-Heartbeats online. Ihre Hände sind nur über den geschützten NPC-
Handendpunkt für den Spielführer zugänglich. NPCs lassen sich nur bei Scrabble
und nur im Warteraum oder nach Spielende verwalten. NPCs können nicht Spielführer werden. Der Raumzustand
enthält den virtuellen Zuschauer `system-beq` mit
`displayName: "beq"`, `isSystem: true` und einem Profil mit lokalem
Avatar (`avatar.type: "system"`). Er hat keine
Sitzung und zählt bei der Raumliste und Platzprüfung nicht mit.
Ausgeschiedene Spieler der aktuellen Partie stehen separat in
`departedPlayers` mit `id`, `displayName`, `totalPoints` und
`lastWordPoints`. Sie belegen keinen Spielerplatz. Eine neue Partie
beginnt mit einer leeren Liste.
`409 leave_pending` erlaubt es, einen noch nicht abgeschlossenen
Austritt mit derselben Sitzung zu wiederholen.

Bei Scrabble ist `initialHandShortage` bei einem Engpass ein Objekt mit `requiredTiles`
und `availableTiles`, sonst `null`. Die Vorschau im Warteraum berücksichtigt
alle noch im Raum geführten Spieler, auch wenn sie offline sind. Beim Start
wird der Bedarf erneut berechnet und ein Engpass für die Partie gespeichert.
Der Raum zeigt beim Warten und nach dem Start die benötigte und verfügbare
Steinzahl an. Anfangshände werden in Zugreihenfolge bis zur eingestellten
Handgröße ausgeteilt, solange Steine verfügbar sind.

Der Client fragt etwa sekündlich den Signal-Blob ab. Der Heartbeat läuft
etwa alle fünf Sekunden. Er liefert `roomVersion`, `historySequence`,
`commentSequence` sowie Status- und Versionsfelder. Ohne Aktivität gilt
ein Teilnehmer nach etwa 15 Sekunden als offline. Bei einer höheren Version
lädt der Client den Zustand mit bis zu 200 Historienereignissen und
100 Kommentaren über `/state`. Ältere Einträge dürfen aus der Verlaufsliste
herausfallen. Für Brett, Punktestand und Zugprüfung verwendet der Server
die vollständige Partiehistorie.
Systemereignisse wie Starterwort, Zugzeitablauf, Neuverteilung und
Partieende führen `system-beq` als Absender. Wortzüge, einzelne Passzüge
und ausgelöste Würfe führen den jeweiligen Spieler.

Der CSV-Export enthält den geladenen Historienausschnitt mit Sequenz,
Absender und Ereignis. Bei Wortzügen stehen die gebildeten Wörter und
der gespeicherte Zugwert in der Ereignisspalte, auch bei null Punkten.

Azure verwendet diese relativen Blob-Pfade:

```text
signals/{roomCode}.json
history/{roomCode}/{gameKey}/{gameId}/{sequence}.json
comments/{roomCode}/{sequence}.json
```

Der Signal-Blob enthält die Raumversion. Historienereignisse verwenden
`sequence`, `type`, `gameKey`, `gameId`, `actorId`, `createdAt` und
das ereignisspezifische Objekt `data`.

## Spielaktionen

| Methode und Pfad | Eingabe und Ergebnis |
| --- | --- |
| `POST /rooms/{roomCode}/rules` | Der Spielführer speichert im Warteraum oder nach Partieende den `rulesCode` und die zum Profil gehörenden freien Werte. Antwort ist der Raumzustand. |
| `POST /rooms/{roomCode}/player-order` | Der Spielführer speichert vor dem Start oder nach Partieende die Zugreihenfolge mit `{ gameId, playerIds }`. `playerIds` enthält jede aktuelle Spielerkennung genau einmal. Antwort ist der Raumzustand. |
| `POST /rooms/{roomCode}/starter` | In Scrabble setzt der Spielführer vor dem Start oder nach Spielende das Starterwort mit `{ "word": "…" }`. Antwort ist der Raumzustand. |
| `POST /rooms/{roomCode}/start` | Der Spielführer startet das gewählte Spiel, schreibt das Regelset fest und aktiviert den ersten Zug. Bei Scrabble teilt der Server die Hände aus. Bei Scrabble Dice teilt er die Würfel einschließlich Starterwürfel aus und legt die sichtbaren Seiten fest. Antwort ist der Raumzustand. |
| `POST /rooms/{roomCode}/rematch` | Der Spielführer startet nach Partieende eine neue aktive Partie. Eingabe ist `{ "gameId": "<beendete Partie>" }`. Antwort ist der neue Raumzustand. |
| `GET /rooms/{roomCode}/hand` | Liefert die eigene Hand als `{ tiles, granted }`. Ein Stein enthält `id`, `consonant` und `points`. |
| `POST /rooms/{roomCode}/actions` | Prüft oder beendet den aktuellen Zug oder würfelt in Scrabble Dice einen Trefoil-Würfel neu. |
| `POST /rooms/{roomCode}/end` | Der Spielführer beendet eine aktive Scrabble-Partie. Für aktives Scrabble Dice antwortet der Server mit `409 dice_must_be_used`. |

Eine Folgepartie erhält eine neue `gameId` und frische Hände.
Spieltyp, Spielerreihenfolge, Teilnehmer, Sitzungen und Chat bleiben
erhalten. `/rematch` verwendet die nach Partieende in `nextRules`
gespeicherten Regeln und Limits, falls vorhanden. Andernfalls übernimmt
es die bisherigen Werte. Brett, Punkte, Starterentwurf und sichtbare Partiehistorie
beginnen leer. Vor dem Partieende antwortet `/rematch` mit
`409 game_not_ended`. Eine veraltete Partiekennung ergibt
`409 version_conflict`.

Die obersten Regelfelder im Raumzustand beschreiben weiterhin die beendete
Partie. `nextRules` ist entweder `null` oder enthält `rulesCode`,
`turnTimeLimitSeconds`, `scoreTargetPoints`, `totalTimeLimitSeconds` und
`roundLimit` für die nächste Partie. Ein Spieltypwechsel verwirft diese
Einstellungen.

`scoreTargetPoints` im Raumzustand enthält das wirksame Scrabble-Punkteziel
oder `null`. Für Profil `6` speichert der Server einen ganzzahligen Wert
von 1 bis 2147483647 separat vom Regelcode. Fehlt bei diesem Profil die
Punktzahl, antworten `/rules` und `/start` mit `400 score_target_required`.

Für Gesamtzeitprofil `7` erwartet `/rules` `totalTimeLimitMinutes`
(1 bis 1440), für Rundenprofil `6` `roundLimit` (1 bis 2147483647).
Die Werte sind ganze Zahlen und werden separat vom Regelcode gespeichert.
Fehlt ein erforderlicher Wert, antworten `/rules` und `/start` mit
`400 game_limit_required`. Der Raumzustand liefert die wirksamen Limits
als `totalTimeLimitSeconds` und `roundLimit` oder jeweils `null`.
`scrabbleRound` beginnt beim Partiestart bei 1. Beim Erreichen des
Rundenlimits speichert der Server `game_end` mit `round_limit_reached`.
Bei einer abschließenden Passrunde endet die Partie vor einer Neuverteilung.
Bei Ablauf der Gesamtzeit ab `startedAt` lautet der Grund
`total_time_expired`. Die Prüfung erfolgt serverseitig beim
Zustandsabruf, Heartbeat und vor einem Zug.

Der Raumzustand enthält nach Partieende `finalStandings` und das
Ereignis `game_end` dieselbe Rangliste in `data.standings`. Sie enthält
die Spieler der Partie, einschließlich der zuvor ausgeschiedenen,
absteigend nach Punkten. Jeder Eintrag enthält `displayName`, `totalPoints`,
`participantId` und `departed`. Beim automatischen Ende zählt der
abschließende Wortzug bereits mit. Spieler, die nach Partieende gehen,
werden anhand von `departedPlayers` als offline angezeigt.

`state.playerOrder` liefert die Zugreihenfolge aller aktuellen
Spieler, einschließlich vorübergehend offline geführter Spieler.
Standard ist die Beitrittsreihenfolge. Neu beitretende Spieler
werden am Ende ergänzt. `/player-order` liefert in einer laufenden
Partie `409 player_order_locked`. Eine geänderte Besetzung ergibt
`409 player_order_changed`, eine veraltete Partiekennung
`409 version_conflict`.

Beim Erstellen ohne Regelcode gilt `AAAAAEAAQ`. Spielkennung `0` steht
für Scrabble. Der Regelcode legt die Anfangshandgröße fest. Das Zugzeitprofil
bestimmt die Dauer. Bei Profil `7` nimmt das Regelupdate einen separaten
Wert von einer bis sechzig Minuten an. Bei Raumerstellung, fehlendem Wert
oder dem API-Wert `0` gilt für dieses Profil eine Minute.

Bei Scrabble prüft Azure abgelaufene Deadlines bei einer authentifizierten Anfrage an
`/state`, `/heartbeat` oder `/actions`. Beim Verarbeiten des Ablaufs
wird der Zug weitergegeben und ein `timeout`-Ereignis mit
`reason: "time_expired"`, `skippedParticipantId` und `skippedDisplayName`
gespeichert.

Das Scrabble-Starterwort darf höchstens elf klingonische Lautzeichen enthalten.
Mehrzeichen-Konsonanten zählen als ein Lautzeichen. Beim Start wird der
Entwurf als Ereignis `starter` mit null Punkten gespeichert.

### Scrabble Dice

Spielkennung `1` und der einzige derzeit verfügbare Regelcode `AAAAAAAFc`
gehören zu Scrabble Dice. Der Endpunkt für das Starterwort
antwortet mit `409 game_not_ready`. Für Dice gilt
`turnTimeLimitSeconds: 0`. `turnDeadline` ist `null`.
`remainingTiles` ist vor dem ersten Austeilen `null` und gibt danach
die Anzahl freier normaler Würfel im Vorrat an. Belegte Würfel und
Würfel in Händen der Spieler zählen nicht mit. `0` bedeutet, dass
gerade kein normaler Würfel frei im Vorrat liegt. Im Warteraum liefert
`/hand` eine leere Liste mit `granted: false`. Bei mehr als sechs Spielern in der Teilnehmerliste
antwortet `/start` mit `409 dice_too_many_players`.

Der Server teilt reihum bis zu zwei ungespielte normale Würfel pro
Spieler aus und legt für jeden Würfel den Konsonanten und gegebenenfalls
den Vokal fest. Die
Würfel in `/hand` haben zusätzlich `dieId` und `vowel`. Bei der
Trefoil-Seite und dem Starterwürfel `00` ist `vowel` gleich `null`.
Der Starterwürfel hat einen zweiten Konsonanten in `alternateConsonant`.
Der Server prüft beim Legen, ob `face` zur ausgeteilten Seite gehört.
Das Raster belegt die Reihen 0–6 und die Spalten 1–13.

Bei Dice sendet der Client mit `/actions` zusätzlich die aktuelle
`diceTurn` aus dem Raumzustand. Eine fehlende oder veraltete Zugkennung
ergibt `409 version_conflict`. `diceTurn` steigt beim Weitergeben des
Zugs auch über Rundengrenzen hinweg und beim Partieende. `diceRound`
beginnt bei 1. Nachdem alle Spieler einmal an der Reihe waren, behalten
Passende ihre Hand samt Hand-IDs und ausgeteilten Seiten. Der Server teilt
die übrigen ungespielten normalen Würfel nur an Spieler aus, die gelegt
haben. Das Brett bleibt belegt und die Würfel darauf stehen für die
Zugprüfung der Folgerunden zur Verfügung. Beim Verbrauch des letzten
Würfels speichert der Server `game_end` mit `reason: "dice_exhausted"`.
Die Ereignisse `word` und `empty_turn` speichern die Rundennummer in
`data.round`.

`type: "reroll_die"` mit `payload: { "id": "<Hand-ID>" }`
würfelt den angegebenen eigenen Trefoil-Würfel des aktuellen Spielers
neu. Der Server antwortet mit der aktualisierten privaten Hand
`{ tiles, granted }`. Der Würfel behält seine `dieId` und erhält eine
neue Hand-ID. Der Zug und die Runde laufen weiter. Der Neuwurf erscheint
erst als Teil eines bestätigten Wortzugs auf dem öffentlichen Brett.
`400 die_cannot_reroll` gilt für Würfel ohne Trefoil, einschließlich
Starterwürfel.

`state.starterDieParticipantId` benennt den ursprünglichen Empfänger
des einmalig ausgeteilten Starterwürfels. Das ist der erste Spieler
in der festgelegten Reihenfolge. Ein ungespielter Starterwürfel bleibt über
Rundengrenzen hinweg in dessen Hand. Verlässt der Spieler den Raum,
scheidet ein ungespielter Starterwürfel aus der Partie aus. Das Feld
ist vor dem Start, nach dem Austritt des Empfängers und bei normalem
Scrabble `null`.

### Wortzüge und Wertung

In beiden Spieltypen muss bei belegtem Brett jede zusammenhängende
Gruppe neu gelegter Steine orthogonal an vorhandene Steine anschließen.

Ein Wortzug sendet `type: "validate_turn"` oder `type: "end_turn"` mit
`payload.tiles`. Der Client sendet außerdem die aktuelle `gameId`, sofern
vorhanden. Der Server weist eine mitgesendete Kennung aus einer anderen
Partie mit `409 version_conflict` zurück. Die Liste enthält jeden neu gelegten Stein einmal mit
`id`, `row`, `column`, `face` und `consonant`. Die `id` stammt aus
`/hand`. Der Server prüft Steinbesitz, eindeutige Stein-IDs und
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
Scrabble Dice wertet nur die neu gelegten Buchstaben. Bei Scrabble
bestimmt das ursprüngliche Historienereignis für bereits liegende Steine
die Zuordnung zu eigenen Steinen, fremden Steinen oder Startersteinen.
`end_turn` speichert ein `word`-Ereignis, aktualisiert die Hand
und gibt den Raumzustand zurück. Bei Scrabble folgt ein
`game_end`-Ereignis mit `reason: "hand_emptied"`, wenn die Hand nach
einem Wortzug leer bleibt. Bei aktiver Handauffüllung wird zuerst
aus dem Vorrat nachgezogen. Erreicht oder überschreitet die Gesamtpunktzahl
des Spielers das Punkteziel, lautet der Grund `score_target_reached`.
Dieser Grund hat Vorrang, falls beim selben Wortzug die Hand leer wird.
Beide Gründe haben Vorrang vor einem gleichzeitig erreichten Rundenlimit.
Wortzug und Spielende erhöhen die Raumversion zusammen einmal. Bei Spielende ist
`gameStatus` gleich `ended`. `currentTurnParticipantId` und `turnDeadline`
sind dann `null`.

Ein Passzug sendet
`{ "type": "end_turn", "payload": { "emptyTurn": true } }` und speichert
`empty_turn`. Wer passt, behält in beiden Spieltypen dieselbe Hand und
erhält zunächst keine neuen Steine oder Würfel. Wenn alle Spieler der
Scrabble-Zugfolge nacheinander passen, folgt bei Bit `28` gleich `0` ein
`scrabble_redeal`-Ereignis von `beq` (`actorId: "system-beq"`). Der Server verteilt die Handsteine zusammen mit
dem bisherigen Vorrat neu. `scrabbleRedealSequence` im Raumzustand enthält
die Sequenz dieser letzten Neuverteilung oder `null`. Bei einer Änderung
fragt das Frontend die private Hand erneut ab. Bei Bit `28` gleich `1`
folgt ein `game_end` mit Rangliste. Beide Folgeereignisse haben
`data.reason: "all_passed"` und erhöhen die Raumversion zusammen mit dem
Passzug einmal. Ein Wortzug, ein Zeitablauf oder ein Spieleraustritt setzt
die Passfolge zurück. Manuelles Spielende bei Scrabble speichert
`game_end` mit `reason: "manual"`.

Die [Wortprüfung](docs/klingon-word-validation-proposal.md) verlangt ein
bekanntes Wort oder eine Ableitung davon. Bei Ableitungen ist `known` `false`. `dictionaries` liefert je Wort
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
`unknown_word`, `invalid_word_form`, `invalid_w_coda`, `tile_must_form_word`, `tile_not_in_hand`,
`history_unavailable` und `multiple_words_not_allowed`.

`unknown_word` kennzeichnet ein Wort mit gültigen Silben, das weder im
Wörterbuch steht noch eine erlaubte Ableitung ist. `dictionary_unavailable`
bedeutet, dass der Server die Wortdatenbank nicht lesen kann.

`invalid_w_coda` kennzeichnet ein sonst zerlegbares Wort, dessen
Silbenstruktur ein `w` oder `w'` nach `o` oder `u` am Silbenende
erfordern würde. Der Fehler kann bei der Zugprüfung, beim Zugende und
beim Setzen des Scrabble-Starterworts auftreten.

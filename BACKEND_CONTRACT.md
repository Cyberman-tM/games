# Backend-Vertrag

Schnittstelle der Azure Functions. Was im Spiel gilt, steht in den
[Spielregeln](docs/game-rules.md), Bits und Profilwerte im
[Regelcode-Format](docs/rule-code-format.md).

Alle Pfade beginnen mit `/api`. „Spielführer“ heißt: nur er darf aufrufen,
sonst folgt `403 forbidden`. Wo nichts anderes steht, ist die Antwort der
Raumzustand.

## Räume

| Methode und Pfad | Eingabe und Ergebnis |
| --- | --- |
| `GET /rooms` | Bis zu zehn offene Räume, in denen ein Mensch online ist. `?name=…` liefert alle mit diesem Raumnamen. Private Räume fehlen in beiden Fällen. |
| `POST /rooms` | `profile`, optional `roomName`, `rulesCode` und `isPrivate`. Der Ersteller wird Spieler und Spielführer. |
| `POST /rooms/{roomCode}/participants` | Beitritt mit `profile` und gewünschter `role`. In einer aktiven Partie vergibt der Server immer `spectator`. |
| `GET /rooms/{roomCode}/state` | Raumzustand |
| `POST /rooms/{roomCode}/heartbeat` | Meldet Anwesenheit, liefert Versions- und Sequenzstände. |
| `POST /rooms/{roomCode}/leave` | Beendet die eigene Teilnahme. Bei `409 leave_pending` mit derselben Sitzung wiederholen. |
| `POST /rooms/{roomCode}/comments` | Chat: `{ "text": "Qapla'!" }`, höchstens 500 Zeichen. Antwort: `sequence`, `displayName`, `color`, `text`, `createdAt`. |
| `POST /rooms/{roomCode}/history/{sequence}/reaction` | Reaktion auf ein Ereignis der laufenden oder zuletzt beendeten Partie, siehe [Reaktionen](#reaktionen). |
| `GET /rooms/{roomCode}/export` | Die ganze Partie zum Herunterladen, siehe [Export](#export). |
| `POST /rooms/{roomCode}/leader` | Spielführer übergibt die Rolle: `{ "participantId": "…" }`. NPCs können sie nicht bekommen. |
| `POST /rooms/{roomCode}/visibility` | Spielführer macht den Raum privat oder öffentlich, auch während der Partie: `{ "isPrivate": true }`. |
| `DELETE /rooms/{roomCode}/participants/{participantId}` | Spielführer entfernt einen Menschen. |
| `POST /rooms/{roomCode}/participants/{participantId}/role` | Spielführer ändert die Rolle eines Menschen: `{ "role": "player" }` oder `"spectator"`. |
| `POST /managed/{id}/claim` | `{ "claimCode": "…" }` liefert `{ "profile": { … } }`. Siehe [Managed Avatars](docs/managed-avatars.md). |
| `GET /avatar-motifs` | Öffentlich. `{ motifs }` mit den hochgeladenen Motiven: `id`, `nameDe`, `nameEn`, `url`, `tinted`, `hidden`. Ausgeblendete bietet der Client nur dem an, der sie schon verwendet. |

Erstellen und Beitreten liefern `roomCode`, `participantId`, `sessionToken`,
`state`, `apiVersion` und `backendVersion`. Geschützte Aufrufe erwarten
`Authorization: Bearer <sessionToken>`. Azure speichert nur einen Hash des
Tokens. Ein kurzer Verbindungsabbruch beendet die Sitzung nicht, ein Austritt schon.
Ein Beitritt ohne Token ergibt eine neue Teilnehmerkennung.

Teilnehmernamen sind unter aktiven Teilnehmern eindeutig. Raumnamen dürfen
mehrfach vorkommen, eindeutig ist nur der sechsstellige Raumcode. Ohne
Raumnamen erzeugt der Server einen aus dem Raumcode. Einem privaten Raum kann
jeder beitreten, der den Raumcode kennt. Spielernamen haben höchstens 20 Zeichen. Für die sechs
Spielerplätze zählen NPCs und Spieler, auch wenn sie kurz offline sind.

Bei einem hochgeladenen Motiv steht in `profile.avatar.motif` seine `id`. `url` und
`tinted` ergänzt der Server selbst. Gibt es das Motiv nicht, folgt
`409 motif_not_found`. Ein gesperrter oder gelöschter Managed Avatar ergibt
`409 managed_avatar_disabled`.

### Entfernen und Rolle ändern

Auf sich selbst kann der Spielführer beides nicht anwenden (`403 forbidden`).
Für NPCs und unbekannte Kennungen folgt `404 participant_not_found`.

Entfernte bekommen bei `/state` und `/heartbeat` `401 removed_by_leader` statt
`invalid_session`. Der Client tritt dann nicht von selbst wieder bei. Der Raum
merkt sich dafür die Token-Hashes der letzten 50 Entfernten.

Beim Wechsel der Rolle bleiben Sitzung und Teilnehmerkennung gleich. Wer in einer
laufenden Partie Zuschauer wird, steht danach in `departedPlayers` und mit
derselben Kennung in `participants`. Spieler wird man nur vor dem Start und nach
Partieende, sonst folgt `409 role_change_locked`, ohne freien Platz
`409 player_slots_full`.

### Offline-Spieler

Wer als Spieler eine Minute lang keinen Kontakt hatte, wird bei `/state` und
`/heartbeat` der anderen Teilnehmer wie bei einem Austritt entfernt. Sein Token
liefert danach `401 invalid_session`. Der Client tritt dann mit demselben Profil
neu bei und bekommt eine neue Teilnehmerkennung, in einer laufenden Partie als
Zuschauer.

### Auflösen und Löschen

Ein Raum bekommt `roomLifecycle: "expired"`, wenn nach einem Austritt kein
Mensch mehr online ist oder eine Minute lang keiner Kontakt hatte. Teilnehmerdaten
werden dabei entfernt, alte Tokens liefern `invalid_session`, ein Beitritt
`410 room_expired`.

`GET /rooms` löst pro Anfrage höchstens fünf verlassene Räume auf und löscht die
Inhalte eines aufgelösten Raums: Historie, Kommentare, Signal und Raumdaten. Übrig
bleibt eine Zeile mit `ContentDeleted`. Nach einem Tag wird auch sie gelöscht,
höchstens fünf pro Anfrage. Der Raumcode liefert dann `404 room_not_found` statt
`410 room_expired`.

Zusätzlich räumt der Timer `CleanUp` jede volle Stunde alles auf, was übrig ist, ohne
diese Grenzen und auch dann, wenn niemand die Raumliste abruft. Er löscht außerdem
reservierte Namen, die keinem Teilnehmer gehören. Scheitert das Löschen eines Raums,
steht das im Azure-Protokoll, und der nächste Lauf versucht es erneut.

### Schließen trotz Anwesenheit

In zwei Fällen schließt der Server einen Raum, obwohl noch jemand online ist:

| Fehlercode | Auslöser |
| --- | --- |
| `410 room_closed_by_admin` | Ein Administrator hat den Raum geschlossen. |
| `410 room_closed_inactive` | Zwei Stunden lang keine Aktivität. Das prüft `/heartbeat`. |

Der Code kommt bei `/state`, `/heartbeat` und beim Beitritt, bis die Raumzeile
gelöscht ist. Der Client geht zur Startseite, zeigt den Grund und tritt nicht von
selbst wieder bei. Fehlt der Signal-Blob, fragt er `/state` nach dem Grund.

Als Aktivität zählt, was Menschen tun: beitreten, austreten, ziehen, passen,
schreiben, reagieren, Einstellungen ändern. Lebenszeichen, abgelaufene oder
übersprungene Züge, Züge und Meldungen von NPCs sowie Admin-Nachrichten zählen nicht.

### Wechsel der Spielführung

Geht der Spielführer, übernimmt der nächste menschliche Spieler in der
Zugreihenfolge, bevorzugt einer, der online ist. Gibt es keinen, bleibt die
Rolle frei, bis ein Mensch als Spieler beitritt. Eine laufende Partie ohne
menschliche Spieler endet mit `reason: "no_players"`.

Ist der Spielführer nur offline, prüfen `/state` und `/heartbeat` der anderen
Teilnehmer die Nachfolge. Die Rolle geht dann nur an einen Spieler, der online
ist, und kommt bei der Rückkehr nicht von selbst zurück.

## NPCs

| Methode und Pfad | Eingabe und Ergebnis |
| --- | --- |
| `GET /npc-catalog` | Öffentlich. `{ profiles }` mit allen Profilen, die `isPublic: true` haben, mit allen [Feldern](npc/README.md#profile). |
| `GET /dictionary/words` | Öffentlich. `{ version, words, tags }` für die Zugsuche. |
| `POST /rooms/{roomCode}/npcs` | Spielführer fügt ein Profil hinzu: `{ "catalogId": "…", "language": "de" }`. Jedes Profil geht nur einmal pro Raum. |
| `DELETE /rooms/{roomCode}/npcs/{npcId}` | Spielführer entfernt einen NPC. |
| `GET /rooms/{roomCode}/npcs/{npcId}/hand` | Spielführer erhält die Hand des NPCs. |
| `POST /rooms/{roomCode}/npcs/{npcId}/actions` | Spielführer zieht für den NPC. Eingabe und Prüfung wie bei `/actions`. |
| `POST /rooms/{roomCode}/npcs/{npcId}/boggle-words` | Spielführer schickt die Worte des NPCs. Eingabe und Prüfung wie bei [`/boggle-words`](#boggle). |

`words` ordnet jedem Wort seine Verwendung zu, zum Beispiel
`{ "legh": "t", "maS": "nt", "wej": "n", "'ej": "" }`: `n` für Nomen, `t` für
transitive und `i` für intransitive Verben. Bei gleich geschriebenen Worten
stehen mehrere Buchstaben, bei anderen Wortarten keiner.

`tags` nennt zu jedem [Thema](npc/README.md#themen) die Worte, zum Beispiel
`{ "klcp1": ["legh"], "food": ["qagh"] }`.

`language` ist die Sprache, in der der NPC im Chat schreibt: `tlh`, `de`, `en` oder
`none`, wenn er nichts schreiben soll. Ohne Angabe gilt `en`.

Katalog und Wortliste liefern einen `ETag`, passendes `If-None-Match` ergibt
`304`. Hinzufügen und Entfernen geht nur im Warteraum oder nach Spielende. Kann
ein NPC das Spiel nicht, folgt `npc_game_unsupported`. Das Spiel lässt sich mit
NPCs im Raum wechseln. Wer das neue Spiel nicht kann, muss vor dem Start entfernt
werden.
Den Aufbau der Profile beschreibt [npc/README.md](npc/README.md).

## Raumzustand und Synchronisation

`gameStatus` wechselt von `waiting` über `active` zu `ended`. `gameKey` ist der
Spieltyp, `gameId` die einzelne Partie.

| Feld | Bedeutung |
| --- | --- |
| `version` | Steigt bei jeder Änderung des Raums. |
| `participants` | Teilnehmer mit `isLeader`, `isNpc`, `online`, `totalPoints` und `lastWordPoints` (letzter Wortzug). NPCs haben zusätzlich `npcDifficulty`, `npcCatalogId`, `npcPreferences` und `npcLanguage` und sind immer online. |
| `isPrivate` | Der Raum steht nicht in der Raumliste. |
| `departedPlayers` | Ausgeschiedene Spieler der Partie mit `id`, `displayName`, `totalPoints`, `lastWordPoints`. |
| `playerOrder` | Zugreihenfolge aller Spieler, auch wenn sie offline sind. |
| `rulesCode`, `turnTimeLimitSeconds`, `totalTimeLimitSeconds`, `scoreTargetPoints`, `roundLimit` | Wirksame Regeln der Partie. Die drei letzten sind ohne Limit `null`. |
| `nextRules` | Dieselben Felder für die nächste Partie oder `null`. Ein Spieltypwechsel verwirft sie. |
| `currentTurnParticipantId`, `turnDeadline`, `startedAt` | Aktueller Zug. Die ersten beiden sind nach Partieende `null`. |
| `boardTiles` | Belegtes Brett: `row`, `column`, `consonant`, `face`, `sequence` (Ereignisnummer), `isStarter`, `vowel`, `dieId`, `alternateConsonant`. |
| `starter` | Starterentwurf vor dem Start. |
| `remainingTiles` | Steine im Vorrat, bei Dice freie normale Würfel (vor dem Start `null`). |
| `initialHandShortage` | `{ requiredTiles, availableTiles }`, wenn der Vorrat für die Anfangshände nicht reicht, sonst `null`. Offline-Spieler zählen nicht. |
| `scrabbleRound` | Runde ab 1, nur bei Scrabble. |
| `redealSequence` | Ereignisnummer der letzten Neuverteilung. Ändert sie sich, fragt der Client die Hand neu ab. |
| `diceLeg`, `diceLegFinished`, `diceRound`, `diceTurn`, `starterDieParticipantId` | Siehe [Scrabble Dice](#scrabble-dice). |
| `boggleDice` | Siehe [Boggle](#boggle). |
| `finalStandings` | Rangliste nach Partieende mit `displayName`, `totalPoints`, `participantId`, `departed`, absteigend nach Punkten. `leftoverPoints` ist der Abzug oder Gewinn durch Reststeine und in `totalPoints` schon enthalten. |
| `history`, `comments` | Die letzten 200 Ereignisse und 100 Kommentare. `isAdmin: true` kennzeichnet Nachrichten von der Admin-Seite. |

Der virtuelle Zuschauer `system-beq` (`isSystem: true`) hat keine Sitzung und
zählt nirgends mit. Er ist Absender der Systemereignisse. Private Hände stehen
nie im Raumzustand.

Der Client fragt etwa sekündlich den Signal-Blob mit der Raumversion ab und
lädt bei einer höheren Version `/state`. Der Heartbeat läuft etwa alle fünf
Sekunden und liefert unter anderem `roomVersion`, `historySequence` und
`commentSequence`. Nach etwa 15 Sekunden ohne Kontakt gilt ein Teilnehmer als
offline.

Brett, Punkte und Zugprüfung beruhen immer auf der vollständigen Historie, auch
wenn die Anzeige nur einen Ausschnitt lädt. Der [Export](#export) enthält alles.

```text
signals/{roomCode}.json
history/{roomCode}/{gameKey}/{gameId}/{sequence}.json
comments/{roomCode}/{sequence}.json
```

Historienereignisse haben `sequence`, `type`, `gameKey`, `gameId`, `actorId`,
`createdAt` und das Objekt `data`. Die Sequenz läuft raumweit weiter.

Raum und Historie liegen in getrennten Speichern. Damit bei einem Ausfall kein Zug
verloren geht, stehen die letzten Ereignisse zusätzlich im Raum (`LastEventsJson`)
und werden zusammen mit Händen und Beutel gespeichert. Fehlen sie in der Historie,
liest der Server sie von dort. Vor dem nächsten Ereignis schreibt er sie nach. Klappt
das nicht, lehnt er es mit `version_conflict` ab und ändert nichts.

Lässt sich ein Ereignis nicht lesen, rechnet der Server nicht mit Lücken weiter,
sondern antwortet mit `503 history_unavailable`. Kommt der Fehler erst nach dem Speichern
eines Zugs, gilt der Zug trotzdem und erscheint mit dem nächsten Raumzustand.

### Reaktionen

Alle Teilnehmer dürfen reagieren, auch Zuschauer: `{ "gameId": "…", "reaction": "clap" }`.
Erlaubt sind `like`, `clap`, `laugh`, `wow`, `think`, `klingon`, `qapla` und
`batleth`. Jeder hat eine Reaktion pro Ereignis, eine neue ersetzt sie, `null` nimmt
sie zurück. Das Ereignis enthält sie in `reactions` als
`{ "<participantId>": "clap" }`. Ohne Reaktionen fehlt das Feld oder ist `null`.
Fehler: `404 event_not_found`, `409 version_conflict`.

### Export

`GET /rooms/{roomCode}/export` liefert allen Teilnehmern die laufende oder zuletzt
beendete Partie als JSON, solange der Raum besteht. Der Client speichert sie als Datei.

| Feld | Bedeutung |
| --- | --- |
| `formatVersion`, `exportedAt` | Version des Formats (`1`) und Zeitpunkt des Exports. |
| `roomName`, `gameKey`, `gameId`, `gameStatus` | Wie im Raumzustand. `roomName` ist `null`, wenn er den Raumcode enthält, also bei Räumen ohne eigenen Namen. |
| `startedAt` | Beginn der Partie. Anders als im Raumzustand verschiebt er sich nicht um die Pausen zwischen den Durchgängen. |
| `rules` | `rulesCode`, seine Einstellungen mit Namen in `options` und die wirksamen Limits. |
| `tilePoints` | Punkte je Konsonant. |
| `participants` | `id`, `displayName`, `role`, `departed`, `color`, `avatar`, `language`. Bei NPCs zusätzlich `npc` mit `catalogId`, `difficulty`, `species`, `gender`, `notes`. Bei Ausgeschiedenen `departedAt`, der Zeitpunkt ihres Austritts. Zuschauer sind dabei, weil auch sie reagieren. |
| `playerOrder` | Zugreihenfolge. |
| `events` | Alle Historienereignisse. `word`, `empty_turn` und `timeout` haben zusätzlich `hand`, die Hand vor dem Zug, und `hintUsedAt`, falls der Spieler in diesem Zug die Worthilfe benutzt hat. `reactionTimes` enthält zu jeder Reaktion in `reactions` ihren Zeitpunkt: `{ "<participantId>": "<Zeit>" }`. |
| `finalStandings` | Rangliste nach Partieende. |
| `remainingHands` | Hände am Ende der Partie, je Teilnehmerkennung. |

`hand` und `remainingHands` sind bis zum Partieende `null`, sonst sähe man die Steine
der anderen. Im Raumzustand sind `hand`, `hintUsedAt` und `reactionTimes` immer `null`.
Der Chat fehlt im Export, ebenso Raumcode, Discord, Land und Gravatar-Kennung, weil die
Datei weitergegeben werden kann.

Die Startseite spielt die Datei [wieder ab](docs/game-rules.md#partie-ansehen), der
Testserver [ebenso](docs/test-server.md#partie-wiedergeben).

### Meldungen im Chat

Zu `game_start`, `hint_used`, `leg_end` und `game_end` schreibt der Server einen Kommentar von beq.
Sein `text` ist leer, `event` enthält das Ereignis, und der Client formuliert die
Meldung in seiner Sprache. Bei anderen Kommentaren ist `event` `null`. `game_start`
und `hint_used` gibt es nur im Chat, mit `sequence: 0`.

## Partie vorbereiten und starten

Alle Aufrufe sind dem Spielführer vorbehalten. Außer `/start` und `/rematch`
gelten sie vor dem Start und nach Partieende.

| Methode und Pfad | Eingabe und Ergebnis |
| --- | --- |
| `POST /rooms/{roomCode}/game` | `{ "gameKey": "scrabble" }`, `"dice"` oder `"boggle"`. Während einer Partie `409 game_switch_unavailable`. |
| `POST /rooms/{roomCode}/rules` | `rulesCode` und die freien Werte seiner Profile, siehe unten. |
| `POST /rooms/{roomCode}/player-order` | `{ gameId, playerIds }` mit jeder aktuellen Spielerkennung genau einmal. |
| `POST /rooms/{roomCode}/starter` | Nur Scrabble: `{ "word": "…" }`, höchstens elf Lautzeichen. |
| `POST /rooms/{roomCode}/start` | Startet die Partie und schreibt die Regeln fest. |
| `POST /rooms/{roomCode}/rematch` | `{ "gameId": "<beendete Partie>" }` startet eine neue Partie, vorher `409 game_not_ended`. |

Ein Spieltypwechsel erzeugt eine neue `gameId`, setzt den Status auf `waiting`
und lädt den Standardregelcode. `/rematch` übernimmt `nextRules`, sonst die
bisherigen Regeln. In beiden Fällen beginnen Brett, Punkte, Hände, Starterwort
und sichtbare Historie leer. Nur ein Starterwort, das nach Partieende gesetzt
wurde, übernimmt `/rematch` in die neue Partie. Teilnehmer, Reihenfolge,
Sitzungen und Chat bleiben.

`/player-order` antwortet während einer Partie mit `409 player_order_locked`,
bei geänderter Besetzung mit `409 player_order_changed`. Eine veraltete
`gameId` ergibt immer `409 version_conflict`.

Freie Werte speichert der Raum neben dem Regelcode:

| Profil | Feld | Bereich | Fehlt der Wert |
| --- | --- | --- | --- |
| Zugzeit `7` | `turnTimeLimitMinutes` | 1–60 | eine Minute |
| Gesamtzeit `7` | `totalTimeLimitMinutes` | 1–1440 | `400 game_limit_required` |
| Rundenzahl `6` | `roundLimit` | 1–2147483647 | `400 game_limit_required` |
| Punkteziel `6` | `scoreTargetPoints` | 1–2147483647 | `400 score_target_required` |

## Züge

| Methode und Pfad | Eingabe und Ergebnis |
| --- | --- |
| `GET /rooms/{roomCode}/hand` | Eigene Hand `{ tiles, granted }`. Ein Stein hat `id`, `consonant`, `points`. |
| `POST /rooms/{roomCode}/actions` | Zug prüfen (`validate_turn`), beenden (`end_turn`), [Worthilfe](#worthilfe) melden (`use_hint`) oder Würfel neu werfen (`reroll_die`). |
| `POST /rooms/{roomCode}/end` | Spielführer beendet die Partie. |
| `POST /rooms/{roomCode}/next-leg` | Nur Dice und Boggle: Spielführer startet den nächsten Durchgang, vorher `409 leg_not_finished`. Ist das Limit der Durchgänge erreicht, weil jemand gegangen ist, endet die Partie. |

`/actions` braucht immer die aktuelle `gameId`. Fehlt sie oder ist sie veraltet, folgt
`409 version_conflict`. Ein Wortzug nennt jeden neu gelegten Stein einmal, mit der
`id` aus `/hand`:

```json
{
  "gameId": "<aktuelle Partie>",
  "type": "validate_turn",
  "payload": {
    "tiles": [
      { "id": "<Hand-ID für ch>", "row": 5, "column": 11, "consonant": "ch", "face": "ch" },
      { "id": "<Hand-ID für n>", "row": 5, "column": 12, "consonant": "n", "face": "a" }
    ]
  }
}
```

`validate_turn` liefert `valid`, `word`, `words`, `points`, `penalty`, `bonus`,
`hintPenalty` und `dictionaries`. Der Abzug `penalty` (Dice), der `bonus` für die
ganze Hand (Scrabble) und der Abzug `hintPenalty` für die Worthilfe sind in `points`
schon berücksichtigt.
`words` enthält je gebildetem Wort `word` und seine Steine in `tiles`.
`dictionaries` enthält je Wort `known`, `analyses`, `wikiUrlEn` und `wikiUrlDe`.
Bei erlaubten [Ableitungen](docs/word-validation.md#ableitungen) ist `known`
`false`, die Wiki-Links führen dann zum Stamm. `analyses` enthält höchstens drei
Lesarten, jede als Liste ihrer Teile. Ein Teil hat `text` und höchstens drei
`meanings` mit `partOfSpeech`, `english` und `german`. Für `qalegh`:

```json
[[
  { "text": "qa-", "meanings": [{ "partOfSpeech": "v:pref,klcp1", "english": "I-you", "german": "ich-dich" }] },
  { "text": "legh", "meanings": [{ "partOfSpeech": "v:t_c,klcp1", "english": "see", "german": "sehen" }] }
]]
```

Ein Wort aus dem Wörterbuch hat eine Lesart mit einem Teil. Ist auch keine
Ableitung bekannt, etwa bei Ausnahmen, ist `analyses` leer und die Links sind `null`.

`end_turn` prüft erneut, speichert ein `word`-Ereignis und liefert den
Raumzustand. Passen ist `end_turn` mit `{ "emptyTurn": true }` als `payload` und
speichert `empty_turn`. `word`, `empty_turn` und `timeout` enthalten die Runde in
`data.round` und bei Dice den Durchgang in `data.leg`.

Abgelaufene Zug- und Gesamtzeiten verarbeitet der Server bei `/state`,
`/heartbeat` und `/actions`. Ein Zugzeitablauf speichert `timeout` mit
`reason: "time_expired"`, `skippedParticipantId` und `skippedDisplayName`. Ist
der Spieler am Zug offline, wird er dabei ebenso übersprungen, mit
`reason: "player_offline"`. Das zählt nicht als Passen. Jeder Aufruf mit gültigem
Token gilt als Lebenszeichen.

### Worthilfe

Der Browser sucht die Worte selbst und prüft sie mit `validate_turn`. Mit
`"hint": true` im `payload` rechnet der Server dabei so, als wäre die Hilfe schon
verwendet. Bevor der Client die Worte zeigt, meldet er sie mit `use_hint` und leerem
`payload`. Die Antwort ist der Raumzustand. Ab dann gilt der Abzug aus dem
[Regelcode](docs/rule-code-format.md#worthilfe) für diesen Zug. beq meldet
`hint_used` mit `player` und `halfPoints` in `data`. Ein zweiter Aufruf im selben Zug
ändert nichts. Verbieten die Regeln die Hilfe, kommt `409 hint_not_allowed`.

### Folgeereignisse

Folgen Neuverteilung, Ende des Durchgangs oder Spielende auf einen Zug, steigt die
Raumversion nur einmal. `redeal` hat `reason: "all_passed"`. `leg_end` nennt bei
Dice `leg`, `round` und in `reason`, warum der Durchgang endete (`round_played`,
`dice_exhausted` oder `all_passed`). `leg_start` folgt auf `/next-leg`, leert das
Brett und nennt `leg`, `round` und den Namen des Startspielers in `starter`.
`game_end` enthält die
Rangliste in `data.standings` und einen dieser Gründe:

| `reason` | Auslöser |
| --- | --- |
| `score_target_reached` | Punkteziel erreicht, Vorrang vor leerer Hand und Rundenlimit |
| `hand_emptied` | Hand nach einem Wortzug leer, Vorrang vor dem Rundenlimit |
| `round_limit_reached` | Rundenlimit erreicht, Vorrang vor einer Neuverteilung |
| `all_passed` | Nur Scrabble: Alle haben gepasst und die [Regel für die Passrunde](docs/rule-code-format.md#passrunde) beendet die Partie |
| `leg_limit_reached` | Dice: Jeder Spieler hat so oft begonnen wie eingestellt. Boggle: Alle Durchgänge sind gespielt |
| `total_time_expired` | Gesamtzeit abgelaufen |
| `manual` | Vom Spielführer beendet |
| `no_players` | Kein menschlicher Spieler mehr im Raum |

### Scrabble Dice

Standardregelcode ist `EAAA-CAAK-QAHk`. `/starter` antwortet mit
`409 game_not_ready`, `/start` bei mehr als sechs Online-Spielern mit
`409 dice_too_many_players`. Das Raster belegt die Reihen 0–6 und die Spalten
1–13. Je nach Regeln lehnt `/actions` einen Zug mit `400 two_dice_required`,
`400 all_dice_required` oder `400 vowel_enclosed` ab. Punkteziel und Gesamtzeit
beenden die Partie erst nach dem laufenden Durchgang. `roundLimit` zählt hier, wie oft jeder Spieler beginnt.

- **Hand:** Würfel haben zusätzlich `dieId` und `vowel`. Beim Trefoil und beim
  Starterwürfel `00` ist `vowel` `null`. Der Starterwürfel hat seinen zweiten
  Konsonanten in `alternateConsonant`. `face` muss zur ausgeteilten Seite passen.
- **`diceTurn`:** Der Client schickt den Wert aus dem Raumzustand bei `/actions`
  mit. Fehlt er oder ist er veraltet, folgt `409 version_conflict`. Er steigt
  mit jedem Zugwechsel, am Ende eines Durchgangs und beim Partieende.
- **`diceLeg`, `diceRound`:** Durchgang der Partie und Runde im Durchgang, beide ab
  1. Ändert sich einer der Werte, fragt der Client die Hand neu ab.
- **`diceLegFinished`:** `true` zwischen zwei Durchgängen. Dann ist niemand am Zug,
  das Brett bleibt stehen und `/actions` antwortet mit `409 leg_finished`. Die
  Gesamtzeit steht seit dem letzten `leg_end` still. Endet die Pause, rückt
  `startedAt` um ihre Dauer nach hinten.
- **`reroll_die`:** `payload: { "id": "<Hand-ID>" }` wirft einen eigenen
  Trefoil-Würfel neu und liefert die Hand. Die `dieId` bleibt, die Hand-ID ist
  neu. Für andere Würfel folgt `400 die_cannot_reroll`.
- **`starterDieParticipantId`:** Empfänger des Starterwürfels, sonst `null`. Er
  wechselt, solange im Durchgang noch kein Wort liegt. Dann fragt der Client die Hand
  neu ab.

### Boggle

Standardregelcode ist `EAAA-AQAA-YCLk`. Niemand ist am Zug, `currentTurnParticipantId` ist
immer `null` und `/actions` antwortet mit `400 invalid_request`. `diceLeg` und
`diceLegFinished` gelten wie bei Dice, `turnDeadline` ist das Ende des Durchgangs und
`roundLimit` die Zahl der Durchgänge.

| Methode und Pfad | Eingabe und Ergebnis |
| --- | --- |
| `GET /rooms/{roomCode}/boggle-words` | Eigene Worte des Durchgangs: `{ gameId, leg, words }` |
| `POST /rooms/{roomCode}/boggle-words` | Dieselben Felder ersetzen die ganze Liste. Die Antwort ist die gespeicherte Liste. |
| `POST /rooms/{roomCode}/boggle-end` | `{ gameId, leg, wantsEnd }`: Der Spieler will den Durchgang vorzeitig beenden, mit `wantsEnd: false` nicht mehr. Ergebnis ist der Raumzustand. |
| `GET /dictionary/meanings?words=SoS,qoq` | Öffentlich. Je Wort derselbe Eintrag wie in `dictionaries` bei `validate_turn`, höchstens 50 Worte. |

- **`boggleDice`:** die neun Würfel, zeilenweise von links oben. Felder wie bei der Hand
  in Dice, vor dem Start `null`.
- **Annahme:** Der Server prüft nur, ob ein Wort mit den Würfeln und Regeln geht, sonst
  folgt `400 word_not_on_dice`. Ob es das Wort gibt, verrät er erst mit der Auswertung.
  Weitere Fehler: `400 too_many_words` bei mehr als 300, `403 forbidden` für Zuschauer,
  `409 version_conflict` bei veralteter `gameId` oder `leg`.
- **Zeit:** Listen nimmt er bis zwei Sekunden nach `turnDeadline` an, danach folgt
  `409 leg_finished`. Drei Sekunden nach `turnDeadline` wertet er aus.
- **`boggleEndIds`:** Kennungen der Spieler, die beenden wollen, sonst `null`, wenn kein
  Durchgang läuft. Wollen es alle Spieler, die online sind, rückt `turnDeadline` auf zwei
  Sekunden nach jetzt vor. NPCs zählen dabei nicht mit. Danach läuft alles wie beim Ende
  der Zeit, und `/boggle-end` antwortet mit `409 leg_finished`.
- **`boggleWordCounts`:** Nur Zuschauer bekommen es, in der Antwort von `/heartbeat` und
  solange der Durchgang läuft: `{ "<participantId>": 12 }`, die Zahl der ungeprüften Worte
  je Spieler. Sonst ist es `null`. Eine neue Raumversion gibt es für einzelne Worte nicht.
- **`leg_result`:** die Auswertung, direkt vor `leg_end` (`reason: "time_expired"` oder `"all_agreed"`) oder
  `game_end`. Bei `no_players` entfällt sie.

| Feld in `leg_result` | Bedeutung |
| --- | --- |
| `leg`, `dice` | Durchgang und seine Würfel |
| `scores` | Je Spieler `participantId`, `displayName`, `points` und `words`, die Zahl der gültigen Worte |
| `words` | Je Wort `word`, `points`, `valid` und in `players` die Positionen der Finder in `scores` |
| `missed` | Höchstens 10 nicht gefundene Worte mit `word` und `points`, die besten zuerst |
| `possible` | Zahl der möglichen Worte aus dem Wörterbuch |

## Verwaltung

Einrichtung und Bedienung beschreibt [docs/admin.md](docs/admin.md). Die Pfade
beginnen mit `manage`, weil Azure Functions `admin` selbst verwendet.

| Methode und Pfad | Eingabe und Ergebnis |
| --- | --- |
| `GET /manage`, `GET /manage/assets/{name}` | Admin-Seite mit Script und Stylesheet, öffentlich |
| `GET /manage/login` | Weiterleitung zu GitHub |
| `GET /manage/callback` | Rücksprung von GitHub, setzt das Cookie der Sitzung. Fehler stehen als `?error=…` in der Adresse der Admin-Seite. |
| `POST /manage/logout` | Löscht das Cookie. |
| `GET /manage/overview` | `{ me, mainAdminId, rooms, admins, avatars, motifs, inactiveRoomMinutes }` |
| `POST /manage/rooms/{roomCode}/message` | `{ "text": "…" }`, höchstens 500 Zeichen, schreibt in den Chat des Raums. Antwort: `{ "ok": true }`. |
| `POST /manage/rooms/{roomCode}/visibility` | `{ "isPrivate": true }` macht einen Raum privat, `false` öffentlich. |
| `POST /manage/rooms/{roomCode}/spectators` | `{ "maxSpectators": 50 }` setzt die Höchstzahl der Zuschauer eines Raums, 0 bis 100, sonst `400 spectator_limit_invalid`. |
| `POST /manage/rooms/{roomCode}/close` | Schließt einen Raum. |
| `POST /manage/admins` | `{ "login": "<GitHub-Name>" }` trägt einen Administrator ein. |
| `DELETE /manage/admins/{id}` | Entfernt einen Administrator. Beim Hauptadministrator folgt `409 main_admin_fixed`. |
| `POST /manage/avatars` | `{ name, language, image }` legt einen Managed Avatar an. |
| `POST /manage/avatars/{id}` | Dieselben Felder ändern ihn. Ohne `image` bleibt das Bild. |
| `POST /manage/avatars/{id}/link` | Erstellt einen neuen Link, der alte gilt nicht mehr. |
| `POST /manage/avatars/{id}/status` | `{ "disabled": true }` sperrt, `false` gibt frei. |
| `DELETE /manage/avatars/{id}` | Löscht den Avatar samt Bildern. |
| `POST /manage/motifs` | `{ nameDe, nameEn, tinted, image }` legt ein Motiv an. |
| `POST /manage/motifs/{id}/status` | `{ "hidden": true }` blendet es aus, `false` wieder ein. |

Alle ab `overview` brauchen das Cookie, sonst folgt `401 admin_login_required`. Bis auf
`message` antworten sie mit der Übersicht. `image` ist ein PNG in Base64, höchstens
300 KB und 256 × 256 Pixel, sonst folgt `400 image_invalid`. Nur nach dem Anlegen eines
Avatars und nach `/link` enthält die Übersicht `newClaim` mit `id`, `link` und
`complete`. Ohne `GAME_URL` ist `complete` `false`, dem Link fehlt dann die Adresse.
Die Fehlertexte stehen in [admin.js](api/admin/admin.js).

## Fehler

Fehlerantworten haben die Form `{ "error": "<code>" }`. Alle Texte dazu stehen
in [error-texts.js](frontend/js/error-texts.js). Einige Codes brauchen eine
Erklärung:

- `429 too_many_requests`: mehr als 100 Anfragen in 10 Sekunden von derselben
  Internetadresse. Das gilt für alle Endpunkte. Jede Instanz der API zählt für
  sich und nur im Arbeitsspeicher. Bei IPv6 zählt das /64-Netz.
- `413 request_too_large`: Der Inhalt der Anfrage ist größer als 4 KB, bei den Bildern
  der Admin-Seite (`/manage/avatars…`, `/manage/motifs…`) größer als 450 KB. Die längsten
  Inhalte des Spiels haben etwa 1,5 KB, nur eine sehr lange Wortliste bei Boggle hat mehr.
- `400 invalid_request`: Der Inhalt passt nicht. Das gilt für alles, was kürzer als
  12 Byte oder kein JSON-Objekt ist, ganz ohne Inhalt ist eine Anfrage aber erlaubt, wo
  der Endpunkt keinen braucht. Kein Text darf länger als 500 Zeichen sein oder
  Steuerzeichen, ungültiges Unicode oder Zeichen zum Umkehren der Schreibrichtung
  enthalten. Ausgenommen ist nur `image` bei den Bildern der Admin-Seite. Im Profil
  muss `color` die Form `#rrggbb` haben und `country` aus zwei Buchstaben bestehen,
  beides darf fehlen. Gespeichert werden nur geprüfte Werte. Unbekannte Felder,
  `discord` und Avatar-Felder, die nicht zum Typ gehören, fallen ohne Fehler weg.
- `400 html_not_allowed`: In einem Text folgt auf `<` direkt ein Buchstabe, `/`, `!`
  oder `?`. Texte wie `<3` oder `5 < 7` sind erlaubt.
- `429 too_many_comments`, `429 too_many_reactions`: mehr als 5 Chatnachrichten in
  10 Sekunden oder mehr als 10 Reaktionen in 5 Sekunden von derselben Person im Raum.
  Beide werden getrennt gezählt und zählen zusätzlich zu den 100 Anfragen. Meldungen
  von beq, NPCs und der Admin-Seite sind nicht begrenzt.
- `429 too_many_new_rooms`: Von derselben Internetadresse sind in 10 Minuten schon 5 Räume
  erstellt worden. Fehlversuche zählen nicht. Die Adresse steht nur im Arbeitsspeicher.
- `409 room_limit_reached`: Beim Erstellen sind schon 50 Räume offen. Verlassene
  Räume zählen nicht und werden dabei aufgelöst.
- `409 spectator_slots_full`: Beim Beitritt sind schon alle Zuschauerplätze belegt,
  normalerweise 20. Das trifft auch, wer in eine laufende Partie kommt. Wer eine Minute
  offline war, verliert seinen Platz, sobald ihn jemand anderer braucht. Der Wechsel vom
  Spieler zum Zuschauer geht immer.
- `unknown_word`: gültige Silben, aber weder bekanntes Wort noch erlaubte
  Ableitung.
- `invalid_w_coda`: Nur ein `w` oder `w'` nach `o` oder `u` am Silbenende macht
  das Wort ungültig.
- `dictionary_unavailable`: Der Server kann die Wortdatenbank nicht lesen.

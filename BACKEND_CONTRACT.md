# Backend-Vertrag

## Raum- und Spielstatus

Während der unveröffentlichten Testphase besteht keine Abwärtskompatibilitätsgarantie für REST-Payloads, Regelcodes oder gespeicherte Spielzustände. Änderungen dürfen den aktuellen Vertrag direkt ersetzen. Vor einer Veröffentlichung wird diese Entscheidung neu bewertet.

Raumlebenszyklus und Spielstatus werden getrennt geführt.

```text
RoomLifecycle: open | closing | expired | deleted
GameStatus:    waiting | active | ended
```

Ein Raum kann nach dem Ende eines Spiels für ein neues Spiel weiterverwendet werden.

Der Raum verweist auf die aktuelle Spielinstanz:

```json
{
  "roomCode": "8VY48W",
  "currentGameId": "game-02",
  "currentGameKey": "dice",
  "gameStatus": "active"
}
```

Ein neues Spiel ist erst nach dem Ende des vorherigen Spiels möglich. Jede Spielinstanz erhält eine eigene `gameId` und eine eigene Historie.

Räume haben einen frei wählbaren, serverweit eindeutigen `roomName`. Wird kein Name angegeben, erzeugt der Server einen Namen aus dem Raumcode. Der technische sechsstellige `roomCode` bleibt davon getrennt. Standardmäßig sind sechs aktive Spielerplätze vorgesehen; Zuschauer zählen nicht zu diesem Limit.

Das Zugzeitlimit wird ausschließlich über die Regeleinstellungen des Spielführers
gesetzt. `turnTimeLimitMinutes` wird beim Regelupdate zwischen `0` und `60`
übergeben; `0` bedeutet kein Zugzeitlimit. Das Limit wird als
`turnTimeLimitSeconds` im Raumzustand geführt und nach dem Rundenstart mit einer
`turnDeadline` für den aktuellen Zug versehen. Die serverseitige Deadline ist
verbindlich; der Client zeigt sie nur als Countdown an. Bei Ablauf wechselt der
Server automatisch zum nächsten Spieler.

Beim Erstellen kann optional ein kompakter `rulesCode` mitgegeben werden. Er ist
fünf Zeichen lang, URL-sicher und wird im Raumstatus als `rulesCode` zurückgegeben.
Der Standardcode ist `0ACAE`. Das erste Zeichen ist die Spielkennung als
Hex-Ziffer; `F` ist für ein späteres erweitertes Format reserviert. Die vier
restlichen Zeichen enthalten Schema-Version, Regelbits und Prüfsumme. Ungültige
Codes werden mit `invalid_rules_code` abgelehnt. Das Regelpayload umfasst 18
Bits; bei höchstens fünf verbleibenden freien Regelbits muss eine Erweiterung
des Formats frühzeitig geprüft werden, bevor weitere Optionen codiert werden.
Aktuell ist ausschließlich die Spielkennung `0` für Scrabble implementiert und
wählbar. Weitere Spielkennungen werden erst freigeschaltet, wenn ihr
Spielfeld, ihre Steine und ihre Zuglogik vollständig vorhanden sind.
Die allgemeine Handgröße verwendet vier Bits als Zähler für zusätzliche Steine:
`0` überlässt die Handgröße dem jeweiligen Spiel, `1` bedeutet insgesamt `2`
Steine und `15` insgesamt `16` Steine. Eine Ein-Stein-Hand kann daher nicht
codiert werden.
Das nächste Regelbit ist `allowMultipleWords`: `0` erlaubt höchstens ein vom
Spieler angelegtes Wort pro Zug, `1` erlaubt beliebig viele. Querwörter sind
global nicht erlaubt und werden nicht als Regelcode-Option angeboten.
Die folgenden drei Regelbits bilden `wordValidationScope` als Enum mit sechs
gültigen Werten: `0` neue eigene Steine, `1` neue eigene plus Starterstein,
`2` neue eigene plus Starterstein und fremde Steine, `3` alle eigenen Steine,
`4` alle eigenen plus Starterstein und `5` alle eigenen plus Starterstein und
fremde Steine. Die Werte `6` und `7` bleiben reserviert. Bit 8 codiert
`forbidDiagonalContacts`. Bei `0` sind diagonale Berührungen erlaubt. Bei `1`
darf ein neu gelegter Stein keine neue diagonale Buchstabenfolge mit bereits
liegenden Steinen erzeugen; das ist die erschwerte Variante. Die diagonale
Folge bleibt trotzdem kein zu prüfendes Wort. Bit 9 codiert `refillHand`: Bei
`0` erhält jeder Spieler nur die anfängliche Hand; bei `1` wird die Hand nach
jedem gültig beendeten Zug aus dem gemeinsamen Steinpool bis zur Handgröße
aufgefüllt, solange der Pool noch Steine enthält.

Bit 10 markiert ein aktives Zugzeitlimit. Die konkrete Dauer wird nicht im
Regelcode codiert, sondern separat als `turnTimeLimitMinutes` gesetzt. Wenn ein
Regelcode mit aktivem Bit 10 ohne Dauer übernommen wird, gilt zunächst ein
Standardwert von einer Minute; der Spielführer kann ihn vor dem Rundenstart
ändern.

Vorläufige Regelnotiz, kommt später: Bits 11–13 sollen den Brett-/Punkte-
Multiplikatorsatz auswählen. `0` bedeutet keine Spezialbereiche, `1`–`5`
stehen für vordefinierte Bereichssätze, `6` für vom Spielführer definierte
Bereiche und Nutzungsart, `7` bleibt reserviert. Die Nutzungsart wird bei den
vordefinierten Sätzen Bestandteil des jeweiligen Satzes und erhält kein
separates Bit.

Beim Erstellen eines Raums wird der Ersteller immer als Spieler und Anführer angelegt. Zuschauer können nur einem bestehenden Raum über Raumname oder Raumcode beitreten. Der Raumzustand markiert den aktuellen Anführer über `ParticipantDto.isLeader`. Der Anführer muss immer die Rolle `player` haben.

Vor Spielbeginn kann ausschließlich der Spielführer den Regelcode ändern:

```text
POST /rooms/{roomCode}/rules
```

```json
{ "rulesCode": "0ACAE" }
```

Der Server prüft den vollständigen Regelcode und gibt den aktualisierten
Raumstatus zurück. Nach dem Rundenstart wird die Änderung mit
`round_already_started` abgelehnt.

Die Anführerrolle kann ausschließlich vom aktuellen Anführer an einen anderen Spieler übertragen werden:

```text
POST /rooms/{roomCode}/leader
```

```json
{
  "participantId": "participant-id"
}
```

Verlässt der Anführer den Raum, wird der älteste aktive Spieler automatisch Anführer. Gibt es keinen weiteren Spieler, bleibt der Raum vorübergehend ohne Anführer.

Die LandingPage kann bis zu zehn offene Räume über einen öffentlichen Endpunkt laden:

```text
GET /rooms
GET /rooms?name=<roomName>
```

Die Antwort enthält nur Raumname, Raumcode, Spieler-/Zuschauerzahlen, Spielerlimit und Status. Räume ohne aktuell aktive Teilnehmer werden nicht gelistet.

Die Namenssuche liefert passende aktive Räume und wird beim gemeinsamen Einstieg verwendet. Aktive Teilnehmernamen sind serverweit eindeutig, unabhängig von Raum und Rolle. Aktive Raumnamen sind ebenfalls serverweit eindeutig; Räume ohne aktuell aktive Teilnehmer blockieren den Namen nicht und werden nicht gelistet.

Spielernamen sind auf 30 Zeichen begrenzt. Die Teilnehmerdarstellung verwendet feste Spalten; längere bestehende Namen werden im Client gekürzt dargestellt.

Zusätzliche gesperrte Namen liegen in der privaten Tabelle `BlockedNames`. Namen aus `ManagedProfiles` sind standardmäßig reserviert; ein gültiger Managed-Claim darf den eigenen reservierten Namen verwenden.

## Session und Heartbeat

Beim Beitritt stellt die API eine `participantId` und ein zufälliges `sessionToken` aus. Das Backend speichert nur den Token-Hash. Das Token wird nur im laufenden Frontend-Prozess gehalten und nicht dauerhaft in `localStorage` gespeichert. Es wird mit dem `Authorization`-Header übertragen:

```http
Authorization: Bearer <sessionToken>
```

Der Client sendet ungefähr alle fünf Sekunden einen Heartbeat. Nach etwa 15 Sekunden ohne erfolgreichen Heartbeat gilt ein Teilnehmer als offline. Ein Heartbeat prüft auch, ob der Raum noch verfügbar ist.

```text
POST /rooms/{roomCode}/heartbeat
```

Beispielanforderung:

```json
{
  "roomVersion": 42,
  "historySequence": 18,
  "commentSequence": 7,
  "clientVersion": "frontend-..."
}
```

Die Antwort enthält mindestens die aktuelle Raumversion und die Backend-Version.

Wenn ein Zugzeitlimit aktiv ist, kann der Heartbeat außerdem eine abgelaufene
Deadline verarbeiten und dadurch die `roomVersion` erhöhen.

## Raum-Chat

Teilnehmer dürfen authentifiziert kurze Nachrichten in den Raum senden:

```text
POST /rooms/{roomCode}/comments
Authorization: Bearer <sessionToken>
```

```json
{ "text": "Qapla'!" }
```

Nachrichten sind auf 500 Zeichen begrenzt. Die API übernimmt Anzeigename und optionale Kommentarfarbe aus dem Profil und liefert eine sequenzierte `CommentDto` zurück. Die aktuellen maximal 100 Kommentare sind Bestandteil des Raumzustands unter `comments`. Eine neue Nachricht erhöht die `roomVersion` und löst die normale Raum-Synchronisation aus.

## Spiel-Historie

Historienereignisse werden unabhängig vom Chat unter `history/{roomCode}/{gameKey}/{gameId}/{sequence}.json` abgelegt. Das allgemeine Format enthält `sequence`, Spieltyp, Spielinstanz, optionalen Akteur und ein spielabhängiges `data`-Objekt. Wenn ein Spiel Zug- oder Rundennummern führt, liegen diese als `data.move` beziehungsweise `data.round` vor. Der Raumzustand enthält die letzten 200 Ereignisse unter `history`; `historySequence` wird zusätzlich im Heartbeat geführt. Bis zur Anbindung der eigentlichen Spiele wird der bestehende Würfelzug vorübergehend als Ereignistyp `roll` mit `data.move` und `data.value` aufgezeichnet. Läuft ein Scrabble-Zug ab, wird ein Ereignis vom Typ `timeout` mit `data.reason = "time_expired"` und der übersprungenen `data.skippedParticipantId` angelegt.

## Versionen

```text
roomVersion       alle sichtbaren Raumänderungen
historySequence   Spielzüge der aktuellen Spielinstanz
commentSequence   Kommentare
```

Der Signal-Blob enthält nur die `roomVersion` und wird direkt vom Client abgefragt. Bei einer höheren Version lädt der Client den verbindlichen Zustand oder fehlende Daten nach.

## Allgemeiner Spielvertrag

### Scrabble-Rundenstart und private Hand

Der aktuelle Spielführer darf eine Scrabble-Runde genau einmal starten:

```text
POST /rooms/{roomCode}/start
```

Beim Start verteilt der Server jedem Spieler sieben zufällige Mitlaut-Steine.
Die Hand wird ausschließlich über den authentifizierten privaten Endpunkt des
jeweiligen Spielers ausgeliefert:

```text
GET /rooms/{roomCode}/hand
```

Beispielantwort:

```json
{
  "tiles": [
    { "id": "...", "consonant": "H", "points": 1 }
  ],
  "granted": true
}
```

Die Hand ist kein Bestandteil des öffentlichen Raumstatus. Nach erfolgreicher
Vergabe ist der Rundenstart nicht erneut möglich.

Der Spielführer kann vor dem Start einer Scrabble-Runde optional einen
Starterstein setzen oder ändern:

```text
POST /rooms/{roomCode}/starter
```

```json
{ "word": "..." }
```

Das Wort muss dem vorläufigen klingonischen Silbenmuster entsprechen und in die
mittlere Spalte passen. Mit dem Rundenstart wird der aktuelle Entwurf als
Historientyp `starter` mit null Punkten gespeichert. Danach ist er unveränderlich.
Der nächste Spieler muss an diesen Steinen anlegen; spätere Züge dürfen an jedem
bereits liegenden Wort anschließen.

Der öffentliche Raumstatus enthält während einer aktiven Runde
`currentTurnParticipantId`. Nur dieser Spieler darf `end_turn` über den
allgemeinen Aktionsendpunkt senden. Nach einem gültigen Zug wird der Wert auf
den nächsten Spieler gesetzt; ein Zug außerhalb der Reihenfolge antwortet mit
`not_your_turn`.

Spielaktionen werden allgemein übertragen:

```text
POST /rooms/{roomCode}/actions
```

```json
{
  "gameId": "game-02",
  "type": "roll",
  "payload": {},
  "expectedVersion": 42,
  "requestId": "..."
}
```

Das jeweilige Spiel definiert Validierung, Berechtigungen, Zustandsänderung, Historienereignis und Gewinnbedingung. Der Raumdienst übernimmt Sessionprüfung, Versionierung, Speicherung und Signalaktualisierung.

Für Scrabble wird `end_turn` mit `payload.words`, `payload.points` und einem
gemeinsamen `payload.tiles`-Array übertragen. Jeder Eintrag in `words` enthält
ein `word` und die zugehörigen `tiles`. `validate_turn` verwendet
dasselbe Payload und führt die Prüfungen ohne Historien- oder Zugänderung durch.
Bei Erfolg antwortet die API mit `valid`, den Wörtern, den berechneten Punkten
und den Wörterbuchprüfungen.

Das Wort wird vor dem Speichern gegen die
vorläufigen klingonischen Silbenmuster geprüft; bei einem ungültigen Muster
antwortet die API mit `invalid_word_form`. Die Punkte umfassen aktuell die
gebildete Kombination einschließlich verbundener bereits liegender Steine.

## Blob-Pfade

```text
signals/{roomCode}
history/{roomCode}/{gameKey}/{gameId}/{sequence}.json
comments/{roomCode}/{sequence}.json
```

Ein History-Eintrag besitzt einen kleinen allgemeinen JSON-Umschlag. Spielabhängige Daten liegen in `d`:

```json
{
  "v": 1,
  "t": "roll",
  "a": "Kahless",
  "d": {
    "n": 5
  }
}
```

Die Kurzfelder werden auf dem Wire verwendet, die interne Implementierung darf verständliche Namen verwenden. `tlh` ist ein gültiger Sprachcode.

Bei `word`- und `starter`-Ereignissen kann `data.dictionary` die Wörterbuchprüfung enthalten: `known` ist ein boolescher Treffer auf `entry_name`; `english`, `german`, `wikiUrlEn` und `wikiUrlDe` sind nullable. Ein fehlender Wörterbuchtreffer blockiert normale längere Wortformen nicht, da Präfixe und Suffixe gültige Wortformen erzeugen können. Zweistellige Wörter werden dagegen nur bei einem Wörterbuchtreffer akzeptiert.

Der Signal-Blob wird erst nach dem erfolgreichen Schreiben eines neuen Historienereignisses aktualisiert.

## Sprachneutrale Fehler

API-Fehler enthalten Codes, aber keine anzuzeigenden Texte:

```json
{
  "error": "room_expired"
}
```

Vorgesehene Codes:

```text
invalid_request
invalid_session
forbidden
room_not_found
version_conflict
room_expired
round_already_started
not_your_turn
name_taken
room_name_taken
spectator_requires_existing_room
leader_must_be_player
payload_too_large
invalid_word_form
word_must_connect
rate_limited
```

Das Frontend übersetzt die Codes abhängig von der gewählten Sprache.

## Synchronisation der Historie

Ein normaler Spielzug liefert nur das neu entstandene Ereignis zurück. Der Client hängt es lokal an seine Historie an. Verlorene oder mehrere fehlende Ereignisse werden beim Heartbeat gesammelt oder direkt aus den History-Blobs nachgeladen.

Der Client ist nur Cache. Die serverseitige Historie bleibt verbindlich.

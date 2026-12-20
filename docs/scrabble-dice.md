# Scrabble Dice

## Aktueller Stand

Scrabble Dice ist als eigener Spieltyp auswählbar. Das Regelpanel zeigt
den Dice-Standardcode `AAAAAAAFc` mit der Spielkennung `1`. Das Spielfeld
enthält eine lokale Vorschau für die Bedienung. Würfeln, Zugablauf und
Wertung sind in Vorbereitung.

### Bedienung der Vorschau

Spieler erhalten zwei Beispielwürfel auf ihrer Ablage. Der erste Spieler
nach Beitrittsreihenfolge erhält zusätzlich den Starterwürfel `00`, in der
Vorschau mit `ch`. Verlässt er den Warteraum, erhält der nächste Spieler in
Beitrittsreihenfolge den Starterwürfel. Zuschauer sehen das leere
Vorschaufeld. Das Raster umfasst 13 Spalten und sieben Reihen und
passt sich in voller Breite an die Ansicht an. Jede zweite Raute ist
leicht dunkler eingefärbt. Die Töne basieren auf dem Scrabble-Brett.
Benachbarte Rauten berühren
sich an ihren Spitzen. Ein Würfel lässt sich ziehen oder anklicken und auf
ein freies Feld setzen. Das gilt auch für das Umsetzen auf dem Brett und
das Zurücklegen auf einen freien Ablageplatz.

Mit **Würfel drehen** tauscht ein ausgewählter normaler Würfel seine beiden
Buchstaben. Das Mausrad über einem normalen Würfel oder die Taste `R` bei
ausgewähltem oder fokussiertem Würfel drehen ihn ebenfalls. Oben steht
der gewählte Buchstabe. Beim Starterwürfel steht der Konsonant oben.
Jeder Spieler sieht die eigenen Platzierungen im aktuellen Browser. Ein
Neuladen oder Spieltypwechsel setzt die Vorschau zurück.

## Regeln für Scrabble Dice

Scrabble Dice wurde als Kneipenspiel mit größeren und deutlich weniger
Würfeln als beim normalen Scrabble entwickelt. Zum Satz gehören zwölf
normale Würfel und ein Starterwürfel. Standardmäßig erhält jeder Spieler
zwei Würfel.

### Seiten der normalen Würfel

Jede der sechs Seiten trägt einen Konsonanten. Auf fünf Seiten steht
zusätzlich je einer der fünf Vokale `a`, `e`, `I`, `o` und `u`.
Der Spieler entscheidet, ob er auf der gewürfelten Seite den Konsonanten
oder den Vokal verwendet.

Auf der sechsten Seite steht neben dem Konsonanten ein Trefoil. Zeigt der
Würfel diese Seite, kann der Spieler den Konsonanten verwenden oder diesen
Würfel erneut werfen.

Jeder Würfel hat eine eindeutige interne Nummer. Die Nummer dient der
Zuordnung der Seitenbelegung im Würfelsatz.

| Würfel | Seite 1 · `a` | Seite 2 · `e` | Seite 3 · `I` | Seite 4 · `o` | Seite 5 · `u` | Seite 6 · Trefoil |
| --- | --- | --- | --- | --- | --- | --- |
| `12` | `r` | `n` | `y` | `m` | `b` | `S` |
| `11` | `ng` | `H` | `v` | `gh` | `ch` | `j` |
| `10` | `w` | `q` | `t` | `p` | `r` | `'` |
| `09` | `Q` | `gh` | `'` | `S` | `tlh` | `m` |
| `08` | `y` | `q` | `b` | `j` | `r` | `'` |
| `07` | `ng` | `n` | `ch` | `gh` | `l` | `S` |
| `06` | `v` | `H` | `t` | `p` | `tlh` | `m` |
| `05` | `tlh` | `'` | `Q` | `j` | `y` | `n` |
| `04` | `ch` | `t` | `H` | `q` | `l` | `gh` |
| `03` | `D` | `v` | `q` | `H` | `l` | `w` |
| `02` | `ng` | `m` | `p` | `D` | `b` | `S` |
| `01` | `w` | `p` | `j` | `D` | `n` | `Q` |

Jede Seite trägt den Konsonanten aus ihrer Tabellenzelle und den Vokal
oder das Trefoil aus dem Spaltenkopf. Die Zuordnung gilt für alle zwölf
normalen Würfel.

### Starterwürfel

Wer beginnt, erhält den Starterwürfel `00` zusätzlich zu den normalen
Würfeln. Damit stehen bei der Standardverteilung drei Würfel zur Verfügung,
weil ein klingonisches Wort üblicherweise drei Lautzeichen braucht.
Der Starterwürfel trägt ausschließlich Konsonanten.

`ch`, `r`, `y`, `ng`, `m`, `b`, `v`, `tlh`, `n`, `Q`, `S`

### Ausrichtung und Darstellung

Die Würfel werden auf der Spielfläche um 45 Grad gedreht dargestellt.
In der Draufsicht bilden sie Rauten. Der Buchstabe an der oberen Spitze
gilt für das Wort. Benachbarte Würfel werden Spitze an Spitze gelegt.

Das Bild der ungedruckten Würfel dient als Referenz für die Anordnung
der Zeichen. Die digitale Darstellung kann eine eigene Farbgebung
verwenden. Der Konsonantenwert kann als Punktzahl angezeigt werden.
Die drei Punktbereiche der Druckvorlage geben dafür keine Form vor.

### Runden und Wertung

Sobald alle Spieler ihren Zug gemacht haben, beginnt eine neue Runde.
Üblicherweise endet die Partie beim Erreichen eines Punkteziels. Die
Spieler können auch ohne festes Punkteziel spielen und selbst entscheiden,
wann sie aufhören.

Die Buchstaben haben dieselben Punktwerte wie beim
[normalen Scrabble](scrabble-rules.md#wortbildung-und-wertung). Vokale
bringen null Punkte. Konsonanten bringen je nach Buchstabe ein bis drei
Punkte.

## Spieltyp im Raum wechseln

1. Als Spielführer **Regeln anzeigen** öffnen und unter **Spieltyp**
   Scrabble Dice oder Scrabble auswählen. Die Auswahl ist vor dem Start
   und nach Partieende möglich. Die anderen Teilnehmer sehen den aktuellen
   Spieltyp im Regelpanel.
2. Der Raum erhält eine neue Partiekennung und lädt den
   Standardregelcode der gewählten Variante. Beim Wechsel zurück zu
   Scrabble gilt wieder `AAAAAEAAQ`.
3. Spielfläche, Starterwort, Vorrat, Hände, Punktestände, Zugzeit und die
   sichtbare Partiehistorie beginnen leer. Teilnehmende, Rollen, Raumcode,
   Sitzungen und Chat bleiben erhalten. Frühere Partieereignisse bleiben
   gespeichert.

Ein neuer Raum kann über das Feld **Regelcode** auch direkt mit
`AAAAAAAFc` als Scrabble-Dice-Raum erstellt werden.

## Partie starten und Regeln festschreiben

Der Spielführer prüft das Regelset im Regelpanel und wählt unter
**Spielführung → Partie starten**. Damit wird die Partie aktiv und ihr
Regelcode festgeschrieben. Derzeit ist der Dice-Standardcode das verfügbare
Regelset. Der Server legt den ersten Zug und den Starterwürfel beim Start
anhand der Beitrittsreihenfolge fest. Die Vorschau zeigt an, wer am Zug ist.

Während der Partie bleibt der Spieltyp gesperrt. Der Spielführer kann
die Partie beenden und anschließend den Spieltyp wechseln. Die Würfel
bleiben in dieser Ausbaustufe eine lokale Vorschau.

## Technischer Stand

Der [Backend-Vertrag](../BACKEND_CONTRACT.md#raumzustand-und-synchronisation)
beschreibt den Wechsel über `POST /api/rooms/{roomCode}/game` und die
Felder `gameKey` für den Spieltyp und `gameId` für die jeweilige Partie.
Das [Regelcode-Format](rule-code-format.md#spielkennung) führt die Kennungen
und Standardcodes beider Varianten.

Lokal geprüft wurden der Wechsel im Warteraum und nach Partieende, die
Synchronisation des Raumzustands, das Zurücksetzen des Spielzustands und der
erneute Start von Scrabble. In Edge wurden die Würfelbedienung, schmale
Ansichten, der Spieltypwechsel im Regelpanel und die Zuteilung des
Starterwürfels in zwei Tabs geprüft. Der Build der Azure-API war
erfolgreich. Der Mehrbrowser-Abnahmetest gegen die bereitgestellte
Azure-API steht aus.

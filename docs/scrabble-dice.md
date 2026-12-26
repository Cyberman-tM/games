# Scrabble Dice

## Aktueller Stand

Scrabble Dice ist als eigener Spieltyp auswählbar. Das Regelpanel zeigt
den Dice-Standardcode `AAAAAAAFc` mit der Spielkennung `1`. Im Warteraum
bleibt das Brett leer. Erst beim Partiestart teilt der Server die Würfel
aus und legt ihre sichtbaren Seiten fest.

### Würfel bedienen

Unter dem Spielfeld liegt die eigene Würfelablage mit der Zugmeldung.
Würfelbuchstaben und Zugmeldung verwenden Lexend.
**Zug prüfen**, **Zug beenden**, **Würfel drehen** und **Neu würfeln** stehen in der
Schaltflächenleiste darunter. Zuschauer sehen das öffentliche Brett.
Das Raster passt sich in der Breite an die Ansicht an. Die 91
belegbaren Rauten in 13 Spalten und sieben Reihen sind dezent umrandet.
Jede zweite Raute ist leicht dunkler getönt. Zwischen den Spitzen
läuft der Bretthintergrund durch.
Ein kurzer Klick oder Tipp markiert den Würfel.
Ein weiterer Klick oder Tipp auf ein freies Feld setzt ihn. Würfel können
auch gezogen, auf dem Brett umgesetzt oder auf einen freien Ablageplatz
zurückgelegt werden.
Ein Doppelklick auf einen unbestätigten Würfel auf dem Brett legt ihn
zurück in die eigene Ablage.

Ein Druck von etwa einer halben Sekunde tauscht Konsonant und Vokal,
solange der Zeiger auf dem Würfel ruhig bleibt. **Würfel drehen**, das
Mausrad oder die Taste `R` sind weitere Möglichkeiten. Oben steht der
gewählte Buchstabe. Beim Starterwürfel wechselt das Drehen zwischen
den beiden Konsonanten. Auf einer Trefoil-Seite steht der Konsonant oben.
Wer am Zug ist und einen eigenen Trefoil-Würfel auswählt, kann ihn mit
**Neu würfeln** erneut werfen. Der Server wählt eine der sechs Seiten.
Der Würfel bleibt auf seinem Platz und der Zug läuft weiter. Erscheint
erneut ein Trefoil, kann der Spieler noch einmal würfeln.

Während der Partie kann nur der Spieler am Zug seine Würfel bewegen.
Die eigenen Platzierungen bleiben bis zum Zugende lokal. Bestätigte
Würfel erscheinen bei allen Teilnehmern auf dem Brett.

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

Wer beginnt, erhält den Starterwürfel `00` einmalig beim Partiestart
zusätzlich zu den normalen Würfeln. Damit stehen beim ersten Zug drei Würfel zur Verfügung,
weil ein klingonisches Wort üblicherweise drei Lautzeichen braucht.
Jede Seite des Starterwürfels trägt zwei Konsonanten. Die Buchstaben der
ursprünglichen Liste werden der Reihe nach gepaart. Am Ende beginnt die
Liste wieder mit `ch`.

Solange der Starterwürfel ungespielt ist, behält ihn der erste Spieler
auch beim Rundenwechsel. Wird er gelegt, bleibt er bis zum Partieende
auf dem Brett. Verlässt der erste Spieler den Raum mit dem Starterwürfel
in der Hand, scheidet der Würfel aus der Partie aus.

| Seite | Konsonanten |
| ---: | --- |
| 1 | `ch`, `r` |
| 2 | `y`, `ng` |
| 3 | `m`, `b` |
| 4 | `v`, `tlh` |
| 5 | `n`, `Q` |
| 6 | `S`, `ch` |

### Ausrichtung und Darstellung

Die Würfel werden auf der Spielfläche um 45 Grad gedreht dargestellt.
In der Draufsicht bilden sie Rauten. Der Buchstabe an der oberen Spitze
gilt für das Wort. Benachbarte Würfel werden Spitze an Spitze gelegt.

Das Bild der ungedruckten Würfel dient als Referenz für die Anordnung
der Zeichen. Die digitale Darstellung kann eine eigene Farbgebung
verwenden. Der Konsonantenwert kann als Punktzahl angezeigt werden.
Die drei Punktbereiche der Druckvorlage geben dafür keine Form vor.

### Runden und Wertung

Eine Runde umfasst einen Zug pro Spieler in der festgelegten
Reihenfolge. Standard ist die Beitrittsreihenfolge.
Danach bleiben alle bestätigten Würfel auf dem Brett. Wer gepasst hat,
behält seine Würfel mit den bisherigen Seiten und bekommt keine neuen.
Für die Spieler, die Würfel gelegt haben, verteilt und würfelt der Server
die übrigen normalen Würfel neu. Sie erhalten reihum in Zugreihenfolge
bis zu zwei Würfel. Wenn alle passen, behalten alle ihre Hände. Auch
Spieler mit leerer Hand kommen dran und können passen. Gesamtpunktestand
und Zugverlauf bleiben über alle Runden erhalten.

Sobald alle Würfel aufgebraucht sind, endet die Partie automatisch. Sie
endet auch, wenn alle Spieler den Raum verlassen haben und noch Zuschauer da sind.

Die Buchstaben haben dieselben Punktwerte wie beim
[normalen Scrabble](scrabble-rules.md#wortbildung-und-wertung). Vokale
bringen null Punkte. Konsonanten bringen je nach Buchstabe ein bis drei
Punkte. Beim Zeigen auf einen Würfel am Brett oder in der Ablage
erscheint der Punktwert des oberen Buchstabens.

**Zug prüfen** prüft alle neu gebildeten Wörter und zeigt den Zugwert an.
Die Browserkonsole zeigt unter `[Zugprüfung]` die vollständigen Wortfolgen
und die obersten Buchstaben der neu gelegten Würfel. Wird ein Würfel
während der Prüfung gedreht, verwirft das Textfeld die Antwort für die
vorherige Stellung. Die gedrehte Stellung lässt sich erneut prüfen.
**Zug beenden** prüft den Zug erneut, speichert die gelegten Würfel und
schreibt den Zugwert gut. Ein leerer Zug zählt als Passen. Wie im
Scrabble-Standard zählen die neu gelegten Buchstaben, und alle von ihnen
gebildeten Wörter müssen gültig sein.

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
Regelset. Der erste Spieler der festgelegten Reihenfolge beginnt und
erhält den Starterwürfel. Die Spielführung kann bei einem anderen
Spieler liegen. [Spieler-Reihenfolge](game-rules.md#spieler-reihenfolge)
Das Spielfeld zeigt an, wer am Zug ist.
Neben der Rundennummer steht die Anzahl normaler Würfel im Vorrat.
Würfel auf dem Brett und Würfel in Spielerhänden zählen dabei nicht mit.
Bei sechs Spielern ist der Vorrat nach dem ersten Austeilen leer, weil
alle zwölf normalen Würfel in Spielerhänden liegen.

Während der Partie bleibt der Spieltyp gesperrt. Nach dem automatischen
Partieende kann der Spielführer den Spieltyp wechseln oder aus dem
Ergebnisfenster eine neue Dice-Partie starten. [Ergebnis und neue Partie](game-rules.md#ergebnis-und-neue-partie)

## Technischer Stand

Der [Backend-Vertrag](../BACKEND_CONTRACT.md#raumzustand-und-synchronisation)
beschreibt den Wechsel über `POST /api/rooms/{roomCode}/game` und die
Felder `gameKey` für den Spieltyp und `gameId` für die jeweilige Partie.
Das [Regelcode-Format](rule-code-format.md#spielkennung) führt die Kennungen
und Standardcodes beider Varianten.

Lokal geprüft wurden leere Hände vor dem Start, der Starterwürfel nach
Übertragung der Spielführung, zulässige Würfelseiten, Zugberechtigungen,
Wortprüfung, Wertung und das Austeilen nach Rundenende. In Edge wurden
kurzer Klick, langes Drücken, Ziehen zwischen Brett und Ablage sowie
die Zugschaltflächen und Zugmeldung beim Spieltypwechsel geprüft.
Der Mehrbrowser-Abnahmetest gegen die bereitgestellte Azure-API steht aus.

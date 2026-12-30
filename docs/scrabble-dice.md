# Scrabble Dice

Scrabble Dice ist als Kneipenspiel mit größeren und deutlich weniger Würfeln
entstanden. Zum Satz gehören zwölf normale Würfel und ein Starterwürfel. Raum,
Reihenfolge und Verbindungsabbruch stehen in den gemeinsamen
[Spielregeln](game-rules.md).

Der Standardregelcode ist `IAAA-CAAK-QAEN`. Er entspricht der
[Voreinstellung](game-rules.md#voreinstellungen) **Anfänger**.

## Seiten der normalen Würfel

Jede der sechs Seiten trägt einen Konsonanten. Auf fünf Seiten steht
zusätzlich je einer der fünf Vokale `a`, `e`, `I`, `o` und `u`.
Der Spieler entscheidet, ob er auf der gewürfelten Seite den Konsonanten
oder den Vokal verwendet.

Auf der sechsten Seite steht neben dem Konsonanten ein Trefoil. Zeigt der
Würfel diese Seite, kann der Spieler den Konsonanten verwenden oder diesen
Würfel erneut werfen.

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

## Starterwürfel

Wer einen Durchgang beginnt, erhält den Starterwürfel `00` zusätzlich zu den
normalen Würfeln. Damit stehen beim ersten Zug drei Würfel zur Verfügung,
weil ein klingonisches Wort üblicherweise drei Lautzeichen braucht.
Jede Seite des Starterwürfels trägt zwei Konsonanten. Punkte bringt er nie, er
soll nur das erste Wort ermöglichen.

Wer das erste Wort legt, soll drei Würfel haben. Passt der Startspieler, geht der
Starterwürfel deshalb an den nächsten Spieler und so weiter, bis ein Wort liegt.
Dasselbe gilt, wenn er vorher offline geht oder den Raum verlässt, während er am
Zug ist. Wer den nächsten Durchgang beginnt, ändert sich dadurch nicht.

Nach dem ersten Wort bleibt ein ungespielter Starterwürfel auch beim Rundenwechsel
in derselben Hand. Verlässt sein Besitzer dann den Raum, fehlt der Würfel bis zum
nächsten Durchgang. Auf dem Bildschirm hat er eine eigene Farbe.

| Seite | Konsonanten |
| ---: | --- |
| 1 | `ch`, `r` |
| 2 | `y`, `ng` |
| 3 | `m`, `b` |
| 4 | `v`, `tlh` |
| 5 | `n`, `Q` |
| 6 | `S`, `ch` |

## Durchgänge

Dice ist für vier bis sechs Spieler gedacht. Eine Partie besteht aus mehreren
kurzen Durchgängen. Zu Beginn eines Durchgangs ist das Brett leer und jeder
Spieler erhält zwei normale Würfel. War jeder einmal dran, endet der Durchgang:
Das Brett bleibt liegen, bis der Spielführer **Nächster Durchgang** wählt. Dann
wird es geleert, alle Würfel werden neu geworfen und der nächste Spieler der
Reihenfolge beginnt. Die Punkte laufen über die ganze Partie weiter.

Passen alle Spieler, gilt die eingestellte
[Regel für die Passrunde](rule-code-format.md#passrunde). Im Standardfall werden
alle Würfel einmal neu geworfen und verteilt, auch der Starterwürfel. Passen
danach wieder alle, endet der Durchgang.

### Mit aufgefüllter Hand

Ist **Hand auffüllen** eingeschaltet, geht der Durchgang nach einer Runde weiter,
bis alle Würfel liegen oder die Passrunde ihn beendet. Das passt für zwei oder
drei Spieler. Gelegte Würfel bleiben dabei auf dem Brett. Wer gelegt hat, erhält
reihum bis zu zwei neue aus dem Rest. Wer gepasst hat, behält seine Würfel mit den
bisherigen Seiten. Auch Spieler mit leerer Hand kommen dran und können passen.

### Ende der Partie

Im Standardfall endet die Partie, wenn jeder Spieler zweimal einen Durchgang
begonnen hat. Zusätzlich sind ein Punkteziel und eine Gesamtzeit einstellbar. Ist
eine Grenze erreicht, wird der laufende Durchgang noch zu Ende gespielt. Zwischen
zwei Durchgängen steht die Gesamtzeit still. Die Partie endet sofort, wenn der
Spielführer sie beendet oder kein menschlicher Spieler mehr im Raum ist. Alle
Werte stehen im [Regelcode-Format](rule-code-format.md).

## Züge und Wertung

Ist eine Zugzeit eingestellt, zählt ihr Ablauf als Passen.

- **Erstes Wort mit allen Würfeln** (im Standardfall an): Wer das erste Wort eines
  Durchgangs legt, muss alle drei Würfel verwenden oder passen. Ein kurzes erstes
  Wort macht es den anderen sonst schwer, anzulegen.
- **Mindestens zwei Würfel legen** (im Standardfall aus): Wer keine zwei Würfel
  legen kann, muss passen. Mit nur einem Würfel in der Hand darf man einen legen.
- **Vokal einschließen** (im Standardfall erlaubt): Punkteabzug oder Verbot
  gelten, wenn jemand in einem Zug direkt vor und direkt hinter einen liegenden
  Vokal legt, zum Beispiel `SoS` quer durch das `o` von `SoS`. Danach kann kaum noch jemand
  anlegen. Der Abzug nimmt höchstens die Punkte dieses Zugs weg. Die Regel gilt
  für jeden Spieler im ganzen Durchgang.

Gewertet werden nur die neu gelegten Buchstaben, mit denselben Werten wie beim
[normalen Scrabble](scrabble-rules.md#wortbildung-und-wertung). Der
Starterwürfel zählt null Punkte. Alle neu
gebildeten Wörter müssen gültig sein. Ein leerer Zug zählt als Passen.

## Brett und Bedienung

Das Raster hat 91 Felder in 13 Spalten und sieben Reihen. Die Würfel liegen um 45
Grad gedreht, Spitze an Spitze. Es gilt der Buchstabe an der oberen Spitze.

Am Handy (bis 700 Pixel Breite) ist nur ein Ausschnitt zu sehen, damit die Felder
groß genug für den Finger sind: alle gelegten Würfel und links und rechts zwei
weitere Spalten, mindestens sieben. Er wächst beim Legen mit, notfalls bis zum
ganzen Brett. Positionen und Regeln sind davon nicht betroffen.

- **Setzen:** Würfel anklicken und dann ein freies Feld, oder ziehen. Ein
  Doppelklick auf dem Brett legt ihn zurück, **Zurückholen** alle auf einmal.
- **Drehen:** etwa eine halbe Sekunde drücken, Mausrad, Taste `R` oder **Würfel
  drehen**. Das tauscht Konsonant und Vokal, beim Starterwürfel die beiden
  Konsonanten.
- **Neu würfeln:** wirft einen ausgewählten eigenen Trefoil-Würfel erneut, auch
  mehrmals. Er bleibt auf seinem Platz und der Zug läuft weiter.

Bewegen kann Würfel nur, wer am Zug ist. Andere sehen sie erst nach dem Zugende.

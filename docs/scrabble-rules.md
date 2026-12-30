# Klingonisches Scrabble

Raum, Reihenfolge und Verbindungsabbruch stehen in den gemeinsamen
[Spielregeln](game-rules.md). Alle Einstellungen beschreibt das
[Regelcode-Format](rule-code-format.md).

## Zugfolge

Ein Spieler kann Steine legen oder passen. Bei einem einzelnen Pass behält
er seine Hand und der nächste Spieler ist an der Reihe. Ein optionales
Zugzeitlimit überspringt den aktuellen Spieler bei Ablauf.

Passen alle Spieler der Zugfolge nacheinander, kommen im Standardfall ihre
Handsteine zurück in den gemeinsamen Vorrat. Daraus zieht der Server in
Zugreihenfolge neue Hände bis zur eingestellten Handgröße, solange der Vorrat
reicht. Im Verlauf meldet der System-Zuschauer **beq** die Neuverteilung.
Der nächste Spieler ist wie üblich an der Reihe. Brett und Punkte
bleiben erhalten. Ein Wortzug, ein Zeitablauf oder der Austritt eines
Spielers unterbricht die Passfolge. Die
[Regel für die Passrunde](rule-code-format.md#passrunde) kann die Partie
stattdessen sofort oder beim zweiten Mal beenden. Ist das Rundenlimit
erreicht, entfällt die Neuverteilung.

## Steine, Vorrat und Hand

Jeder Stein entspricht einem sechsseitigen Würfel mit einem Konsonanten und
den fünf Vokalen `a`, `e`, `I`, `o`, `u`. Der Apostroph ist ein Konsonant.
`ch`, `gh`, `ng` und `tlh` zählen jeweils als ein Laut und belegen ein Feld.

| Würfel je Konsonant | Konsonanten |
| ---: | --- |
| 3 | `Q`, `b`, `ch`, `ng`, `t`, `tlh`, `v`, `w`, `y` |
| 4 | `D`, `S`, `gh`, `j`, `l` |
| 5 | `m`, `p`, `q`, `r` |
| 6 | `'`, `H`, `n` |

Spieler erhalten zufällige Steine aus dem gemeinsamen Vorrat von 85 Steinen. Die Handgröße
beträgt standardmäßig sieben, per Regelcode sind zwei bis sechzehn möglich.
Reicht der Vorrat für die Anfangshände nicht, zeigt der Raum vor dem Start
einen Hinweis. Ausgeteilt wird dann in Zugreihenfolge, solange Steine da sind.
Spätere Spieler können eine kleinere oder leere Hand erhalten. Bei sechs
Spielern mit Handgröße 16 fehlen zum Beispiel elf Steine: Fünf erhalten je 16,
der sechste die restlichen fünf.

Bit `18` füllt nach einem gültigen Wortzug bis zur Handgröße auf, solange der
Vorrat reicht. Die Neuverteilung nach einer Passfolge gilt unabhängig
von Bit `18`.

Das Mausrad wechselt über einem unbestätigten Stein zwischen Konsonant und
Vokalen. Über der Ablage und kurz nach dem Drehen scrollt die Seite nicht. Langes Drücken zeigt alle sechs Buchstaben zur Auswahl, **Stein
drehen** schaltet den ausgewählten Stein weiter. In der Ablage lassen sich
Steine ziehen und nach Punktwert oder Alphabet sortieren. Ein Doppelklick auf
einen unbestätigten Stein auf dem Brett legt ihn zurück.

## Spielfeld und Starterwort

Das Brett hat zwölf Reihen auf einem Raster mit 21 Spalten. Die seitlichen
Halbbreiten des Entwurfs betragen von oben nach unten
`9 | 10,5 | 10,5 | 10,5 | 10,5 | 10,5 | 9,5 | 8,5 | 8,5 | 7,5 | 7,5 | 4,5`.
Die erste Reihe hat in der Mitte eine Lücke von drei Feldbreiten.

Der Spielführer kann vor dem Start ein Starterwort setzen oder ändern.
Es unterliegt der Wortprüfung und darf höchstens elf Lautzeichen umfassen.
Der Server zentriert es vertikal in den elf belegbaren Feldern der mittleren
Spalte. Der Starter verbraucht keine Steine aus dem gemeinsamen Vorrat.
Das Auslegen des Starters bringt null Punkte. In späteren Zügen zählen
Startersteine innerhalb eines neu gebildeten Worts, wenn der gewählte
[Punkteumfang](rule-code-format.md#punkteumfang) sie einschließt.

Auf einem leeren Brett kann der erste Wortzug frei liegen. Passen lässt das
Brett leer. Sobald Steine auf dem Brett liegen, muss sich von jedem neuen
Stein aus über waagerecht oder senkrecht benachbarte neue Steine ein
bereits liegender Stein erreichen lassen. Ein einzelner neuer Stein kann
direkt anschließen. Das gilt auch für den ersten Zug bei gesetztem Starterwort.

## Wortbildung und Wertung

Alle neu gebildeten zusammenhängenden waagerechten und senkrechten Folgen
ab zwei Lautzeichen werden vollständig geprüft. Jeder neu gelegte Stein muss
zu mindestens einem gebildeten Wort gehören. Ein neu gelegter Stein kann
gleichzeitig ein waagerechtes und ein senkrechtes Wort bilden. Diagonale
Berührungen sind erlaubt. Diagonale Folgen bilden keine Wörter.

Ist Bit `36` ausgeschaltet, müssen die neu gelegten Steine in einem gemeinsamen
Wort liegen. Weitere Wörter, die dabei entstehen, zählen mit. Mit gesetztem
Bit sind außerdem getrennte Wortgruppen in einem Zug möglich. Sie dürfen
zum Beispiel an unterschiedlichen Stellen desselben Starterworts anliegen.
Alle dabei gebildeten Wörter müssen die Wortprüfung bestehen.

Beispiel: Beim senkrechten Starterwort `tlhIngan` kann man ein `Q`
links neben `I` und ein `ch` links neben `a` anlegen. Mit gesetztem
Bit `36` sind `QI` und `cha` im selben Zug möglich. Beide Gruppen
berühren einen Starterstein. Eine zusätzliche Wortgruppe frei an einer
anderen Stelle des Bretts wäre in diesem Zug ungültig.

Welche Wörter gelten, regelt die [Wortprüfung](word-validation.md).

| Punkte | Sichtbare Würfelseite |
| ---: | --- |
| 0 | Vokale |
| 1 | `n`, `H`, `'` |
| 2 | `r`, `q`, `m`, `p`, `j`, `S`, `D`, `l`, `gh` |
| 3 | `b`, `tlh`, `ch`, `Q`, `v`, `ng`, `y`, `w`, `t` |

Der Server berechnet jedes Wort separat und addiert die Wortwerte zum Zugwert.
Der [Punkteumfang](rule-code-format.md#punkteumfang) legt fest, ob zusätzlich
zu den neu gelegten Steinen bereits liegende eigene, fremde oder Startersteine
Punkte beitragen. Standardmäßig zählen nur die neu gelegten Steine. Ein Stein,
der zu zwei gewerteten Wörtern gehört, kann in beide Wortwerte eingehen. Ein
neu gelegter Stein wird dabei einmal von der Hand abgezogen.

Beispiel: Du legst ein `a` an ein bereits liegendes `ch`. Geprüft wird in
jedem Profil das vollständige Wort `cha`. Im Standardprofil bringt
der Zug null Punkte. Zählt der gewählte Punkteumfang das liegende
`ch` mit, bringt der Zug drei Punkte.

Als Regel wählbar ist ein
[Bonus für die ganze Hand](rule-code-format.md#bonus-für-die-ganze-hand): Wer eine
volle Hand in einem Zug legt, bekommt für jeden Stein zusätzliche Punkte.

## Spielenden

Der Spielführer kann die Partie manuell beenden. Legt ein Spieler seine
letzten Handsteine, endet die Partie automatisch, wenn seine Hand nach dem
Zug leer bleibt. Bei aktiver Handauffüllung zieht er zuerst die verfügbaren
Steine nach. Der letzte Wortzug zählt vollständig zur Gesamtpunktzahl.

Mit einem [Punkteziel](rule-code-format.md#punktezielprofil) endet die Partie
nach dem Wortzug, mit dem ein Spieler die gewählte Gesamtpunktzahl erreicht
oder überschreitet. Bei **Freie Eingabe** trägt der Spielführer das Ziel vor
dem Start ein.

Beim [Gesamtzeitlimit](rule-code-format.md#gesamtzeitprofil) endet die
Partie nach Ablauf der eingestellten Zeit seit Partiestart. Mit einem
[Rundenlimit](rule-code-format.md#rundenzahlprofil) endet sie nach der
letzten vollständigen Runde.

Je nach [Regel für die Passrunde](rule-code-format.md#passrunde) endet die
Partie außerdem, wenn alle Spieler der Zugfolge nacheinander passen. Sie endet
auch, wenn kein menschlicher Spieler mehr im Raum ist.

Als Regel wählbar sind
[Minuspunkte für Reststeine](rule-code-format.md#minuspunkte-für-reststeine). Der
Abzug kommt erst nach dem Ende der Partie, ein Spieler kann dadurch wieder unter das
Punkteziel fallen. Wer die Partie vorher verlassen hat, bekommt keinen Abzug.

Rangliste und Neustart beschreibt [Ergebnis und neue Partie](game-rules.md#ergebnis-und-neue-partie).

## Offene Entscheidungen

- Wörterbuchversion je Partie und Zulassung weiterer abgeleiteter Wortformen.
- Niedrige Priorität: Multiplikatoren. Das physische Brett hat vier Bereiche, die
  die Punkte verändern, sie wurden aber noch nie genutzt. Festzulegen sind ihre
  Wirkung und wie der Raum Bereiche speichert, die der Spielführer selbst bestimmt.
  Geplant ist auch „Zufällig“: Felder oder Bereiche werden für jede Partie neu
  ausgelost. Ob einzelne Felder oder ganze Bereiche, ist noch offen.
  Im [Regelcode](rule-code-format.md#multiplikatorbereich) ist der Platz reserviert.

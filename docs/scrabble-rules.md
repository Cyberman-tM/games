# Klingonisches Scrabble

Diese Regeln gelten für normales Scrabble. Offene Entscheidungen stehen in
einem eigenen Abschnitt. Das
[Regelcode-Format](rule-code-format.md) beschreibt die Einstellungsmöglichkeiten.

## Partie und Zugfolge

Der Raumersteller ist Spieler und Spielführer. Ein Raum bietet standardmäßig
sechs aktive Spielerplätze. Zuschauer treten bestehenden Räumen bei und belegen
keinen Spielerplatz. Wer beim Start oder während einer aktiven Partie als
Spieler beitritt, wird automatisch Zuschauer.

Der Spielführer startet das aktuell gewählte Scrabble-Spiel. Der erste
Zug gehört dem ersten Spieler der festgelegten Reihenfolge. Die Züge
rotieren in dieser Reihenfolge. Standard ist die Beitrittsreihenfolge.
[Spieler-Reihenfolge](game-rules.md#spieler-reihenfolge)
Eine vollständige Runde umfasst einen Zug jedes teilnehmenden Spielers.
Der Rundenzähler beginnt beim Partiestart bei 1.

Ein Spieler kann Steine legen oder passen. Bei einem einzelnen Pass behält
er seine Hand und der nächste Spieler ist an der Reihe. Ein optionales
Zugzeitlimit überspringt den aktuellen Spieler bei Ablauf.

Passen alle Spieler der Zugfolge nacheinander, kommen im Standardfall ihre
Handsteine zurück in den gemeinsamen Vorrat. Daraus zieht der Server in
Zugreihenfolge neue Hände bis zur eingestellten Handgröße, solange der Vorrat
reicht. Im Verlauf meldet der System-Zuschauer **beq** die Neuverteilung.
Der nächste Spieler ist wie üblich an der Reihe. Brett und Punkte
bleiben erhalten. Ein Wortzug, ein Zeitablauf oder der Austritt eines
Spielers unterbricht die Passfolge. Mit Bit `28` endet die Partie nach
einer vollständigen Passfolge. Ist das Rundenlimit erreicht, entfällt
die Neuverteilung.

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
Vor dem Start zeigt der Raum einen Hinweis, wenn der Vorrat für die
eingestellten Anfangshände nicht reicht. Der Server prüft den Bedarf
beim Start erneut und teilt in Zugreihenfolge aus. Die Hand jedes
Spielers wird bis zur eingestellten Größe aufgefüllt, solange Steine
vorhanden sind. Später an der Reihe stehende Spieler können dadurch eine
kleinere oder leere Anfangshand erhalten. Bei sechs Spielern mit Handgröße
16 braucht man zum Beispiel 96 Steine. Die ersten fünf Spieler erhalten
je 16 Steine, der sechste erhält die verbleibenden fünf.

Bit `12` füllt nach einem gültigen Wortzug bis zur Handgröße auf, solange der
Vorrat reicht. Die Neuverteilung nach einer Passfolge gilt unabhängig
von Bit `12`.

Die eigene Ablage, die Zugmeldung und die Schaltflächen **Zug prüfen**
und **Zug beenden** liegen unter dem Brett. In der Ablage steht der
Punktwert unten rechts auf dem Stein. Ein Mausradschritt über
einem unbestätigten Stein wechselt zwischen seinem Konsonanten und den
fünf Vokalen. In der Ablage lassen sich Steine per Ziehen umsortieren,
nach Punktewert ordnen oder alphabetisch sortieren.
Ein Doppelklick auf einen unbestätigten Stein auf dem Brett legt ihn
zurück in die eigene Ablage.

## Spielfeld und Starterwort

Das Brett hat zwölf Reihen auf einem Raster mit 21 Spalten. Die seitlichen
Halbbreiten des Entwurfs betragen von oben nach unten
`9 | 10,5 | 10,5 | 10,5 | 10,5 | 10,5 | 9,5 | 8,5 | 8,5 | 7,5 | 7,5 | 4,5`.
Die erste Reihe hat in der Mitte eine Lücke von drei Feldbreiten.

Der Spielführer kann vor dem Start ein Starterwort setzen oder ändern.
Es unterliegt der Wortprüfung und darf höchstens elf Lautzeichen umfassen.
Für die Mindestlänge gilt die normale Wortprüfung ab zwei Lautzeichen.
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

Ist Bit `8` ausgeschaltet, müssen die neu gelegten Steine in einem gemeinsamen
Wort liegen. Weitere Wörter, die dabei entstehen, zählen mit. Mit gesetztem
Bit sind außerdem getrennte Wortgruppen in einem Zug möglich. Sie dürfen
zum Beispiel an unterschiedlichen Stellen desselben Starterworts anliegen.
Alle dabei gebildeten Wörter müssen die Wortprüfung bestehen.

Beispiel: Beim senkrechten Starterwort `tlhIngan` kann man ein `Q`
links neben `I` und ein `ch` links neben `a` anlegen. Mit gesetztem
Bit `8` sind `QI` und `cha` im selben Zug möglich. Beide Gruppen
berühren einen Starterstein. Eine zusätzliche Wortgruppe frei an einer
anderen Stelle des Bretts wäre in diesem Zug ungültig.

Für die Zulassung gilt die [klingonische Wortprüfung](klingon-word-validation-proposal.md).
`Do` und `cha` bestehen jeweils aus zwei Lautzeichen und sind in der
Wortdatenbank enthalten.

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
letzten vollständigen Runde. Die Brettmitte zeigt die aktuelle Runde
und ein gegebenenfalls eingestelltes Rundenlimit an.

Die linke Brettschulter zeigt den aktuellen Spieler und bei aktivem
Zugzeitlimit seine Restzeit. Die rechte Brettschulter zeigt die
verstrichene Spielzeit und, sofern gesetzt, das Gesamtzeitlimit. Bei
aktivem Punkteziel stehen in der Spielerliste Gesamtpunkte und Ziel
nebeneinander. Die Punkte des letzten Wortzugs stehen in den Spielerdetails.

Mit Bit `28` endet die Partie außerdem, wenn alle Spieler der Zugfolge
nacheinander passen. Sie endet auch, wenn kein menschlicher Spieler mehr
im Raum ist.

Bei Partieende gewinnt die höchste Gesamtpunktzahl. Punktgleiche Spieler
teilen sich den Rang. Der Server speichert den Grund für das Ende und
die Rangliste der zu diesem Zeitpunkt im Raum geführten Spieler.
Das verschiebbare Ergebnisfenster und der Neustart mit denselben
Regeln gelten für beide Spieltypen. [Ergebnis und neue Partie](game-rules.md#ergebnis-und-neue-partie)

## Offene Entscheidungen

- Minuspunkte für Reststeine.
- Definition und Wirkung der Multiplikatorsätze.
- Umgang mit länger getrennten Spielern während der Partie.
- Wörterbuchprofile, Wörterbuchversion je Partie und Zulassung weiterer
  abgeleiteter Wortformen.
- Joker, Bonus für eine geleerte Hand und zusätzliche Wertungssonderfälle.

# Gemeinsame Spielregeln

Diese Regeln gelten als gemeinsame Grundlage für alle drei geplanten Spiele.

## Allgemeine klingonische Wortregeln

Diese Regeln gelten für alle Spiele, die klingonische Wörter bilden.

### Mindestlänge und Zusammenhang

- Jede durch einen Zug neu entstehende Wortkombination muss zusammenhängend
  sein.
- Eine gültige Kombination umfasst mindestens drei Laut-/Buchstabensteine.
- Dabei zählen auch bereits liegende, angrenzende Steine. Ein Zug darf also
  selbst nur einen oder zwei neue Steine legen, wenn die vollständige dadurch
  entstehende Kombination mindestens drei Steine lang ist.
- Die Prüfung erfolgt für jede waagerechte und senkrechte Kombination, die der
  Zug neu bildet.
- Mehrzeichen-Laute wie `gh`, `tlh`, `ch` und `ng` zählen als jeweils ein
  Laut-/Buchstabenstein, nicht als mehrere einzelne Zeichen.

### Ausnahmen für kurze Wörter

Einzelne klingonische Wörter mit nur zwei geschriebenen Buchstaben können als
Ausnahme zugelassen werden. Sie müssen in der versionierten Wortdatenbank
vorhanden sein und werden nicht über eine allgemeine Mindestlängenregel
freigeschaltet.

| Wort | Begründung |
| --- | --- |
| `Do` | Treffer in der Wortdatenbank |

Die Zugprüfung muss neben der Mindestlänge und dem Zusammenhang später auch
die Gültigkeit gegen das klingonische Wörterbuch prüfen.

### Vorläufige formale Wortprüfung

Die folgenden Regeln gelten als erste Arbeitsversion für die formale Prüfung
gelegter klingonischer Wörter. Sie können später erweitert oder angepasst
werden und ersetzen keine Wörterbuchprüfung.

Ein Wort wird zunächst in bekannte Lautzeichen zerlegt. `ch`, `gh`, `ng` und
`tlh` werden jeweils als ein Konsonant behandelt. Anschließend muss es in eine
oder mehrere zulässige Silben zerlegt werden können.

Für normale Silben gelten vorläufig diese Muster:

```text
KV
KVK
KVrgh
KVw'
KVy'
```

Dabei steht `K` für einen einzelnen Konsonantenlaut und `V` für einen Vokal.
Die Muster `KVrgh`, `KVw'` und `KVy'` beschreiben Cluster innerhalb derselben
Silbe. Konsonanten an der Grenze zwischen zwei Silben gelten nicht als Cluster.
Zusätzlich gelten zunächst diese Einschränkungen:

- `oy` ist nur als besonderes Liebkosungssuffix erlaubt.
- `w` darf nicht auf `o` oder `u` folgen.
- `Kow`, `Kuw`, `Kow'` und `Kuw'` werden als explizite Sonderfälle geführt,
  bis ihre genaue Behandlung abschließend geklärt ist.
- `qIrq` und `pIqarD` werden als bekannte Eigennamen-Ausnahmen zugelassen.

Diese Prüfung ist inzwischen in der Zugabgabe aktiv und wird sowohl im
Frontend als auch im lokalen und Azure-Backend ausgeführt. Die Implementierung
probiert bei mehrdeutigen Zerlegungen mehrere Silbenaufteilungen. Sie bleibt
eine vorläufige syntaktische Prüfung und ersetzt kein Wörterbuch.

Zweistellige Wörter werden gegen die Wortdatenbank geprüft. `cha` ist kein
zweistelliges Wort und erfüllt das normale formale Silbenmuster.

Die formale Prüfung erkennt nur syntaktisch auffällige Wörter. Ob ein Wort
tatsächlich existiert, grammatisch korrekt ist und im Spielwörterbuch
zugelassen wird, entscheidet anschließend eine versionierte Wortliste.

## Punkteverteilung

Selbstlaute sind keine Punkte wert. Punkte gibt es nur für Mitlaute. Die
Schreibweise der Laute folgt der lateinischen Umschrift; `gh`, `tlh`, `ch` und
`ng` zählen jeweils als ein Laut und werden nicht in einzelne Buchstaben
aufgeteilt.

| Punkte | Mitlaute |
| ---: | --- |
| 0 | alle Selbstlaute |
| 1 | `n`, `H`, `'` |
| 2 | `r`, `q`, `m`, `p`, `j`, `S`, `D`, `l`, `gh` |
| 3 | `b`, `tlh`, `ch`, `Q`, `v`, `ng`, `y`, `w`, `t` |

Die Groß- und Kleinschreibung ist relevant: `H`, `S`, `D` und `Q` sind die
jeweils ausdrücklich aufgeführten Zeichen.

## Scrabble: Anzahl der Spielsteine

Für Scrabble gilt folgende Anzahl der Spielsteine je Laut beziehungsweise
Zeichen:

| Anzahl | Spielsteine |
| ---: | --- |
| 3 | `Q`, `b`, `ch`, `ng`, `t`, `tlh`, `v`, `w`, `y` |
| 4 | `D`, `S`, `gh`, `j`, `l` |
| 5 | `m`, `p`, `q`, `r` |
| 6 | `'`, `H`, `n` |

## Scrabble: allgemeiner Spielablauf

Die folgenden Regeln sind der aktuelle Arbeitsstand. Detailregeln für das
Legen und Bewerten werden noch ergänzt.

### Spielsteine

- Jeder Spieler erhält zu Beginn eine zufällige Hand von Spielsteinen.
- Die Handgröße beträgt vorläufig 7 Spielsteine und kann über die Regeln auf
  2 bis 16 Spielsteine geändert werden.
- Ein Spielstein repräsentiert entweder einen Mitlaut oder einen der fünf
  Selbstlaute.
- Die konkrete Darstellung der Selbstlaute und Mitlaute auf den Spielsteinen
  ist noch offen.

### Starterstein

- In der Mitte des Spielfelds wird in einer Spalte ein Starterstein platziert.
- Der Starterstein ist ein bereits gelegtes Wort mit mindestens fünf
  Buchstaben beziehungsweise Lautzeichen.
- Das längere Starterwort verhindert, dass ein sehr kurzes klingonisches Wort
  das Spielfeld früh unbrauchbar macht.
- Das Starterwort kann zufällig ausgewählt oder vom Spielführer festgelegt
  werden. Welche Variante verwendet wird, ist noch offen.

### Legen von Wörtern

- Danach können Spieler weitere Spielsteine nach dem Grundprinzip von
  Scrabble anlegen.
- Für gelegte Mitlaute werden die festgelegten Buchstabenwerte gutgeschrieben;
  Selbstlaute sind null Punkte wert. Die aktuelle Punkteberechnung umfasst
  dabei auch bereits liegende Steine der gebildeten Kombination.
- Ein Zug ist nur gültig, wenn die dadurch entstehenden Kombinationen sowohl
  waagerecht als auch senkrecht sinnvolle Wörter ergeben, soweit der Zug beide
  Richtungen berührt.
- Das erste Wort darf frei auf dem Brett liegen. Jeder folgende Zug muss mit
  mindestens einem neu gelegten Stein orthogonal an einen bereits liegenden
  Stein anschließen.
- Die Wortprüfung ist als vorläufige Silbenmusterprüfung umgesetzt. Ein
  Wörterbuch, vollständiger Anschlusszwang und Brettmultiplikatoren sind noch
  zu definieren.

### Rundenstart

Der Spielführer startet jede Runde über die dafür vorgesehene Aktion
„Runde starten“. Die serverseitige Aktion und der genaue Übergang in den
Rundenstatus sind umgesetzt. Nach dem Start ziehen die Spieler in fester
Reihenfolge jeweils genau einmal; erst wenn der Zug beendet wurde, ist der
nächste Spieler an der Reihe.

Vorläufige Kategorie „Ressourcen/Steine“: Eine optionale Regelcode-Option
füllt die Hand nach einem gültigen Zug aus dem gemeinsamen Steinpool bis zur
Handgröße auf. Ohne diese Option bleibt nur die Anfangshand; ist der Pool leer,
bleibt die Hand ebenfalls kleiner.

Vorläufige Notiz, kommt später – Kategorie „Brett/Punkte“: Bits 10–12 sollen
Multiplikator-Bereichssätze auswählen. `0` bedeutet keine Spezialbereiche,
`1`–`5` sind vordefinierte Sätze, `6` erlaubt später dem Spielführer eigene
Bereiche und die Nutzungsart festzulegen, `7` bleibt reserviert. Bei den
vordefinierten Sätzen gehört die Nutzungsart zum Satz.

### Spielfeld

Das aktuelle Scrabble-Brett im Spielraum ist ausschließlich für Scrabble
gedacht und gehört nicht zum Dice-Spiel. Die Brettdarstellung und ihr Layout
sind im aktuellen Frontend umgesetzt.

Der aktuelle Rasterentwurf besteht aus 12 Reihen. Von der Mittelachse bis zum
Rand hat die linke Hälfte folgende Breiten; die rechte Hälfte wird gespiegelt:

```text
9 | 10,5 | 10,5 | 10,5 | 10,5 | 10,5 | 9,5 | 8,5 | 8,5 | 7,5 | 7,5 | 4,5
```

Die halben Spalten bilden den Mittelbereich. Durch die Spiegelung entsteht
daraus jeweils eine vollständige Mittelspalte. Diese Mittelspalte wird wie
eine normale Spalte mit Rasterlinien dargestellt, aber nicht zusätzlich
hervorgehoben, und bleibt für den Starterstein reserviert.

Für die Darstellung werden alle Reihen auf ein gemeinsames Raster mit 21
Spalten ausgerichtet. In der ersten Reihe bleiben in der Mitte drei
Feldbreiten frei; die übrigen Reihen haben dort eine normale Mittelspalte.


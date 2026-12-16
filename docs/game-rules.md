# Gemeinsame Spielregeln

Diese Regeln gelten als gemeinsame Grundlage für alle drei geplanten Spiele.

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
- Die Handgröße beträgt vorläufig 7 Spielsteine und soll über die Regeln
  änderbar sein.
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
  Selbstlaute sind null Punkte wert.
- Ein Zug ist nur gültig, wenn die dadurch entstehenden Kombinationen sowohl
  waagerecht als auch senkrecht sinnvolle Wörter ergeben, soweit der Zug beide
  Richtungen berührt.
- Die vollständigen Detailregeln für gültige Wörter, Anschlusszwang,
  Wortprüfung, Punkteboni und das Nachziehen von Spielsteinen sind noch zu
  definieren.

### Rundenstart

Der Spielführer startet jede Runde über die dafür vorgesehene Aktion
„Runde starten“. Die serverseitige Aktion und der genaue Übergang in den
Rundenstatus werden noch definiert.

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


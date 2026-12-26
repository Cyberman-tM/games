# NPCs

NPCs gibt es bisher nur für Scrabble. Ihre Züge sucht der Browser des
Spielführers, der Server prüft sie wie normale Spielzüge.

## Profile

Alle Profile stehen in [npc-catalog.json](../api/data/npc-catalog.json).
Auswählbar sind nur solche mit `isPublic: true`, derzeit chaqI' und Grobnar.
Spezies, Geschlecht und Notizen werden noch nicht angezeigt. Einige Stärken und
Notizen sind vorläufig.

| Feld | Bedeutung |
| --- | --- |
| `abilities` | Stärke je Spiel, zum Beispiel `{ "scrabble": "medium" }`. Fehlt ein Spiel, kann der NPC es nicht. |
| `preferences` | Vorlieben der Suche: nur Nomen oder nur Stämme, Nomensuffixe erlaubt oder nicht. `preferredPartsOfSpeech` bevorzugt eine Wortart, ohne andere auszuschließen. |
| `messages` | Chat-Texte je Ereignis, als einzelner Text oder als Liste, aus der zufällig gewählt wird. |

Ereignisse sind derzeit `pass` beim Passen und `gameWon` beim Sieg, jeweils
höchstens einmal pro NPC und Partie. Ein neues Ereignis braucht zusätzlich einen
Aufruf von `AppendNpcEventComment` in der API.

## Stärke

Die Stärke bestimmt, wie viele Steine ein NPC möglichst legt: Experten so viele
wie möglich, Fortgeschrittene etwas mehr als die Hälfte der Spanne zwischen
kürzestem und längstem Zug, Anfänger nur wenige. Unter gleich langen Zügen
entscheidet der Zufall. Die Werte stehen in `REACH` in
[word-npc.mjs](../frontend/npc/word-npc.mjs).

Anfänger passen außerdem häufiger und verwenden nur Wörterbucheinträge.
Fortgeschrittene dürfen `-'a'` oder `-Hom` an ein Nomen anfügen, Experten bis zu
zwei Nomensuffixe.

## Zugsuche

`findMoves` sucht mögliche Züge und prüft Kreuzwörter gegen die Wortliste.
`selectMoves` wählt nach Stärke höchstens 20 davon aus. Der Browser schickt sie
nacheinander zur Prüfung an den Server und spielt den ersten gültigen. Kreuzwörter
müssen im Wörterbuch stehen, damit spielt der NPC vorsichtiger, als der Server
verlangt. Ist kein Zug gültig, passt er.

Die Suche läuft in einem [Worker](../frontend/npc/word-npc-worker.mjs), damit die
Oberfläche bedienbar bleibt. Die Wortliste liegt im `localStorage` und wird nur
neu geladen, wenn sie fehlt oder veraltet ist.

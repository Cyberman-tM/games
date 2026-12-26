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
| `preferences.strategy` | `tiles`: Der NPC achtet auf die Zahl der Steine statt auf Punkte. Ohne Angabe zählen Punkte. |
| `preferences.passChance` | Wahrscheinlichkeit, dass der NPC passt, obwohl er legen könnte, zum Beispiel `0.2`. Ohne Angabe nie. |
| `messages` | Chat-Texte je Ereignis, als einzelner Text oder als Liste, aus der zufällig gewählt wird. |

Ereignisse sind derzeit `pass` beim Passen und `gameWon` beim Sieg, jeweils
höchstens einmal pro NPC und Partie. Ein neues Ereignis braucht zusätzlich einen
Aufruf von `AppendNpcEventComment` in der API.

## Stärke

Die Stärke legt fest, wie nahe ein Zug am besten möglichen liegen soll: Anfänger
zielen auf etwa ein Drittel, Fortgeschrittene auf zwei Drittel, Experten auf den
besten Zug. Gemessen wird in Punkten nach dem eingestellten
[Punkteumfang](../docs/rule-code-format.md#punkteumfang), bei `strategy: "tiles"`
in gelegten Steinen. Unter gleich guten Zügen entscheidet der Zufall. Die Werte
stehen in `SHARE_OF_BEST` in [word-npc.mjs](../frontend/npc/word-npc.mjs).

Anfänger verwenden nur Wörterbucheinträge. Fortgeschrittene dürfen `-'a'` oder
`-Hom` an ein Nomen anfügen, Experten bis zu zwei Nomensuffixe.

## Zugsuche

`findMoves` sucht alle möglichen Züge samt Punkten und prüft Kreuzwörter gegen die
Wortliste. `selectMoves` wählt nach Stärke höchstens 20 davon aus. Der Browser
schickt sie nacheinander als Zug an den Server, bis dieser einen annimmt.
Kreuzwörter müssen im Wörterbuch stehen, damit spielt der NPC
vorsichtiger, als der Server verlangt. Ist kein Zug gültig, passt er. Bei
Netzfehlern und Konflikten versucht er es alle drei Sekunden erneut und passt
nach fünf Fehlversuchen, damit die Partie weitergeht.

Die Suche läuft in einem [Worker](../frontend/npc/word-npc-worker.mjs), damit die
Oberfläche bedienbar bleibt. Die Wortliste liegt im `localStorage` und wird nur
neu geladen, wenn sie fehlt oder veraltet ist.

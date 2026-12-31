# NPCs

NPCs spielen Scrabble, Scrabble Dice und Boggle. Ihre Züge und Worte sucht der Browser
des Spielführers, der Server prüft sie wie die der Spieler.

## Profile

Alle Profile stehen in [npc-catalog.json](../api/data/npc-catalog.json).
Auswählbar sind nur solche mit `isPublic: true`, derzeit chaqI' und Grobnar.
Spezies, Geschlecht und Notizen werden noch nicht angezeigt. Einige Stärken und
Notizen sind vorläufig. Jedes Profil enthält alle Felder, auch wenn sie leer sind.

| Feld | Bedeutung |
| --- | --- |
| `abilities` | Stärke je Spiel, zum Beispiel `{ "scrabble": "medium", "dice": "strong" }`. Bei `null` kann der NPC das Spiel nicht. |
| `preferences` | Vorlieben der Suche: nur Nomen oder nur Stämme, Nomensuffixe erlaubt oder nicht. Sie gelten für alle Spiele. |
| `preferences.preferredPartsOfSpeech` | Bevorzugt `noun`, `verb` oder `transitiveVerb`, ohne andere Worte auszuschließen. Sonst `[]`. |
| `preferences.verbPrefixes` | Welche [Verbpräfixe](#verbpräfixe) der NPC verwendet: `none`, `simple`, `moderate` oder `all`. |
| `preferences.strategy` | `points`: Der NPC achtet auf Punkte. `tiles`: Er achtet auf die Zahl der Steine. |
| `preferences.passChance` | Wahrscheinlichkeit, dass der NPC passt, obwohl er legen könnte, zum Beispiel `0.2`. Bei `0` nie. |
| `preferences.wrongWordChance` | Nur Boggle: Anteil der Worte, die es nicht gibt, zum Beispiel `0.3`. Bei `0` keine. |
| `preferences.thinkSeconds` | Bedenkzeit pro Zug in Sekunden, zum Beispiel `1.5`. Ein schwacher NPC kann länger brauchen als ein starker. |
| `messages` | [Chat-Texte](#chat-texte) je Sprache und Ereignis. |

`strategy`, `passChance` und `thinkSeconds` wirken bei Boggle nicht.

## Chat-Texte

Beim Hinzufügen wählt der Spielführer die Sprache des NPCs: Klingonisch (`tlh`),
Deutsch (`de`), Englisch (`en`) oder keine, dann schweigt er. Vorgeschlagen wird die
Kommunikationssprache aus dem Profil des Spielführers. Zu jeder Sprache gibt es je
Ereignis eine Liste, aus der zufällig gewählt wird. Bei `[]` schreibt der NPC nichts.

| Ereignis | Wann |
| --- | --- |
| `pass` | Der NPC passt, außer es beendet die Partie. |
| `gameWon` | Der NPC gewinnt allein. |
| `gameTied` | Der NPC teilt sich den ersten Platz. |
| `gameLost` | Der NPC verliert. Bei mehreren Verlierern schreibt nur einer, zufällig gewählt. |

Die API liest die Texte erst beim Ereignis aus dem Katalog. Neue Texte gelten deshalb
nach dem Veröffentlichen auch für NPCs, die schon in einem Raum sind. Ein neues Ereignis
braucht zusätzlich einen Aufruf von `AppendNpcEventComment` in der API.

## Stärke

Die Stärke legt fest, wie nahe ein Zug am besten möglichen liegen soll: Anfänger
zielen auf etwa ein Drittel, Fortgeschrittene auf zwei Drittel, Experten auf den
besten Zug. Gemessen wird in Punkten nach dem eingestellten
[Punkteumfang](../docs/rule-code-format.md#punkteumfang), bei `strategy: "tiles"`
in gelegten Steinen. Unter gleich guten Zügen entscheidet der Zufall, bei Dice
zuerst die größere Zahl der Würfel. Die Werte stehen in `SHARE_OF_BEST`
in [word-npc.mjs](../frontend/npc/word-npc.mjs).

Anfänger verwenden nur Wörterbucheinträge. Fortgeschrittene dürfen `-'a'` oder
`-Hom` an ein Nomen anfügen, Experten bis zu zwei Nomensuffixe.

## Verbpräfixe

Verbpräfixe sind eine Vorliebe und hängen nicht von der Stärke ab. Jede Stufe
enthält auch die Präfixe der vorherigen.

| Stufe | Für jedes Verb | Nur für transitive Verben |
| --- | --- | --- |
| `simple` | `jI-`, `bI-`, `ma-`, `yI-` | `vI-`, `Da-`, `qa-` |
| `moderate` | `Su-`, `pe-` | `wI-`, `DI-`, `bo-`, `lu-`, `cho-`, `mu-`, `Du-`, `HI-` |
| `all` | | `nu-`, `ju-`, `tu-`, `che-`, `Sa-`, `pI-`, `re-`, `lI-`, `nI-`, `gho-`, `tI-` |

Die NPCs beachten damit mehr als die
[Wortprüfung](../docs/word-validation.md#ableitungen), die jedes Präfix an jedem
Verb erlaubt. Die Gruppen stehen in `VERB_PREFIX_GROUPS` in
[word-npc.mjs](../frontend/npc/word-npc.mjs).

## Zugsuche

`findMoves` sucht alle möglichen Züge samt Punkten und prüft Kreuzwörter gegen die
Wortliste. `selectMoves` wählt nach Stärke höchstens 20 davon aus. Der Browser
schickt sie nacheinander als Zug an den Server, bis dieser einen annimmt.
Kreuzwörter müssen im Wörterbuch stehen, damit spielt der NPC
vorsichtiger, als der Server verlangt. Ist kein Zug gültig, passt er. Bei
Netzfehlern und Konflikten versucht er es alle drei Sekunden erneut und passt
nach fünf Fehlversuchen, damit die Partie weitergeht.

### Scrabble Dice

Dice hat eine eigene Suche in [dice-npc.mjs](../frontend/npc/dice-npc.mjs). Sie
probiert alle Anordnungen der höchstens drei Würfel durch. Vorlieben, Suffixe und
Stärke wirken wie bei Scrabble. Einen Abzug für einen eingeschlossenen Vokal
rechnet sie ein, verbotene Züge lässt sie aus. Verlangt die Regel für das erste Wort
alle Würfel, sucht sie nur solche Züge. Findet der NPC keinen Zug, wirft er
Würfel mit Trefoil neu und passt erst, wenn keiner mehr eines zeigt.

### Boggle

Die Suche steht in [boggle-npc.mjs](../frontend/npc/boggle-npc.mjs). Alle Worte zu finden
wäre leicht, deshalb wird der NPC absichtlich gebremst:

| Stärke | Worte pro Minute | Höchstens dieser Anteil der bekannten Worte | Wortwert bis |
| --- | ---: | ---: | --- |
| Anfänger | 2,5 | 30 % | 35 % des besten Worts |
| Fortgeschritten | 4 | 45 % | 65 % des besten Worts |
| Experte | 7 | 60 % | ohne Grenze |

- **Wortwert:** Wertvollere Worte findet der NPC nicht. Worte bis vier Punkte sieht jeder,
  sonst ginge ein Anfänger bei schlechten Würfeln leer aus.
- **Tempo:** Es schwankt pro Durchgang um bis zu ein Viertel. Die Worte kommen über den
  Durchgang verteilt. Endet er früher, fehlen die restlichen.
- **Vorlieben:** Bevorzugte Wortarten findet er dreimal so leicht. Präfixe und Suffixe
  verwendet er nur, wenn die Regel **Ableitungen erlauben** gilt.
- **Falsche Worte:** Er nimmt ein Wort, das er kennt, und vertauscht einen Buchstaben. Es
  geht mit den Würfeln, steht aber nicht im Wörterbuch. Sind Ableitungen erlaubt, kann
  zufällig doch ein gültiges Wort herauskommen.

Die Worte stehen schon zu Beginn fest und hängen nur von Partie, Durchgang und NPC ab. Lädt
der Spielführer die Seite neu, geht es deshalb gleich weiter. Der Browser schickt alle fünf
Sekunden, was bis dahin gefunden ist.

### Worker und Wortliste

Die Suche läuft in einem [Worker](../frontend/npc/word-npc-worker.mjs), damit die
Oberfläche bedienbar bleibt. Die Wortliste liegt im `localStorage` und wird nur
neu geladen, wenn sie fehlt oder veraltet ist. Sie nennt zu jedem Wort die
[Verwendung](../BACKEND_CONTRACT.md#npcs) als Nomen, transitives oder
intransitives Verb.

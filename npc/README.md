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
| `id` | Eindeutige Kennung, bleibt für immer gleich. |
| `isPublic` | `true`: Der Spielführer kann den NPC auswählen. |
| `name`, `nameEn` | Name im Spiel und in der englischen Auswahl. |
| `species`, `gender`, `notes` | Beschreibung, noch nicht im Spiel sichtbar. |
| `avatar` | Bild, zum Beispiel `{ "type": "image", "url": "assets/avatars/chaqi.jpg" }`. Die Datei liegt in `frontend/assets/avatars/`. |
| `abilities` | Stärke je Spiel, zum Beispiel `{ "scrabble": "medium", "dice": "strong" }`. Bei `null` kann der NPC das Spiel nicht. |
| `preferences` | Vorlieben der Suche. Sie gelten für alle Spiele. |
| `preferences.words` | Grundwortschatz: `all` (das ganze Wörterbuch), `stems` (Nomen und Verben), `nouns` oder `verbs`. |
| `preferences.preferredPartsOfSpeech` | Bevorzugt `noun`, `verb` oder `transitiveVerb`. Bei Scrabble und Dice legt er andere Worte nur, wenn kein bevorzugtes geht. Sonst `[]`. |
| `preferences.verbPrefixes`, `verbSuffixes`, `nounSuffixes` | Welche [Ableitungen](#ableitungen) der NPC bildet, jeweils `none`, `simple`, `moderate` oder `all`. |
| `preferences.maxSuffixes` | Wie viele Suffixe ein Wort höchstens bekommt, `1` bis `3`. |
| `preferences.derivedChance` | Wie oft der NPC eine Ableitung legt, `0` bis `1`, siehe [Häufigkeit](#häufigkeit). |
| `preferences.strategy` | `points`: Der NPC achtet auf Punkte. `tiles`: Er achtet auf die Zahl der Steine. |
| `preferences.passChance` | Wahrscheinlichkeit, dass der NPC passt, obwohl er legen könnte, zum Beispiel `0.2`. Bei `0` nie. |
| `preferences.wrongWordChance` | Nur Boggle: Anteil der Worte, die es nicht gibt, zum Beispiel `0.3`. Bei `0` keine. |
| `preferences.thinkSeconds` | Bedenkzeit pro Zug in Sekunden, zum Beispiel `1.5`. Ein schwacher NPC kann länger brauchen als ein starker. |
| `messages` | [Chat-Texte](#chat-texte) je Sprache und Ereignis. |

`strategy`, `passChance` und `thinkSeconds` wirken bei Boggle nicht.

Stärken und Vorlieben werden beim Hinzufügen übernommen. Änderungen gelten für NPCs, die
schon in einem Raum sind, erst nach Entfernen und neuem Hinzufügen.

### Ein Profil einrichten

Alle Profile brauchen genau dieselben Felder. Vorlage mit den zulässigen Werten:

```json
{
  "id": "beispiel",
  "isPublic": false,
  "name": "Beispiel",
  "nameEn": "Example",
  "species": "Klingone",
  "gender": "female",
  "notes": "Kurze Beschreibung des Charakters.",
  "avatar": { "type": "image", "url": "assets/avatars/beispiel.jpg" },
  "preferences": {
    "strategy": "points",
    "passChance": 0.1,
    "wrongWordChance": 0.1,
    "thinkSeconds": 2,
    "words": "all",
    "preferredPartsOfSpeech": [],
    "verbPrefixes": "simple",
    "verbSuffixes": "none",
    "nounSuffixes": "simple",
    "maxSuffixes": 1,
    "derivedChance": 0.3
  },
  "abilities": { "scrabble": "medium", "dice": "easy", "boggle": null },
  "messages": {
    "tlh": { "gameWon": [], "gameTied": [], "gameLost": [], "pass": [] },
    "de": { "gameWon": [], "gameTied": [], "gameLost": [], "pass": [] },
    "en": { "gameWon": [], "gameTied": [], "gameLost": [], "pass": [] }
  }
}
```

Beim Einstellen hilft diese Trennung:

- **Wie gut spielt er?** `abilities`, dazu `passChance` und bei Boggle `wrongWordChance`.
- **Was kennt er?** `words`, die drei Ableitungsstufen und `maxSuffixes`.
- **Was mag er?** `preferredPartsOfSpeech`, `derivedChance` und `strategy`.
- **Wie wirkt er?** `thinkSeconds`, `messages` und das Bild.

Darauf ist zu achten:

- Ohne Ableitungsstufen (`none`) hat `derivedChance` keine Wirkung, bei `derivedChance: 0`
  legt der NPC fast nie eine Ableitung.
- `words: "nouns"` passt nicht zu Verbstufen, `words: "verbs"` nicht zu `nounSuffixes`. Sie
  bleiben dann ohne Wirkung. Ausnahme: Nomensuffixe nach `-wI'` und `-ghach`.
- Mehr Ableitungen machen einen NPC auch stärker, weil er mehr und längere Züge findet.
- Chat-Texte haben höchstens 500 Zeichen.
- Ein Spiel bleibt `null`, bis der NPC dort auftreten soll.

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

Welche Worte ein NPC kennt, hängt nicht von der Stärke ab, sondern nur von den Vorlieben.

## Ableitungen

Präfixe und Suffixe sind nach Gebräuchlichkeit in Stufen geteilt. Jede Stufe enthält auch
die vorherige. Abgeleitet wird nur von Worten aus dem Grundwortschatz: Mit `words: "nouns"`
bildet ein NPC keine Verbformen.

| Stufe | Präfixe für jedes Verb | Präfixe nur für transitive Verben |
| --- | --- | --- |
| `simple` | `jI-`, `bI-`, `ma-`, `yI-` | `vI-`, `Da-`, `qa-` |
| `moderate` | `Su-`, `pe-` | `wI-`, `DI-`, `bo-`, `lu-`, `cho-`, `mu-`, `Du-`, `HI-` |
| `all` | | `nu-`, `ju-`, `tu-`, `che-`, `Sa-`, `pI-`, `re-`, `lI-`, `nI-`, `gho-`, `tI-` |

| Stufe | Verbsuffixe | Nomensuffixe |
| --- | --- | --- |
| `simple` | `-be'`, `-qu'`, `-pu'`, `-taH`, `-laH`, `-choH`, `-nIS`, `-'a'`, `-wI'` | `-mey`, `-wIj`, `-lIj`, `-Daq` |
| `moderate` | `-moH`, `-lu'`, `-'egh`, `-chuq`, `-Ha'`, `-Qo'`, `-qang`, `-qa'`, `-ta'`, `-lI'`, `-chu'`, `-bej`, `-law'`, `-DI'`, `-chugh`, `-mo'`, `-meH`, `-bogh`, `-pa'`, `-vIS` | `-Daj`, `-maj`, `-raj`, `-chaj`, `-vam`, `-vetlh`, `-vaD`, `-vo'`, `-mo'`, `-'e'`, `-'a'`, `-Hom` |
| `all` | `-rup`, `-beH`, `-vIp`, `-luH`, `-la'`, `-ba'`, `-neS`, `-jaj`, `-ghach` | `-qoq`, `-Hey`, `-na'`, `-oy` |

Nach `-wI'` und `-ghach` können Nomensuffixe folgen, wenn `maxSuffixes` es zulässt.

Die Nomensuffixe `-pu'`, `-Du'`, `-wI'`, `-lI'`, `-ma'` und `-ra'` fehlen absichtlich. Sie
passen nur zu Wesen oder Körperteilen, und die Wortliste sagt nicht, welche Nomen das sind.

Die NPCs beachten mehr Grammatik als die
[Wortprüfung](../docs/word-validation.md#ableitungen), die jedes Affix an jedem passenden
Stamm erlaubt:

- **Objekt:** `-moH` macht jedes Verb transitiv. `-'egh` und `-chuq` brauchen ein transitives
  Verb und ein Präfix ohne Objekt, `-chuq` außerdem eines in der Mehrzahl.
- **Unbestimmtes Subjekt:** `-lu'`, `-la'` und `-luH` gehen nur ohne Präfix oder mit `vI-`,
  `Da-`, `wI-`, `bo-` und `lu-`.
- **Befehle:** Sie werden mit `-Qo'` verneint, nie mit `-be'`, und haben keine Nebensatzsuffixe.
- **Einzelne Suffixe:** `-vIS` nur mit `-taH`, `-jaj` nie mit `-pu'`, `-ta'`, `-taH` oder `-lI'`,
  `-ghach` nie direkt am Stamm, `-wI'` und `-ghach` nie mit Präfix.

Stufen und Regeln stehen in [word-forms.mjs](../frontend/npc/word-forms.mjs).

### Häufigkeit

Es gibt viel mehr Ableitungen als Grundworte. Ohne Bremse würde ein NPC in Scrabble fast nur
Ableitungen legen. `derivedChance` bestimmt deshalb vor jedem Zug per Zufall, ob er eine
Ableitung oder ein Wort aus dem Grundwortschatz sucht: Bei `0.4` ist es in etwa 40 % der Züge
eine Ableitung. Geht kein Zug der gewünschten Art, nimmt er einen der anderen. Bei Dice sind
Ableitungen wegen der wenigen Würfel deshalb seltener als eingestellt. Erst danach wirken
bevorzugte Wortarten und Stärke. Bei Boggle entscheidet der Wert für jedes gefundene Wort.

## Zugsuche

`findMoves` sucht alle möglichen Züge samt Punkten und prüft Kreuzwörter gegen die
Wortliste. `selectMoves` wählt nach Stärke höchstens 20 davon aus. Der Browser
schickt sie nacheinander als Zug an den Server, bis dieser einen annimmt.
Kreuzwörter müssen im Wörterbuch stehen, damit spielt der NPC
vorsichtiger, als der Server verlangt. Bei Ableitungen darf höchstens ein Konsonant
vom Brett kommen, damit die Suche schnell bleibt. Ist kein Zug gültig, passt er. Bei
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

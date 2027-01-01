# NPCs

NPCs spielen Scrabble, Scrabble Dice und Boggle. Ihre Züge und Worte sucht der Browser
des Spielführers, der Server prüft sie wie die der Spieler.

## Profile

Alle Profile stehen in [npc-catalog.json](../api/data/npc-catalog.json).
Auswählbar sind nur solche mit `isPublic: true`, derzeit alle sieben. Sie spielen alle drei Spiele.
Spezies, Geschlecht, Notizen und Persönlichkeit werden noch nicht angezeigt.
Jedes Profil enthält alle Felder, auch wenn sie leer sind.

| NPC | Charakter | Scrabble | Dice | Boggle |
| --- | --- | --- | --- | --- |
| chaqI' | Gebildete Expertin, kennt das ganze Wörterbuch | Experte | Experte | Experte |
| qItar | Ruhige Beobachterin mit breitem Wissen | Fortgeschritten | Fortgeschritten | Fortgeschritten |
| Qorvaq | Humorvoll, liebt Präfixe und Suffixe | Fortgeschritten | Experte | Fortgeschritten |
| Grobnar | Einfacher Wortschatz, will Steine loswerden | Anfänger | Anfänger | Anfänger |
| Qa'lon | Impulsiv, legt schnell, mag Waffen und Verben | Anfänger | Fortgeschritten | Fortgeschritten |
| tIlaq | Herausfordernd, mag Waffen und Nomen | Fortgeschritten | Fortgeschritten | Fortgeschritten |
| tIvar | Geduldige Strategin | Experte | Fortgeschritten | Fortgeschritten |

| Feld | Bedeutung |
| --- | --- |
| `id` | Eindeutige Kennung, bleibt für immer gleich. Von ihr hängt auch ab, welche Worte der NPC kennt. |
| `isPublic` | `true`: Der Spielführer kann den NPC auswählen. |
| `name`, `nameEn` | Name im Spiel und in der englischen Auswahl. |
| `species`, `gender`, `notes` | Kurze Beschreibung, noch nicht im Spiel sichtbar. |
| `personality` | Ausführliche Persönlichkeit, ein Eintrag je Absatz. Grundlage für Vorlieben und neue Chat-Texte, das Spiel wertet sie nicht aus. |
| `avatar` | Bild, zum Beispiel `{ "type": "image", "url": "assets/avatars/chaqi.jpg" }`. Die Datei liegt in `frontend/assets/avatars/`. |
| `abilities` | Stärke je Spiel, zum Beispiel `{ "scrabble": "medium", "dice": "strong" }`. Bei `null` kann der NPC das Spiel nicht. |
| `preferences` | Vorlieben der Suche. Sie gelten für alle Spiele. |
| `preferences.words` | Wortarten im Grundwortschatz: `all` (alle), `stems` (Nomen und Verben), `nouns` oder `verbs`. |
| `preferences.vocabularyCoverage` | Anteil des Wörterbuchs, den der NPC kennt, `0` bis `1`, siehe [Wortschatz](#wortschatz). |
| `preferences.knownTags` | [Themen](#themen), deren Worte er immer kennt, zum Beispiel `["klcp1", "weap"]`. |
| `preferences.favoriteTags` | Lieblingsthemen, zum Beispiel `["weap"]`. Sonst `[]`. |
| `preferences.favoriteChance` | Wie oft der NPC ein Wort aus den Lieblingsthemen sucht, `0` bis `1`. |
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
  "personality": ["Erster Absatz.", "Zweiter Absatz."],
  "avatar": { "type": "image", "url": "assets/avatars/beispiel.jpg" },
  "preferences": {
    "strategy": "points",
    "passChance": 0.1,
    "wrongWordChance": 0.1,
    "thinkSeconds": 2,
    "words": "all",
    "vocabularyCoverage": 0.25,
    "knownTags": ["klcp1", "food"],
    "favoriteTags": ["food"],
    "favoriteChance": 0.3,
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
- **Was kennt er?** `words`, `vocabularyCoverage`, `knownTags`, die drei Ableitungsstufen und `maxSuffixes`.
- **Was mag er?** `favoriteTags`, `favoriteChance`, `preferredPartsOfSpeech`, `derivedChance` und `strategy`.
- **Wie wirkt er?** `thinkSeconds`, `messages` und das Bild.

Darauf ist zu achten:

- Ohne Ableitungsstufen (`none`) hat `derivedChance` keine Wirkung, bei `derivedChance: 0`
  legt der NPC fast nie eine Ableitung.
- `words: "nouns"` passt nicht zu Verbstufen, `words: "verbs"` nicht zu `nounSuffixes`. Sie
  bleiben dann ohne Wirkung. Ausnahme: Nomensuffixe nach `-wI'` und `-ghach`.
- Ein Lieblingsthema gehört auch in `knownTags`. Sonst kennt der NPC davon nur so viele
  Worte wie vom übrigen Wörterbuch.
- `vocabularyCoverage` wirkt vor allem zwischen `0` und `0.5`. Darüber merkt man kaum noch
  einen Unterschied. Bei `1` hat `knownTags` keine Wirkung.
- Mehr Ableitungen machen einen NPC auch stärker, weil er mehr und längere Züge findet.
- Chat-Texte haben höchstens 500 Zeichen und passen zur `personality`.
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

Die klingonischen Texte sind noch unvollständig, einige NPCs schweigen in dieser Sprache deshalb
oft oder immer. Entwürfe stehen in [klingonische-texte.md](klingonische-texte.md). Sie kommen erst
nach einer sprachlichen Prüfung in den Katalog.

## Stärke

Die Stärke legt fest, wie nahe ein Zug am besten möglichen liegen soll: Anfänger
zielen auf etwa ein Drittel, Fortgeschrittene auf zwei Drittel, Experten auf den
besten Zug. Gemessen wird in Punkten nach dem eingestellten
[Punkteumfang](../docs/rule-code-format.md#punkteumfang), bei `strategy: "tiles"`
in gelegten Steinen. Unter gleich guten Zügen entscheidet der Zufall, bei Dice
zuerst die größere Zahl der Würfel. Die Werte stehen in `SHARE_OF_BEST`
in [word-npc.mjs](../frontend/npc/word-npc.mjs).

Welche Worte ein NPC kennt, hängt nicht von der Stärke ab, sondern nur von den Vorlieben.

## Wortschatz

Ein NPC kennt alle Worte aus `knownTags` und vom übrigen Wörterbuch den Anteil
`vocabularyCoverage`. `words` schränkt danach auf Wortarten ein.

- Die Auswahl wird aus `id` und Wort berechnet. Derselbe NPC kennt deshalb in jeder Partie und
  in jedem Spiel dieselben Worte, zwei NPCs kennen verschiedene.
- Ein höherer Wert ergänzt Worte, ohne bekannte zu entfernen. Neue Worte im Wörterbuch sind
  ohne weiteres Zutun dabei.
- Gleich geschriebene Worte kennt er alle oder keines.
- Ableitungen bildet er nur von bekannten Worten. So kann er auch auf ein Wort kommen, das er
  als Eintrag im Wörterbuch nicht kennt.
- Kreuzwörter prüft er gegen das ganze Wörterbuch, sonst fände er kaum Züge.

Zur Einordnung, gemessen in Scrabble mit sieben Steinen und nur mit Grundworten:

| Wortschatz | Worte | Mögliche Worte pro Zug | Punkte des besten Zugs |
| --- | ---: | ---: | ---: |
| nur `klcp1` | 482 | 47 | 6,6 |
| `klcp1` und 25 % | 1447 | 90 | 9,0 |
| `klcp1` und 50 % | 2432 | 136 | 9,6 |
| ganzes Wörterbuch | 4283 | 222 | 9,9 |

### Themen

Die Kennzeichen stammen aus dem Wörterbuch und gelten für `knownTags` und `favoriteTags`.
Die meisten Worte haben keines.

| Kennzeichen | Bedeutung | Legbare Worte |
| --- | --- | ---: |
| `klcp1` | Grundwortschatz der ersten Stufe des Klingon Language Certification Program | 482 |
| `being` | Wesen | 294 |
| `place` | Orte | 292 |
| `terran` | Irdisches | 286 |
| `body` | Körperteile | 156 |
| `anim` | Tiere | 135 |
| `slang` | Umgangssprache | 88 |
| `food` | Essen und Trinken | 63 |
| `weap` | Waffen | 51 |
| `archaic` | Alte Worte | 28 |
| `reg` | Dialekt | 22 |

`favoriteChance` bestimmt vor jedem Zug per Zufall, ob der NPC gezielt ein Wort aus seinen
Lieblingsthemen sucht. Ableitungen solcher Worte zählen mit. Geht keines, legt er ein anderes.
Bei Boggle entscheidet der Wert für jedes gefundene Wort. Bei kleinen Themen wiederholen sich
die Worte schnell. Die Liste der Kennzeichen steht in `WordTags` in
[KlingonDictionary.cs](../api/KlingonDictionary.cs), die Auswahl der Worte in
[vocabulary.mjs](../frontend/npc/vocabulary.mjs).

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
| `simple` | `-be'`, `-qu'`, `-pu'`, `-taH`, `-laH`, `-choH`, `-nIS`, `-'a'`, `-wI'` | `-mey`, `-pu'`, `-Du'`, `-wIj`, `-lIj`, `-wI'`, `-lI'`, `-Daq` |
| `moderate` | `-moH`, `-lu'`, `-'egh`, `-chuq`, `-Ha'`, `-Qo'`, `-qang`, `-qa'`, `-ta'`, `-lI'`, `-chu'`, `-bej`, `-law'`, `-DI'`, `-chugh`, `-mo'`, `-meH`, `-bogh`, `-pa'`, `-vIS` | `-Daj`, `-maj`, `-raj`, `-ma'`, `-ra'`, `-chaj`, `-vam`, `-vetlh`, `-vaD`, `-vo'`, `-mo'`, `-'e'`, `-'a'`, `-Hom` |
| `all` | `-rup`, `-beH`, `-vIp`, `-luH`, `-la'`, `-ba'`, `-neS`, `-jaj`, `-ghach` | `-qoq`, `-Hey`, `-na'`, `-oy` |

Nach `-wI'` und `-ghach` können Nomensuffixe folgen, wenn `maxSuffixes` es zulässt.

Die Mehrzahl richtet sich nach dem Nomen: `-pu'` für Wesen, `-Du'` für Körperteile, `-mey` für
alles andere. Ebenso der Besitz: `-wI'`, `-lI'`, `-ma'` und `-ra'` für Wesen, `-wIj`, `-lIj`,
`-maj` und `-raj` für alles andere. Nach dem Verbsuffix `-wI'` geht beides, aber nicht gemischt.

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

### Suchdauer

Die Ableitungen mit drei Suffixen kosten am meisten Zeit: rund 112.000 Kombinationen bei chaqI'.
Gemessen auf einem PC in Scrabble mit sieben Steinen:

| NPC | Meist | 90 % der Züge unter | Längste Suche |
| --- | ---: | ---: | ---: |
| chaqI' | 0,4 s | 0,9 s | 4,6 s |
| Qorvaq | 0,3 s | 0,7 s | 2,1 s |

Lange dauert nur der erste Zug auf leerem Brett, weil dort jedes Wort überall liegen könnte. Die
Suche läuft während der Bedenkzeit. Nach 30 Sekunden bricht der Browser sie ab.

### Worker und Wortliste

Die Suche läuft in einem [Worker](../frontend/npc/word-npc-worker.mjs), damit die
Oberfläche bedienbar bleibt. Die Wortliste liegt im `localStorage` und wird nur
neu geladen, wenn sie fehlt oder veraltet ist. Sie nennt zu jedem Wort die
[Verwendung](../BACKEND_CONTRACT.md#npcs) als Nomen, transitives oder
intransitives Verb und zu jedem [Thema](#themen) die Worte.

## Mögliche Erweiterungen

Diese Eigenschaften stehen in den Persönlichkeiten, die Suche kann sie aber noch nicht abbilden:

- **Qa'lon, Impulsivität:** Kurze Bedenkzeit und geringe Stärke in Scrabble deuten sie nur an.
  Gesucht werden trotzdem alle Züge. Er könnte stattdessen einen der ersten brauchbaren nehmen.
- **qItar, Offensive nach Lage:** Die Stärke ist fest. Sie könnte sich nach dem Spielstand richten,
  etwa bei Rückstand oder gegen Ende der Partie.
- **tIvar, defensive Strategie:** Bewertet wird nur der eigene Zug. Für eine Verteidigung müsste die
  Suche auch zählen, welche Anschlüsse ein Zug den anderen öffnet. Damit könnte sie in Scrabble trotz
  des kleineren Wortschatzes besser werden als chaqI'.

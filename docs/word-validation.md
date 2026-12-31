# Klingonische Wortprüfung

Die Azure-API bildet waagerechte und senkrechte Wörter
aus Brett und neu gelegten Steinen. Jeder neu gelegte Stein muss zu
mindestens einem dieser Wörter gehören. Die Wortprüfung verwendet das
vollständige Wort und ist unabhängig vom
[Punkteumfang](rule-code-format.md#punkteumfang). Die Prüfung gilt für
Wortzüge in Scrabble und Scrabble Dice sowie für das Starterwort
in normalem Scrabble. Bei [Boggle](boggle.md) gelten ohne die Regel **Ableitungen
erlauben** nur Wörter aus der Wortdatenbank.

## Normalisierung

Die Prüfung zählt klingonische Lautzeichen mithilfe der internen
Xifan-Hol-Normalform. Anzeige und Wörterbuchabfrage verwenden die
ursprüngliche Schreibweise.

| Okrandianisch | Xifan Hol |
| --- | --- |
| `ch` | `c` |
| `gh` | `g` |
| `ng` | `f` |
| `tlh` | `x` |
| `q` / `Q` | `k` / `q` |
| `D` / `H` / `I` / `S` | `d` / `h` / `i` / `s` |
| `'` | `z` |

## Zulassung

- Unter zwei Lautzeichen scheidet eine Folge aus.
- Die exakten Schreibweisen in der Ausnahmeliste sind erlaubt, auch wenn Wörterbuchtreffer oder zulässige Silben fehlen.
  Aktuelle Beispiele sind `qIrq`, `pIqarD` und `'oqranD`.
  [Ausnahmeliste](../api/data/word-exceptions.json)
- Wörter aus der Wortdatenbank gelten in exakter Schreibweise. `Do` und
  `cha` sind Treffer. `cha` besteht aus `ch` und `a`.
- Ableitungen gelten, wenn ein Stamm aus der Datenbank mit erlaubten
  Affixen kombiniert wird.
- Alles andere wird abgelehnt. `QIng` hat zum Beispiel eine zulässige
  Silbe, ist aber kein bekanntes Wort.

## Ableitungen

Die Affixe stehen in [word-affixes.json](../api/data/word-affixes.json).
Jede innere Liste ist eine Suffixklasse. Aus jeder Klasse ist höchstens ein
Suffix erlaubt, und die Reihenfolge der Klassen ist fest.

- Nomen: Stamm und Nomensuffixe, zum Beispiel `tlhInganpu'`.
- Verben: optionales Präfix, Stamm und Verbsuffixe, zum Beispiel `jIyaj`.
  `be'` und `qu'` dürfen nach dem Stamm und nach den Suffixklassen vor den
  Schlusssuffixen stehen, `Ha'` nur direkt nach dem Stamm und `Qo'` nur vor
  einem Schlusssuffix oder am Ende.
- Nach `wI'` und `ghach` folgen Nomensuffixe, zum Beispiel `SuvwI'pu'`.
- Adjektivisch verwendete Verben können ein Nomensuffix der letzten
  Klasse tragen, zum Beispiel `tInDaq`.
- Pronomen können Verbsuffixe tragen, Zahlen `DIch` oder `logh`.

Nicht geprüft wird, ob ein Affix inhaltlich passt, etwa `pu'` nur für
sprachfähige Wesen oder ein Präfix nur bei passendem Objekt. Zusammengesetzte
Nomen und Zahlen gelten nur, wenn sie in der Datenbank stehen.

## Anzeige in der Historie

Die Historie zeigt zu jedem gelegten Wort die Übersetzung und verlinkt das
Klingon-Wiki. Ableitungen zerlegt sie in ihre Teile und verlinkt den Stamm:
`qalegh` erscheint als `qa- (ich-dich) + legh (sehen)`. Lässt sich ein Wort
verschieden zerlegen, stehen höchstens drei Lesarten untereinander, die mit den
wenigsten Teilen zuerst. Steht ein Wort selbst im Wörterbuch, zeigt sie nur
diesen Eintrag. Ob eine Lesart inhaltlich passt, prüft sie nicht.

## Fehlermeldung

Das Silbenmuster entscheidet nur, welche Meldung ein abgelehntes Wort
erhält. Bei zulässigen Silben lautet sie `unknown_word`, sonst
`invalid_word_form` oder `invalid_w_coda`.

Für normale Silben gelten `KV`, `KVK`, `KVrgh`, `KVw'` und `KVy'`.
`K` steht für ein Konsonantenlautzeichen und `V` für einen Vokal.
Die drei Cluster werden am Silbenende erkannt. Nach `o` und `u`
scheiden `w` und `w'` als Silbenende aus. Eine Folge wie `uw` ist
zulässig, wenn das `w` die nächste Silbe beginnt und die restliche
Silbenstruktur stimmt. Bei `ruw` schließt das `w` die Silbe ab.
`ruwanDa` lässt sich als `ru.wan.Da` zerlegen.
Wenn nur das verbotene Silbenende die Prüfung
scheitern lässt, meldet der Server `invalid_w_coda`. Für das
Liebkosungssuffix `-oy` gibt es keine besondere Ausnahme im Parser.

## Sprachliche Grundlage

Klingonisch hat 21 Konsonanten und fünf Vokale. `ch`, `gh`, `ng` und `tlh` sind
je ein Laut:

```text
b ch D gh H j l m n ng p q Q r S t tlh v w y '
a e I o u
```

Silben beginnen mit genau einem Konsonanten, gefolgt von einem Vokal. Einzige
Ausnahme ist das Liebkosungssuffix `-oy`. Cluster aus mehreren Konsonanten gibt
es nur am Silbenende: `rgh`, `w'` und `y'`. Treffen Konsonanten an einer
Silbengrenze aufeinander, wie in `maHpIn`, ist das kein Cluster.

Quellen: [Konsonanten](https://klingon.wiki/bin/view/De/Konsonant),
[Vokale](https://klingon.wiki/bin/view/De/Vokal) und
[Phonologie](https://klingon.wiki/bin/view/De/Phonologie) im Klingon-Wiki sowie
die [Wortliste des Klingon Language Institute](https://www.kli.org/about-klingon/new-klingon-words/y/).

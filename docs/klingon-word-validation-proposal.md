# Klingonische Wortprüfung

Die Azure-API bildet waagerechte und senkrechte Wörter
aus Brett und neu gelegten Steinen. Jeder neu gelegte Stein muss zu
mindestens einem dieser Wörter gehören. Die Wortprüfung verwendet das
vollständige Wort und ist unabhängig vom
[Punkteumfang](rule-code-format.md#punkteumfang). Die Prüfung gilt für
Wortzüge in Scrabble und Scrabble Dice sowie für das Starterwort
in normalem Scrabble. Die
[Phonologie-Notizen](klingon-phonology-notes.md) liefern die sprachliche
Grundlage.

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

Grammatik über die Affixfolge hinaus und Bedeutung bewertet die Prüfung nicht.
Ein versioniertes Spielwörterbuch ist eine weiterführende Aufgabe.

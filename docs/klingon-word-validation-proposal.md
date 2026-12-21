# Klingonische Wortprüfung

Azure-API und lokaler Testserver bilden waagerechte und senkrechte Wörter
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
- Beide Backends erlauben die exakten Schreibweisen in der gemeinsamen
  Ausnahmeliste, auch wenn Wörterbuchtreffer oder zulässige Silben fehlen.
  Aktuelle Beispiele sind `qIrq`, `pIqarD` und `'oqranD`.
  [Ausnahmeliste](../api/data/word-exceptions.json)
- Bei genau zwei Lautzeichen verlangen beide Backends einen exakten Treffer
  der Originalschreibweise in der Wortdatenbank. `Do` und `cha` sind Treffer.
  `cha` besteht aus `ch` und `a`.
- Ab drei Lautzeichen genügt eine vollständige Zerlegung in zulässige
  Silben.
  Wörterbuchtreffer sind in diesem Prüfpfad Zusatzinformationen.

Für normale Silben gelten `KV`, `KVK`, `KVrgh`, `KVw'` und `KVy'`.
`K` steht für ein Konsonantenlautzeichen und `V` für einen Vokal.
Die drei Cluster werden am Silbenende erkannt. Nach `o` und `u`
scheiden `w` und `w'` als Silbenende aus. Eine Folge wie `uw` ist
zulässig, wenn das `w` die nächste Silbe beginnt und die restliche
Silbenstruktur stimmt. Bei `ruw` schließt das `w` die Silbe ab.
`ruwanDa` lässt sich als `ru.wan.Da` zerlegen und wird akzeptiert.
Wenn nur das verbotene Silbenende die Prüfung
scheitern lässt, meldet der Server `invalid_w_coda`. Für das
Liebkosungssuffix `-oy` gibt es keine besondere Ausnahme im Parser.

Der lokale Server probiert mögliche Silbenenden rekursiv.
Azure verwendet einen regulären Ausdruck für dieselben Silbenmuster.
Die Prüfung bewertet die Form eines Worts. Grammatik, Bedeutung und
Zulassung abgeleiteter Formen in einem versionierten Spielwörterbuch
sind weiterführende Aufgaben.

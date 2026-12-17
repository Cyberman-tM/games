# Vorschlag: Vorprüfung klingonischer Wörter

> Arbeitsvorschlag, keine beschlossene Spielregel. Die Prüfung kann Wörter
> syntaktisch auffällig machen, aber kein Wörterbuch ersetzen.

## Prüfstufen

Ein gelegtes Wort sollte schrittweise geprüft werden:

1. Die Folge wird in die bekannten Lautzeichen zerlegt. `ch`, `gh`, `ng` und
   `tlh` werden dabei jeweils als ein Konsonant behandelt.
2. Das Wort wird in eine oder mehrere Silben zerlegt.
3. Jede Silbe muss einem erlaubten Muster entsprechen.
4. Sonderfälle und ausdrücklich gepflegte Ausnahmen werden geprüft.
5. Erst danach entscheidet ein Wörterbuch, ob das Wort tatsächlich gültig ist.

## Vorläufige Silbenmuster

Für eine normale Silbe gelten zunächst diese Formen:

```text
KV
KVK
KVrgh
KVw'
KVy'
```

`K` steht für einen einzelnen Konsonantenlaut und `V` für einen Vokal. Die
Mehrzeichen-Konsonanten werden nicht weiter zerlegt.
Die Cluster `rgh`, `w'` und `y'` dürfen nur innerhalb derselben Silbe erkannt
werden. Eine Konsonantenfolge an einer Silbengrenze ist kein Cluster.

Zusätzlich gilt:

- `oy` ist nur als besonderes Liebkosungssuffix erlaubt.
- `w` darf nicht auf `o` oder `u` folgen.
- Die dokumentierten Sonderfälle `Kow`, `Kuw`, `Kow'` und `Kuw'` müssen als
  explizite Ausnahmen beziehungsweise Negativregeln behandelt werden, bis die
  genaue grammatische Bedeutung geklärt ist.
- `qIrq` und `pIqarD` werden als bekannte Eigennamen-Ausnahmen geführt.

## Algorithmischer Ansatz

Die aktive Vorprüfung verwendet einen Parser mit Rücksprungmöglichkeiten
(Frontend und lokaler Server); das Azure-Backend verwendet dieselben
vorläufigen Muster als serverseitige Sicherheitsprüfung. Eine Lautfolge kann
an mehreren Stellen unterschiedlich segmentiert werden:

- Vokalpositionen bestimmen und mögliche Silbenenden prüfen.
- Zuerst die längsten Konsonantencluster (`rgh`, `w'`, `y'`) behandeln.
- Danach die normalen `KVK`- und `KV`-Varianten versuchen.
- Eine Folge akzeptieren, sobald sie vollständig in gültige Silben zerlegt
  werden kann und keine Sonderregel verletzt.

## Grenzen der Vorprüfung

Diese Regeln erkennen nur formale Unmöglichkeiten. Sie können nicht sicher
entscheiden, ob ein Wort im Klingonischen tatsächlich existiert, grammatisch
korrekt flektiert ist oder im konkreten Spielwörterbuch zugelassen wird.
Deshalb sollte die endgültige Zugprüfung zusätzlich ein versioniertes
Wörterbuch verwenden.

Die allgemeine Mindestlänge von drei Laut-/Buchstabensteinen bleibt eine
separate Spielregel. Die zugelassenen kurzen Wörter `Do` und `cha` bleiben
Ausnahmen in der zentralen Ausnahmetabelle und sind in der aktiven Prüfung
bereits berücksichtigt.

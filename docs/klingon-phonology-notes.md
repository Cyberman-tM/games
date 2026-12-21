# Referenznotizen: klingonische Phonologie

> Diese Datei ist eine Arbeits- und Referenznotiz. Sie definiert noch keine
> Spielregel und darf erst nach gesonderter Entscheidung in die Wortprüfung
> übernommen werden.

Quelle: [The Klingon Dictionary](https://klingon.wiki/bin/view/De/TheKlingonDictionary)
und die dort verlinkten Übersichten zu [Konsonanten](https://klingon.wiki/bin/view/De/Konsonant),
[Vokalen](https://klingon.wiki/bin/view/De/Vokal) und
[Phonologie](https://klingon.wiki/bin/view/De/Phonologie).

## Lautinventar

Das klingonische Lautinventar umfasst 21 Konsonanten:

```text
b ch D gh H j l m n ng p q Q r S t tlh v w y '
```

Dazu kommen die fünf Vokale:

```text
a e I o u
```

`ch`, `gh`, `ng` und `tlh` werden in dieser Notiz als einzelne Konsonanten
beziehungsweise Lautzeichen behandelt.

## Silbenmuster

Als Arbeitsgrundlage sind folgende Muster dokumentiert:

- `oy` — nur als Liebkosungssuffix
- `KV` — Konsonant plus Vokal
- `KVK` — mit den genannten Ausnahmen `Kow` und `Kuw`
- `KVrgh`
- `KVw'` — mit den genannten Ausnahmen `Kow'` und `Kuw'`
- `KVy'`

Dabei steht `K` für einen Konsonanten und `V` für einen Vokal. Die einzelnen
Silben komplexerer Wörter folgen grundsätzlich demselben Muster.

Weitere festgehaltene Hinweise:

- Präfixe, Suffixe und einsilbige Wörter beginnen grundsätzlich mit einem
  einzelnen Konsonanten, gefolgt von einem Vokal.
- Die Ausnahme `-oy` betrifft das Liebkosungssuffix.
- `w` und `w'` sind nach `o` oder `u` als Silbenende ausgeschlossen.
  An einer Silbengrenze kann nach `o` oder `u` ein neues `w` folgen,
  wie in `yu.wey`. [Wortliste des Klingon Language Institute](https://www.kli.org/about-klingon/new-klingon-words/y/)
- `qIrq`, `pIqarD` und `'oqranD` sind klingonische Schreibweisen
  nichtklingonischer Namen und werden im Spiel als Ausnahmen behandelt.
  [Ausnahmeliste](../api/data/word-exceptions.json)

Die [klingonische Wortprüfung](klingon-word-validation-proposal.md)
beschreibt, welche Regeln das Spiel aus dieser sprachlichen Grundlage
umsetzt.

## Konsonantencluster

Ein Konsonantencluster besteht aus zwei oder mehr direkt aufeinanderfolgenden
Konsonanten innerhalb derselben Silbe. Konsonanten an der Grenze zwischen zwei
Silben zählen nicht als Cluster. Beispielsweise enthält `maHpIn` zwar die
Folge `Hp`, aber das `H` beendet die erste Silbe und `p` beginnt die nächste.
`vergh` enthält dagegen das Cluster `rgh` am Silbenende.

In der beobachteten klingonischen Phonologie sind echte Cluster sehr selten.
Als bekannte Cluster am Ende einer Silbe werden festgehalten:

```text
rgh
w'
y'
```

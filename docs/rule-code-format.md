# Regelcode-Format

Der Regelcode transportiert die Regelprofile eines Raums. Der
Scrabble-Standardcode `AAAAAEAAQ` aktiviert die Handauffüllung und verwendet
die Standardwerte der übrigen Felder. Beim Punkteumfang ist das Profil `0`.

## Grundformat

- Der Regelcode ist neun Zeichen lang.
- Verwendet wird das URL-sichere Base64-Alphabet:
  `A-Z`, `a-z`, `0-9`, `-`, `_`.
- Groß- und Kleinschreibung sind relevant.
- Der Code enthält keinen separaten Präfix für die Spielkennung.
- Die Spielkennung liegt als Feld im Payload.

Die neun Zeichen codieren 54 Bit. Die Zeichen beginnen mit den
höchstwertigen Bits. Innerhalb des Gesamtwerts gilt:

| Bits | Breite | Inhalt |
| --- | ---: | --- |
| 50–53 | 4 | Schema-Version |
| 8–49 | 42 | Payload |
| 0–7 | 8 | Prüfsumme |

## Payload

Die aktuell festgelegten Felder belegen 29 der 42 Payload-Bits. Die übrigen
13 Bits bleiben für spätere Regeln und Siegbedingungen frei. Die
Regelprofile in Bits 4–28 beschreiben normales Scrabble. Derzeit
akzeptieren beide Backends für Scrabble Dice ausschließlich den
Standardcode `AAAAAAAFc`.

| Payload-Bits | Größe | Bedeutung |
| --- | ---: | --- |
| 0–3 | 4 Bit | Spielkennung |
| 4–7 | 4 Bit | Handgröße: `0` = Spielstandard, sonst Wert + 1 |
| 8 | 1 Bit | An mehreren Stellen pro Zug anlegen erlauben |
| 9–11 | 3 Bit | Punkteumfang innerhalb gebildeter Wörter |
| 12 | 1 Bit | Hand nach gültigem Zug auffüllen |
| 13–15 | 3 Bit | Zugzeitprofil |
| 16–18 | 3 Bit | Brett-/Punkte-Multiplikatorsatz |
| 19–21 | 3 Bit | Gesamtzeitprofil |
| 22–24 | 3 Bit | Punktezielprofil |
| 25–27 | 3 Bit | Rundenzahlprofil |
| 28 | 1 Bit | Passrunde beendet die Partie |
| 29–41 | 13 Bit | Für spätere Regeln reserviert |

Brettmultiplikatoren, Gesamtzeit, Punkteziel,
Rundenzahl und Passrunde sind als Profile vorbereitet. Der Regelbildschirm
speichert diese Auswahlen im Code. Die Spielwirkung und die dafür nötigen
freien Werte stehen noch aus.

Bei Bit `8 = 0` müssen alle neu gelegten Steine in einem gemeinsamen Wort
liegen. Weitere waagerechte und senkrechte Wörter, die dabei entstehen,
werden geprüft und gewertet. Bei `8 = 1` sind auch getrennte Wortgruppen
in einem Zug möglich. Bei belegtem Brett braucht jede Gruppe ihren eigenen
orthogonalen Anschluss an bereits liegende Steine. Mehrere Gruppen dürfen
an verschiedenen Stellen desselben Worts anlegen.

### Punkteumfang

Das Profil legt fest, welche Steine eines neu gebildeten Worts Punkte
beitragen. Geprüft wird immer das vollständige waagerechte oder senkrechte
Wort. Jeder neu gelegte Stein muss zu mindestens einem solchen Wort gehören.
„Alle eigenen“ schließt eigene Steine aus früheren Zügen ein. Als fremd
gelten die von anderen Spielern gelegten Steine. Startersteine bilden eine
eigene Kategorie. Gezählt werden jeweils nur Steine innerhalb des
betreffenden Worts.

| Wert | Bedeutung |
| ---: | --- |
| 0 | neu gelegte eigene Steine |
| 1 | neu gelegte eigene Steine plus Starterstein |
| 2 | neu gelegte eigene Steine plus Starterstein und fremde Steine |
| 3 | alle eigenen Steine |
| 4 | alle eigenen Steine plus Starterstein |
| 5 | alle eigenen Steine plus Starterstein und fremde Steine |
| 6–7 | reserviert, derzeit wie Profil 0 gewertet |

### Spielkennung

- `0`: klingonisches Scrabble mit Standardcode `AAAAAEAAQ`
- `1`: Scrabble Dice mit Standardcode `AAAAAAAFc`. Im Payload ist
  nur die Spielkennung gesetzt. Das Regelpanel zeigt den Code an.
- `2` bis `14`: Platz für weitere Spielvarianten
- `15`: reservierter Spezialfall für ein später erweitertes Spielformat

### Zugzeitprofil

Profil `7` verwendet eine separate Raumangabe von einer bis sechzig Minuten.
Bei Raumerstellung, ohne angegebenen Wert oder beim API-Wert `0` gilt für
dieses Profil eine Minute. Beim Kopieren des Regelcodes wird das Profil
übertragen, der Minutenwert bleibt Raumkonfiguration.

| Wert | Bedeutung |
| ---: | --- |
| 0 | Kein Zugzeitlimit |
| 1 | 1 Minute |
| 2 | 2 Minuten |
| 3 | 5 Minuten |
| 4 | 10 Minuten |
| 5 | 15 Minuten |
| 6 | 30 Minuten |
| 7 | Freier Wert aus dem Raum |

### Gesamtzeitprofil

| Wert | Bedeutung |
| ---: | --- |
| 0 | Kein Gesamtzeitlimit |
| 1 | 15 Minuten |
| 2 | 30 Minuten |
| 3 | 60 Minuten |
| 4 | 90 Minuten |
| 5 | 120 Minuten |
| 6 | 180 Minuten |
| 7 | Freier Wert aus dem Raum |

Für Profil `7` ist ein separater Minutenwert pro Raum vorgesehen.

### Punktezielprofil

Die vorgesehene Punktezielregel beendet die Partie, sobald ein Spieler die festgelegte
Gesamtpunktzahl erreicht oder überschreitet. Die vorläufigen Profile sind:

| Wert | Bedeutung |
| ---: | --- |
| 0 | Kein Punkteziel |
| 1 | 50 Punkte |
| 2 | 100 Punkte |
| 3 | 150 Punkte |
| 4 | 250 Punkte |
| 5 | 500 Punkte |
| 6 | Freier Wert aus dem Raum |
| 7 | Reserviert |

Für Profil `6` ist eine Punktzahl des Spielleiters pro Raum vorgesehen.
Die fünf vordefinierten Werte sind zunächst Arbeitswerte und können später
geändert werden.

### Rundenzahlprofil

Das Rundenzahlprofil begrenzt die Anzahl vollständig gespielter Runden. Eine
Runde umfasst dabei weiterhin genau einen Zug jedes teilnehmenden Spielers in
der festgelegten Reihenfolge.

| Wert | Bedeutung |
| ---: | --- |
| 0 | Keine Begrenzung |
| 1–5 | Vordefinierte Rundenzahlen, noch festzulegen |
| 6 | Freie Rundenzahl aus dem Raum |
| 7 | Reserviert |

Für Profil `6` ist eine Rundenzahl des Spielleiters pro Raum vorgesehen.

### Passrunde

In der vorgesehenen Regel liegt eine Passrunde vor, wenn alle Spieler einer vollständigen Runde passen.
Bei gesetztem Bit endet die Partie nach dieser Passrunde. Ist das Bit nicht
gesetzt, werden die aktuellen Hände aller Spieler verworfen und alle Spieler
ziehen anschließend jeweils eine neue Hand bis zur festgelegten Handgröße.

Verworfene Steine werden nicht in den aktiven Vorrat zurückgelegt. Dieser
Handwechsel ist unabhängig davon, ob die normale Handauffüllung nach gültigen
Zügen aktiviert ist. Reicht der Vorrat für eine vollständige neue Hand nicht
aus, zieht jeder Spieler nur die noch verfügbaren Steine in Zugreihenfolge.

### Multiplikatorbereich

| Wert | Bedeutung |
| ---: | --- |
| 0 | Keine Spezialbereiche |
| 1–5 | Vordefinierte Bereichssätze |
| 6 | Später vom Spielführer definierte Bereiche |
| 7 | Reserviert |

Die Nutzungsart der Multiplikatoren gehört zum jeweiligen Bereichssatz und
wird nicht separat codiert.

## Schema-Version

Die Schema-Version beschreibt die Struktur des Regelcodes. Sie ist unabhängig
von der Spielkennung. Das aktuelle Format beginnt mit Schema-Version `0`.

Bei einer späteren Änderung der Bitaufteilung wird die Schema-Version erhöht,
statt alte und neue Bedeutungen derselben Bits zu vermischen.

## Prüfsumme

Die Prüfsumme belegt acht Bit und wird aus Payload und Schema-Version berechnet.
Sie dient dazu, Tippfehler und beschädigte beziehungsweise unvollständige
Regelcodes zu erkennen. Ein Code mit falscher Prüfsumme ist ungültig.

Konkret wird zuerst der Payload byteweise gefaltet und anschließend mit den
Spiel- und Schema-IDs vermischt:

```text
checksum = (payload xor (payload >> 8) xor (payload >> 16)
            xor (payload >> 24) xor (payload >> 32)
            xor (gameId * 0x5D) xor (schemaVersion * 0xA7)) & 0xFF
```

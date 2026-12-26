# Regelcode-Format

Der Regelcode transportiert die Regelprofile eines Raums. Der
Scrabble-Standardcode `EAAAEAACj` aktiviert die Handauffüllung und verwendet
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

Die Bits 0–20 haben in jedem Spiel dieselbe Bedeutung. Ab Bit 21 legt jedes
Spiel seine Felder selbst fest.

### Gemeinsamer Teil

| Payload-Bits | Größe | Bedeutung |
| --- | ---: | --- |
| 0–3 | 4 Bit | Spielkennung |
| 4–6 | 3 Bit | Zugzeitprofil |
| 7–9 | 3 Bit | Gesamtzeitprofil |
| 10–12 | 3 Bit | Punktezielprofil |
| 13–15 | 3 Bit | Rundenzahlprofil |
| 16–17 | 2 Bit | Regel für die Passrunde |
| 18 | 1 Bit | Hand auffüllen |
| 19–20 | 2 Bit | Für weitere gemeinsame Regeln frei |

### Scrabble

| Payload-Bits | Größe | Bedeutung |
| --- | ---: | --- |
| 21–24 | 4 Bit | Handgröße: `0` = Spielstandard, sonst Wert + 1 |
| 25 | 1 Bit | An mehreren Stellen pro Zug anlegen erlauben |
| 26–28 | 3 Bit | Punkteumfang innerhalb gebildeter Wörter |
| 29–31 | 3 Bit | Brett-/Punkte-Multiplikatorsatz |
| 32–41 | 10 Bit | Frei |

Freie Bits müssen `0` sein. Codes mit gesetzten freien Bits oder reservierten
Profilwerten sind ungültig.

### Scrabble Dice

Die Bits 21–41 sind frei. Einstellbar ist derzeit nur die
[Passrunde](#passrunde), im Standardcode `EAAAGAAGg` hat sie den Wert `2`.
**Hand auffüllen** ist immer gesetzt, denn Dice teilt nach jeder Runde neue
Würfel aus. Codes mit anderen Werten lehnt die API ab. Die Wirkung der
übrigen gemeinsamen Regeln und des ausgeschalteten Auffüllens ist für Dice
vorgesehen und noch nicht eingebaut.

### Einzelne Regeln

Der Regelbildschirm speichert das Brettmultiplikator-Profil im Code.
Die Spielwirkung der Multiplikatoren steht noch aus.

Bei Bit `25 = 0` müssen alle neu gelegten Steine in einem gemeinsamen Wort
liegen. Weitere waagerechte und senkrechte Wörter, die dabei entstehen,
werden geprüft und gewertet. Bei `25 = 1` sind auch getrennte Wortgruppen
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
| 6–7 | reserviert |

### Spielkennung

- `0`: klingonisches Scrabble mit Standardcode `EAAAEAACj`
- `1`: Scrabble Dice mit Standardcode `EAAAGAAGg`. Das Regelpanel zeigt den Code an.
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

Die Gesamtzeit läuft ab Partiestart. Bei Ablauf endet die Partie mit
dem erreichten Punktestand. Für Profil `7` speichert der Raum
einen freien Wert von 1 bis 1440 Minuten separat vom Regelcode.

### Punktezielprofil

Die Partie endet nach einem bestätigten Wortzug, sobald ein Spieler die
festgelegte Gesamtpunktzahl erreicht oder überschreitet.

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

Für Profil `6` trägt der Spielführer vor dem Start eine positive ganze
Punktzahl ein. Der Raum speichert sie separat. Der Regelcode enthält nur
die Profilnummer. Eine Revanche übernimmt die eingetragene Punktzahl.

### Rundenzahlprofil

Das Rundenzahlprofil begrenzt die Anzahl vollständig gespielter Runden. Eine
Runde umfasst dabei weiterhin genau einen Zug jedes teilnehmenden Spielers in
der festgelegten Reihenfolge.

| Wert | Bedeutung |
| ---: | --- |
| 0 | Keine Begrenzung |
| 1 | 5 Runden |
| 2 | 10 Runden |
| 3 | 15 Runden |
| 4 | 20 Runden |
| 5 | 30 Runden |
| 6 | Freie Rundenzahl aus dem Raum |
| 7 | Reserviert |

Für Profil `6` speichert der Raum eine positive ganze Rundenzahl
separat vom Regelcode. Wortzug, Pass und abgelaufene Zugzeit zählen
jeweils als Zug. Verlässt der letzte Spieler der Zugfolge den Raum
während seines Zugs, ist die Runde ebenfalls abgeschlossen, sofern
noch Spieler im Raum sind.

### Passrunde

Eine Passrunde liegt vor, wenn alle Spieler der Zugfolge nacheinander
passen. Bei Dice müssen dafür alle in derselben Runde passen.

| Wert | Bedeutung |
| ---: | --- |
| 0 | Jedes Mal neu verteilen |
| 1 | Partie endet |
| 2 | Neu verteilen, bei der zweiten Passrunde hintereinander endet die Partie |
| 3 | Neu verteilen, bei der zweiten Passrunde insgesamt endet die Partie |

Beim Neuverteilen kommen die Hände zurück in den Vorrat und werden daraus neu
ausgegeben. „Hintereinander“ heißt, dass zwischen den Passrunden niemand ein
Wort gelegt hat. Bei Scrabble unterbrechen ein Wortzug, ein Zeitablauf oder
ein Spieleraustritt eine angefangene Passrunde.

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
von der Spielkennung. Aktuell gilt Schema-Version `1`. Codes
mit Version `0` stammen aus der früheren Bitaufteilung und sind ungültig.

Bei einer späteren Änderung der Bitaufteilung wird die Schema-Version erhöht,
statt alte und neue Bedeutungen derselben Bits zu vermischen.

## Prüfsumme

Die Prüfsumme belegt acht Bit und wird aus Payload und Schema-Version berechnet.
Sie dient dazu, Tippfehler und beschädigte beziehungsweise unvollständige
Regelcodes zu erkennen. Ein Code mit falscher Prüfsumme ist ungültig.

Konkret wird der Payload byteweise gefaltet und mit der Schema-Version
vermischt. Damit fällt jedes einzelne falsche Zeichen auf:

```text
checksum = (payload xor (payload >> 8) xor (payload >> 16)
            xor (payload >> 24) xor (payload >> 32)
            xor (payload >> 40) xor (schemaVersion * 0xA7)) & 0xFF
```

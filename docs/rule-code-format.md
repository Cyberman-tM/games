# Regelcode-Format

Der Regelcode transportiert die Regelprofile eines Raums. Der
Scrabble-Standardcode `EAAA-AAAM-AACr` aktiviert die Handauffüllung, erlaubt die
Worthilfe mit vollem Wort und verwendet die Standardwerte der übrigen Felder. Beim Punkteumfang ist das Profil `0`.

## Grundformat

- Der Regelcode ist zwölf Zeichen lang.
- Das Alphabet lautet `A-Z`, `a-z`, `0-9`, `~`, `_`, mit den Werten 0 bis 63 in
  dieser Reihenfolge. Es ist URL-sicher, aber kein Base64: Statt `-` steht `~`,
  damit ein Bindestrich immer ein Trennzeichen ist.
- Angezeigt und kopiert wird er in drei Gruppen: `XXXX-XXXX-XXXX`. Der Raum
  speichert ihn ohne Trennzeichen.
- Beim Einlesen gelten zwölf Zeichen ohne Trennzeichen oder vierzehn Zeichen mit
  Bindestrich oder Leerzeichen an fünfter und zehnter Stelle. Leerraum am Rand
  zählt nicht. Alles andere ist ungültig.
- Groß- und Kleinschreibung sind relevant.
- Der Code enthält keinen separaten Präfix für die Spielkennung.
- Die Spielkennung liegt als Feld im Payload.

Die zwölf Zeichen codieren 72 Bit. Die Zeichen beginnen mit den
höchstwertigen Bits. Innerhalb des Gesamtwerts gilt:

| Bits | Breite | Inhalt |
| --- | ---: | --- |
| 68–71 | 4 | Schema-Version |
| 8–67 | 60 | Payload |
| 0–7 | 8 | Prüfsumme |

## Payload

Die Bits 0–31 haben in jedem Spiel dieselbe Bedeutung. Ab Bit 32 legt jedes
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
| 19–21 | 3 Bit | [Worthilfe](#worthilfe) |
| 22 | 1 Bit | [Halbe Punkte bei Worthilfe](#worthilfe) |
| 23–31 | 9 Bit | Für weitere gemeinsame Regeln frei |

### Scrabble

| Payload-Bits | Größe | Bedeutung |
| --- | ---: | --- |
| 32–35 | 4 Bit | Handgröße: `0` = Spielstandard, sonst Wert + 1 |
| 36 | 1 Bit | An mehreren Stellen pro Zug anlegen erlauben |
| 37–39 | 3 Bit | Punkteumfang innerhalb gebildeter Worte |
| 40–42 | 3 Bit | Brett-/Punkte-Multiplikatorsatz, noch ohne Wirkung |
| 43–45 | 3 Bit | [Bonus für die ganze Hand](#bonus-für-die-ganze-hand) |
| 46–47 | 2 Bit | [Minuspunkte für Reststeine](#minuspunkte-für-reststeine) |
| 48–59 | 12 Bit | Frei |

Freie Bits müssen `0` sein. Codes mit gesetzten freien Bits oder reservierten
Profilwerten sind ungültig.

### Scrabble Dice

| Payload-Bits | Größe | Bedeutung |
| --- | ---: | --- |
| 32–33 | 2 Bit | [Vokal einschließen](#vokal-einschließen) |
| 34 | 1 Bit | Mindestens zwei Würfel legen |
| 35 | 1 Bit | Erstes Wort mit allen Würfeln |
| 36–59 | 24 Bit | Frei |

Im Standardcode `EAAA-CAAK-QAHk` beginnt jeder Spieler zweimal, das erste Wort
braucht alle Würfel, die Passrunde hat den Wert `2` und die Worthilfe zeigt das volle Wort.
Alles andere ist aus oder unbegrenzt. Die Wirkung der Regeln steht unter
[Scrabble Dice](scrabble-dice.md).

### Boggle

| Payload-Bits | Größe | Bedeutung |
| --- | ---: | --- |
| 32 | 1 Bit | Nur benachbarte Würfel |
| 33 | 1 Bit | Jeder Würfel nur einmal pro Wort |
| 34 | 1 Bit | Ableitungen erlauben |
| 35 | 1 Bit | Gemeinsame Worte zählen nicht |
| 36–37 | 2 Bit | Falsche Worte: `0` = kein Abzug, `1` = 1 Punkt, `2` = 2 Punkte, `3` = reserviert |
| 38–59 | 22 Bit | Frei |

Aus dem gemeinsamen Teil verwendet Boggle nur Zugzeit, Punkteziel und Rundenzahl. Die
Bits 7–9 und 16–31 müssen `0` sein. Im Standardcode `EAAA-AQAA-YCLk` dauert ein
Durchgang drei Minuten, die Partie hat drei Durchgänge, und es gelten nur benachbarte
Würfel. Alles andere ist aus. Die Wirkung der Regeln steht unter [Boggle](boggle.md).

### Einzelne Regeln

Bei Bit `36 = 0` müssen alle neu gelegten Steine in einem gemeinsamen Wort
liegen. Weitere waagerechte und senkrechte Worte, die dabei entstehen,
werden geprüft und gewertet. Bei `36 = 1` sind auch getrennte Wortgruppen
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

- `0`: klingonisches Scrabble mit Standardcode `EAAA-AAAM-AACr`
- `1`: Scrabble Dice mit Standardcode `EAAA-CAAK-QAHk`. Das Regelpanel zeigt den Code an.
- `2`: Boggle mit Standardcode `EAAA-AQAA-YCLk`
- `3` bis `14`: Platz für weitere Spielvarianten
- `15`: reservierter Spezialfall für ein später erweitertes Spielformat

### Zugzeitprofil

Profil `7` verwendet eine separate Raumangabe von einer bis sechzig Minuten.
Bei Raumerstellung, ohne angegebenen Wert oder beim API-Wert `0` gilt für
dieses Profil eine Minute. Beim Kopieren des Regelcodes wird das Profil
übertragen, der Minutenwert bleibt Raumkonfiguration.

Bei Boggle ist es die Dauer eines Durchgangs, ein Limit gibt es dort immer.

| Wert | Scrabble und Scrabble Dice | Boggle |
| ---: | --- | --- |
| 0 | Kein Zugzeitlimit | ungültig |
| 1 | 1 Minute | 2 Minuten |
| 2 | 2 Minuten | 3 Minuten |
| 3 | 5 Minuten | 5 Minuten |
| 4 | 10 Minuten | ungültig |
| 5 | 15 Minuten | ungültig |
| 6 | 30 Minuten | ungültig |
| 7 | Freier Wert aus dem Raum | Freier Wert aus dem Raum |

### Gesamtzeitprofil

Boggle hat keine Gesamtzeit.

| Wert | Scrabble | Scrabble Dice |
| ---: | --- | --- |
| 0 | Kein Gesamtzeitlimit | Kein Gesamtzeitlimit |
| 1 | 15 Minuten | 5 Minuten |
| 2 | 30 Minuten | 10 Minuten |
| 3 | 60 Minuten | 15 Minuten |
| 4 | 90 Minuten | 20 Minuten |
| 5 | 120 Minuten | 30 Minuten |
| 6 | 180 Minuten | 45 Minuten |
| 7 | Freier Wert aus dem Raum | Freier Wert aus dem Raum |

Die Gesamtzeit läuft ab Partiestart. Bei Ablauf endet die Partie mit
dem erreichten Punktestand. Dice spielt vorher den laufenden Durchgang zu Ende.
Zwischen zwei Durchgängen steht die Zeit still. Für Profil `7` speichert der
Raum einen freien Wert von 1 bis 1440 Minuten separat vom Regelcode.

### Punktezielprofil

Die Partie endet nach einem bestätigten Wortzug, sobald ein Spieler die
festgelegte Gesamtpunktzahl erreicht oder überschreitet. Dice spielt vorher
den laufenden Durchgang zu Ende. Boggle prüft das Ziel nach jedem Durchgang.

| Wert | Scrabble und Boggle | Scrabble Dice |
| ---: | --- | --- |
| 0 | Kein Punkteziel | Kein Punkteziel |
| 1 | 50 Punkte | 25 Punkte |
| 2 | 100 Punkte | 50 Punkte |
| 3 | 150 Punkte | 75 Punkte |
| 4 | 250 Punkte | 100 Punkte |
| 5 | 500 Punkte | 150 Punkte |
| 6 | Freier Wert aus dem Raum | Freier Wert aus dem Raum |
| 7 | Reserviert | Reserviert |

Für Profil `6` trägt der Spielführer vor dem Start eine positive ganze
Punktzahl ein. Der Raum speichert sie separat. Der Regelcode enthält nur
die Profilnummer. Eine Revanche übernimmt die eingetragene Punktzahl.

### Rundenzahlprofil

Bei Scrabble begrenzt das Profil die Anzahl vollständig gespielter Runden. Eine
Runde umfasst dabei weiterhin genau einen Zug jedes teilnehmenden Spielers in
der festgelegten Reihenfolge. Bei Dice legt es fest, wie oft jeder Spieler einen
Durchgang beginnt. Mit vier Spielern und dem Wert `2` sind das acht Durchgänge.
Bei Boggle ist es die Zahl der Durchgänge.

| Wert | Scrabble | Scrabble Dice | Boggle |
| ---: | --- | --- | --- |
| 0 | Keine Begrenzung | Keine Begrenzung | Keine Begrenzung |
| 1 | 5 Runden | Jeder beginnt einmal | 1 Durchgang |
| 2 | 10 Runden | Jeder beginnt zweimal | 2 Durchgänge |
| 3 | 15 Runden | Jeder beginnt dreimal | 3 Durchgänge |
| 4 | 20 Runden | Jeder beginnt viermal | 4 Durchgänge |
| 5 | 30 Runden | Jeder beginnt fünfmal | 5 Durchgänge |
| 6 | Freier Wert aus dem Raum | Freier Wert aus dem Raum | Freier Wert aus dem Raum |
| 7 | Reserviert | Reserviert | Reserviert |

Für Profil `6` speichert der Raum eine positive ganze Zahl
separat vom Regelcode. Bei Scrabble gilt: Wortzug, Pass und abgelaufene Zugzeit zählen
jeweils als Zug. Verlässt der letzte Spieler der Zugfolge den Raum
während seines Zugs, ist die Runde ebenfalls abgeschlossen, sofern
noch Spieler im Raum sind.

### Passrunde

Eine Passrunde liegt vor, wenn alle Spieler der Zugfolge nacheinander
passen. Bei Dice müssen dafür alle in derselben Runde passen, eine abgelaufene
Zugzeit zählt dort als Passen. Statt der Partie endet bei Dice nur der
Durchgang, gezählt wird in jedem Durchgang neu.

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

### Worthilfe

Wer am Zug ist, kann sich mögliche Worte mit Übersetzung zeigen lassen. beq meldet
das einmal pro Zug im Chat. Die Bits 19–21 legen fest, welche Buchstaben zuerst zu
sehen sind:

| Wert | Zu sehen | Scrabble | Scrabble Dice |
| ---: | --- | --- | --- |
| 0 | Keine Worthilfe | ja | ja |
| 1 | Volles Wort | ja | ja |
| 2 | Nur Konsonanten | ja | ungültig |
| 3 | Nur Vokale | ja | ungültig |
| 4 | Nur Übersetzung | ja | ja |
| 5–7 | Reserviert | ungültig | ungültig |

Verdeckt sind nur Buchstaben aus der eigenen Hand, was schon auf dem Brett liegt, ist
immer zu sehen. Übersetzung und Punkte stehen immer dabei. Jeder Klick auf ein Wort
deckt den nächsten Buchstaben auf, ohne Abzug. Ist das Wort vollständig, legt ein
weiterer Klick es aufs Brett. Das Verdecken geschieht im Browser, der Server prüft es
nicht.

Ist Bit 22 gesetzt, geht die Hälfte der Zugpunkte ab, nach Bonus und Abzügen. Ohne
Worthilfe hat das Bit keine Wirkung. Bei ungerader Zahl bleibt dem Spieler die größere
Hälfte: Von 7 Punkten bleiben 4. Das gilt für den ganzen Zug, auch wenn der Spieler ein
anderes Wort legt. Findet die Suche nichts, wird nichts gemeldet und nichts abgezogen.

### Vokal einschließen

Nur bei Dice. Die Regel greift, wenn ein Spieler in einem Zug direkt vor und
direkt hinter einen Vokal legt, der schon auf dem Brett liegt.

| Wert | Bedeutung |
| ---: | --- |
| 0 | Erlaubt |
| 1 | 2 Punkte Abzug |
| 2 | 4 Punkte Abzug |
| 3 | Verboten |

### Bonus für die ganze Hand

Nur bei Scrabble. Wer alle Handsteine in einem Zug legt, bekommt für jeden Stein
so viele Punkte dazu, wie der Wert angibt. Bei Handgröße 7 und Wert `2` sind das
14 Punkte. Die Hand muss vor dem Zug voll gewesen sein.

| Wert | Bedeutung |
| ---: | --- |
| 0 | Kein Bonus |
| 1–7 | So viele Punkte je Stein |

### Minuspunkte für Reststeine

Nur bei Scrabble. Abgezogen werden am Ende der Partie die Punkte der Konsonanten,
die ein Spieler noch auf der Hand hat. Wodurch die Partie endet, ist egal. Der
Punktestand kann negativ werden.

| Wert | Bedeutung |
| ---: | --- |
| 0 | Kein Abzug |
| 1 | Abzug |
| 2 | Abzug. Hat ein Spieler mit dem letzten Wortzug seine Hand geleert, erhält er die abgezogenen Punkte aller anderen |
| 3 | Reserviert |

### Multiplikatorbereich

Nur bei Scrabble. Die Bits sind für später reserviert und haben noch keine
Wirkung. Das Regelpanel zeigt sie nicht an.

| Wert | Bedeutung |
| ---: | --- |
| 0 | Keine Spezialbereiche |
| 1–4 | Vordefinierte Bereichssätze |
| 5 | Zufällig: Felder oder Bereiche werden für jede Partie neu ausgelost |
| 6 | Vom Spielführer festgelegte Bereiche. Sie stehen im Raum, nicht im Regelcode |
| 7 | Reserviert |

Die Nutzungsart der Multiplikatoren gehört zum jeweiligen Bereichssatz und
wird nicht separat codiert.

## Schema-Version

Die Schema-Version beschreibt die Struktur des Regelcodes. Sie ist unabhängig
von der Spielkennung. Aktuell gilt Schema-Version `1`. Codes
mit anderen Versionen sind ungültig.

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
            xor (payload >> 40) xor (payload >> 48)
            xor (payload >> 56) xor (schemaVersion * 0xA7)) & 0xFF
```

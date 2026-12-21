# Spielregeln

[Klingonisches Scrabble](scrabble-rules.md) ist spielbar.
[Scrabble Dice](scrabble-dice.md) ist als eigener Spieltyp mit drehbaren
Würfeln und Rundenwechsel verfügbar. Beide Spieltypen verwenden dieselbe
klingonische Wortprüfung und dieselben Buchstabenwerte. Die Ideen zu
[Boggle](possible-developments-remaining.md#boggle) stehen in den
Entwicklungsnotizen.

## Ergebnis und neue Partie

Nach Partieende erscheint bei beiden Spieltypen ein Ergebnisfenster
in der Mitte des Bretts. Es zeigt den Sieger oder einen Gleichstand und
die Spieler nach Punkten. Punktgleiche Spieler teilen sich den Rang.
Die Kopfzeile lässt sich ziehen, etwa für einen Screenshot des Bretts.
Über **Ergebnis anzeigen** lässt sich ein geschlossenes Fenster wieder öffnen.

Der Spielführer kann im Ergebnisfenster mit **Neue Partie starten**
direkt wieder spielen. Spieltyp, Regelcode und ein individuell
eingestelltes Zugzeitlimit bleiben erhalten. Das Brett startet leer,
die Punkte beginnen bei null und der Server teilt neue Hände aus.
Das optionale Scrabble-Starterwort gilt jeweils für eine Partie.

## Weitere Dokumentation

- [Scrabble-Regeln](scrabble-rules.md) beschreiben den Spielablauf,
  die Punktewertung, die Steinverteilung und die geplanten Spielenden.
- [Klingonische Wortprüfung](klingon-word-validation-proposal.md) beschreibt
  die aktive Prüfung. [Phonologie-Notizen](klingon-phonology-notes.md)
  dokumentieren die sprachliche Grundlage.
- [Regelcode-Format](rule-code-format.md) enthält Bitbelegung und Profilwerte.
- [Backend-Vertrag](../BACKEND_CONTRACT.md) dokumentiert die Schnittstelle.


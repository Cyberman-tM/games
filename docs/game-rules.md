# Spielregeln

[Klingonisches Scrabble](scrabble-rules.md) ist spielbar.
[Scrabble Dice](scrabble-dice.md) ist als eigener Spieltyp mit drehbaren
Würfeln und Rundenwechsel verfügbar. Beide Spieltypen verwenden dieselbe
klingonische Wortprüfung und dieselben Buchstabenwerte. Die Ideen zu
[Boggle](possible-developments-remaining.md#boggle) stehen in den
Entwicklungsnotizen.

Im Regelpanel können alle Teilnehmer die Dropdowns öffnen und die
eingestellten Regeln nachlesen. Der Spielführer kann die Scrabble-Regeln
vor dem Start und nach Partieende ändern. Nach Partieende gelten Änderungen
für die nächste Partie. Der Spieltyp lässt sich in beiden Fällen wechseln.

## Spieler-Reihenfolge

Vor dem Start und nach Partieende kann der Spielführer unter
**Spieler-Reihenfolge** die nummerierte Liste ziehen oder die
Pfeilschaltflächen verwenden. **Zufällig** mischt die Liste.
**Nach Name** sortiert sie alphabetisch. Nach dem Speichern
beginnt der erste Spieler die nächste Partie. Die Übersicht links
zeigt dieselbe Reihenfolge und behält sie während der Partie bei.

Neben dem Avatar stehen der Zugstatus und darunter die Kommunikationssprache
mit Sprachflagge. Der Name und die Punkte haben jeweils eine eigene Zeile.
**Anführer übertragen** steht in den aufklappbaren Spielerdetails.
Die Flaggen für Deutsch und Englisch stammen von
[FlagCDN](https://flagcdn.com/). Die Klingonenflagge ist das SVG von
[Oren neu dag auf Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Klingon_Empire_Flag.svg).

Ohne Einstellung gilt die Beitrittsreihenfolge. Neu beitretende
Spieler werden am Ende ergänzt. Eine Revanche übernimmt die zuletzt
gespeicherte Reihenfolge.

## Ergebnis und neue Partie

Nach Partieende erscheint bei beiden Spieltypen ein Ergebnisfenster
in der Mitte des Bretts. Es zeigt den Sieger oder einen Gleichstand und
die Spieler nach Punkten. Punktgleiche Spieler teilen sich den Rang.
Die Kopfzeile lässt sich ziehen, etwa für einen Screenshot des Bretts.
Über **Ergebnis anzeigen** lässt sich ein geschlossenes Fenster wieder öffnen.

Der Spielführer kann mit **Neue Partie starten** direkt wieder spielen.
Der Button steht im Ergebnisfenster und in der Spielführung.
Die neue Partie übernimmt die zuletzt gespeicherten Regeln und Limits.
Bei offenen Änderungen fragt das Spiel vor dem Start nach. Das Brett startet leer,
die Punkte beginnen bei null und der Server teilt neue Hände aus.
Das optionale Scrabble-Starterwort gilt jeweils für eine Partie.

## Raum verlassen

**Raum verlassen** fragt vor dem Austritt nach. Wer eine laufende Partie
verlässt, scheidet aus der Zugfolge aus. Die bereits erzielten Punkte
und gelegten Steine oder Würfel bleiben erhalten. Die Spielerliste und
das Ergebnis zeigen ausgestiegene Spieler als **Offline**. Die Rangfolge
richtet sich weiterhin nach der Gesamtpunktzahl.

Geht der Spielführer oder ist er offline, übernimmt der nächste
menschliche Spieler in der Zugreihenfolge. Spieler, die gerade online sind, haben Vorrang. Ist kein
menschlicher Spieler mehr im Raum, endet eine laufende Partie. Der nächste
Mensch, der als Spieler beitritt, wird dann Spielführer.

Kommt ein Spielführer zurück, der offline war, bekommt er die Rolle nicht
automatisch wieder. Ist kein anderer menschlicher Spieler online, behält er sie.

## Verbindungsabbruch

Nach etwa 15 Sekunden ohne Kontakt gilt ein Spieler als offline. Er bleibt
mit seinen Punkten in der Partie, belegt aber keinen der sechs Spielerplätze.
Der Raum kann dadurch vorübergehend mehr als sechs Spieler führen. Der
offene Tab verbindet sich automatisch wieder mit derselben Sitzung, sobald
das Netz zurück ist. Zug- und Gesamtzeit laufen während der Unterbrechung
weiter, wenn das jeweilige Limit gesetzt ist.

Beim Neuladen oder Schließen des Tabs geht die Sitzung verloren. Der
gespeicherte Anzeigename reicht für einen neuen Beitritt, sobald der alte
Eintrag offline ist. In einer laufenden Partie entsteht dabei ein neuer
Zuschauerplatz. Der bisherige Spielerplatz bleibt bestehen.

Ist kein Mensch mehr online, verschwindet der Raum aus der Raumliste.
NPCs halten ihn nicht offen. Kehrt innerhalb von 30 Minuten jemand mit
seiner Sitzung zurück, läuft der Raum weiter. Danach wird er aufgelöst.
Verlauf und Chat aufgelöster Räume werden gelöscht. Wer den Verlauf behalten
will, lädt ihn vorher im Raum herunter.

## Weitere Dokumentation

- [Scrabble-Regeln](scrabble-rules.md) beschreiben den Spielablauf,
  die Punktewertung, die Steinverteilung und die Spielenden.
- [Klingonische Wortprüfung](klingon-word-validation-proposal.md) beschreibt
  die aktive Prüfung. [Phonologie-Notizen](klingon-phonology-notes.md)
  dokumentieren die sprachliche Grundlage.
- [Regelcode-Format](rule-code-format.md) enthält Bitbelegung und Profilwerte.
- [Backend-Vertrag](../BACKEND_CONTRACT.md) dokumentiert die Schnittstelle.


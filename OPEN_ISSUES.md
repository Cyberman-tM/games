# Offene Punkte

- Eine lokale Testumgebung fehlt. Vorgesehen ist die echte API mit Azure
  Functions Core Tools und Azurite.
- Die Wortprüfung über Wörterbuch und Affixe ist noch nicht getestet.
- Mehrbrowser-Abnahmetest gegen die veröffentlichte API fehlt.
- Die Wiederaufnahme der Spielersitzung nach einem Neuladen und der
  Umgang mit länger offline geführten Spielern bleiben zurückgestellt.
  Ein offener Tab verbindet sich nach einem Netzausfall mit der bestehenden
  Sitzung. Ein neuer Teilnehmer wird in einer laufenden Partie Zuschauer.
  Die Platzprüfung zählt Online-Spieler. Austeilung und Zugfolge umfassen
  auch Spieler, die offline sind und den Raum noch nicht verlassen haben.
  [Verbindungsabbruch](docs/game-rules.md#verbindungsabbruch)
- Die Wiederherstellung nach Teilausfällen in Azure ist zurückgestellt.
  Raumzustand und Historie werden getrennt gespeichert. Ältere Partien
  von normalem Scrabble können Hände in Teilnehmerzeilen führen.
- Auflösen verlassener Räume, Löschen ihrer Inhalte und Übergabe der
  Spielführung sind noch nicht gegen Azure getestet.
- Von aufgelösten Räumen bleibt eine leere Zeile zurück, die nur den
  Raumcode als abgelaufen kennzeichnet.
- Scrabble Dice startet nicht, wenn mehr als sechs Spieler im Raum geführt
  werden. Dabei zählen auch Spieler, die offline sind.
- Rate-Limits und Missbrauchsschutz fehlen.
- Die Länderflaggen der Profile werden weiterhin von FlagCDN geladen. Die Sprachflaggen werden lokal ausgeliefert.

# Offene Punkte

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
- Aufräumen veralteter Teilnehmer und Räume ist noch nicht automatisiert.
- Rate-Limits und Missbrauchsschutz fehlen.
- Die LandingPage lädt Länderflaggen von FlagCDN und die Klingonenflagge von Wikimedia Commons; für eine vollständig unabhängige Auslieferung könnten diese Assets später lokal übernommen werden.

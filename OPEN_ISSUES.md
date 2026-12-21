# Offene Punkte

- Mehrbrowser-Abnahmetest gegen die veröffentlichte API fehlt.
- Rejoin und Umgang mit Offline-Spielern in der Zugfolge bleiben offen.
  Neue Teilnehmer treten einer laufenden Partie als Zuschauer bei.
  Aktuell zählt die Platzprüfung nur Online-Spieler. Austeilung und
  Zugfolge berücksichtigen auch Offline-Spieler, die den Raum noch nicht
  verlassen haben.
- Bei [Scrabble Dice](docs/scrabble-dice.md) stehen der Trefoil-Neuwurf und
  das automatische Partieende per Punkteziel noch aus.
- Die Wiederherstellung nach Teilausfällen in Azure ist zurückgestellt.
  Raumzustand und Historie werden getrennt gespeichert. Bei normalem
  Scrabble liegen die Hände zusätzlich in den Teilnehmerzeilen.
- Aufräumen veralteter Teilnehmer und Räume ist noch nicht automatisiert.
- Rate-Limits und Missbrauchsschutz fehlen.
- Die LandingPage lädt Länderflaggen von FlagCDN und die Klingonenflagge von Wikimedia Commons; für eine vollständig unabhängige Auslieferung könnten diese Assets später lokal übernommen werden.

# Offene Punkte

Erledigte Punkte hier löschen.

## Zu testen

- Wortprüfung: `QIng` muss abgelehnt werden, Ableitungen wie `tlhInganpu'`,
  `jIyaj` und `SuvwI'pu'` müssen gelten.
- Gegen Azure: Züge und Passen der NPCs, Übergabe der Spielführung (Raum
  verlassen und offline), Auflösen von Räumen und Löschen ihrer Inhalte samt
  Altbeständen.
- Mehrbrowser-Abnahmetest gegen Azure.
- Import eines [Managed Avatars](docs/managed-avatars.md).
- Layout der Spielerübersicht im Browser.

## Lücken

- Eine lokale Testumgebung fehlt. Vorgesehen ist die echte API mit Azure
  Functions Core Tools und Azurite.
- Nach dem Neuladen lässt sich die Sitzung nicht fortsetzen. In einer laufenden
  Partie wird man Zuschauer. [Verbindungsabbruch](docs/game-rules.md#verbindungsabbruch)
- Offline-Spieler bekommen weiter Steine und Züge, bis sie den Raum verlassen.
- Scrabble Dice startet nicht, wenn mit den Offline-Spielern mehr als sechs im
  Raum geführt werden.
- Raumzustand und Historie werden getrennt gespeichert. Eine Wiederherstellung
  nach Teilausfällen in Azure fehlt.
- Rate-Limits und Missbrauchsschutz fehlen.
- Von aufgelösten Räumen bleibt eine leere Zeile zurück.
- Offene Spielregeln: [Scrabble](docs/scrabble-rules.md#offene-entscheidungen),
  darunter die Wirkung der Brettmultiplikatoren.

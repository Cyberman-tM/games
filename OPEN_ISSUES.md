# Offene Punkte

Erledigte Punkte hier löschen.

## Zu testen

- Wortprüfung: `QIng` muss abgelehnt werden, Ableitungen wie `tlhInganpu'`,
  `jIyaj` und `SuvwI'pu'` müssen gelten.
- Gegen Azure: Überspringen, Entfernen nach einer Minute und Rückkehr von
  Offline-Spielern, auch mit einem Tab im Hintergrund.
- Gegen Azure: Züge und Passen der NPCs, Übergabe der Spielführung (Raum
  verlassen und offline), Auflösen von Räumen und Löschen ihrer Inhalte samt
  Altbeständen.
- Mehrbrowser-Abnahmetest gegen Azure.
- Import eines [Managed Avatars](docs/managed-avatars.md).
- Layout der Spielerübersicht im Browser.

## Lücken

- Eine lokale Testumgebung fehlt. Vorgesehen ist die echte API mit Azure
  Functions Core Tools und Azurite.
- Raumzustand und Historie werden getrennt gespeichert. Eine Wiederherstellung
  nach Teilausfällen in Azure fehlt.
- Rate-Limits und Missbrauchsschutz fehlen.
- Von aufgelösten Räumen bleibt eine leere Zeile zurück.
- Offene Spielregeln: [Scrabble](docs/scrabble-rules.md#offene-entscheidungen),
  darunter die Wirkung der Brettmultiplikatoren.

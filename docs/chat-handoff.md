# Einstieg für einen neuen Chat

Diese Datei hält nur fest, wo etwas steht und was gerade offen ist.
Spielregeln, Verhalten und erledigte Arbeiten gehören in die verlinkten
Dokumente und in die Git-Historie. Erledigte Punkte hier löschen.

## Stand

- Klingonisches Scrabble und Scrabble Dice sind spielbar. NPCs gibt es
  bisher nur für Scrabble.
- Es ist keine nächste Implementierungsaufgabe festgelegt.
- Jeder Push auf `main` startet das Deployment nach Azure und GitHub Pages.
  Den [Status der Workflows](https://github.com/Cyberman-tM/games/actions)
  getrennt vom Git-Stand prüfen.

## Offen

- Neue Wortprüfung testen: `QIng` muss abgelehnt werden, Ableitungen wie
  `tlhInganpu'`, `jIyaj` und `SuvwI'pu'` müssen gelten.
- Noch nicht gegen Azure getestet: Passen der NPCs, Übergabe der
  Spielführung (Raum verlassen und offline), Auflösen von Räumen und Löschen ihrer Inhalte. Beim Löschen
  auch die Altbestände in Azure prüfen.
- Lokale Testumgebung mit Azure Functions Core Tools und Azurite einrichten.
  Der frühere JavaScript-Testserver wurde entfernt.
- Mehrbrowser-Abnahmetest gegen Azure
- Praktischer Importtest für [Managed Avatars](managed-avatars.md)
- Browsertest für das Layout der Spielerübersicht
- Wirkung der Brettmultiplikatoren und weitere
  [offene Regelentscheidungen](scrabble-rules.md#offene-entscheidungen)
- Technische Lücken und bewusst Zurückgestelltes: [Offene Punkte](../OPEN_ISSUES.md)

## Was wo steht

Nur lesen, was die Aufgabe berührt.

| Thema | Dokument |
| --- | --- |
| Arbeitsanweisungen und Git | [AGENTS.md](../AGENTS.md) |
| Gemeinsames Verhalten beider Spiele, Räume, Verbindungsabbruch | [game-rules.md](game-rules.md) |
| Scrabble | [scrabble-rules.md](scrabble-rules.md) |
| Scrabble Dice | [scrabble-dice.md](scrabble-dice.md) |
| NPCs | [npc/README.md](../npc/README.md) |
| Wortprüfung | [klingon-word-validation-proposal.md](klingon-word-validation-proposal.md) |
| Regelcode und Profilwerte | [rule-code-format.md](rule-code-format.md) |
| REST-Schnittstelle | [BACKEND_CONTRACT.md](../BACKEND_CONTRACT.md) |
| Technische Entscheidungen | [DECISIONS.md](../DECISIONS.md) |
| Startseite, Profile, Avatare | [REQUIREMENTS.md](../REQUIREMENTS.md) |

## Einstieg in den Code

Das Frontend liegt in `frontend/js/`, nach Themen getrennt:

| Datei | Inhalt |
| --- | --- |
| [core.js](../frontend/js/core.js) | Einstellungen, Sitzung, Hilfsfunktionen, API-Aufrufe |
| [error-texts.js](../frontend/js/error-texts.js) | Fehlertexte Deutsch/Englisch |
| [language.js](../frontend/js/language.js) | Sprachumschaltung bestehender Elemente |
| [rules.js](../frontend/js/rules.js) | Regelcode, Regelbereich, Spielauswahl |
| [avatar.js](../frontend/js/avatar.js) | Avatare, Initialen, pIqaD |
| [profile.js](../frontend/js/profile.js) | Spielerprofil |
| [players.js](../frontend/js/players.js) | Spielerliste und Reihenfolge |
| [scrabble.js](../frontend/js/scrabble.js) | Scrabble-Brett, Ablage, Züge (Absenden auch für Dice) |
| [scrabble-dice.js](../frontend/js/scrabble-dice.js) | Dice-Brett |
| [npc.js](../frontend/js/npc.js) | NPCs auswählen und ziehen lassen |
| [feed.js](../frontend/js/feed.js) | Chat und Historie |
| [results.js](../frontend/js/results.js) | Endstand und neue Partie |
| [landing.js](../frontend/js/landing.js) | Raumliste und Änderungshistorie |
| [room.js](../frontend/js/room.js) | Raum betreten, abfragen, anzeigen, starten, beenden |
| [app.js](../frontend/js/app.js) | Start: verbindet die Bedienelemente, wird zuletzt geladen |

Die API liegt in `api/`. Die Klasse `GameFunctions` ist auf mehrere Dateien verteilt:

| Datei | Inhalt |
| --- | --- |
| [GameFunctions.cs](../api/GameFunctions.cs) | Speicherzugriff, Einstellungen, kleine Hilfsfunktionen |
| [GameFunctions.Rooms.cs](../api/GameFunctions.Rooms.cs) | Räume anlegen, auflisten, betreten, verlassen, auflösen |
| [GameFunctions.State.cs](../api/GameFunctions.State.cs) | Raumzustand für die Clients, Heartbeat, Änderungssignal |
| [GameFunctions.Profiles.cs](../api/GameFunctions.Profiles.cs) | Namen, Profile, Managed Avatare |
| [GameFunctions.Npc.cs](../api/GameFunctions.Npc.cs) | NPCs und ihre Kommentare |
| [GameFunctions.Game.cs](../api/GameFunctions.Game.cs) | Partie starten, beenden, Regeln, Spielauswahl |
| [GameFunctions.Moves.cs](../api/GameFunctions.Moves.cs) | Züge prüfen und annehmen |
| [GameFunctions.Turns.cs](../api/GameFunctions.Turns.cs) | Zugwechsel, Zeitlimits, Ende bei Scrabble |
| [GameFunctions.Hands.cs](../api/GameFunctions.Hands.cs) | Steinvorrat und Hände |
| [GameFunctions.Dice.cs](../api/GameFunctions.Dice.cs) | Runden und Würfel bei Scrabble Dice |
| [GameFunctions.Board.cs](../api/GameFunctions.Board.cs) | Spielfeld, gebildete Wörter, Punkte je Stein |
| [GameFunctions.History.cs](../api/GameFunctions.History.cs) | Chat, Historie, Punktestände |

Daneben: [Regelcode](../api/RuleCode.cs), [Wortprüfung](../api/KlingonDictionary.cs),
[Steinsätze](../api/TileSets.cs) und [Datentypen](../api/Models.cs).

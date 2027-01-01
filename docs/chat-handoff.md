# Einstieg für einen neuen Chat

Klingonisches Scrabble, Scrabble Dice und Boggle sind spielbar. Was offen ist, steht in
[OPEN_ISSUES.md](../OPEN_ISSUES.md), Ideen für später in den
[möglichen Entwicklungen](possible-developments.md).

Jeder Push auf `main` startet das Deployment nach Azure und GitHub Pages. Den
[Status der Workflows](https://github.com/Cyberman-tM/games/actions) getrennt vom
Git-Stand prüfen.

## Was wo steht

Nur lesen, was die Aufgabe berührt.

| Thema | Dokument |
| --- | --- |
| Arbeitsanweisungen und Git | [AGENTS.md](../AGENTS.md) |
| Spiel lokal testen, exportierte Partien wiedergeben | [test-server.md](test-server.md) |
| Videos aus exportierten Partien | [scripts/video/README.md](../scripts/video/README.md) |
| Gemeinsames Verhalten aller Spiele, Räume, Verbindungsabbruch | [game-rules.md](game-rules.md) |
| Scrabble | [scrabble-rules.md](scrabble-rules.md) |
| Scrabble Dice | [scrabble-dice.md](scrabble-dice.md) |
| Boggle | [boggle.md](boggle.md) |
| NPCs | [npc/README.md](../npc/README.md) |
| Wortprüfung | [word-validation.md](word-validation.md) |
| Regelcode und Profilwerte | [rule-code-format.md](rule-code-format.md) |
| REST-Schnittstelle | [BACKEND_CONTRACT.md](../BACKEND_CONTRACT.md) |
| Admin-Seite: Einrichtung, Anmeldung, Räume schließen, Nachrichten | [admin.md](admin.md) |
| Technische Entscheidungen | [DECISIONS.md](../DECISIONS.md) |
| Offene Tests und Lücken | [OPEN_ISSUES.md](../OPEN_ISSUES.md) |
| Ideen für später | [possible-developments.md](possible-developments.md) |
| Startseite, Profile, Avatare | [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Managed Avatare: Speicherung, Link, Sperren | [managed-avatars.md](managed-avatars.md) |
| Gesperrte und reservierte Namen | [name-moderation.md](name-moderation.md) |
| pIqaD-Schrift | [piqad.md](piqad.md) |

## Einstieg in den Code

Das Frontend liegt in `frontend/js/`, nach Themen getrennt:

| Datei | Inhalt |
| --- | --- |
| [core.js](../frontend/js/core.js) | Einstellungen, Sitzung, Hilfsfunktionen, API-Aufrufe |
| [error-texts.js](../frontend/js/error-texts.js) | Fehlertexte Deutsch/Englisch |
| [language.js](../frontend/js/language.js) | Sprachumschaltung bestehender Elemente |
| [games.js](../frontend/js/games.js) | Was jedes Spiel anbietet, Gegenstück zu `GameCatalog.cs` |
| [rules.js](../frontend/js/rules.js) | Regelcode, Regelbereich, Spielauswahl |
| [rule-presets.js](../frontend/js/rule-presets.js) | Voreinstellungen Anfänger, Fortgeschrittene, Experten |
| [avatar.js](../frontend/js/avatar.js) | Avatare, Motive, Initialen, pIqaD |
| [managed-avatars.js](../frontend/js/managed-avatars.js) | Managed Avatare übernehmen, merken, auswählen und entfernen |
| [countries.js](../frontend/js/countries.js) | Länderfeld im Profil: Kürzel, Namen, Vorschläge |
| [profile.js](../frontend/js/profile.js) | Spielerprofil |
| [players.js](../frontend/js/players.js) | Spielerliste und Reihenfolge |
| [scrabble.js](../frontend/js/scrabble.js) | Scrabble-Brett, Ablage, Züge (Absenden auch für Dice) |
| [board-keys.js](../frontend/js/board-keys.js) | Scrabble mit der Tastatur: Bewegen auf dem Brett, Buchstabenwahl, Beschriftung der Felder |
| [tile-press.js](../frontend/js/tile-press.js) | Scrabble-Steine: langes Drücken und Ziehen mit dem Finger |
| [scrabble-dice.js](../frontend/js/scrabble-dice.js) | Dice-Brett |
| [boggle.js](../frontend/js/boggle.js) | Boggle: Würfelfeld, Eingabe, eigene Wortliste, Auswertung |
| [npc.js](../frontend/js/npc.js) | NPCs auswählen und ziehen lassen |
| [word-hint.js](../frontend/js/word-hint.js) | Worthilfe: Worte suchen, zeigen und legen |
| [feed.js](../frontend/js/feed.js) | Chat und Historie |
| [results.js](../frontend/js/results.js) | Endstand und neue Partie |
| [help.js](../frontend/js/help.js) | Datenschutz und Spielanleitung als Popup |
| [landing.js](../frontend/js/landing.js) | Raumliste und Änderungshistorie |
| [qr-code.js](../frontend/js/qr-code.js) | QR-Code berechnen und als Bild ausgeben |
| [room-link.js](../frontend/js/room-link.js) | Link zum Raum: Popup mit QR-Code, Hinweis auf der Startseite |
| [turn-notice.js](../frontend/js/turn-notice.js) | Seitentitel, Hinweis und Ton beim eigenen Zug im Hintergrund |
| [create-room.js](../frontend/js/create-room.js) | Formular für einen neuen Raum |
| [tutorial.js](../frontend/js/tutorial.js) | Tutorial: Angebot, Auswahl des Spiels, Übungsraum, Ablauf |
| [tutorial-games.js](../frontend/js/tutorial-games.js) | Tutorial: Schritte, Texte und Beispielzug je Spiel |
| [replay.js](../frontend/js/replay.js) | Heruntergeladene Partie ansehen: Datei öffnen, abspielen, Steuerleiste |
| [check-game.mjs](../frontend/replay/check-game.mjs) | Prüft die Datei und übernimmt nur, was erlaubt ist |
| [replay-core.mjs](../frontend/replay/replay-core.mjs) | Schritte einer Partie und der Stand nach jedem Schritt, auch für den Testserver |
| [room-state.mjs](../frontend/replay/room-state.mjs) | Macht aus einem Schritt einen Raumzustand wie von der API |
| [leader-tools.js](../frontend/js/leader-tools.js) | Werkzeuge der Spielführung |
| [room.js](../frontend/js/room.js) | Raum betreten, abfragen, anzeigen, starten, beenden |
| [heartbeat-worker.js](../frontend/js/heartbeat-worker.js) | Takt für das Lebenszeichen, läuft auch in Hintergrund-Tabs |
| [app.js](../frontend/js/app.js) | Start: verbindet die Bedienelemente, wird zuletzt geladen |

Die API liegt in `api/`. Die Klasse `GameFunctions` ist auf mehrere Dateien verteilt:

| Datei | Inhalt |
| --- | --- |
| [GameFunctions.cs](../api/GameFunctions.cs) | Speicherzugriff, Einstellungen, kleine Hilfsfunktionen |
| [GameFunctions.Rooms.cs](../api/GameFunctions.Rooms.cs) | Räume anlegen, auflisten, betreten, verlassen, auflösen |
| [GameFunctions.Cleanup.cs](../api/GameFunctions.Cleanup.cs) | Stündlicher Timer: löscht Daten geschlossener Räume und unbenutzte Namen |
| [GameFunctions.Admin.cs](../api/GameFunctions.Admin.cs) | Verwaltung: Anmeldung mit GitHub, Admin-Liste, Räume schließen, Nachrichten senden. Die Seite liegt in `api/admin/`, die signierte Sitzung in [AdminSession.cs](../api/AdminSession.cs) |
| [GameFunctions.Images.cs](../api/GameFunctions.Images.cs) | Managed Avatare und Motive anlegen und verwalten, Bilder speichern |
| [GameFunctions.Participants.cs](../api/GameFunctions.Participants.cs) | Spielführer entfernt Mitspieler oder ändert ihre Rolle |
| [GameFunctions.State.cs](../api/GameFunctions.State.cs) | Raumzustand für die Clients, Heartbeat, Änderungssignal |
| [GameFunctions.Profiles.cs](../api/GameFunctions.Profiles.cs) | Namen und Profile prüfen, Managed Avatare übernehmen |
| [GameFunctions.Npc.cs](../api/GameFunctions.Npc.cs) | NPCs und ihre Kommentare |
| [GameFunctions.Game.cs](../api/GameFunctions.Game.cs) | Partie starten, beenden, Regeln, Spielauswahl |
| [GameFunctions.Moves.cs](../api/GameFunctions.Moves.cs) | Züge annehmen: wer dran ist, passen, speichern |
| [GameFunctions.MoveCheck.cs](../api/GameFunctions.MoveCheck.cs) | Zug prüfen und Punkte berechnen, ohne Speicherzugriff |
| [GameFunctions.Turns.cs](../api/GameFunctions.Turns.cs) | Zugwechsel, Zeitlimits, Ende bei Scrabble |
| [GameFunctions.Hands.cs](../api/GameFunctions.Hands.cs) | Steinvorrat und Hände |
| [GameFunctions.Dice.cs](../api/GameFunctions.Dice.cs) | Durchgänge, Runden und Würfel bei Scrabble Dice |
| [GameFunctions.Boggle.cs](../api/GameFunctions.Boggle.cs) | Boggle: Würfel auslegen, Worte annehmen, Durchgang auswerten |
| [GameFunctions.Board.cs](../api/GameFunctions.Board.cs) | Spielfeld, gebildete Worte, Punkte je Stein |
| [GameFunctions.History.cs](../api/GameFunctions.History.cs) | Chat, Historie, Punktestände |
| [GameFunctions.Export.cs](../api/GameFunctions.Export.cs) | Partie als Datei zum Herunterladen |

Daneben: [Spiele](../api/GameCatalog.cs), [Regelcode](../api/RuleCode.cs), [Wortprüfung](../api/KlingonDictionary.cs),
[NPC-Katalog und Wortliste für den Browser](../api/DictionaryFunctions.cs), [Steinsätze](../api/TileSets.cs),
[Anfragelimit](../api/RateLimit.cs), [Prüfung der Anfrageinhalte](../api/RequestBody.cs),
[Antwort bei unlesbarer Historie](../api/HistoryUnavailable.cs) und
[Datentypen](../api/Models.cs).

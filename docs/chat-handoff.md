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

`app.js` und `GameFunctions.cs` sind groß. Gezielt suchen
statt ganz lesen.

- [Frontend](../frontend/app.js), Dice-Brett in
  [scrabble-dice.js](../frontend/scrabble-dice.js)
- [Azure-API](../api/GameFunctions.cs), [Regelcode](../api/RuleCode.cs) und
  [Wortprüfung](../api/KlingonDictionary.cs)

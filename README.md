# Klingonische Online-Spiele

Das Projekt bietet klingonisches Scrabble, Scrabble Dice und Boggle für mehrere
Browser. Alle Spiele teilen sich den Raum mit Regelpanel, Chat und
Zugverlauf. Der Spielführer wählt den Spieltyp im Regelpanel und kann
nach Partieende in der Ergebnisansicht oder in der Spielführung eine
neue Partie mit den zuletzt gespeicherten Regeln starten.

## Status

Alle drei Spiele sind online spielbar, auch gegen [NPCs](npc/README.md). Das Projekt ist
in der internen Testphase. Jeder Push auf `main` veröffentlicht das Frontend auf GitHub
Pages und die API auf Azure Functions, mit Table Storage und Blob Storage. Ein formaler
Mehrbrowser-Abnahmetest gegen Azure [steht noch aus](OPEN_ISSUES.md).

## Lokal testen

Der [Testserver](scripts/test-server.mjs) liefert das Frontend aus und bildet die
API in JavaScript nach. Er braucht nur Node ab Version 22.13, keine Pakete und
kein Azure:

```powershell
node scripts/test-server.mjs
```

| Was | Adresse oder Aufruf |
| --- | --- |
| Spiel | `http://localhost:7072/frontend/` |
| Admin-Seite, ohne Anmeldung | `http://localhost:7072/api/manage` |
| Anderer Port | `node scripts/test-server.mjs 7080` |
| Boggle-Durchgänge mit 45 Sekunden | `node scripts/test-server.mjs 7072 45` |

- Er läuft, bis man ihn mit Strg+C beendet. Räume und Partien sind danach weg.
- Er kann eine heruntergeladene Partie als Zuschaueransicht wiedergeben, zum Beispiel
  für Videoaufnahmen. Das und alles Weitere steht in
  [docs/test-server.md](docs/test-server.md).
- [frontend/config.js](frontend/config.js) verweist auf Azure und bleibt unverändert.
  Der Testserver liefert stattdessen eine eigene Konfiguration aus.
- Er ersetzt keinen Test gegen Azure. Ändern sich Regeln oder Endpunkte in `api/`,
  muss er [mitgezogen werden](DECISIONS.md#eine-spiellogik).

## Änderungshistorie

Die Landing Page zeigt zur veröffentlichten `main`-Historie pro Push den
Zeitpunkt in der Zeitzone des Browsers und bis zu drei Commit-Titel.
Das Datum verlinkt auf die Änderungen in GitHub. Der Pages-Workflow
erzeugt die Liste aus den Push-Aktivitäten des Repositorys.

Für eine lokale Vorschau lässt sich dieselbe Datei erzeugen:

```powershell
$env:GITHUB_REPOSITORY = 'Cyberman-tM/games'
node scripts/build-changelog.mjs
```

Die erzeugte `frontend/changelog.json` wird beim Commit ignoriert.

## Azure Functions

Das Projekt unter `api/` ist eine .NET-10-Isolated-Worker-Function-App. Für
Azure werden `AzureWebJobsStorage` und
`FUNCTIONS_WORKER_RUNTIME=dotnet-isolated` benötigt. Secrets gehören
ausschließlich in Azure Application Settings oder lokale, nicht versionierte
Einstellungen.

Für den Spielbetrieb benötigt Azure zusätzlich `SignalStorageConnection`.
Darüber sind Signale, Kommentare und die für das Brett benötigte
Partiehistorie verfügbar.

## Dokumentation

- [Einstieg für einen neuen Chat](docs/chat-handoff.md) – Stand, offene Arbeiten und Wegweiser
- [REQUIREMENTS.md](REQUIREMENTS.md) – Startseite, Profile und Avatare
- [DECISIONS.md](DECISIONS.md) – technische Entscheidungen
- [BACKEND_CONTRACT.md](BACKEND_CONTRACT.md) – aktueller REST-Vertrag
- [Spielregeln](docs/game-rules.md) – was für alle Spiele gilt
- [Scrabble-Regeln](docs/scrabble-rules.md) – Spielablauf, Wertung und offene Entscheidungen
- [Scrabble Dice](docs/scrabble-dice.md) – Würfelsatz, Zugprüfung und Rundenwechsel
- [Boggle](docs/boggle.md) – Wortsuche auf Zeit, Auswertung und Bedienung
- [Wortprüfung](docs/word-validation.md) – zulässige Worte und Ableitungen
- [NPCs](npc/README.md) – Profile, Stärken und Zugsuche
- [Regelcode-Format](docs/rule-code-format.md) – Bitbelegung und Status der Profile
- [docs/piqad.md](docs/piqad.md) – pIqaD-Darstellungsvarianten
- [Testserver](docs/test-server.md) – lokal testen, Partien wiedergeben
- [Videowerkzeug](scripts/video/README.md) – Filme aus heruntergeladenen Partien
- [Verwaltung](docs/admin.md) – Admin-Seite einrichten und bedienen
- [Managed Avatars](docs/managed-avatars.md) – Bereitstellung, Import und aktuelles Verhalten
- [docs/name-moderation.md](docs/name-moderation.md) – gesperrte Namen und Wortlisten
- [AGENTS.md](AGENTS.md) – Arbeitsanweisungen
- [OPEN_ISSUES.md](OPEN_ISSUES.md) – offene Tests und Lücken
- [Mögliche Entwicklungen](docs/possible-developments.md) – Ideen für spätere Ausbaustufen

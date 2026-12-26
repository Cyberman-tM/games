# Klingonische Online-Spiele

Das Projekt bietet klingonisches Scrabble und Scrabble Dice für mehrere
Browser. Beide Spiele teilen sich den Raum mit Regelpanel, Chat und
Zugverlauf. Der Spielführer wählt den Spieltyp im Regelpanel und kann
nach Partieende in der Ergebnisansicht oder in der Spielführung eine
neue Partie mit den zuletzt gespeicherten Regeln starten.

## Status

Die PoC-Implementierung ist nach Azure deploybar. Die Azure-Functions-API nutzt Azure Table Storage und Blob Storage. Ein formaler Mehrbrowser-Abnahmetest gegen Azure steht noch aus.

## Lokal testen

Derzeit gibt es keinen lokalen Server. Der frühere Nachbau der API in
JavaScript wurde entfernt, damit die Spiellogik nur noch in `api/` liegt.
Vorgesehen ist, die echte API lokal mit den Azure Functions Core Tools und
dem Speicher-Emulator Azurite zu starten.

Die [Frontend-Konfiguration](frontend/config.js) verweist auf Azure. Für
einen lokalen Test müssen `API_BASE_URL` und `SIGNAL_BASE_URL` auf die
lokale API und den lokalen Blob-Speicher zeigen. Diese Änderung nicht committen.

## Startseite

Die Startseite bietet getrennte Bereiche zum Beitreten und Erstellen.
Offene Räume lassen sich direkt aus der Liste oder über ihren Namen bzw.
den sechsstelligen Raumcode betreten. Beim Erstellen sind Name und
Regelcode optional.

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

Das Projekt unter `api/` ist eine .NET-10-Isolated-Worker-Function-App. Für Azure werden `AzureWebJobsStorage`, `FUNCTIONS_WORKER_RUNTIME=dotnet-isolated` und `AllowedOrigins` benötigt. Secrets gehören ausschließlich in Azure Application Settings oder lokale, nicht versionierte Einstellungen.

Für den Spielbetrieb benötigt Azure zusätzlich `SignalStorageConnection`.
Darüber sind Signale, Kommentare und die für das Brett benötigte
Partiehistorie verfügbar.

## Dokumentation

- [Einstieg für einen neuen Chat](docs/chat-handoff.md) – maßgebliche Quellen, Stand und geprüfte Fälle
- [REQUIREMENTS.md](REQUIREMENTS.md) – Anforderungen und Abnahmestatus
- [DECISIONS.md](DECISIONS.md) – technische Entscheidungen
- [BACKEND_CONTRACT.md](BACKEND_CONTRACT.md) – aktueller REST-Vertrag
- [Spielregeln](docs/game-rules.md) – Übersicht beider Spieltypen
- [Scrabble-Regeln](docs/scrabble-rules.md) – Spielablauf, Wertung und geplante Regeln
- [Scrabble Dice](docs/scrabble-dice.md) – Würfelsatz, Zugprüfung und Rundenwechsel
- [Regelcode-Format](docs/rule-code-format.md) – Bitbelegung und Status der Profile
- [docs/piqad.md](docs/piqad.md) – pIqaD-Darstellungsvarianten
- [Managed Avatars](docs/managed-avatars.md) – Bereitstellung, Import und aktuelles Verhalten
- [docs/name-moderation.md](docs/name-moderation.md) – gesperrte Namen und Wortlisten
- [AGENTS.md](AGENTS.md) – Arbeitsanweisungen
- [OPEN_ISSUES.md](OPEN_ISSUES.md) – offene Punkte
- [Mögliche Entwicklungen](docs/possible-developments-remaining.md) – Ideen für spätere Ausbaustufen

# Klingonische Online-Spiele

Das Projekt bietet klingonisches Scrabble und Scrabble Dice für mehrere
Browser. Beide Spiele teilen sich den Raum mit Regelpanel, Chat und
Zugverlauf. Der Spielführer wählt den Spieltyp im Regelpanel und kann
nach Partieende in der Ergebnisansicht oder in der Spielführung eine
neue Partie mit den zuletzt gespeicherten Regeln starten.

## Status

Die PoC-Implementierung ist lokal testbar und nach Azure deploybar. Die Azure-Functions-API nutzt Azure Table Storage; der lokale Node-Testserver verwendet bewusst nur den Arbeitsspeicher. Ein formaler Mehrbrowser-Abnahmetest gegen Azure steht noch aus.

## Schnellstart lokal

Voraussetzung ist Node.js mit `node:sqlite`. Der lokale Server wurde mit
Node.js `26.13.1` geprüft.

```powershell
node local-dev/server.mjs
```

Der lokale Server stellt seine REST-API unter `http://localhost:7071/api/`
bereit. Die HTML-Seite liegt unter `http://localhost:7071/frontend/`.
Für einen vollständig lokalen Browser-Test braucht das Frontend eine lokale
Konfiguration mit `API_BASE_URL = ""` und `SIGNAL_BASE_URL = "/signals"`.
Die versionierte [Frontend-Konfiguration](frontend/config.js) verweist auf
Azure. Auch eine über localhost ausgelieferte Seite nutzt diese Ziele,
solange die Konfiguration nicht lokal überschrieben wird.

Die Startseite bietet getrennte Bereiche zum Beitreten und Erstellen.
Offene Räume lassen sich direkt aus der Liste oder über ihren Namen bzw.
den sechsstelligen Raumcode betreten. Beim Erstellen sind Name und
Regelcode optional. Die Daten des lokalen Servers gehen beim Neustart verloren.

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

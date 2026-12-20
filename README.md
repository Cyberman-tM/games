# Klingonische Online-Spiele

Das Projekt bietet klingonisches Scrabble für mehrere Browser. Spieler teilen
sich ein Brett und einen Raum mit Regelbildschirm, Chat und Zugverlauf.

## Status

Die PoC-Implementierung ist lokal testbar und nach Azure deploybar. Die Azure-Functions-API nutzt Azure Table Storage; der lokale Node-Testserver verwendet bewusst nur den Arbeitsspeicher. Ein formaler Mehrbrowser-Abnahmetest gegen Azure steht noch aus.

## Schnellstart lokal

Voraussetzung ist Node.js mit `node:sqlite`. Der lokale Server wurde mit
Node.js `26.13.1` geprüft.

```powershell
node local-dev/server.mjs
```

Danach `http://localhost:7071/frontend/` öffnen. Ein Raum kann ohne Namen automatisch erzeugt werden; bestehende Räume lassen sich über Raumname oder sechsstelligen Raumcode betreten. Die Daten des lokalen Servers gehen beim Neustart verloren.

## Azure Functions

Das Projekt unter `api/` ist eine .NET-10-Isolated-Worker-Function-App. Für Azure werden `AzureWebJobsStorage`, `FUNCTIONS_WORKER_RUNTIME=dotnet-isolated` und `AllowedOrigins` benötigt. Secrets gehören ausschließlich in Azure Application Settings oder lokale, nicht versionierte Einstellungen.

Für den Spielbetrieb benötigt Azure zusätzlich `SignalStorageConnection`.
Darüber sind Signale, Kommentare und die für das Brett benötigte
Partiehistorie verfügbar.

## Dokumentation

- [REQUIREMENTS.md](REQUIREMENTS.md) – Anforderungen und Abnahmestatus
- [DECISIONS.md](DECISIONS.md) – technische Entscheidungen
- [BACKEND_CONTRACT.md](BACKEND_CONTRACT.md) – aktueller REST-Vertrag
- [Scrabble-Regeln](docs/scrabble-rules.md) – Spielablauf, Wertung und geplante Regeln
- [Regelcode-Format](docs/rule-code-format.md) – Bitbelegung und Status der Profile
- [docs/piqad.md](docs/piqad.md) – pIqaD-Darstellungsvarianten
- [docs/name-moderation.md](docs/name-moderation.md) – gesperrte Namen und Wortlisten
- [AGENTS.md](AGENTS.md) – Arbeitsanweisungen
- [OPEN_ISSUES.md](OPEN_ISSUES.md) – offene Punkte
- [Mögliche Entwicklungen](docs/possible-developments-remaining.md) – Ideen für spätere Ausbaustufen

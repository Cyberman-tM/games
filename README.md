# Klingonische Online-Spiele

PoC 01 prüft die gemeinsame Verwaltung eines serverseitigen Spielzustands: Mehrere Browser teilen sich einen Würfelraum, Spieler dürfen würfeln und Zuschauer dürfen nur zusehen.

## Status

Die PoC-Implementierung ist lokal testbar und nach Azure deploybar. Die Azure-Functions-API nutzt Azure Table Storage; der lokale Node-Testserver verwendet bewusst nur den Arbeitsspeicher. Ein formaler Mehrbrowser-Abnahmetest gegen Azure steht noch aus.

## Schnellstart lokal

Voraussetzungen: Node.js 20 oder neuer.

```powershell
node local-dev/server.mjs
```

Danach `http://localhost:7071/frontend/` öffnen. Ein Raum kann ohne Namen automatisch erzeugt werden; bestehende Räume lassen sich über Raumname oder sechsstelligen Raumcode betreten. Die Daten des lokalen Servers gehen beim Neustart verloren.

## Azure Functions

Das Projekt unter `api/` ist eine .NET-10-Isolated-Worker-Function-App. Für Azure werden `AzureWebJobsStorage`, `FUNCTIONS_WORKER_RUNTIME=dotnet-isolated` und `AllowedOrigins` benötigt. Secrets gehören ausschließlich in Azure Application Settings oder lokale, nicht versionierte Einstellungen.

## Dokumentation

- [REQUIREMENTS.md](REQUIREMENTS.md) – Anforderungen und Abnahmestatus
- [DECISIONS.md](DECISIONS.md) – technische Entscheidungen
- [BACKEND_CONTRACT.md](BACKEND_CONTRACT.md) – vereinbarter Backend-Vertrag
- [docs/piqad.md](docs/piqad.md) – pIqaD-Darstellungsvarianten
- [docs/name-moderation.md](docs/name-moderation.md) – gesperrte Namen und Wortlisten
- [AGENTS.md](AGENTS.md) – Arbeitsanweisungen
- [OPEN_ISSUES.md](OPEN_ISSUES.md) – offene Punkte
- [docs/possible-developments.md](docs/possible-developments.md) – mögliche spätere Entwicklungen
- [docs/possible-developments-remaining.md](docs/possible-developments-remaining.md) – bereinigte Liste der noch offenen Entwicklungen

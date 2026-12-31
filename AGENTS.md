# Arbeitsanweisungen

- Änderungen klein und nachvollziehbar halten.
- Keine Secrets, Verbindungszeichenfolgen oder privaten URLs committen.
- REST-Verträge in Frontend und Azure-API synchron halten. Den Testserver
  `scripts/test-server.mjs` dabei mitziehen.
- Zum Testen im Browser und für Aufnahmen den
  [lokalen Testserver](docs/test-server.md) verwenden, nicht Azure. Er kann auch
  exportierte Partien wiedergeben. Seine Schnittstelle `/api/replay/` stabil halten
  und nicht in `api/` nachbauen.
- Bis auf Widerruf ist keine Abwärtskompatibilität erforderlich; bestehende
  Daten- und API-Formate dürfen bei Änderungen angepasst werden.
- Nach Änderungen mindestens `dotnet build api` und bei Frontend-Änderungen
  `node --check` für jede geänderte Datei in `frontend/js/` ausführen.
- Funktionen, die Azure-Ressourcen kosten können, erst nach ausdrücklicher Zustimmung aktivieren.
- Niemals ohne ausdrückliche Aufforderung committen oder pushen.
- Code menschenlesbar schreiben, auch HTML und CSS: eine Anweisung bzw. eine
  CSS-Eigenschaft pro Zeile, Zeilen möglichst höchstens 120 Zeichen. Lange
  Bedingungen, Parameterlisten und HTML-Bausteine umbrechen. Nur
  zusammenhängende Texte und URLs dürfen länger sein.
- Frontend-Code gehört in die thematisch passende Datei in `frontend/js/`
  (Übersicht in `docs/chat-handoff.md`). Die Dateien sind klassische Skripte
  mit gemeinsamem Namensraum: Namen dürfen nur einmal vorkommen, neue Dateien
  in `frontend/index.html` vor `app.js` mit `?v=__BUILD_REVISION__` eintragen.

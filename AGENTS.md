# Arbeitsanweisungen

- Änderungen klein und nachvollziehbar halten.
- Keine Secrets, Verbindungszeichenfolgen oder privaten URLs committen.
- REST-Verträge in Frontend, Azure-API und lokalem Testserver synchron halten.
- Bis auf Widerruf ist keine Abwärtskompatibilität erforderlich; bestehende Daten- und API-Formate dürfen bei Änderungen angepasst werden.
- Nach Änderungen mindestens `node --check local-dev/server.mjs` ausführen.
- Funktionen, die Azure-Ressourcen kosten können, erst nach ausdrücklicher Zustimmung aktivieren.
- Niemals ohne ausdrückliche Aufforderung committen oder pushen.

# Arbeitsanweisungen

- Änderungen klein und nachvollziehbar halten.
- Keine Secrets, Verbindungszeichenfolgen oder privaten URLs committen.
- REST-Verträge in Frontend und Azure-API synchron halten.
- Bis auf Widerruf ist keine Abwärtskompatibilität erforderlich; bestehende Daten- und API-Formate dürfen bei Änderungen angepasst werden.
- Nach Änderungen mindestens `dotnet build api` und bei Frontend-Änderungen `node --check frontend/app.js` ausführen.
- Funktionen, die Azure-Ressourcen kosten können, erst nach ausdrücklicher Zustimmung aktivieren.
- Niemals ohne ausdrückliche Aufforderung committen oder pushen.
- Code menschenlesbar schreiben, auch HTML und CSS: eine Anweisung bzw. eine CSS-Eigenschaft pro Zeile, Zeilen möglichst höchstens 120 Zeichen. Lange Bedingungen, Parameterlisten und HTML-Bausteine umbrechen. Nur zusammenhängende Texte und URLs dürfen länger sein.

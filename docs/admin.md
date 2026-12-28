# Verwaltung

Auf der Admin-Seite sieht man alle offenen Räume, kann sie schließen, ihnen
Nachrichten senden und weitere Administratoren eintragen. Die API liefert die Seite
selbst aus:

```text
https://<Adresse der API>/api/manage
```

Die Adresse der API steht als `API_BASE_URL` in
[config.js](../frontend/config.js). Angemeldet wird man über GitHub. Alle
Administratoren dürfen dasselbe. Nur der Hauptadministrator steht fest in Azure
und lässt sich auf der Seite nicht entfernen.

## Einrichten

### 1. GitHub

1. Auf GitHub oben rechts auf das Profilbild, dann **Settings**, ganz unten
   **Developer settings**, **OAuth Apps** und **New OAuth App**.
2. Ausfüllen:
   - **Application name**: frei wählbar, er erscheint bei der Anmeldung
   - **Homepage URL**: Adresse des Spiels
   - **Authorization callback URL**: `https://<Adresse der API>/api/manage/callback`
   - **Enable Device Flow**: aus lassen
3. **Register application** wählen. Die **Client ID** steht auf der nächsten Seite.
4. **Generate a new client secret** wählen und den Wert gleich kopieren. GitHub
   zeigt ihn nur einmal.
5. Die eigene GitHub-Nummer nachsehen: `https://api.github.com/users/<GitHub-Name>`
   im Browser öffnen. Gebraucht wird die Zahl bei `id`.

### 2. Azure

1. Im Azure-Portal die Function App öffnen, dann **Settings** und
   **Environment variables**, Reiter **App settings**.
2. Mit **Add** drei Einträge anlegen:

   | Name | Wert |
   | --- | --- |
   | `GITHUB_CLIENT_ID` | Client ID aus GitHub |
   | `GITHUB_CLIENT_SECRET` | Client Secret aus GitHub |
   | `ADMIN_GITHUB_ID` | eigene GitHub-Nummer, nicht der Name |

3. Unten **Apply** wählen und bestätigen. Azure startet die App dabei neu.

Das Client Secret gehört nur nach Azure, nie ins Repository. Fehlt einer der
drei Werte, ist die Anmeldung ausgeschaltet.

## Räume schließen

Wer noch in einem geschlossenen Raum ist, landet auf der Startseite und liest dort
den Grund. Der Browser tritt nicht von selbst wieder bei.

Unabhängig davon schließt sich ein Raum nach zwei Stunden ohne Aktivität. Das
regelt `InactiveRoomTimeout` in [GameFunctions.cs](../api/GameFunctions.cs). Was als
Aktivität zählt, steht im
[Backend-Vertrag](../BACKEND_CONTRACT.md#schließen-trotz-anwesenheit).

## Nachrichten senden

Eine Nachricht steht hervorgehoben im Chat des Raums. Zusätzlich erscheint sie oben
im Bild, bis man **Verstanden** wählt. Wer erst später beitritt, sieht sie nur im
Chat. Absender ist „Administrator“, ohne GitHub-Namen. Der Text wird nicht
übersetzt.

Antworten sieht man auf der Admin-Seite nicht. Eine Nachricht zählt nicht als
Aktivität und hält einen vergessenen Raum deshalb nicht offen.

## Sicherheit

- Die Seite selbst ist öffentlich und enthält nichts Geheimes. Alle Daten kommen
  aus Aufrufen, die bei jedem Mal die Anmeldung und die Admin-Liste prüfen. Wer
  entfernt wird, hat deshalb sofort keinen Zugang mehr.
- Die Anmeldung gilt acht Stunden. Sie liegt in einem signierten Cookie, das
  JavaScript nicht lesen kann und das andere Websites nicht mitschicken können.
- Von GitHub kommen nur Nummer und Name. Das Zugriffstoken wird nicht gespeichert.
- Die Tabelle `Admins` enthält die GitHub-Nummer, weil sich Namen ändern können.
- Ein neues Client Secret in Azure meldet alle Administratoren ab.

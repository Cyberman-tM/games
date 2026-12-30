# Verwaltung

Auf der Admin-Seite sieht man alle offenen Räume, auch private, kann sie schließen, ihnen
Nachrichten senden, Managed Avatare und Motive anlegen und weitere Administratoren
eintragen. Man erreicht sie über die Adresse des Spiels:

```text
https://<Adresse des Spiels>/loh
```

*loH* heißt auf Klingonisch „verwalten“. Andere Schreibweisen wie `/loH` leitet die
Fehlerseite [404.html](../frontend/404.html) weiter. Im Spiel führt absichtlich kein Link
dorthin.

[loh.html](../frontend/loh.html) leitet nur weiter. Die Seite selbst liefert die API unter
`https://<Adresse der API>/api/manage` aus. Die Adresse der API steht als `API_BASE_URL` in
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
2. Mit **Add** diese Einträge anlegen:

   | Name | Wert |
   | --- | --- |
   | `GITHUB_CLIENT_ID` | Client ID aus GitHub |
   | `GITHUB_CLIENT_SECRET` | Client Secret aus GitHub |
   | `ADMIN_GITHUB_ID` | eigene GitHub-Nummer, nicht der Name |
   | `GAME_URL` | Adresse der Startseite des Spiels, für die Links der Managed Avatare |

3. Unten **Apply** wählen und bestätigen. Azure startet die App dabei neu.

Das Client Secret gehört nur nach Azure, nie ins Repository. Fehlt einer der
ersten drei Werte, ist die Anmeldung ausgeschaltet. Fehlt nur `GAME_URL`, zeigt die
Seite bei neuen Links bloß das Ende, und die Adresse ist von Hand davorzusetzen.

### Bilder in Azure

Die Bilder liegen im Blob-Container `avatars` im selben Speicherkonto wie die Signale
(`SignalStorageConnection`). Die API legt ihn beim ersten Hochladen öffentlich lesbar an.
Dafür braucht das Speicherkonto zwei Einstellungen:

- **Settings**, **Configuration**, **Allow Blob anonymous access**: eingeschaltet. Sonst
  meldet die Admin-Seite, dass der Speicher keine Bilder annimmt.
- **Resource sharing (CORS)**, **Blob service**: `GET` für die Adresse des Spiels erlaubt.
  Sonst bleiben einfärbbare Motive im Spiel unsichtbar.

Beides brauchen auch die Signale, die der Browser direkt aus diesem Konto liest.

## Räume schließen

Wer noch in einem geschlossenen Raum ist, landet auf der Startseite und liest dort
den Grund. Der Browser tritt nicht von selbst wieder bei.

Unabhängig davon schließt sich ein Raum nach zwei Stunden ohne Aktivität. Das
regelt `InactiveRoomTimeout` in [GameFunctions.cs](../api/GameFunctions.cs). Was als
Aktivität zählt, steht im
[Backend-Vertrag](../BACKEND_CONTRACT.md#schließen-trotz-anwesenheit).

## Private Räume

Private Räume stehen immer in der Liste der Admin-Seite und sind als **privat**
gekennzeichnet. **Privat machen** und **Öffentlich machen** gehen jederzeit, auch
während einer Partie. Der Raum erfährt nicht, wer umgeschaltet hat.

## Zuschauer begrenzen

In einen Raum passen normalerweise 20 Zuschauer. Mit **Zuschauer höchstens** lässt sich
das für einen einzelnen Raum jederzeit ändern, von 0 bis 100. Das gilt, bis der Raum
geschlossen wird. Ein niedrigerer Wert entfernt niemanden, es kommt nur niemand mehr dazu.

Den Standardwert regelt `DefaultMaxSpectators` in
[GameFunctions.cs](../api/GameFunctions.cs).

## Nachrichten senden

Eine Nachricht steht hervorgehoben im Chat des Raums. Zusätzlich erscheint sie oben
im Bild, bis man **Verstanden** wählt. Wer erst später beitritt, sieht sie nur im
Chat. Absender ist „Administrator“, ohne GitHub-Namen. Der Text wird nicht
übersetzt.

Antworten sieht man auf der Admin-Seite nicht. Eine Nachricht zählt nicht als
Aktivität und hält einen vergessenen Raum deshalb nicht offen.

## Managed Avatare

Ein Managed Avatar hat einen fest vergebenen Namen und ein Bild. Nach dem Anlegen zeigt
die Seite den privaten Link **einmal** an, denn gespeichert wird nur ein Hash. Ging er
verloren, hilft **Neuer Link**. Der alte gilt dann nicht mehr.

- **Bearbeiten:** Wer den Avatar schon übernommen hat, behält Name und Bild, bis er den
  Link neu öffnet.
- **Sperren:** Der Link gilt nicht mehr, und auch wer den Avatar schon hat, kommt damit in
  keinen Raum. Wer gerade in einem Raum ist, bleibt bis zum Verlassen drin.
- **Löschen:** wirkt wie Sperren, entfernt aber auch die Bilder. Der Name wird wieder frei.

Technisches steht in [managed-avatars.md](managed-avatars.md).

## Motive

Hochgeladene Motive stehen allen Spielern neben den sechs eingebauten zur Auswahl. Ein
einfärbbares Motiv dient als Schablone: Es übernimmt die Vordergrundfarbe des Spielers und
braucht einen transparenten Hintergrund. Ein Motiv lässt sich nur ausblenden, nicht
löschen, damit es bei niemandem fehlt, der es schon verwendet.

Angenommen werden PNG, JPEG, WebP und SVG. Der Browser verkleinert jedes Bild auf
höchstens 256 × 256 Pixel und macht daraus ein PNG. Avatare schneidet er quadratisch zu.

## Sicherheit

- Die Seite selbst ist öffentlich und enthält nichts Geheimes. Alle Daten kommen
  aus Aufrufen, die bei jedem Mal die Anmeldung und die Admin-Liste prüfen. Wer
  entfernt wird, hat deshalb sofort keinen Zugang mehr.
- Die Anmeldung gilt acht Stunden. Sie liegt in einem signierten Cookie, das
  JavaScript nicht lesen kann und das andere Websites nicht mitschicken können.
- Von GitHub kommen nur Nummer und Name. Das Zugriffstoken wird nicht gespeichert.
- Die Tabelle `Admins` enthält die GitHub-Nummer, weil sich Namen ändern können.
- Bilder nimmt die API nur als PNG bis 300 KB und 256 × 256 Pixel an. SVG-Dateien werden
  nie gespeichert, weil darin Skripte stecken können.
- Ein neues Client Secret in Azure meldet alle Administratoren ab.

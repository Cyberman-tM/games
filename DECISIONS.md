# Technische Entscheidungen

Die [Spielregeln](docs/game-rules.md) führen zu den Entscheidungen für
Scrabble, Scrabble Dice und Boggle.
Das [Regelcode-Format](docs/rule-code-format.md) enthält Bitbelegung und
Profilwerte. Der [Backend-Vertrag](BACKEND_CONTRACT.md) beschreibt die
Schnittstelle.

## Regelentscheidungen festhalten

Eine Spielregel steht verbindlich in der Doku des jeweiligen Spieltyps. Bitwerte und
technische Übertragung stehen in den verlinkten Fachdokumenten. Vorschläge sammeln
die [möglichen Entwicklungen](docs/possible-developments.md),
[Offene Punkte](OPEN_ISSUES.md) enthält Lücken und ausstehende Tests.

Bei einer Regeländerung gehört die Entscheidung in dieselbe Änderung wie
der Code. Ist ihre Wirkung noch nicht eingebaut, bleibt die Entscheidung
mit dem Status „vorgesehen“ im Regeltext stehen. Beim Aufräumen können
Wiederholungen entfallen, sobald eine eindeutige Stelle für die Regel und
ihre Ausnahmen existiert.

## Serverzustand und Polling

Azure Functions verwaltet Räume und Teilnehmer in Table Storage. Azure
speichert Ereignisse und Kommentare getrennt in Blob Storage.
Azure nutzt ETags für konkurrierende Aktualisierungen. Die privaten Hände
liegen gemeinsam mit dem Spielzustand in der Raumzeile. Dadurch werden ein
Zug samt Hand und der Beginn einer Folgepartie jeweils in einem Schritt
gespeichert. Bei Scrabble Dice liegen dort außerdem Zugreihenfolge,
Rundennummer, Zugkennung, verbrauchte Würfel und Passzüge der laufenden
Runde. Bei Boggle schreiben alle gleichzeitig, deshalb liegen die Worte dort in der
Teilnehmerzeile. So blockieren die Spieler einander nicht. In die Historie kommen die
Worte erst mit der Auswertung.

Die vom Spielführer konfigurierte Zugreihenfolge gehört zum Raum.
Sie bleibt bei einer Revanche oder beim Spieltypwechsel erhalten.
Der Raumzustand liefert die wirksame Reihenfolge mit aktuellen
Spielerkennungen. Neu beitretende Spieler folgen den gesetzten Plätzen.
Das gilt auch für Zuschauer, die wieder Spieler werden: Ihr früherer Platz
wird aus der Reihenfolge gelöscht.

Der Client fragt den kleinen Signal-Blob mit der Raumversion regelmäßig ab.
Er lädt bei höherer Version den Raumzustand über die API. Der Heartbeat
meldet Anwesenheit sowie Versionen und Sequenzen. Die Historie des Servers
bleibt für alle Clients maßgeblich.

Die Verlaufsliste zeigt höchstens 200 Historienereignisse. Brett und
Punktestände stehen separat im Raumzustand. Bei Scrabble und Dice
bleibt das Brett über Runden hinweg belegt. Bei Scrabble Dice leert es
sich mit jedem neuen Durchgang. Der Server leitet Brett
und Punktestände aus der vollständigen Partiehistorie ab,
die er auch für Zugprüfung und Wertung verwendet. Fehlen dort nach einem
Azure-Teilausfall die letzten Ereignisse, ergänzt er sie aus dem Raum. Mehr dazu
steht unter [Raumzustand und Synchronisation](BACKEND_CONTRACT.md#raumzustand-und-synchronisation).

Das Spielende speichert die Rangliste einschließlich bereits ausgeschiedener
Spieler im Raumzustand und in der Historie der Partie. Bei einem
ausdrücklichen Austritt bleiben für die Partie die Teilnehmerkennung,
der Anzeigename und die aus der Historie ermittelbaren Punkte erhalten.
Spätere Beitritte ändern die gespeicherte Rangliste nicht.

## Eine Spiellogik

Maßgeblich ist nur die Serverlogik der Azure-API. Der
[lokale Testserver](README.md#lokal-testen) bildet sie in JavaScript nach. Er
dient zum Ausprobieren im Browser und für Aufnahmen und wird nicht
veröffentlicht. Weichen beide voneinander ab, gilt die API, und der Testserver
wird angepasst.

## Identität und Profile

Teilnehmer erhalten pro Beitritt eine Kennung und ein Session-Token.
Das Projekt verwendet derzeit keine Spielerkonten. Aktive Anzeigenamen sind
serverweit eindeutig. Raumnamen dürfen mehrfach vorkommen, denn intern zählt nur
der Raumcode. Azure verwaltet Namensreservierungen über `NameClaims`. Das
Browserprofil wird über die Option „Profildaten in diesem Browser merken“ gespeichert. Ein erfolgreicher Import eines
[Managed Avatars](docs/managed-avatars.md) aktiviert die Option und speichert
das Profil direkt. Übernommene Managed Avatare merkt sich der Browser getrennt
vom Profil, damit man zwischen ihnen und dem eigenen Avatar wechseln kann. Die Avatar-Vorschau wird im Client aufgebaut.

## QR-Code im Browser

Den QR-Code für einen Raum erzeugt [qr-code.js](frontend/js/qr-code.js) selbst. Ein
Webdienst bekäme sonst den Raumcode zu sehen, auch den privater Räume. Der Code deckt nur ab,
was ein Link braucht: höchstens 106 Zeichen.

## Wiedergabe im Browser

Die Wiedergabe einer heruntergeladenen Partie läuft ganz im Browser. Ein Upload brächte
fremde Dateien auf den Server, und dort müssten sie geprüft und wieder gelöscht werden.

Jeder kann so eine Datei verändern oder erfinden und weitergeben. Deshalb baut
[check-game.mjs](frontend/replay/check-game.mjs) die Partie neu auf, bevor die Seite etwas
davon zeigt:

- Übernommen werden nur bekannte Felder. Jedes hat einen erlaubten Typ und Bereich.
- Ein falscher Wert, etwa HTML in einem Namen oder ein Stein neben dem Brett, macht die
  ganze Datei ungültig. Die Meldung nennt die Stelle.
- Bilder kommen nur aus dem Projekt und dem eigenen Speicher, Links nur von klingon.wiki.
  Andere Adressen fallen weg, sonst könnte jemand sehen, wer die Datei öffnet.
- Die Datei darf höchstens 5 MB groß sein.

Die Prüfung verhindert, dass eine Datei Schaden anrichtet. Sie beweist nicht, dass die Partie
echt ist. Dafür müsste der Server die Datei signieren.

Seite und Testserver berechnen die Bilder mit demselben Kern,
[replay-core.mjs](frontend/replay/replay-core.mjs).

## Änderungen während der Testphase

Bis auf Widerruf dürfen REST-Payloads, Regelcodes und gespeicherte Spielzustände
während der internen Testphase direkt geändert werden. Vor Veröffentlichung
wird die Entscheidung zur Abwärtskompatibilität erneut bewertet. Änderungen
am Vertrag werden in Frontend, Azure-API und
Formatbeschreibung gemeinsam nachvollzogen.

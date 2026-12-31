# Technische Entscheidungen

Die [Spielregeln](docs/game-rules.md) führen zu den Entscheidungen für
Scrabble, Scrabble Dice und Boggle.
Das [Regelcode-Format](docs/rule-code-format.md) enthält Bitbelegung und
Profilwerte. Der [Backend-Vertrag](BACKEND_CONTRACT.md) beschreibt die
Schnittstelle.

## Regelentscheidungen festhalten

Eine Spielregel steht verbindlich in der Doku des jeweiligen Spieltyps. Bitwerte und
technische Übertragung stehen in den verlinkten Fachdokumenten. Der
Entwicklungsplan enthält Vorschläge. [Offene Punkte](OPEN_ISSUES.md) enthält
Lücken und zurückgestellte Arbeiten.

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
Runde. Bei Boggle schreiben alle gleichzeitig, deshalb liegen die Wörter dort in der
Teilnehmerzeile. So blockieren die Spieler einander nicht. In die Historie kommen die
Wörter erst mit der Auswertung.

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

Die Serverlogik liegt nur in der Azure-API. Der frühere lokale Testserver
bildete sie in JavaScript nach. Jede Regel musste dadurch doppelt gepflegt
werden, und beide Fassungen liefen auseinander. Lokale Tests sollen künftig
die echte API verwenden.

## Identität und Profile

Teilnehmer erhalten pro Beitritt eine Kennung und ein Session-Token.
Das Projekt verwendet derzeit keine Spielerkonten. Aktive Anzeigenamen sind
serverweit eindeutig. Raumnamen dürfen mehrfach vorkommen, denn intern zählt nur
der Raumcode. Azure verwaltet Namensreservierungen über `NameClaims`. Das
Browserprofil wird über die Option „Profildaten in diesem Browser merken“ gespeichert. Ein erfolgreicher Import eines
[Managed Avatars](docs/managed-avatars.md) aktiviert die Option und speichert
das Profil direkt. Übernommene Managed Avatare merkt sich der Browser getrennt
vom Profil, damit man zwischen ihnen und dem eigenen Avatar wechseln kann. Die Avatar-Vorschau wird im Client aufgebaut.

## Änderungen während der Testphase

Bis auf Widerruf dürfen REST-Payloads, Regelcodes und gespeicherte Spielzustände
während der internen Testphase direkt geändert werden. Vor Veröffentlichung
wird die Entscheidung zur Abwärtskompatibilität erneut bewertet. Änderungen
am Vertrag werden in Frontend, Azure-API und
Formatbeschreibung gemeinsam nachvollzogen.

# Anforderungen

## PoC 01 – Multiplayer-Würfel

Implementiert:

- Räume über einen gemeinsamen Einstieg erstellen oder per Raumname/sechsstelliger Raumkennung beitreten
- Spielername mit maximal 30 Zeichen sowie Rolle Spieler/Zuschauer
- Teilnehmerliste mit aktivem/inaktivem Status
- Serverseitiger Würfelwurf von 1 bis 6
- Letztes Ergebnis, auslösender Spieler und monoton steigende Versionsnummer
- Polling standardmäßig alle eine Sekunde
- Zuschauer können nicht würfeln
- Optimistische ETag-Aktualisierung verhindert verlorene parallele Würfe
- Verschiedene Räume sind voneinander getrennt

## Teststatus

Lokal implementiert und gegen Azure deploybar. Ein formaler Mehrbrowser-Abnahmetest gegen Azure steht noch aus.

## Nicht Teil dieses PoC

Spielregeln, Wörterbuch, Chat, Lobby, Konten, Ranglisten und aufwendiges Design.

## LandingPage / Raumauswahl

Die Seite vor dem Beitritt heißt `LandingPage`. Eine Ansicht innerhalb eines bereits betretenen Raums heißt `RoomPage`; der Wartezustand darin heißt `WaitingRoom`.

Die LandingPage soll bieten:

- lokales Speichern des öffentlichen Profils auf ausdrückliche Zustimmung des Nutzers
- ausdrücklichen Hinweis, Session-Tokens nicht dauerhaft zu speichern
- Erstellen eines Raums mit frei wählbarem, serverweit eindeutigem Namen
- automatisch generierten Raumnamen, falls kein Name eingegeben wird
- Auswahl der Rolle Spieler/Zuschauer für den jeweiligen Beitritt oder die Raumerstellung
- Liste der bis zu zehn aktuell verfügbaren Räume
- Beitritt als Zuschauer oder als Spieler, sofern ein Spielerplatz frei ist
- maximal sechs aktive Spieler pro Raum als Standardgrenze
- Möglichkeit, lokale Anwendungsdaten zu löschen
- Hinweis auf gespeicherte und nicht gespeicherte Daten
- Anzeige der Frontend-Revision während der Entwicklung
- öffentliche Profilfelder für Kommunikationssprache, Land und optionale Avatar-Daten; Initialen-Avatare unterstützen zusätzlich eine wählbare Schriftfarbe

Ein Raumname ist eine serverweit eindeutige Anzeigeinformation. Der technische Raumcode bleibt die öffentliche Kurzkennung des Raums und wird beim direkten Beitritt weiterhin unterstützt.

## Aktueller LandingPage- und Avatar-Stand

- Der gemeinsame Einstieg verwendet den Buttontext `yIchu'!` unabhängig von der UI-Sprache.
- Ein leeres Raumfeld erzeugt automatisch einen Raum; der Platzhalter erklärt diesen Fall.
- Die Auswahl „Profildaten in diesem Browser merken“ betrifft nur die öffentlichen Profildaten. Der technische Raumzugang wird nicht dauerhaft gespeichert.
- Avatar-Typen sind: kein Avatar, Initialen, Motiv, Gravatar und Managed Avatar.
- Die Avatar-Anpassung zeigt nur die für den gewählten Typ sinnvollen Felder. Bei Initialen wird kein Motiv angeboten, bei einem Motiv keine Initialen; die Gravatar-E-Mail erscheint nur bei Gravatar.
- Motive werden kontrolliert aus bereitgestellten Assets zusammengesetzt. Aktuell vorhanden sind Trefoil, Bird of Prey, Faust, Buch, Würfel und Bat'leth. Die frühere Dekorationsschicht wird nicht verwendet.
- Hintergrund- und Vordergrundfarbe werden über eine gemeinsame Farbauswahl geändert; die beiden Vorschaukreise sind ebenfalls klickbar. SVG-Motive können die Vordergrundfarbe übernehmen.
- Die Avatar-Vorschau wird vollständig im Browser erzeugt. Die dekorative pIqaD-Schrift wird nur für klingonischen Text verwendet; deutsche und englische UI-Texte bleiben in normaler Schrift.
- Eine frühere Dekorationsschicht wird vorerst nicht verwendet. Eine neue Dekoration soll später als Rahmen um den Avatar eingeführt werden und wird separat spezifiziert.

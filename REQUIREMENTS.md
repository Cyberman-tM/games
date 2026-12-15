# Anforderungen

## PoC 01 – Multiplayer-Würfel

Implementiert:

- Räume erstellen und per sechsstelliger Raumkennung beitreten
- Anzeigename sowie Rolle Spieler/Zuschauer
- Teilnehmerliste mit aktivem/inaktivem Status
- Serverseitiger Würfelwurf von 1 bis 6
- Letztes Ergebnis, auslösender Spieler und monoton steigende Versionsnummer
- Polling standardmäßig alle eine Sekunde
- Zuschauer können nicht würfeln
- Optimistische ETag-Aktualisierung verhindert verlorene parallele Würfe
- Verschiedene Räume sind voneinander getrennt

## Teststatus

Lokal implementiert und durch statische Prüfung verifiziert. Ein tatsächlicher Test mit mehreren Browsern und Azure-Deployment steht noch aus.

## Nicht Teil dieses PoC

Spielregeln, Wörterbuch, Chat, Lobby, Konten, Ranglisten und aufwendiges Design.

## LandingPage / Raumauswahl

Die Seite vor dem Beitritt heißt `LandingPage`. Eine Ansicht innerhalb eines bereits betretenen Raums heißt `RoomPage`; der Wartezustand darin heißt `WaitingRoom`.

Die LandingPage soll bieten:

- lokales Speichern des öffentlichen Profils auf ausdrückliche Zustimmung des Nutzers
- ausdrücklichen Hinweis, Session-Tokens nicht dauerhaft zu speichern
- Erstellen eines Raums mit frei wählbarem Namen
- automatischen Raumcode als Standardvorschlag für den Raumname, falls kein Name eingegeben wird
- Liste der bis zu zehn aktuell verfügbaren Räume
- Beitritt als Zuschauer oder als Spieler, sofern ein Spielerplatz frei ist
- maximal sechs aktive Spieler pro Raum als Standardgrenze
- Möglichkeit, lokale Anwendungsdaten zu löschen
- Hinweis auf gespeicherte und nicht gespeicherte Daten
- Anzeige der Frontend-Revision während der Entwicklung

Ein Raumname ist eine Anzeigeinformation. Der technische Raumcode bleibt die interne und öffentliche Kurzkennung des Raums.

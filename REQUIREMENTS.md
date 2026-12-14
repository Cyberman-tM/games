# Anforderungen

## PoC 01 – Multiplayer-Würfel

Implementiert:

- Räume erstellen und per sechsstelliger Raumkennung beitreten
- Anzeigename sowie Rolle Spieler/Zuschauer
- Teilnehmerliste mit aktivem/inaktivem Status
- Serverseitiger Würfelwurf von 1 bis 6
- Letztes Ergebnis, auslösender Spieler und monoton steigende Versionsnummer
- Polling standardmäßig alle drei Sekunden
- Zuschauer können nicht würfeln
- Optimistische ETag-Aktualisierung verhindert verlorene parallele Würfe
- Verschiedene Räume sind voneinander getrennt

## Teststatus

Lokal implementiert und durch statische Prüfung verifiziert. Ein tatsächlicher Test mit mehreren Browsern und Azure-Deployment steht noch aus.

## Nicht Teil dieses PoC

Spielregeln, Wörterbuch, Chat, Lobby, Konten, Ranglisten und aufwendiges Design.

# Entscheidungen

## REST plus Polling

Die Spiele sind rundenbasiert. Ein dreisekündiges Polling ist für den PoC ausreichend, leicht zu debuggen und verursacht im Leerlauf keine dauerhaft geöffnete Verbindung.

## Azure Functions plus Table Storage

Functions skaliert bei geringer Nutzung kostenarm. Table Storage passt zum einfachen Zustand und benötigt kein relationales Schema. Der Raumzustand enthält eine monotone `Version`; Teilnehmer werden separat gespeichert.

## Konsistenz bei parallelen Würfen

Ein Wurf liest den Raum mit ETag und aktualisiert ihn mit `If-Match`. Bei einem ETag-Konflikt wird die Operation wiederholt. Dadurch erhält jeder erfolgreiche Wurf eine eigene Versionsnummer.

## Identität im PoC

Es gibt keine Benutzerkonten. Die API stellt pro Beitritt eine zufällige Teilnehmerkennung aus. Das ist für den PoC ausreichend, aber keine belastbare Zugriffskontrolle für eine öffentliche Produktion.

# Anforderungen

## Aktueller Spielumfang

- Raumliste, Raumerstellung und Beitritt als Spieler oder Zuschauer
- Scrabble-Brett, private Hände, Starterwort, Zugprüfung und Punktewertung
- Regelbildschirm und kopierbarer neunstelliger Regelcode
- Raumchat und gemeinsame Zug-Historie
- Versionsabgleich über Signal und Heartbeat

## Teststatus

Lokal implementiert und gegen Azure deploybar. Ein formaler Mehrbrowser-Abnahmetest gegen Azure steht noch aus.

Spielregeln und offene Regeldetails stehen in den
[Scrabble-Regeln](docs/scrabble-rules.md).

## LandingPage / Raumauswahl

Die Seite vor dem Beitritt heißt `LandingPage`. Eine Ansicht innerhalb eines bereits betretenen Raums heißt `RoomPage`; der Wartezustand darin heißt `WaitingRoom`.

Die LandingPage soll bieten:

- lokales Speichern des öffentlichen Profils auf ausdrückliche Zustimmung des Nutzers
- ausdrücklichen Hinweis, Session-Tokens nicht dauerhaft zu speichern
- Erstellen eines Raums mit frei wählbarem, serverweit eindeutigem Namen
- automatisch generierten Raumnamen, falls kein Name eingegeben wird
- Auswahl der Rolle Spieler/Zuschauer beim Beitritt zu einem bestehenden Raum
- Liste der bis zu zehn aktuell verfügbaren Räume
- Vor dem Start Beitritt als Spieler bei freiem Spielerplatz oder als
  Zuschauer. Beim Start und in einer aktiven Partie wandelt der Server
  einen Spielerbeitritt automatisch in einen Zuschauerbeitritt um.
- maximal sechs aktive Spieler pro Raum als Standardgrenze
- Möglichkeit, lokale Anwendungsdaten zu löschen
- Hinweis auf gespeicherte und nicht gespeicherte Daten
- Anzeige der Frontend-Revision während der Entwicklung
- öffentliche Profilfelder für Kommunikationssprache, Land und optionale Avatar-Daten; Initialen-Avatare unterstützen zusätzlich eine wählbare Schriftfarbe

Ein aktiver Raumname ist eine serverweit eindeutige Anzeigeinformation. Räume ohne aktuell aktive Teilnehmer werden nicht gelistet und blockieren den Namen nicht. Der technische Raumcode bleibt die öffentliche Kurzkennung des Raums und wird beim direkten Beitritt weiterhin unterstützt.

## Aktueller LandingPage- und Avatar-Stand

- Der gemeinsame Einstieg verwendet „Raum betreten oder erstellen“ bzw. „Enter or create room“.
- Ein leeres Raumfeld erzeugt automatisch einen Raum; der Platzhalter erklärt diesen Fall.
- Die Auswahl „Profildaten in diesem Browser merken“ betrifft nur die öffentlichen Profildaten. Der technische Raumzugang wird nicht dauerhaft gespeichert.
- Avatar-Typen sind: kein Avatar, Initialen, Motiv, Gravatar und Managed Avatar.
- Die Avatar-Anpassung zeigt nur die für den gewählten Typ sinnvollen Felder. Bei Initialen wird kein Motiv angeboten, bei einem Motiv keine Initialen; die Gravatar-E-Mail erscheint nur bei Gravatar.
- Motive werden kontrolliert aus bereitgestellten Assets zusammengesetzt. Aktuell vorhanden sind Trefoil, Bird of Prey, Faust, Buch, Würfel und Bat'leth. Die frühere Dekorationsschicht wird nicht verwendet.
- Hintergrund- und Vordergrundfarbe werden über eine gemeinsame Farbauswahl geändert; die beiden Vorschaukreise sind ebenfalls klickbar. SVG-Motive können die Vordergrundfarbe übernehmen.
- Die Avatar-Vorschau wird vollständig im Browser erzeugt. Die dekorative pIqaD-Schrift wird nur für klingonischen Text verwendet; deutsche und englische UI-Texte bleiben in normaler Schrift.

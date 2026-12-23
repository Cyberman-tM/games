# Anforderungen

## Aktueller Spielumfang

- Raumliste, Raumerstellung und Beitritt als Spieler oder Zuschauer
- Scrabble-Brett, private Hände, Starterwort, Zugprüfung und Punktewertung
- Spieltypwechsel im Regelpanel durch den Spielführer vor dem Start und
  nach Partieende
- Einstellbare Spielerreihenfolge durch den Spielführer. Die erste
  Position eröffnet die Partie. Die Übersicht zeigt dieselbe Reihenfolge.
- Private Würfel bei [Scrabble Dice](docs/scrabble-dice.md) ab dem Start
  durch den Spielführer. Der erste Spieler der Zugreihenfolge eröffnet
  die Partie mit dem einmalig ausgeteilten Starterwürfel. Nach einem Zug pro
  Spieler bleiben die gelegten Würfel liegen. Der Server verteilt die
  verfügbaren normalen Würfel an die Spieler, die in der Runde gelegt
  haben. Die Anzeige am Brett zeigt die freien normalen Würfel im
  Vorrat. Die Partie endet, sobald der Würfelvorrat
  einschließlich Starterwürfel aufgebraucht ist.
- Bei einem einzelnen Pass behält der Spieler seine Hand. Passen in Scrabble
  alle Spieler nacheinander, werden die Handsteine mit dem Vorrat neu
  verteilt oder die Partie endet gemäß Regelcode. Bei Dice behalten
  passende Spieler ihre Würfel auch beim Rundenwechsel.
- Beide Spieltypen haben eine separate Ablage, eine Zugmeldung und
  Schaltflächen für Zugprüfung und Zugende unter dem Brett. Nur Scrabble
  bietet eine Sortierung. Scrabble Dice bietet stattdessen eine
  Schaltfläche zum Drehen und eine zum Neuwürfeln eines ausgewählten
  Trefoil-Würfels.
- Regelbildschirm und kopierbarer neunstelliger Regelcode
- Einstellbare Zugzeit, Gesamtzeit, Rundenzahl und Punkteziel für Scrabble.
  Eine Revanche übernimmt die eingestellten Limits.
- Raumchat und gemeinsame Zug-Historie. Systemmeldungen führen beq als
  Absender. Sein Profil steht mit der Kennzeichnung **System** unter den
  Zuschauern.
- Verschiebbares Ergebnisfenster nach Partieende mit Sieger und
  Rangliste. Der Spielführer kann daraus direkt eine neue Partie mit den
  zuletzt gespeicherten Regeln starten.
- Versionsabgleich über Signal und Heartbeat

## Teststatus

Lokal implementiert und gegen Azure deploybar. Ein formaler Mehrbrowser-Abnahmetest gegen Azure steht noch aus.

Die [Übersicht der Spielregeln](docs/game-rules.md) führt zu beiden
Spieltypen und ihren offenen Regeldetails.

## LandingPage / Raumauswahl

Die Seite vor dem Beitritt heißt `LandingPage`. Eine Ansicht innerhalb eines bereits betretenen Raums heißt `RoomPage`; der Wartezustand darin heißt `WaitingRoom`.

Die LandingPage soll bieten:

- Änderungshistorie mit Push-Zeitpunkt und kurzer Zusammenfassung für
  das veröffentlichte Spiel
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

- Erstellen und Beitreten haben eigene Bereiche unter dem gemeinsamen Profil.
  Erstellen steht links, Beitreten rechts. Bei schmalen Ansichten steht
  Erstellen oberhalb von Beitreten.
  Offene Räume bieten **Als Spieler beitreten** und **Zuschauen** an.
  Beim Beitritt per Name oder Code wird die Rolle am Eingabefeld gewählt.
- **Raum erstellen** legt mit leerem Namen einen Raum mit automatisch
  erzeugtem Namen an. Der Regelcode ist optional.
- „Profildaten in diesem Browser merken“ speichert das Profil im Browser. Beim erfolgreichen Import eines Managed Avatars wird die Option automatisch aktiviert und das übernommene Profil direkt gespeichert. Der Raumzugang wird nur für die laufende Sitzung gehalten.
- Avatar-Typen sind: kein Avatar, Initialen, Motiv, Gravatar und Managed Avatar.
- In der Spielerliste steht der Name zuerst über die volle Breite und darf
  bei langen Namen umbrechen. Darunter stehen Status, Kommunikationssprache
  mit Flagge und Punkte in einer gemeinsamen Textspalte. Links davon ist
  der Avatar vertikal zentriert; ohne Avatar bleibt derselbe Platz frei.
  Spieler- und Zuschauernamen erscheinen in Warmweiß (`#f5ead0`);
  Gold bleibt Überschriften und besonderen Hervorhebungen vorbehalten.
- Für Initialen stehen die Systemschrift, Lexend und pIqaD zur Auswahl. Das Eingabefeld erlaubt bis zu zwölf Zeichen. Bei pIqaD prüft das Frontend vor dem Raumbeitritt, dass die Eingabe aus einem bis drei gültigen klingonischen Zeichen besteht. `ch`, `gh`, `ng` und `tlh` zählen jeweils als ein Zeichen.
- Beim Initialen-Avatar schlägt die LandingPage die Anfangszeichen des
  Spielernamens vor, zum Beispiel `M` für „Mara“ und `ML` für „Mara Lehmann“.
  Eigene und gespeicherte Initialen bleiben erhalten.
- Die sechs Motive stammen aus dem Projekt. Trefoil, Bird of Prey und Bat’leth übernehmen als SVG-Masken die Vordergrundfarbe. Faust, Buch und Würfel sind PNGs mit festen Motivfarben.
- Initialen und Motive haben eine gemeinsame Farbauswahl für Hintergrund und Vordergrund. Die beiden Farbvorschauen sind anklickbar. Die Oberfläche bietet Militärgrün als Vorgabe an. Beide Backends lehnen den Vorgabewert `military` als Hintergrund ab und akzeptieren denselben Farbwert `#30452f` als freie Farbe.
- Die Vorschau wird im Browser aufgebaut. Gravatar und Managed Avatars erscheinen darin als Bilder, die der Browser von der jeweiligen Bildadresse lädt. Bei Gravatar wandelt der Browser die E-Mail in eine Bild-ID um. Ein gespeichertes Profil kann diese ID wiederverwenden.
- Der Import und der aktuelle Stand der [Managed Avatars](docs/managed-avatars.md) sind separat beschrieben.

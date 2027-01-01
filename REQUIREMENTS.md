# Anforderungen

Spielablauf und Räume beschreiben die [Spielregeln](docs/game-rules.md). Hier
steht, was für Startseite, Profile und Avatare gilt.

## Begriffe

Die Seite vor dem Beitritt heißt `LandingPage`, die Ansicht im Raum `RoomPage`
und deren Wartezustand `WaitingRoom`.

## LandingPage

- Erstellen steht links, Beitreten rechts, darüber das gemeinsame Profil. Bei
  schmalen Ansichten steht Erstellen über Beitreten.
- Der Raumname ist beim Erstellen optional. Ohne Namen erzeugt der Server einen.
  Mehrere Räume dürfen gleich heißen.
- Beim Erstellen wählt man ein Spiel und eine
  [Voreinstellung](docs/game-rules.md#voreinstellungen) der Regeln. Vorausgewählt
  sind Scrabble und **Anfänger**. Mit **Code eingeben …** erscheint statt der
  Spielauswahl ein Feld für den Regelcode, der das Spiel schon enthält.
- Bis zu zehn offene Räume stehen in einer Liste mit **Als Spieler beitreten**
  und **Zuschauen**. Räume, in denen kein Mensch online ist, und private Räume
  fehlen dort.
- Höchstens 50 Räume sind gleichzeitig offen. Verlassene Räume zählen nicht.
- Pro Internetadresse lassen sich höchstens 5 Räume in 10 Minuten erstellen.
- Beitritt geht auch über Raumname oder sechsstelligen Raumcode. Die Rolle wird
  dann am Eingabefeld gewählt. Haben mehrere Räume den Namen, verweist eine
  Meldung auf Liste und Raumcode. Private Räume findet nur der Raumcode.
- Ein Link mit `?room=<Raumcode>`, etwa aus dem
  [QR-Code](docs/game-rules.md#raum-und-rollen), trägt den Raumcode ein und weist auf
  Name und **Beitreten** hin. Bei schmalen Ansichten steht dann Beitreten über Erstellen.
- Unter Erstellen und Beitreten lässt sich eine heruntergeladene
  [Partie ansehen](docs/game-rules.md#partie-ansehen). Die Datei bleibt im Browser.
- Angezeigt werden die Änderungshistorie mit Zeitpunkt und Kurzfassung je Push
  und, während der Entwicklung, die Frontend-Revision.
- Eine Datenschutzseite nennt gespeicherte und nicht gespeicherte Daten. Dort
  lassen sich die lokalen Daten löschen.
- Datenschutz und Spielanleitung öffnen sich als Popup, damit niemand dafür den
  Raum verlässt.
- Wer weder ein gespeichertes Profil noch das Tutorial gesehen oder abgelehnt
  hat, bekommt es oben auf der Seite angeboten. In der Fußzeile lässt es sich
  jederzeit wieder starten, aber nicht in einem Raum.
- Jedes Spiel hat ein eigenes Tutorial. Vor dem Start wählt man das Spiel aus. Es
  führt durch einen erfundenen Raum. Er besteht nur im Browser, dafür geht keine
  Anfrage an die API.

## Profil

- Öffentliche Felder sind Name, Kommunikationssprache, Land, Avatar und
  Kommentarfarbe.
- Das Feld für den Discord-Link ist ausgegraut, bis es eine Funktion dafür gibt.
  Ein früher eingetragener Link bleibt nur im Browser gespeichert.
- Das Land kann man als Namen (deutsch oder englisch) oder als Kürzel eingeben,
  beim Tippen kommen Vorschläge. Gespeichert wird das Kürzel. Es zählen nur genaue
  Treffer. Sonst erscheint ein Hinweis, und das Profil bleibt ohne Land.
- Das Profil wird nur mit „Profildaten in diesem Browser merken“ lokal
  gespeichert. Der Import eines [Managed Avatars](docs/managed-avatars.md)
  schaltet die Option ein.
- Übernommene Managed Avatare bleiben unabhängig von dieser Option im Browser,
  bis man sie dort entfernt. Sie stehen mit ihrem Namen in der Avatar-Auswahl.
  Beim Wechsel zurück kommen der eigene Name und Avatar wieder.
- UI-Sprache, dekorative pIqaD-Schrift und der
  [Ton beim eigenen Zug](docs/game-rules.md#hinweis-im-hintergrund) bleiben unabhängig
  davon im Browser gespeichert.
- Session-Tokens werden nie dauerhaft gespeichert. Der Tab merkt sie sich im
  `sessionStorage`, bis man den Raum verlässt oder den Tab schließt.

## Schriften

- Alle Seiten verwenden Atkinson Hyperlegible Next. Darin sind `I` und `l` gut zu
  unterscheiden, und der Text sitzt in den Buttons mittig.
- Buchstaben auf Steinen und Würfeln stehen in Lexend, Codes in einer Schrift mit
  fester Breite.
- Beide liegen samt Lizenz ([Atkinson](frontend/assets/fonts/atkinson-OFL.txt),
  [Lexend](frontend/assets/fonts/lexend-OFL.txt)) im Projekt und werden nicht von
  Google geladen. Lädt ein Browser sie nicht, nimmt er seine Systemschrift.

## Avatare

- Typen sind kein Avatar, Initialen, Motiv, Gravatar und Managed Avatar.
- Initialen gibt es in der normalen Schrift, Lexend und pIqaD, mit bis zu zwölf
  Zeichen. Bei pIqaD sind es ein bis drei gültige klingonische Zeichen, wobei
  `ch`, `gh`, `ng` und `tlh` je als eines zählen.
- Vorgeschlagen werden die Anfangszeichen des Namens, etwa `ML` für „Mara
  Lehmann“. Eigene Initialen bleiben erhalten.
- Trefoil, Bird of Prey und Bat’leth übernehmen die Vordergrundfarbe. Faust,
  Buch und Würfel haben feste Farben.
- Administratoren können [weitere Motive](docs/admin.md#motive) hochladen, einfärbbar
  oder mit festen Farben. Ausgeblendete behält nur, wer sie schon verwendet.
- Initialen und Motive haben frei wählbare Farben für Hintergrund und
  Vordergrund sowie Vorgaben.
- Bei Gravatar wandelt der Browser die E-Mail in eine Bild-ID um. Nur diese
  verlässt den Browser, und erst nach dem Verlassen des Feldes. Aus den Bild-IDs
  der ersten Zeichen ließe sich die Adresse erraten.

## Spielerliste

- Der Name steht über die volle Breite und darf umbrechen. Darunter folgen
  Status, Kommunikationssprache mit Flagge und Punkte.
- Links davon steht der Avatar, vertikal zentriert. Ohne Avatar bleibt der Platz
  frei.
- Spieler- und Zuschauernamen sind warmweiß (`#f5ead0`). Gold bleibt
  Überschriften und Hervorhebungen vorbehalten.
- Sprachflaggen liegen im Projekt. Die Klingonenflagge ist das SVG von
  [Oren neu dag auf Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Klingon_Empire_Flag.svg).
  Länderflaggen lädt der Browser von [FlagCDN](https://flagcdn.com/).

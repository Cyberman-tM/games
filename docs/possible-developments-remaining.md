# Verbleibende geplante Entwicklungen

Diese Liste ist eine bereinigte Kopie von
`possible-developments.md`. Bereits umgesetzte Funktionen wurden entfernt.
Unklare oder nur teilweise umgesetzte Punkte bleiben bewusst enthalten.

## Spiele und Regeln

- Scrabble und Scrabble Dice als getrennte Spielvarianten.
- Boggle als eigene geplante Spielvariante beziehungsweise gleicher-Würfel-Spielmodus.
- Das nachgezeichnete Spielbrett wird ausschließlich für Scrabble verwendet.
- Spielsteine werden bei Scrabble und Scrabble Dice verwendet; bei Dice benötigen sie eine größere Darstellung.
- Spielende, wenn keine Steine mehr verfügbar sind oder ein Punkteziel erreicht wurde.
- Bei Dice viele kurze Runden; in einer typischen Runde mit vier Spielern kommt jeder Spieler genau einmal dran.
- Konsonanten und Vokale aus den physischen Scrabble-Dice-/Scrabble-Sets als konfigurierbare Buchstabenkombinationen.
- Konsonanten mit 1 bis 3 Punkten, Vokale ohne Punkte.
- Regelprofile: klassisch, Punkteziel, maximale Rundenzahl, Schnellspiel und eigene Hausregeln.
- Gewinnoptionen wie höchste Rundenzahl, festes Gesamtpunkteziel oder begrenzte Rundenzahl.
- Optionales Zeitlimit pro Zug und konfigurierbare Unentschieden-Regeln.
- Zug zurücknehmen mit Zustimmung der Mitspieler.
- Probewörter zusammenstellen und bewerten, ohne sie auszuführen oder anderen zu zeigen.
- Reststeine als optionale Spielhilfe anzeigen.
- Aussetzen, individuell aufgeben oder eine Partie gemeinsam vorzeitig beenden.
- Unterbrochene Partien später fortsetzen.

### Benannte Regelsets

- Vorschläge wie „Klassisch“, „Anfänger“, „Schnellspiel“, „Wettkampf“ oder „Hausregel“.
- Einzelne Regeln bleiben für eigene Varianten veränderbar.
- Jede ausgewählte Regelkombination erzeugt einen kopierbaren, stabilen Hash.
- Gruppen können einen Regel-Hash austauschen und exakt dieselben Einstellungen laden.
- Regelversion und Regel-Hash werden bei jeder Partie gespeichert.

## Räume und Rollen

- Ein Raum bleibt bestehen, bis er aktiv aufgegeben wird oder alle Beteiligten über längere Zeit inaktiv sind.
- Spieler können nach einer Runde aufhören und Zuschauer werden; Zuschauer können anschließend einen frei gewordenen Spielerplatz übernehmen.
- Rejoin nach einem Verbindungsabbruch sowie sichtbarer AFK-Status.
- Spielleiter-Funktionen wie Pausieren, Aufräumen und Beenden.

## Wörter, Prüfung und Lernen

- Übernahme und Aufbereitung der Wortliste aus dem quja-Projekt.
- Wortprüfung mit Wortstämmen sowie möglichen Präfixen und Suffixen.
- Prüfstatus: sicher gültig, regelbasiert ableitbar, unbekannt/manuell zu prüfen oder ungültig.
- Option „mit boQwI'“: mögliche Wörter anzeigen, immer zusammen mit Übersetzung.
- Nach jedem neuen Zug das gelegte Wort separat mit Übersetzung anzeigen.
- Kanonische Wörter mit einem passenden Klingonwiki-Eintrag verlinken.
- Für nicht-kanonische, abgeleitete oder nur regelbasierte Wörter den Prüfstatus und die Wortquelle anzeigen; nur bei sicherer Zuordnung verlinken.
- Lernmodus mit einer Liste aller gelegten Wörter und ihrer Übersetzungen.
- Wortbestandteile und Begründung der Gültigkeit anzeigen.

### Klingonische Besonderheiten

- Umschaltbare Schrift: lateinische Umschrift, pIqaD oder beide gleichzeitig.
- Persönliche Schrift- und Übersetzungseinstellungen pro Spieler.
- Integration der quja'-Bildschirmtastatur, besonders für mobile Geräte.
- Wörterbuch unabhängig vom Spiel öffnen, sofern das Regelprofil dies erlaubt.
- Mehrsprachige Übersetzungen, zunächst Deutsch und Englisch.
- Mehrdeutige Wörter mit der gemeinten Bedeutung versehen.
- Wortart anzeigen, sofern sie in den Daten vorhanden ist.
- Unterschiedliche Wörterbuchprofile, zum Beispiel offiziell belegte Wörter oder zusätzlich akzeptierte Community-Wörter.
- Wörterbuchversion pro Partie speichern.
- Optionale Aussprachehilfe, falls Audioaufnahmen verfügbar sind.

### Individuelle Hilfestufen

- Mögliche Wörter anzeigen.
- Übersetzungen anzeigen.
- Grammatische Prüfung vor dem Zug.
- Wortprüfung nach dem Zug.
- Punktevorschau.
- Zusätzliches Zeitbudget.

## Chat und Zuschauer

- Textchat für Spieler und Zuschauer.
- Chat und Historie im selben Bereich als Tabs mit jeweils eigenem Ungelesen-Indikator.
- Chat- und Historieninhalte jeweils in einem eigenen begrenzten Scrollbereich; Tab-Leiste sowie Eingabe oder Download bleiben sichtbar.
- Optional Kommentare für Spieler während des eigenen Zuges ausblenden.
- Zuschaueransicht mit aktuellem Brett, Punktestand und letztem Zug.
- Später eventuell Zuschauer-Verzögerung für öffentliche oder turnierartige Partien.
- Teilnehmer können andere Chat-Teilnehmer ignorieren oder stummschalten.

## Alternative Spielmodi

- Solospiel zum Üben.
- Kooperatives Spiel mit gemeinsamer Punktzahl.
- Gleiche Würfel: Alle erhalten dasselbe Würfelergebnis und suchen unabhängig voneinander das beste Wort.
- Themenrunde mit eingeschränktem Themenbereich.
- Grammatikrunde mit Zusatzpunkten für bestimmte Präfixe oder Suffixe.
- Tagesaufgabe mit identischer Buchstabenkombination für alle.
- Asynchrones Spiel über mehrere Stunden oder Tage.
- Herausforderung: eine gespeicherte Kombination weitergeben.
- Lokaler Multiplayer an einem Gerät.

## Darstellung, Animation und Sound

- STL-Dateien als Vorlage für Würfel, Spielsteine und mögliche kosmetische Elemente verwenden.
- Bei Dice die Würfel sichtbar rollen lassen.
- Das normale Scrabble-Brett als eigene nachgezeichnete Darstellung in den Spielraum integrieren.
- Für normales Scrabble weniger, dafür klare und kurze Animationen verwenden.
- Letzten Zug farblich hervorheben und eine Vorschau vor der Bestätigung zeigen.
- Animationen überspringbar und in reduzierter Form verfügbar machen.
- Optionale Soundeffekte für Würfeln, Steine setzen, ungültige Züge und Sieg.
- Ruhiger Modus ohne oder mit nur wichtigen Soundeffekten.

### Austauschbare Darstellung

- Personalisierbare Themes, zum Beispiel Klingonisch, klassisches Brettspiel, Raumschiffkonsole und hoher Kontrast.
- Jeder Spieler kann eine andere Darstellung verwenden; Brett und Regeln bleiben identisch.
- Die Grafik soll als Darstellungsschicht vom eigentlichen Spielzustand getrennt bleiben.

## Geräte und Barrierearmut

- Responsive Oberfläche für Desktop, Handheld und größere Mobilgeräte.
- Tastatur- und Touch-Bedienung.
- Gute Kontraste und Informationen nicht nur über Farben vermitteln.
- Große Trefferflächen, Zoom-Unterstützung und umschaltbare Ansichten für kleine Bildschirme.
- Reduzierte Animationen, deaktivierbare Sounds und Screenreader-freundliche Beschreibungen.
- Umschaltbarer Darstellungsmodus zwischen animierter Grafik, statischen Grafiken und vollständig textbasierter Ansicht.
- Im Textmodus müssen Brett, Spielsteine, Würfel, Spielstand, letzter Zug und mögliche Aktionen verständlich sein.
- Passende Alternativtexte für alle grafischen Elemente.
- Akustische oder optische Benachrichtigung, wenn man an der Reihe ist.
- Browser-Tab soll anzeigen, wenn ein Zug wartet.
- Dynamische Ereignisse müssen für Screenreader verständlich angekündigt werden.

## Spielverlauf und Statistiken

- Spielverlauf als strukturierte Daten speichern, nicht als Video.
- Regeln, Spieler, Züge, Wörter, Punkte, Würfelergebnisse und Zeitpunkte speichern.
- Replay mit Schritt-für-Schritt-Navigation.
- Export und Import von Partien.
- Persönliche Statistiken wie längstes Wort, höchste Runde und beste Punktzahl.
- Lernbericht mit den in einer Partie verwendeten Wörtern.
- Auswertung nach Runde oder Partie mit theoretisch erreichbarer Punktzahl, übersehenen Wörtern, erstmals verwendeten Wörtern und Wortvielfalt.
- Alternative Wörter erst nach Runden- oder Partiende anzeigen, wenn ohne Hilfe gespielt wurde.

### Zug- und Wort-Historie

- Historie anzeigen, wer welches Wort gelegt hat.
- Für jeden Zug Wort, Übersetzung, Punkte, Spieler und Runde anzeigen.
- Für Historieneinträge einen Download anbieten, da die Partie zunächst nicht dauerhaft gespeichert wird.
- Historie für Zuschauer besonders nützlich machen.
- Historie, Chat, Wörterbuch und Statistiken einzeln ein- und ausblendbar machen.
- Auf kleinen Bildschirmen als eigene Ansicht oder ausklappbares Panel anbieten.

## Bedienkomfort und Layout

- Eigene Spielsteine automatisch sortieren.
- Spielsteine manuell umsortieren können.
- Persönlicher Notizbereich für mögliche Wörter.
- Vollbildmodus.
- Brett unabhängig vom restlichen Interface vergrößern.
- Brett drehen oder spiegeln, ohne die Spielkoordinaten zu verändern.
- Bedienungsanleitung und Regeln jederzeit während der Partie öffnen.
- Persönliche Einstellungen lokal im Browser speichern.
- Nicht essentielle Bereiche dauerhaft ausblendbar machen.
- Präsentationsansicht für Discord-Übertragung oder Beamer.

## Optionale soziale Funktionen

- Discord-Verknüpfung für Einladungen, Status oder Avatar-Übernahme.
- Rematch mit denselben Regeln.
- Private Räume mit Eintrittscode oder öffentliche Räume mit Link.
- Private Räume aus der Lobby ausblenden.
- Optionaler PIN-Code zum Beitreten.
- Maximale Spieler- und Zuschauerzahl pro Raum.
- Spielregeln bereits in der Lobby anzeigen.
- Bereitschaftsanzeige vor Spielbeginn.
- QR-Code zum Teilen eines Raums.
- Räume für ein bestimmtes Treffen vorab anlegen.
- Gemeinsamer Lobbychat unabhängig von einzelnen Spielräumen.
- Automatisch erzeugte klingonische Raumnamen, optional mit Übersetzung.
- Bei Rematches Teilnehmer und Einstellungen übernehmen.

## Begleitprogramm für physische Spiele

- Digitaler Punktezähler.
- Digitale Wortprüfung und Übersetzung.
- Rundenzähler und Zeitlimit.
- Manuelle Eingabe physisch gewürfelter Buchstaben.
- Aufzeichnung einer physischen Partie.
- Digitale Regelübersicht.
- Später eventuell hybride Partien mit Personen am physischen Brett und Online-Teilnehmern.

## Technische Leitplanken

- Zuschauer dürfen verdeckte Buchstaben nicht über die API erhalten.
- Doppelklicks und wiederholte Requests dürfen keinen Zug doppelt ausführen.
- Alte Partien müssen nach Regeländerungen korrekt darstellbar bleiben.
- Der Server bestimmt Würfel- und Spielergebnisse; Animationen stellen sie nur dar.
- Chatverlauf und Spielaufzeichnung getrennt behandeln.
- Azure-Nutzung überwachen und eine Kostenwarnung vorsehen.
- Vor öffentlicher Veröffentlichung die Verwendung der Marke „Scrabble“ prüfen.

## Technische Leitidee

Der Spielverlauf sollte früh als neutrales Datenmodell definiert werden. Live-
Ansicht, Zuschaueransicht, Replay, Statistiken und Export können dann dieselben
Partiedaten unterschiedlich darstellen.

## Mögliche Reihenfolge

1. Raum- und Rejoin-Verhalten stabilisieren.
2. Regelprofile, Spielende und den eigentlichen Spielraum ergänzen.
3. Wortprüfung, Übersetzungen und boQwI'-Modus umsetzen.
4. Chat, Zuschauerwechsel und strukturierte Spielaufzeichnung ergänzen.
5. Responsive und barrierearme Darstellung ausbauen.
6. Animationen und Sounds hinzufügen.
7. Replay, Statistiken, Discord und weitere soziale Funktionen prüfen.

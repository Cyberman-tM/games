# Mögliche zukünftige Entwicklungen

Diese Sammlung enthält Ideen für spätere Ausbaustufen. Sie ist bewusst keine
verbindliche Umsetzungsplanung. Umfang und Reihenfolge werden erst festgelegt,
wenn der PoC-Ablauf weiter erprobt wurde.

## Spiele und Regeln

- Scrabble und Scrabble Dice als getrennte Spielvarianten.
- Spielende, wenn keine Steine mehr verfügbar sind oder ein Punkteziel erreicht
  wurde.
- Bei Dice viele kurze Runden; in einer typischen Runde mit vier Spielern kommt
  jeder Spieler genau einmal dran.
- Konsonanten und Vokale aus den physischen Scrabble-Dice-/Scrabble-Sets als
  konfigurierbare Buchstabenkombinationen.
- Konsonanten mit 1 bis 3 Punkten, Vokale ohne Punkte.
- Regelprofile, zum Beispiel klassisch, Punkteziel, maximale Rundenzahl,
  Schnellspiel und eigene Hausregeln.
- Gewinnoptionen wie höchste Rundenzahl, festes Gesamtpunkteziel oder
  begrenzte Rundenzahl.
- Optionales Zeitlimit pro Zug und konfigurierbare Unentschieden-Regeln.
- Zug zurücknehmen mit Zustimmung der Mitspieler.
- Probewörter zusammenstellen und bewerten, ohne sie auszuführen oder anderen
  zu zeigen.
- Reststeine als optionale Spielhilfe anzeigen.
- Aussetzen, individuell aufgeben oder eine Partie gemeinsam vorzeitig beenden.
- Unterbrochene Partien später fortsetzen.

### Benannte Regelsets

Statt eine lange Liste einzelner Schalter anzubieten, soll es benannte
Vorschläge und Hausregel-Sets geben. Ein Set kann intern eine feste Kombination
einzelner Regeln enthalten, zum Beispiel „Hausregel“ = Regel 1, 3, 7 und 18.

- Vorschläge wie „Klassisch“, „Anfänger“, „Schnellspiel“, „Wettkampf“ oder
  „Hausregel“.
- Einzelne Regeln bleiben für eigene Varianten veränderbar.
- Jede ausgewählte Regelkombination erzeugt einen kopierbaren, stabilen Hash.
- Gruppen können einen Regel-Hash austauschen und exakt dieselben Einstellungen
  laden, ohne alles erneut konfigurieren zu müssen.
- Regelversion und Regel-Hash werden bei jeder Partie gespeichert.

## Räume, Lobby und Rollen

- Raumname optional selbst vergeben oder zufällig erzeugen.
- Raumname zusätzlich zur Raumkennung in der URL übertragen, damit ein Link
  kopiert und weitergegeben werden kann.
- Die Lobby zeigt beim Einstieg bis zu zehn aktuell aktive Räume.
- Für jeden angezeigten Raum werden Raumname und die dort spielenden Personen
  angezeigt.
- Zuschauer werden in dieser Lobby-Übersicht nicht aufgelistet, damit die
  Darstellung übersichtlich bleibt.
- Jeder aktive Raum bietet direkt die Möglichkeit, als Zuschauer beizutreten.
- Ein Raum bleibt bestehen, bis er aktiv aufgegeben wird oder alle Beteiligten
  über längere Zeit inaktiv sind.
- Spieler können nach einer Runde aufhören und Zuschauer werden; Zuschauer
  können anschließend einen frei gewordenen Spielerplatz übernehmen.
- Rejoin nach einem Verbindungsabbruch sowie sichtbarer AFK-Status.
- Später eventuell Spielleiter-Funktionen wie Pausieren, Aufräumen und
  Übergabe der Verwaltung.

## Wörter, Prüfung und Lernen

- Übernahme und Aufbereitung der Wortliste aus dem quja-Projekt.
- Wortprüfung muss Wortstämme sowie mögliche Präfixe und Suffixe berücksichtigen;
  eine reine Suche nach vollständigen Wörtern reicht für Klingonisch nicht aus.
- Prüfstatus für Wörter vorsehen: sicher gültig, regelbasiert ableitbar,
  unbekannt/manuell zu prüfen oder ungültig.
- Option „mit boQwI'“: mögliche Wörter anzeigen, immer zusammen mit Übersetzung.
- Nach jedem neuen Zug das gelegte Wort separat mit Übersetzung anzeigen.
- Lernmodus mit einer Liste aller gelegten Wörter und ihrer Übersetzungen.
- Optional Wortbestandteile und Begründung der Gültigkeit anzeigen.

### Klingonische Besonderheiten

- Umschaltbare Schrift: lateinische Umschrift, pIqaD oder beide gleichzeitig.
- Persönliche Schrift- und Übersetzungseinstellungen pro Spieler.
- Integration der quja'-Bildschirmtastatur, besonders für mobile Geräte.
- Wörterbuch unabhängig vom Spiel öffnen, sofern das Regelprofil dies erlaubt.
- Mehrsprachige Übersetzungen, zunächst Deutsch und Englisch.
- Mehrdeutige Wörter mit der gemeinten Bedeutung versehen.
- Wortart anzeigen, sofern sie in den Daten vorhanden ist.
- Unterschiedliche Wörterbuchprofile, zum Beispiel offiziell belegte Wörter oder
  zusätzlich akzeptierte Community-Wörter.
- Wörterbuchversion pro Partie speichern.
- Optionale Aussprachehilfe, falls Audioaufnahmen verfügbar sind.

Bei der Wortprüfung muss zwischen „nach bekannten Regeln bildbar“ und „als
sinnvolles bzw. belegtes klingonisches Wort bekannt“ unterschieden werden. Eine
regelkonforme Bildung garantiert nicht automatisch eine etablierte Bedeutung.

### Individuelle Hilfestufen

Hilfestellungen können pro Spieler statt nur global für den Raum eingestellt
werden. Denkbare Profile sind Anfänger, Fortgeschrittene und Experten.

- Mögliche Wörter anzeigen.
- Übersetzungen anzeigen.
- Grammatische Prüfung vor dem Zug.
- Wortprüfung nach dem Zug.
- Punktevorschau.
- Zusätzliches Zeitbudget.

Hilfen können abgestuft erscheinen: zunächst nur, dass ein Wort existiert, dann
Länge oder Anfang, anschließend Übersetzung und erst zuletzt das vollständige
Wort.

## Chat und Zuschauer

- Textchat für Spieler und Zuschauer.
- Optional Kommentare für Spieler während des eigenen Zuges ausblenden.
- Zuschaueransicht mit aktuellem Brett, Punktestand und letztem Zug.
- Später eventuell Zuschauer-Verzögerung für öffentliche oder turnierartige
  Partien.
- Audio-Kommunikation ist ausdrücklich nicht erforderlich; dafür können Discord
  oder andere externe Dienste verwendet werden.
- Teilnehmer können andere Chat-Teilnehmer ignorieren oder stummschalten.

## Alternative Spielmodi

- Solospiel zum Üben.
- Kooperatives Spiel mit gemeinsamer Punktzahl.
- Gleiche Würfel: Alle erhalten dasselbe Würfelergebnis und suchen unabhängig
  voneinander das beste Wort. Diese Variante entspricht im Kern einem Boggle-
  ähnlichen Spielmodus.
- Themenrunde mit eingeschränktem Themenbereich.
- Grammatikrunde mit Zusatzpunkten für bestimmte Präfixe oder Suffixe.
- Tagesaufgabe mit identischer Buchstabenkombination für alle.
- Asynchrones Spiel über mehrere Stunden oder Tage.
- Herausforderung: eine gespeicherte Kombination weitergeben.
- Lokaler Multiplayer an einem Gerät.

## Darstellung, Animation und Sound

- STL-Dateien als Vorlage für Würfel, Spielsteine und mögliche kosmetische
  Elemente verwenden.
- Bei Dice die Würfel sichtbar rollen lassen.
- Das normale Scrabble-Brett als eigene nachgezeichnete Darstellung umsetzen,
  nicht direkt aus einer STL-Datei übernehmen.
- Für normales Scrabble weniger, dafür klare und kurze Animationen verwenden.
- Letzten Zug farblich hervorheben und eine Vorschau vor der Bestätigung zeigen.
- Animationen überspringbar und in reduzierter Form verfügbar machen.
- Optionale Soundeffekte für Würfeln, Steine setzen, ungültige Züge und Sieg.
- Ruhiger Modus ohne oder mit nur wichtigen Soundeffekten.

### Austauschbare Darstellung

- Personalisierbare Themes, zum Beispiel Klingonisch, klassisches Brettspiel,
  Raumschiffkonsole und hoher Kontrast.
- Jeder Spieler kann eine andere Darstellung verwenden; Brett und Regeln bleiben
  identisch.
- Die Grafik soll als Darstellungsschicht vom eigentlichen Spielzustand getrennt
  bleiben.

## Geräte und Barrierearmut

- Eine responsive Oberfläche für Desktop, Handheld und größere Mobilgeräte;
  keine getrennten Geräteversionen.
- Tastatur- und Touch-Bedienung.
- Gute Kontraste und Informationen nicht nur über Farben vermitteln.
- Große Trefferflächen, Zoom-Unterstützung und umschaltbare Ansichten für
  kleine Bildschirme.
- Reduzierte Animationen, deaktivierbare Sounds und Screenreader-freundliche
  Beschreibungen.
- Umschaltbarer Darstellungsmodus zwischen animierter Grafik, statischen
  Grafiken und einer vollständig textbasierten Ansicht.
- Im Textmodus müssen Brett, Spielsteine, Würfel, Spielstand, letzter Zug und
  mögliche Aktionen ohne grafische Interpretation verständlich sein.
- Als ersten Schritt erhalten alle grafischen Elemente passende Alternativtexte.
  Bei einem Würfel mit „tlh“ ist beispielsweise „tlh“ als Alternativtext
  ausreichend.
- Akustische oder optische Benachrichtigung, wenn man an der Reihe ist.
- Auch der Browser-Tab kann anzeigen, wenn ein Zug wartet.
- Dynamische Ereignisse müssen für Screenreader verständlich angekündigt werden.

## Spielverlauf und Statistiken

- Den Spielverlauf als strukturierte Daten speichern, nicht als Video.
- Speichern von Regeln, Spielern, Zügen, Wörtern, Punkten, Würfelergebnissen
  und Zeitpunkten.
- Replay mit Schritt-für-Schritt-Navigation.
- Export und Import von Partien.
- Persönliche Statistiken wie längstes Wort, höchste Runde und beste Punktzahl.
- Lernbericht mit den in einer Partie verwendeten Wörtern.
- Auswertung nach Runde oder Partie mit theoretisch erreichbarer Punktzahl,
  übersehenen Wörtern, erstmals verwendeten Wörtern und Wortvielfalt.
- Alternative Wörter erst nach Runden- oder Partiende anzeigen, wenn ohne Hilfe
  gespielt wurde.

### Zug- und Wort-Historie

- Historie anzeigen, wer welches Wort gelegt hat.
- Für jeden Zug Wort, Übersetzung, Punkte, Spieler und Runde anzeigen.
- Für Zuschauer standardmäßig besonders nützlich.
- Historie, Chat, Wörterbuch und Statistiken einzeln ein- und ausblendbar.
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
- Nicht essentielle Bereiche standardmäßig oder dauerhaft ausblendbar machen,
  damit Spieler und Zuschauer die verfügbare Bildschirmfläche selbst priorisieren
  können.
- Präsentationsansicht für Discord-Übertragung oder Beamer: großes Brett,
  Punktestand und möglichst wenig Bedienelemente.

## Optionale soziale Funktionen

- Einfache Avatare oder Avatar-Farben, zunächst unabhängig von Discord.
- Später optional Discord-Verknüpfung für Einladungen, Status oder Avatar-
  Übernahme.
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

Die Anwendung könnte auch genutzt werden, wenn das eigentliche Spiel am
physischen Brett stattfindet:

- digitaler Punktezähler
- digitale Wortprüfung und Übersetzung
- Rundenzähler und Zeitlimit
- manuelle Eingabe physisch gewürfelter Buchstaben
- Aufzeichnung einer physischen Partie
- digitale Regelübersicht

Später wäre auch eine hybride Partie mit Personen am physischen Brett und
Online-Teilnehmern denkbar.

## Technische Leitplanken

- Zuschauer dürfen verdeckte Buchstaben nicht über die API erhalten.
- Doppelklicks und wiederholte Requests dürfen keinen Zug doppelt ausführen.
- Alte Partien müssen nach Regeländerungen korrekt darstellbar bleiben.
- Der Server bestimmt Würfel- und Spielergebnisse; Animationen stellen sie nur
  dar und dürfen nicht auf Kosten der Spielgeschwindigkeit blockieren.
- Chatverlauf und Spielaufzeichnung getrennt behandeln, insbesondere beim
  Löschen oder bei Datenschutzanforderungen.
- Azure-Nutzung überwachen und eine Kostenwarnung vorsehen.
- Vor öffentlicher Veröffentlichung die Verwendung der Marke „Scrabble“ prüfen.

## Technische Leitidee

Der Spielverlauf sollte früh als neutrales Datenmodell definiert werden. Live-
Ansicht, Zuschaueransicht, Replay, Statistiken und Export können dann dieselben
Partiedaten unterschiedlich darstellen.

## Mögliche Reihenfolge

1. Raum- und Rejoin-Verhalten stabilisieren.
2. Regelprofile, Spielende und aktive-Räume-Lobby ergänzen.
3. Wortprüfung, Übersetzungen und boQwI'-Modus umsetzen.
4. Chat, Zuschauerwechsel und strukturierte Spielaufzeichnung ergänzen.
5. Responsive und barrierearme Darstellung ausbauen.
6. Animationen und Sounds hinzufügen.
7. Replay, Statistiken, Discord und Avatare prüfen.

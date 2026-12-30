# Mögliche zukünftige Entwicklungen

Diese Liste sammelt Ideen für spätere Ausbaustufen. Aktuelle Regeln und
offene Entscheidungen stehen in den Spielbeschreibungen für
[Scrabble](scrabble-rules.md) und [Scrabble Dice](scrabble-dice.md).

## Spiele und Regeln

- Konsonanten und Vokale aus den physischen Scrabble-Dice-/Scrabble-Sets als konfigurierbare Buchstabenkombinationen.
- [Offene Regelfragen bei Scrabble](scrabble-rules.md#offene-entscheidungen).
- Joker bei Scrabble. Das gedruckte Spiel enthält einige, vor allem um die Zahl der
  Steine für die Schachtel aufzurunden. Denkbar sind zwei Verwendungen: als
  beliebiger Stein oder als Abstandhalter zwischen Wörtern, um einen Satz zu bilden.
- Zug zurücknehmen mit Zustimmung der Mitspieler.
- Verbleibende Buchstaben als optionale Spielhilfe anzeigen. Die Anzahl ist bereits zu sehen.
- Aussetzen, individuell aufgeben oder eine Partie gemeinsam vorzeitig beenden.
- Unterbrochene Partien später fortsetzen.

### Boggle

Für Boggle werden die [Scrabble-Dice-Würfel](scrabble-dice.md) fest
vorgelegt. Alle Spieler beginnen mit derselben Anordnung. Jeder Spieler
kann die Würfel in seiner eigenen Ansicht drehen und damit pro Würfel
zwischen Konsonant und Vokal wechseln. Die Änderungen gelten nur für
diesen Spieler.

Ein Spieler markiert ein Wort, indem er die Würfel in Buchstabenreihenfolge
anklickt. Anschließend fügt er das markierte Wort seinem persönlichen
Wortpool hinzu.

### Benannte Regelsets

Anfänger, Fortgeschrittene und Experten gibt es schon als
[Voreinstellungen](game-rules.md#voreinstellungen).

- Weitere Vorschläge wie „Klassisch“, „Schnellspiel“ oder eigene Hausregeln.
- Freie Raumwerte zusammen mit dem Regelcode austauschbar machen.
- Regelcode und freie Raumwerte je Partie in der Historie ausweisen.

## Räume und Rollen

- Zuschauer übernehmen in einer laufenden Partie den Platz eines Spielers,
  der aufhört. Umgekehrt kann der Spielführer Spieler schon jetzt jederzeit
  zu Zuschauern machen.
- Spielleiter-Funktionen zum Pausieren und Aufräumen.
- Raumname zusätzlich zur Raumkennung im teilbaren Link übergeben.
- Optional die aktiven Spieler eines Raums direkt in der Lobby anzeigen.

## Wörter, Prüfung und Lernen

- Übernahme und Aufbereitung der Wortliste aus dem quja-Projekt.
- Prüfstatus: sicher gültig, regelbasiert ableitbar, unbekannt/manuell zu prüfen oder ungültig.
- Für nicht-kanonische, abgeleitete oder nur regelbasierte Wörter den Prüfstatus und die
  Wortquelle anzeigen; nur bei sicherer Zuordnung verlinken.
- Lernmodus mit einer Liste aller gelegten Wörter und ihrer Übersetzungen.
- Wortbestandteile und Begründung der Gültigkeit anzeigen.

### Klingonische Besonderheiten

- Umschaltbare Schrift: lateinische Umschrift, pIqaD oder beide gleichzeitig.
- Persönliche Schrift- und Übersetzungseinstellungen pro Spieler.
- Integration der quja'-Bildschirmtastatur, besonders für mobile Geräte.
- Wörterbuch unabhängig vom Spiel öffnen, sofern das Regelprofil dies erlaubt.
- Weitere Übersetzungssprachen über die bereits angezeigten deutschen und
  englischen Wörterbucheinträge hinaus.
- Mehrdeutige Wörter mit der gemeinten Bedeutung versehen.
- Regeloption, die nur Wörter aus ausgewählten Kategorien zulässt.
  Dafür braucht die Wortliste verlässliche Kategoriezuordnungen.
- Wörterbuchversion pro Partie speichern.
- Optionale Aussprachehilfe, falls Audioaufnahmen verfügbar sind.

### Individuelle Hilfestufen

- Übersetzungen anzeigen.
- Grammatische Prüfung vor dem Zug.
- Automatische Punktevorschau während des Legens. „Zug prüfen“ liefert
  bereits die serverseitig berechnete Punktzahl.
- Zusätzliches Zeitbudget.
- Hinweise pro Spieler abstufen, etwa von Wortlänge oder Anfang bis zum
  vollständigen Lösungsvorschlag.
- Probezüge zum privaten Üben und Bewerten.

## Chat und Zuschauer

- Optional Kommentare für Spieler während des eigenen Zuges ausblenden.
- Später eventuell Zuschauer-Verzögerung für öffentliche oder turnierartige Partien.
- Teilnehmer können andere Chat-Teilnehmer ignorieren oder stummschalten.
- Sprachkommunikation kann über externe Dienste erfolgen.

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
- Für normales Scrabble weniger, dafür klare und kurze Animationen verwenden.
- Animationen überspringbar und in reduzierter Form verfügbar machen.
- Optionale Soundeffekte für Würfeln, Steine setzen, ungültige Züge und Sieg.
- Ruhiger Modus ohne oder mit nur wichtigen Soundeffekten.

### Austauschbare Darstellung

- Personalisierbare Themes, zum Beispiel Klingonisch, klassisches Brettspiel, Raumschiffkonsole und hoher Kontrast.
- Jeder Spieler kann eine andere Darstellung verwenden; Brett und Regeln bleiben identisch.
- Die Grafik soll als Darstellungsschicht vom eigentlichen Spielzustand getrennt bleiben.

## Geräte und Barrierearmut

- Gute Kontraste und Informationen nicht nur über Farben vermitteln.
- Große Trefferflächen, Zoom-Unterstützung und umschaltbare Ansichten für kleine Bildschirme.
- Umschaltbarer Darstellungsmodus zwischen animierter Grafik, statischen Grafiken und vollständig textbasierter Ansicht.
- Im Textmodus müssen Brett, Spielsteine, Würfel, Spielstand, letzter Zug und mögliche Aktionen verständlich sein.
- Passende Alternativtexte für alle grafischen Elemente.
- Akustische oder optische Benachrichtigung, wenn man an der Reihe ist.
- Browser-Tab soll anzeigen, wenn ein Zug wartet.
- Dynamische Ereignisse müssen für Screenreader verständlich angekündigt werden.

## Spielverlauf und Statistiken

- Replay mit Schritt-für-Schritt-Navigation.
- Import von Partien. Den [Export](../BACKEND_CONTRACT.md#export) gibt es schon.
- Niedrige Priorität: „Sportvideo“ aus einer exportierten Partie. Eine Zusammenfassung
  von 60 bis 90 Sekunden mit den besten Momenten, dem peinlichsten Zug und dem Finale,
  kommentiert von zwei Sportreportern. Ein Script berechnet Spielstand und verpasste
  Züge, eine KI formuliert nur den Kommentar. Erster Schritt: den Kommentar zu einer
  echten Partie als Text ausprobieren.
- Persönliche Statistiken wie längstes Wort, höchste Runde und beste Punktzahl.
- Lernbericht mit den in einer Partie verwendeten Wörtern.
- Auswertung nach Runde oder Partie mit theoretisch erreichbarer Punktzahl,
  übersehenen Wörtern, erstmals verwendeten Wörtern und Wortvielfalt.
- Alternative Wörter erst nach Runden- oder Partiende anzeigen, wenn ohne Hilfe gespielt wurde.

### Zug- und Wort-Historie

- Historie für Zuschauer besonders nützlich machen.
- Historie, Chat, Wörterbuch und Statistiken einzeln ein- und ausblendbar machen.
- Auf kleinen Bildschirmen als eigene Ansicht oder ausklappbares Panel anbieten.

## Bedienkomfort und Layout

- Persönlicher Notizbereich für mögliche Wörter.
- Vollbildmodus.
- Brett unabhängig vom restlichen Interface vergrößern.
- Brett drehen oder spiegeln, ohne die Spielkoordinaten zu verändern.
- Nicht essentielle Bereiche dauerhaft ausblendbar machen.
- Präsentationsansicht für Discord-Übertragung oder Beamer.

## Optionale soziale Funktionen

- Discord-Verknüpfung für Einladungen, Status oder Avatar-Übernahme. Der
  Discord-Link im Profil ist dafür vorgesehen. Das Feld ist noch ausgegraut, der Link
  geht nicht an den Server, und der Raumzustand lässt ihn weg.
- beq als Helfer auch in Discord einsetzen. Er könnte Spielergebnisse und
  Ankündigungen in einem dafür vorgesehenen Kanal posten.
- Private Räume mit PIN-Code, die nicht in der Lobby erscheinen.
- Maximale Spieler- und Zuschauerzahl pro Raum.
- Spielregeln bereits in der Lobby anzeigen.
- Bereitschaftsanzeige vor Spielbeginn.
- QR-Code zum Teilen eines Raums.
- Räume für ein bestimmtes Treffen vorab anlegen.
- Gemeinsamer Lobbychat unabhängig von einzelnen Spielräumen.
- Automatisch erzeugte klingonische Raumnamen, optional mit Übersetzung.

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
- Für spätere Replays den Regelsatz einer Partie mitführen. Die interne
  Testphase folgt der [Entscheidung zur Abwärtskompatibilität](../DECISIONS.md#änderungen-während-der-testphase).
- Der Server bestimmt Würfel- und Spielergebnisse; Animationen stellen sie nur dar.
- Chatverlauf und Spielaufzeichnung getrennt behandeln.
- Azure-Nutzung überwachen und eine Kostenwarnung vorsehen.
- Vor öffentlicher Veröffentlichung die Verwendung der Marke „Scrabble“ prüfen.

## Technische Leitidee

Der Spielverlauf sollte früh als neutrales Datenmodell definiert werden. Live-
Ansicht, Zuschaueransicht, Replay, Statistiken und Export können dann dieselben
Partiedaten unterschiedlich darstellen.

## Mögliche Reihenfolge

1. Wortprüfung und Übersetzungen vertiefen.
2. Übernahme laufender Spielerplätze und vollständige Spielaufzeichnung ergänzen.
3. Responsive und barrierearme Darstellung ausbauen.
4. Animationen und Sounds hinzufügen.
5. Replay, Statistiken, Discord und weitere soziale Funktionen prüfen.

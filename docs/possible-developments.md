# Mögliche zukünftige Entwicklungen

Diese Liste sammelt Ideen für spätere Ausbaustufen. Umgesetztes hier löschen. Aktuelle
Regeln und offene Entscheidungen stehen in den Spielbeschreibungen für
[Scrabble](scrabble-rules.md#offene-entscheidungen), [Scrabble Dice](scrabble-dice.md) und
[Boggle](boggle.md#später).

## Als Nächstes

- Replay im Spiel selbst: auf der Startseite eine heruntergeladene Partie hochladen und
  Schritt für Schritt ansehen. Nur im [Testserver](test-server.md#partie-wiedergeben) gibt
  es das schon, den [Export](../BACKEND_CONTRACT.md#export) gibt es auch im Spiel.

## Spiele und Regeln

- Konsonanten und Vokale aus den physischen Sets als konfigurierbare Buchstabenkombinationen.
- Joker bei Scrabble. Das gedruckte Spiel enthält einige, vor allem um die Zahl der
  Steine für die Schachtel aufzurunden. Denkbar sind zwei Verwendungen: als
  beliebiger Stein oder als Abstandhalter zwischen Worten, um einen Satz zu bilden.
- Zug zurücknehmen mit Zustimmung der Mitspieler.
- Verbleibende Buchstaben als optionale Spielhilfe anzeigen. Die Anzahl ist bereits zu sehen.
- Selbst aufgeben und als Zuschauer bleiben. Bisher kann nur der Spielführer jemanden zum
  Zuschauer machen.
- Eine Partie gemeinsam vorzeitig beenden. Bei Boggle geht das schon für einen Durchgang.
- Unterbrochene Partien später fortsetzen.

### Benannte Regelsets

Anfänger, Fortgeschrittene und Experten gibt es schon als
[Voreinstellungen](game-rules.md#voreinstellungen).

- Weitere Vorschläge wie „Klassisch“, „Schnellspiel“ oder eigene Hausregeln.
- Freie Raumwerte zusammen mit dem Regelcode austauschbar machen.

## Räume und Rollen

- Zuschauer übernehmen in einer laufenden Partie den Platz eines Spielers, der aufhört.
- Partie pausieren.
- Zahl der Spielerplätze je Raum einstellen. Bisher sind es immer sechs.
- In der Raumliste auch Spiel, Regeln und aktive Spieler anzeigen.
- Bereitschaftsanzeige vor Spielbeginn.
- Räume für ein bestimmtes Treffen vorab anlegen.
- Automatisch erzeugte klingonische Raumnamen, optional mit Übersetzung.

## Worte, Prüfung und Lernen

- Übernahme und Aufbereitung der Wortliste aus dem quja-Projekt.
- Bei abgeleiteten oder nicht-kanonischen Worten Prüfstatus und Wortquelle anzeigen. Die
  Wortteile zeigt die Historie schon.
- Lernmodus mit einer Liste aller gelegten Worte und ihrer Übersetzungen, auch als
  Lernbericht nach der Partie.

### Klingonische Besonderheiten

- Umschaltbare Schrift: lateinische Umschrift, pIqaD oder beide gleichzeitig.
- Persönliche Schrift- und Übersetzungseinstellungen pro Spieler.
- Integration der quja'-Bildschirmtastatur, besonders für mobile Geräte.
- Wörterbuch unabhängig vom Spiel öffnen, sofern die Regeln dies erlauben.
- Weitere Übersetzungssprachen außer Deutsch und Englisch.
- Mehrdeutige Worte mit der gemeinten Bedeutung versehen.
- Regeloption, die nur Worte aus ausgewählten Kategorien zulässt.
  Dafür braucht die Wortliste verlässliche Kategoriezuordnungen.
- Optionale Aussprachehilfe, falls Audioaufnahmen verfügbar sind.

### Individuelle Hilfestufen

Die [Worthilfe](rule-code-format.md#worthilfe) gilt bisher für alle im Raum gleich.

- Worthilfe und Zeitbudget pro Spieler abstufen.
- Automatische Punktevorschau während des Legens. „Zug prüfen“ liefert
  bereits die serverseitig berechnete Punktzahl.
- Probezüge zum privaten Üben und Bewerten.

## Chat und Zuschauer

- Optional Kommentare für Spieler während des eigenen Zuges ausblenden.
- Später eventuell Zuschauer-Verzögerung für öffentliche oder turnierartige Partien.
- Teilnehmer können andere Chat-Teilnehmer ignorieren oder stummschalten.
- Gemeinsamer Lobbychat unabhängig von einzelnen Spielräumen.

## Alternative Spielmodi

- Kooperatives Spiel mit gemeinsamer Punktzahl.
- Gleiche Würfel bei Dice: Alle erhalten dasselbe Würfelergebnis und suchen unabhängig
  voneinander das beste Wort.
- Themenrunde mit eingeschränktem Themenbereich.
- Grammatikrunde mit Zusatzpunkten für bestimmte Präfixe oder Suffixe.
- Tagesaufgabe mit identischer Buchstabenkombination für alle.
- Herausforderung: eine gespeicherte Kombination weitergeben.
- Asynchrones Spiel über mehrere Stunden oder Tage.
- Lokaler Multiplayer an einem Gerät.

## Darstellung, Animation und Sound

- STL-Dateien als Vorlage für Würfel, Spielsteine und mögliche kosmetische Elemente verwenden.
- Bei Dice die Würfel sichtbar rollen lassen.
- Für normales Scrabble weniger, dafür klare und kurze Animationen verwenden.
- Animationen überspringbar und in reduzierter Form verfügbar machen.
- Optionale Soundeffekte für Würfeln, Steine setzen, ungültige Züge und Sieg. Bisher gibt es
  nur den [Ton beim eigenen Zug](game-rules.md#hinweis-im-hintergrund).

### Austauschbare Darstellung

- Personalisierbare Themes, zum Beispiel Klingonisch, klassisches Brettspiel,
  Raumschiffkonsole und hoher Kontrast.
- Jeder Spieler kann eine andere Darstellung verwenden; Brett und Regeln bleiben identisch.

## Geräte und Barrierearmut

Tastaturbedienung, Ansagen für Screenreader und eine Ansicht fürs Handy gibt es schon.

- Umschaltbar zwischen animierter Grafik, statischen Grafiken und vollständig textbasierter
  Ansicht. Im Textmodus müssen Brett, Steine, Würfel, Spielstand, letzter Zug und mögliche
  Aktionen verständlich sein.
- Informationen nirgends nur über Farben vermitteln.

## Spielverlauf und Statistiken

- Niedrige Priorität: „Sportvideo“ von 60 bis 90 Sekunden mit den besten Momenten, dem
  peinlichsten Zug und dem Finale, kommentiert von zwei Sportreportern. Das
  [Videowerkzeug](../scripts/video/README.md) macht aus einer Partie schon einen Film. Es
  fehlen die Auswahl der Momente und der Kommentar.
- Persönliche Statistiken wie längstes Wort, höchste Runde und beste Punktzahl.
- Auswertung nach Runde oder Partie mit theoretisch erreichbarer Punktzahl, übersehenen
  Worten, erstmals verwendeten Worten und Wortvielfalt. Bei Boggle stehen die nicht
  gefundenen Worte schon in der Auswertung.

## Bedienkomfort und Layout

- Persönlicher Notizbereich für mögliche Worte.
- Vollbildmodus.
- Brett unabhängig vom restlichen Interface vergrößern.
- Brett drehen oder spiegeln, ohne die Spielkoordinaten zu verändern.
- Nicht essentielle Bereiche wie Historie und Chat dauerhaft ausblendbar machen.
- Präsentationsansicht für Discord-Übertragung oder Beamer.

## Discord

- Verknüpfung für Einladungen, Status oder Avatar-Übernahme. Der
  Discord-Link im Profil ist dafür vorgesehen. Das Feld ist noch ausgegraut, der Link
  geht nicht an den Server, und der Raumzustand lässt ihn weg.
- beq als Helfer auch in Discord einsetzen. Er könnte Spielergebnisse und
  Ankündigungen in einem dafür vorgesehenen Kanal posten.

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
- Der Server bestimmt Würfel- und Spielergebnisse; Animationen stellen sie nur dar.
- Chatverlauf und Spielaufzeichnung getrennt behandeln.
- Vor öffentlicher Veröffentlichung die Verwendung der Marke „Scrabble“ prüfen.

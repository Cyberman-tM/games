# Einstieg für einen neuen Chat

## Veröffentlichung und Abnahme

Der Git-Stand liegt auf `origin/main`. Den Veröffentlichungsstand zeigen
die [Deployments für GitHub Pages und Azure Functions](https://github.com/Cyberman-tM/games/actions).
Der formale Mehrbrowser-Abnahmetest gegen Azure steht noch aus.
Es ist keine nächste Implementierungsaufgabe festgelegt.

## Wo der aktuelle Stand steht

- [Arbeitsanweisungen](../AGENTS.md) gelten für Änderungen und Git.
- [Scrabble-Regeln](scrabble-rules.md) und [Scrabble Dice](scrabble-dice.md)
  beschreiben den jeweiligen Spieltyp.
- Die Spielanleitung im Footer dokumentiert Maus und Tastatur. Aus dem
  Spielraum öffnet sie einen separaten Tab, damit die Sitzung offen bleibt.
- [Ergebnis und neue Partie](game-rules.md#ergebnis-und-neue-partie)
  beschreibt das gemeinsame Ergebnisfenster und den Neustart.
- [Spieler-Reihenfolge](game-rules.md#spieler-reihenfolge) beschreibt
  die Reihenfolge in der Spielführung und in der Übersicht.
- [Regelcode-Format](rule-code-format.md) enthält Bitbelegung und Profilwerte.
- [Klingonische Wortprüfung](klingon-word-validation-proposal.md) erklärt
  Lautzählung, Silbenprüfung und Wörterbuchabgleich.
- [Backend-Vertrag](../BACKEND_CONTRACT.md) beschreibt die Schnittstelle, die
  Frontend, Azure-API und lokaler Testserver gemeinsam verwenden.
- [Managed Avatars](managed-avatars.md) beschreibt die Einrichtung und den
  Import über die Azure-API. Ein praktischer Importtest steht noch aus.
- [Offene Punkte](../OPEN_ISSUES.md) und die beiden Spielbeschreibungen
  führen geplante Regeln und zurückgestellte Arbeiten.

## Stand beim Chatwechsel

Klingonisches Scrabble und Scrabble Dice sind als eigene Spieltypen
verfügbar. Der Spielführer wählt den Spieltyp im Regelpanel und startet
die Partie über die Spielführung. Frontend und Regelpanel sind deutsch und
englisch verfügbar. Das Panel hat goldene Überschriften,
kompakte Profilfelder mit kurzen Schlüsseln und ausführliche Menüoptionen.
Reservierte Werte fehlen in den Menüs. Ein im Code vorhandener reservierter
Wert bleibt beim Bearbeiten eines anderen Felds erhalten.

- Alle Teilnehmer können die Regel-Dropdowns öffnen. Änderungen sind dem
  Spielführer vorbehalten. Er legt auch die Zugreihenfolge fest und kann
  eine Revanche in der Spielführung oder im Ergebnisfenster starten.
  Nach Partieende kann er die Scrabble-Regeln für die nächste Partie ändern.
  Bei offenen Regeländerungen fragen **Starten** und **Neue Partie starten**,
  ob der Spielführer sie übernehmen, mit den gespeicherten Regeln starten
  oder abbrechen will.
- **beq** steht als System-Zuschauer mit lokal ausgeliefertem Discord-Avatar
  in der Liste. Starterwort, Zugzeitablauf, Neuverteilung und Partieende
  kommen im Verlauf und CSV-Export von ihm. Eine spätere Discord-Anbindung
  für Ergebnisse und Ankündigungen steht bei den Ausbaustufen.
- Bestätigtes Verlassen entfernt den Spieler aus der Zugfolge. Gelegte
  Steine oder Würfel und erzielte Punkte bleiben erhalten. Die Rangliste
  zeigt ausgeschiedene Spieler als offline.
- Nach einem Netzabbruch verbindet sich derselbe offene Tab mit seinem
  vorhandenen Sitzungstoken erneut. Nach einem Neuladen fehlt das Token.
  Ein neuer Beitritt in die laufende Partie ergibt einen Zuschauerplatz.
  Die Wiederaufnahme nach einem Neuladen ist bewusst zurückgestellt.
  [Verbindungsabbruch](game-rules.md#verbindungsabbruch)
- Die Landing Page schlägt Initialen aus dem Spielernamen vor. Unter dem
  Profil steht Erstellen links und Beitreten rechts. Auf schmalen
  Ansichten steht Erstellen oberhalb von Beitreten. Bei offenen Räumen stehen **Als Spieler
  beitreten** und **Zuschauen** direkt am Raum. Die Änderungshistorie
  steht unter beiden Bereichen.
  [Änderungshistorie und lokale Vorschau](../README.md#änderungshistorie)

Für normales Scrabble gilt:

- `cha` sind zwei Lautzeichen. Das optionale Starterwort hat höchstens
  elf Lautzeichen. Auf leerem Brett darf der erste Wortzug frei liegen.
- Jeder neue Stein gehört zu einem gültigen waagerechten oder senkrechten
  Wort. Jede getrennte Steingruppe muss bei belegtem Brett anschließen.
  Mit Mehrwortregel dürfen `QI` und `cha` im selben Zug an verschiedenen
  Stellen von `tlhIngan` entstehen.
- Jedes vollständige Wort wird geprüft und einzeln gewertet. Bits `9–11`
  steuern nur, welche Steine im Wort Punkte beitragen.
- Beim Start und in der laufenden Partie wird ein neuer Spielerbeitritt
  zum Zuschauerbeitritt. Bei sechs Spielern mit Handgröße 16 meldet das
  Spiel den Engpass und teilt `16 / 16 / 16 / 16 / 16 / 5` Steine in
  Zugreihenfolge aus.
- Die Verlaufsliste und ihr CSV-Export umfassen höchstens 200 Ereignisse.
  Brett und Punktestand kommen aus der vollständigen Historie. Der Export
  enthält die gebildeten Wörter und den gespeicherten Zugwert.

- Die Spielerübersicht zeigt den Namen zuerst über die volle Breite mit
  möglichem Zeilenumbruch. Darunter stehen Status, Sprache und Punkte
  bündig neben dem vertikal zentrierten Avatar. Auch ohne Avatar bleibt
  dessen Platz frei. Das Layout der Zuschauer und Profildetails bleibt
  unverändert. Spieler- und Zuschauernamen sind warmweiß (`#f5ead0`).
  Ein Browsertest dieser Layoutänderung steht noch aus.

## Umsetzung und Prüfung

- [Scrabble Dice](scrabble-dice.md) dokumentiert den Spieltypwechsel,
  den Würfelsatz, drehbare Würfel, Zugprüfung und Rundenwechsel. Im
  Warteraum gibt es keine Würfel. Beim Start erhält der erste Spieler
  nach der festgelegten Reihenfolge den Starterwürfel, auch wenn jemand anderes
  die Partie startet. Die Ausgabe des Starterwürfels erfolgt einmalig.
  Nach jedem Durchlauf bleiben gelegte Würfel auf dem Brett und der
  Server verteilt nur die übrigen normalen Würfel. Ablage, Zugmeldung
  und Zugschaltflächen liegen wie bei Scrabble unter dem Brett. Würfel
  und Zugmeldung verwenden Lexend. Wer bei Dice passt, behält die Hand
  auch beim Rundenwechsel. Der Vorratszähler oberhalb des Bretts zeigt
  die freien normalen Würfel. Beide Farben der 91 Rauten sind
  belegbar. Der Bretthintergrund läuft zwischen den Rauten durch.
  Ein ausgewählter Trefoil-Würfel kann neu gewürfelt werden. Der
  Starterwürfel hat zwei Konsonanten auf jeder Seite. Die Partie endet
  automatisch, sobald alle Würfel aufgebraucht sind.
- Die Konsole zeigt bei **Zug prüfen** die vollständigen Wortfolgen und
  die gesetzten Buchstaben. Nach einer Drehung während der Anfrage
  verwirft die Oberfläche die Antwort für die vorige Stellung. Die
  Wortprüfung erlaubt `uw` und `ow` an Silbengrenzen. Ein `w` oder
  `w'` nach `o` oder `u` am Silbenende ergibt `invalid_w_coda`.
  Beide Backends lesen dieselbe [Ausnahmeliste](../api/data/word-exceptions.json)
  für exakte Schreibweisen wie `'oqranD`.
- Die Rangliste steht bei Partieende in `finalStandings` und in
  `game_end.data.standings`. Das Frontend zeigt sie im verschiebbaren
  Ergebnisfenster. `POST /rematch` startet für den Spielführer eine
  neue Partie mit derselben Variante und den zuletzt gespeicherten Regeln
  und Limitwerten.
- Einstiegspunkte für Codeänderungen sind
  [Frontend](../frontend/app.js), [Azure-API](../api/GameFunctions.cs),
  [Regelcode](../api/RuleCode.cs) und [lokaler Server](../local-dev/server.mjs).
- Bei normalem Scrabble gilt das Zugzeitlimit für den aktuellen Zug,
  das Gesamtzeitlimit für die Partie ab dem Start und das Rundenlimit
  bis zum Ende der letzten vollständigen Runde. Die Spielwirkung
  der vorbereiteten Brettmultiplikatoren steht aus.
  Die Partie kann manuell enden und endet
  automatisch, wenn ein Wortzug das Punkteziel erreicht oder wenn nach
  dem Wortzug und möglichem Auffüllen keine Steine auf der Hand des Spielers
  bleiben. Die Schulteranzeigen zeigen Zug und Restzeit links und
  verstrichene Spielzeit samt Gesamtzeitlimit rechts. Die Brettmitte
  zeigt die Runde, die Spielerliste bei aktivem Punkteziel den Fortschritt.
  Die [Scrabble-Regeln](scrabble-rules.md#beschlossene-oder-vorbereitete-spielenden)
  beschreiben die Endbedingungen und die Passrunde.
- Lokal wurden unter anderem Wertungsprofile, Spieler- und Zuschauerbeitritt,
  Anschlussregeln, Engpass, Brettstand nach mehr als 200 Ereignissen sowie
  Sprachwechsel und CSV geprüft. Der lokale REST-Test für das automatische
  Ende deckt Handauffüllung mit und ohne Restvorrat sowie deaktivierte
  Auffüllung ab. Bei Dice wurden außerdem der Start nach Übergabe der
  Spielführung, Rundenwechsel sowie die gemeinsame Anordnung von Ablage,
  Meldungen und Schaltflächen in Edge geprüft. Tests für die Wortprüfung
  decken Drehung auf dem Brett und `w` an Silbengrenzen ab. Rangliste
  und Neustart wurden für beide Spieltypen über die lokale API geprüft,
  das Verschieben und Wiederöffnen des Ergebnisfensters in Edge.
  Lokale Tests decken das Passen in beiden Spieltypen, die Dice-Austeilung
  danach und den Vorratszähler ab. In Edge wurden die breiten und
  schmalen Raster sowie die Namensausrichtung mit und ohne Avatar geprüft.
  Für `cb8a880` waren der .NET-Build und die JavaScript-Syntaxprüfungen
  erfolgreich. Der lokale REST-Test prüfte für beide Spiele die gesetzte
  Reihenfolge, den Start, den Austritt und den Zugwechsel sowie bei
  Scrabble die Rangliste und Revanche.
  Lokale Tests für die neuen Limits prüfen Wortzug, Pass, abgelaufene
  Zugzeit, Austritt, Ende bei Gesamtzeitablauf und die Übernahme der
  Limits bei einer Revanche.
- Jeder Push auf `main` startet das Azure-Deployment und GitHub Pages.
  Der Pages-Workflow erzeugt die Änderungshistorie der LandingPage aus
  GitHub-Push-Zeitpunkten und den Titeln der enthaltenen Commits. Den
  Status der laufenden Workflows getrennt vom Git-Stand prüfen.

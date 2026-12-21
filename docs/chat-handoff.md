# Einstieg für einen neuen Chat

## Wo der aktuelle Stand steht

- [Arbeitsanweisungen](../AGENTS.md) gelten für Änderungen und Git.
- [Scrabble-Regeln](scrabble-rules.md) und [Scrabble Dice](scrabble-dice.md)
  beschreiben den jeweiligen Spieltyp.
- [Ergebnis und neue Partie](game-rules.md#ergebnis-und-neue-partie)
  beschreibt das gemeinsame Ergebnisfenster und den Neustart.
- [Spieler-Reihenfolge](game-rules.md#spieler-reihenfolge) beschreibt
  die Reihenfolge in der Spielführung und in der Übersicht.
- [Regelcode-Format](rule-code-format.md) enthält Bitbelegung und Profilwerte.
- [Klingonische Wortprüfung](klingon-word-validation-proposal.md) erklärt
  Lautzählung, Silbenprüfung und Wörterbuchabgleich.
- [Backend-Vertrag](../BACKEND_CONTRACT.md) beschreibt die Schnittstelle, die
  Frontend, Azure-API und lokaler Testserver gemeinsam verwenden.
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

## Umsetzung und Prüfung

- [Scrabble Dice](scrabble-dice.md) dokumentiert den Spieltypwechsel,
  den Würfelsatz, drehbare Würfel, Zugprüfung und Rundenwechsel. Im
  Warteraum gibt es keine Würfel. Beim Start erhält der erste Spieler
  nach der festgelegten Reihenfolge den Starterwürfel, auch wenn jemand anderes
  die Partie startet. Die Ausgabe des Starterwürfels erfolgt einmalig.
  Nach jedem Durchlauf bleiben gelegte Würfel auf dem Brett und der
  Server verteilt nur die übrigen normalen Würfel. Ablage, Zugmeldung
  und Zugschaltflächen liegen wie bei Scrabble unter dem Brett. Würfel
  und Zugmeldung verwenden Lexend. Wer passt, behält in beiden
  Spieltypen die Hand und bekommt keinen Nachschub. Bei Dice gilt das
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
- Die Rangliste steht bei Partieende in `finalStandings` und in
  `game_end.data.standings`. Das Frontend zeigt sie im verschiebbaren
  Ergebnisfenster. `POST /rematch` startet für den Spielführer eine
  neue Partie mit derselben Variante, demselben Regelcode und
  demselben individuellen Zugzeitlimit.
- Einstiegspunkte für Codeänderungen sind
  [Frontend](../frontend/app.js), [Azure-API](../api/GameFunctions.cs),
  [Regelcode](../api/RuleCode.cs) und [lokaler Server](../local-dev/server.mjs).
- Bei normalem Scrabble sind Gesamtzeit, Punkteziel, Rundenzahl, Passrunde
  und Brettmultiplikatoren im Regelcode vorbereitet. Ihre Spielwirkung
  steht noch aus. Aktive
  Zeitregel ist die Zugzeit. Die Partie kann manuell enden und endet
  automatisch, wenn nach einem gültigen Wortzug und möglichem Auffüllen
  keine Steine auf der Hand des Spielers bleiben.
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
  Der Mehrbrowser-Abnahmetest gegen Azure steht aus.
- Jeder Push auf `main` startet das Azure-Deployment und GitHub Pages.
  Der Pages-Workflow erzeugt die Änderungshistorie der LandingPage aus
  GitHub-Push-Zeitpunkten und den Titeln der enthaltenen Commits. Den
  Status der laufenden Workflows getrennt vom Git-Stand prüfen.

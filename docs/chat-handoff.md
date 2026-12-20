# Einstieg für einen neuen Chat

## Wo der aktuelle Stand steht

- [Arbeitsanweisungen](../AGENTS.md) gelten für Änderungen und Git.
- [Scrabble-Regeln](scrabble-rules.md) sind die maßgebliche Spielbeschreibung.
- [Regelcode-Format](rule-code-format.md) enthält Bitbelegung und Profilwerte.
- [Klingonische Wortprüfung](klingon-word-validation-proposal.md) erklärt
  Lautzählung, Silbenprüfung und Wörterbuchabgleich.
- [Backend-Vertrag](../BACKEND_CONTRACT.md) beschreibt die Schnittstelle, die
  Frontend, Azure-API und lokaler Testserver gemeinsam verwenden.
- [Offene Punkte](../OPEN_ISSUES.md) und die offenen Entscheidungen in den
  Scrabble-Regeln unterscheiden Lücken, geplante Regeln und zurückgestellte Arbeit.

## Stand beim Chatwechsel

Normaler klingonischer Scrabble-Modus. Frontend und Regelpanel sind
deutsch und englisch verfügbar. Das Panel hat goldene Überschriften,
kompakte Profilfelder mit kurzen Schlüsseln und ausführliche Menüoptionen.
Reservierte Werte fehlen in den Menüs. Ein im Code vorhandener reservierter
Wert bleibt beim Bearbeiten eines anderen Felds erhalten.

Diese Beispiele helfen, frühere Fehlinterpretationen zu vermeiden:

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
  Beitrittsreihenfolge aus.
- Die Verlaufsliste und ihr CSV-Export umfassen höchstens 200 Ereignisse.
  Brett und Punktestand kommen aus der vollständigen Historie. Der Export
  enthält die gebildeten Wörter und den gespeicherten Zugwert.

## Umsetzung und Prüfung

- [Scrabble Dice](scrabble-dice.md) dokumentiert den Spieltypwechsel,
  den Würfelsatz, drehbare Würfel, Zugprüfung und Rundenwechsel. Nach
  jedem Durchlauf leert der Server das Brett und verteilt die Würfel neu.
  Trefoil-Neuwürfe und ein automatisches Spielende per Punkteziel stehen aus.
- Einstiegspunkte für Codeänderungen sind
  [Frontend](../frontend/app.js), [Azure-API](../api/GameFunctions.cs),
  [Regelcode](../api/RuleCode.cs) und [lokaler Server](../local-dev/server.mjs).
- Gesamtzeit, Punkteziel, Rundenzahl, Passrunde und Brettmultiplikatoren
  sind im Regelcode vorbereitet. Ihre Spielwirkung steht noch aus. Aktive
  Zeitregel ist die Zugzeit. Die Partie kann manuell enden und endet
  automatisch, wenn nach einem gültigen Wortzug und möglichem Auffüllen
  keine Steine auf der Hand des Spielers bleiben.
- Lokal wurden unter anderem Wertungsprofile, Spieler- und Zuschauerbeitritt,
  Anschlussregeln, Engpass, Brettstand nach mehr als 200 Ereignissen sowie
  Sprachwechsel und CSV geprüft. Der lokale REST-Test für das automatische
  Ende deckt Handauffüllung mit und ohne Restvorrat sowie deaktivierte
  Auffüllung ab. Der Mehrbrowser-Abnahmetest gegen Azure steht aus.
- Ein Push auf `main` startet das Azure-Deployment. Bei Änderungen am
  Frontend startet auch das Deployment zu GitHub Pages. Den Status der
  laufenden Workflows getrennt vom Git-Stand prüfen.

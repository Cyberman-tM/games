# Offene Punkte

Erledigte Punkte hier löschen.

## Zu testen

- Wortprüfung: `QIng` muss abgelehnt werden, Ableitungen wie `tlhInganpu'`,
  `jIyaj` und `SuvwI'pu'` müssen gelten.
- Gegen Azure: Überspringen, Entfernen nach einer Minute und Rückkehr von
  Offline-Spielern, auch mit einem Tab im Hintergrund.
- Gegen Azure: Züge und Passen der NPCs, Übergabe der Spielführung (Raum
  verlassen und offline), Auflösen von Räumen und Löschen ihrer Inhalte samt
  Altbeständen.
- Gegen Azure: Anfragelimit. Erkennt der Server die richtige Adresse, und kommt
  die Meldung im Browser an? Ebenso die Limits für Chat und Reaktionen.
- Am echten Handy: langes Drücken auf einen Stein öffnet die Buchstabenleiste ohne
  das Browser-Menü, und das Brett lässt sich flüssig wischen.
- Am echten Handy: Das Tutorial zeigt in jedem Schritt Bereich, Pfeil und Text.
- Gegen Azure: Wird ein Zuschauer wieder Spieler, steht er am Ende der Reihenfolge,
  auch nach einer gespeicherten Spieler-Reihenfolge.
- Gegen Azure: Meldungen von beq im Chat und Reaktionen in der Historie, auch wenn
  mehrere gleichzeitig reagieren.
- Gegen Azure: [Admin-Seite](docs/admin.md) mit echter GitHub-Anmeldung, Eintragen
  eines zweiten Administrators, Nachricht an einen Raum, Schließen eines Raums mit
  offenem Browser und das Schließen nach zwei Stunden ohne Aktivität.
- Gegen Azure: Worthilfe mit halben Punkten, samt Meldung im Chat und Abzug in der
  Historie.
- In größeren Testrunden: Passen die Stufen der [Worthilfe](docs/rule-code-format.md#worthilfe)
  und ihre Verteilung auf die Voreinstellungen?
- Gegen Azure: Partie herunterladen, während der Partie ohne und danach mit den Händen.
- Mehrbrowser-Abnahmetest gegen Azure.
- Gegen Azure: [Managed Avatar](docs/managed-avatars.md) anlegen, übernehmen, sperren und
  löschen. [Motiv](docs/admin.md#motive) hochladen, und prüfen, ob ein einfärbbares im Spiel
  sichtbar ist (CORS).
- Layout der Spielerübersicht im Browser.

## Lücken

- Eine lokale Testumgebung fehlt. Vorgesehen ist die echte API mit Azure
  Functions Core Tools und Azurite.
- Missbrauchsschutz: Wer entfernt wurde, kann wieder beitreten. In Azure sind eine
  Kostenwarnung und eine Höchstzahl an Instanzen einzustellen. Der Signal-Blob
  wird an der API vorbei abgefragt und hat kein Limit.
- Offene Spielregeln: [Scrabble](docs/scrabble-rules.md#offene-entscheidungen).
  Die Multiplikatoren haben niedrige Priorität.
- Niedrige Priorität: Fällt Azure genau beim Speichern eines Zuges aus, kann der
  Zug verloren gehen. Die Steine sind dann verbraucht, Wort und Punkte fehlen.
  Der Server erkennt und repariert das nicht. Mögliche Lösung: den letzten Zug
  auch im Raumzustand ablegen und eine fehlende Historien-Datei daraus nachschreiben.

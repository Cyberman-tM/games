# Spielregeln

Dieses Dokument beschreibt, was für alle Spiele gilt. Die Besonderheiten
stehen unter [Klingonisches Scrabble](scrabble-rules.md),
[Scrabble Dice](scrabble-dice.md) und [Boggle](boggle.md). Bei Boggle spielen alle
gleichzeitig, was hier über Züge und Hände steht, gilt dort nicht. Alle verwenden dieselbe
[Wortprüfung](word-validation.md) und dieselben
[Buchstabenwerte](scrabble-rules.md#wortbildung-und-wertung).

## Raum und Rollen

Wer einen Raum erstellt, ist Spieler und Spielführer. Ein Raum hat sechs
Spielerplätze, Zuschauer belegen keinen. Wer während einer laufenden Partie
beitritt, wird Zuschauer.

Höchstens 20 Zuschauer passen in einen Raum. Ein Administrator kann das für einzelne
Räume [ändern](admin.md#zuschauer-begrenzen).

Alle können im Regelpanel die eingestellten Regeln nachlesen. Der Spielführer
kann Regeln und Spieltyp vor dem Start und nach Partieende ändern. Mit dem Start
stehen sie für die Partie fest. Ein Wechsel des Spieltyps lädt dessen
Standardregeln und leert das Brett. Teilnehmer und Chat bleiben.

Ein privater Raum steht nicht in der Raumliste und ist auch über seinen Namen nicht
zu finden. Beitreten kann, wer den Raumcode kennt. Alle im Raum sehen neben dem
Raumnamen **Privat**. Wird ein Raum privat, bleiben alle drin.

Neben dem Raumcode öffnet ein Button den QR-Code für den Raum, groß und als Bild zum
Speichern. Er enthält den Link zum Raum, der darunter steht und sich kopieren lässt. Wer ihn scannt, findet den Raumcode auf der
Startseite schon eingetragen. Das gilt auch für private Räume, der Link verrät den Raumcode.

### Voreinstellungen

Beim Erstellen und im Regelpanel lassen sich die Regeln auf einmal einstellen. Danach
ist jede Regel einzeln änderbar, das Regelpanel zeigt dann **Angepasst**.

| Regel | Anfänger | Fortgeschrittene | Experten |
| --- | --- | --- | --- |
| Scrabble: Worthilfe | volles Wort | nur Konsonanten | keine |
| Dice: Worthilfe | volles Wort | nur Übersetzung | keine |
| Scrabble und Dice: Zugzeit | unbegrenzt | 5 Minuten | 2 Minuten |
| Scrabble: Bonus für die ganze Hand | nein | 2 Punkte je Stein | 2 Punkte je Stein |
| Scrabble: Minuspunkte für Reststeine | nein | Abzug | Abzug, wer fertig ist, bekommt die Punkte |
| Dice: Vokal einschließen | erlaubt | 2 Punkte Abzug | verboten |
| Boggle: Jeder Würfel nur einmal pro Wort | nein | ja | ja |
| Boggle: Falsche Worte | kein Abzug | 1 Punkt Abzug | 2 Punkte Abzug |

Alles andere entspricht den Standardregeln des Spiels. Gesamtzeit, Punkteziel und
Runden gehören nicht dazu, im Regelpanel bleiben sie beim Wechsel erhalten. Die
Werte stehen in [rule-presets.js](../frontend/js/rule-presets.js).

## Spielführung

Die Werkzeuge des Spielführers sind für alle Spiele dieselben. Was ein Spiel
nicht kennt, ist ausgeblendet. Was gerade nicht möglich ist, ist ausgegraut.

Oben stehen die Werkzeuge, die es in allen Spielen gibt. Darunter folgen nach einem
Trennstrich die Werkzeuge, die zu einem einzelnen Spiel gehören.

| Werkzeug | Scrabble | Dice | Boggle | Möglich |
| --- | --- | --- | --- | --- |
| Partie starten | ja | ja | ja | vor dem Start und nach Partieende |
| Partie beenden | ja | ja | ja | während der Partie |
| Spieler-Reihenfolge | ja | ja | ja | vor dem Start und nach Partieende |
| NPC hinzufügen | ja | ja | ja | vor dem Start und nach Partieende |
| Raum privat oder öffentlich machen | ja | ja | ja | jederzeit |
| Starterstein setzen | ja | nein | nein | vor dem Start und nach Partieende |
| Nächster Durchgang | nein | ja | ja | wenn ein Durchgang beendet ist |

### Mitspieler verwalten

In den Details einer Person in der Spielerliste kann der Spielführer:

- **Zum Zuschauer machen:** geht jederzeit. In einer laufenden Partie scheidet die
  Person aus der Zugfolge aus. Punkte und gelegte Steine bleiben, die Spielerliste
  zeigt sie als **Zuschauer**.
- **Zum Spieler machen:** geht vor dem Start und nach Partieende, wenn ein Platz
  frei ist. Die Person kommt ans Ende der Reihenfolge, auch wenn sie vorher schon
  einen anderen Platz hatte.
- **Aus dem Raum entfernen:** geht jederzeit und wirkt wie ein Austritt. Die Person
  sieht auf der Startseite, dass sie entfernt wurde. Eine Sperre ist das nicht, sie
  kann wieder beitreten.

Für sich selbst kann der Spielführer das nicht, er überträgt vorher die
Spielführung. NPCs lassen sich nur vor dem Start und nach Partieende entfernen, in den
Details oder unter **NPC hinzufügen**.

## Spieler-Reihenfolge

Der erste Spieler der Reihenfolge eröffnet die Partie. Eine Runde umfasst einen
Zug jedes Spielers. Ohne Einstellung gilt die Beitrittsreihenfolge, neue Spieler
kommen ans Ende. Eine Revanche und ein Spieltypwechsel behalten die Reihenfolge.

Vor dem Start und nach Partieende kann der Spielführer sie unter
**Spieler-Reihenfolge** per Ziehen oder Pfeil ändern, mischen oder nach Name
sortieren. Die Übersicht links zeigt dieselbe Reihenfolge.

## Zug beenden und passen

**Zug beenden** geht nur mit gelegten Steinen oder Würfeln. **Passen** geht im
eigenen Zug immer, nach einer Rückfrage. Was schon auf dem Brett liegt, kommt dabei
zurück auf die Hand. **Zurückholen** nimmt alles Unbestätigte vom Brett, ohne den Zug
zu beenden. **Zug prüfen** zeigt auch die Übersetzung der gebildeten Worte.

### Hinweis im Hintergrund

Ist man am Zug und sieht gerade einen anderen Tab, steht im Titel des Spiel-Tabs **Du bist
am Zug**, bei einem laufenden Durchgang in Boggle **Die Zeit läuft**. Zurück im Spiel
verschwindet der Hinweis. Zuschauer bekommen keinen.

Dazu lässt sich auf der Startseite unter **Avatar, Farbe und Land** ein leiser Ton
einschalten. Er kommt einmal zu Beginn des Zugs und nie, während das Spiel zu sehen ist.

## Chat und Reaktionen

Im Chat meldet beq den Start einer Partie, das Ende jedes Durchgangs und das Ende der
Partie mit dem Ergebnis. Auf jeden Eintrag der Historie können Spieler und Zuschauer
mit einem von acht Emojis reagieren. Jeder hat eine Reaktion pro Eintrag. Dieselbe
noch einmal nimmt sie zurück.

Gegen Spam sind pro Person höchstens 5 Nachrichten in 10 Sekunden und 10 Reaktionen in
5 Sekunden möglich.

Bei Scrabble zeigt das Brett den Zug zu einem Eintrag der Historie, wenn man mit der
Maus darüberfährt, ihn antippt oder mit der Tastatur ansteuert. Die gelegten Steine
sind kräftig umrandet, die übrigen Steine der gebildeten Worte dünner.

**Partie herunterladen** unter der Historie speichert die ganze Partie als JSON-Datei.
Nach Partieende enthält sie auch, was jeder vor seinen Zügen auf der Hand hatte.

### Partie ansehen

Auf der Startseite spielt **Partie ansehen** eine heruntergeladene Datei noch einmal ab.
Man sieht den Raum wie ein Zuschauer, dazu die Hand des Spielers, der am Zug ist. Wurde die
Datei vor Partieende heruntergeladen, fehlen die Hände.

- Die Leiste unter dem Brett hat **Abspielen** und **Pause**, einen Schritt vor und zurück,
  einen Regler für die Stelle in der Partie und das Tempo. In **Echtzeit** dauert jeder Zug
  so lange wie in der Partie.
- Der Chat ist nicht in der Datei, nur die Meldungen von beq sind zu sehen. Statt eines
  Gravatars erscheinen Initialen.
- Die Datei wird nicht hochgeladen, und niemand sonst sieht die Wiedergabe.
- Beschädigte oder veränderte Dateien spielt die Seite nicht ab, siehe
  [Prüfung](../DECISIONS.md#wiedergabe-im-browser). Ob eine Partie wirklich so gespielt
  wurde, kann sie nicht feststellen.

## Ergebnis und neue Partie

Nach Partieende gewinnt die höchste Punktzahl. Punktgleiche Spieler teilen sich
den Rang. Das Ergebnisfenster lässt sich verschieben, schließen und über
**Ergebnis anzeigen** wieder öffnen.

Mit **Neue Partie starten** im Ergebnisfenster oder **Partie starten** in der
Spielführung beginnt der Spielführer direkt die nächste Partie mit den
zuletzt gespeicherten Regeln und Limits. Das Brett ist leer, die Punkte
beginnen bei null und alle erhalten neue Hände. Ein Starterwort gilt nur für
eine Partie.

## Raum verlassen

Wer eine laufende Partie verlässt, scheidet aus der Zugfolge aus. Seine Punkte
und gelegten Steine bleiben. Spielerliste und Ergebnis zeigen ihn als
**Offline**.

Geht der Spielführer oder ist er offline, übernimmt der nächste menschliche
Spieler in der Zugreihenfolge. Wer online ist, hat Vorrang. Ein zurückgekehrter
Spielführer bekommt die Rolle nicht automatisch wieder. Ist kein anderer
menschlicher Spieler online, behält er sie. Über **Anführer übertragen** in den
Spielerdetails lässt sie sich jederzeit weitergeben.

Ist kein menschlicher Spieler mehr im Raum, endet eine laufende Partie. Der
nächste Mensch, der als Spieler beitritt, wird dann Spielführer.

## Verbindungsabbruch

Nach etwa 15 Sekunden ohne Kontakt gilt ein Spieler als offline. Er behält seine
Punkte und bleibt in Spielerliste und Ergebnis, zählt aber nicht mehr als
Mitspieler:

- Er bekommt keine Züge. Ist er gerade dran, geht der Zug an den nächsten Spieler.
- Er bekommt keine neuen Steine oder Würfel, auch nicht zum Partiestart.
- Er zählt weder für die Passrunde noch für die Zahl der Durchgänge.

Kommt er innerhalb einer Minute zurück, ist er an seinem Platz in der Reihenfolge
wieder dabei. So lange bleibt sein Spielerplatz belegt. Bei Scrabble behält er
seine Hand. Wurde inzwischen neu verteilt, bekommt er mit seinem nächsten Zug eine
neue. Bei Dice bekommt er wieder Würfel, sobald neue verteilt werden, meist im
nächsten Durchgang.

Nach einer Minute verliert er seinen Platz, als hätte er den Raum verlassen. In
eine laufende Partie kommt er danach nur noch als Zuschauer. Vor dem Start und
nach dem Ende kann er wieder als Spieler beitreten, wenn ein Platz frei ist.

Ein offener Tab verbindet sich von selbst wieder, nach Verlust des Platzes mit
einem neuen Beitritt. Wer nur einen anderen Tab
ansieht, bleibt online. Ist kein menschlicher Spieler mehr online, wartet die
Partie, bis einer zurückkommt oder der Raum aufgelöst wird. Eingestellte
Zeitlimits laufen weiter.

Nach dem Neuladen der Seite kommt man von selbst zurück in den Raum. Punkte und
Hand bleiben, gelegte Steine ohne bestätigten Zug liegen wieder in der Hand.

Beim Schließen des Tabs geht die Sitzung verloren. Ein neuer Beitritt mit
demselben Namen ist möglich, sobald der alte Eintrag offline ist. In einer
laufenden Partie wird man dabei Zuschauer.

Ist kein Mensch mehr online, verschwindet der Raum aus der Raumliste. NPCs
halten ihn nicht offen. Nach einer Minute wird er aufgelöst, beim Austritt des
letzten Menschen sofort. Auch ein Raum, in dem zwei Stunden lang niemand etwas
getan hat, wird geschlossen, selbst wenn noch ein Tab offen ist. Verlauf und Chat werden dann gelöscht. Wer den Verlauf
behalten will, lädt ihn vorher im Raum herunter.

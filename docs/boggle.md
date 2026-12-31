# Boggle

Alle suchen gleichzeitig Wörter in denselben neun Würfeln, auf Zeit und jeder für sich.
Raum, Rollen und Verbindungsabbruch stehen in den gemeinsamen
[Spielregeln](game-rules.md).

Der Standardregelcode ist `IAAA-AAAA-YCIM`. Er entspricht der
[Voreinstellung](game-rules.md#voreinstellungen) **Anfänger**.

## Würfel

Boggle verwendet die zwölf [normalen Würfel](scrabble-dice.md#seiten-der-normalen-würfel)
von Scrabble Dice. Der Starterwürfel kommt nicht vor. Für jeden Durchgang werden neun
Würfel zufällig gewählt, geworfen und in drei Reihen zu drei Würfeln ausgelegt. Alle
sehen dieselbe Anordnung.

Jeder Würfel bietet den Konsonanten und den Vokal seiner oberen Seite. Auf der
Trefoil-Seite gibt es nur den Konsonanten, neu geworfen wird nicht. Drehen kann jeder
nur für sich, die anderen sehen davon nichts.

## Wörter bilden

**In einem Wort zeigt jeder Würfel nur eine Seite.** Zwischen zwei Wörtern darf man ihn
drehen, innerhalb eines Worts nicht. Mit den Würfeln `q`/`e`, `b`/`a` und `t`/`o`:

| Wort | Erlaubt | Grund |
| --- | --- | --- |
| `qaq` | ja | Der erste Würfel zeigt zweimal `q`. |
| `beb` | ja | Der zweite Würfel zeigt zweimal `b`. |
| `baq` | nein | `b` und `a` sind zwei Seiten desselben Würfels. |

Zwei Regeln bestimmen, wie schwer die Suche ist. Sie sind unabhängig voneinander:

- **Nur benachbarte Würfel** (im Standardfall aus): Aufeinanderfolgende Buchstaben
  müssen auf Würfeln liegen, die sich berühren, auch über Eck. Hin und zurück ist
  erlaubt, `qaq` geht also auch hier. Zweimal hintereinander zählt derselbe Würfel nicht.
- **Jeder Würfel nur einmal pro Wort** (im Standardfall aus).

In 1000 zufälligen Feldern steckten im Mittel so viele Wörter aus dem Wörterbuch:

| Benachbart | Nur einmal | Wörter |
| --- | --- | ---: |
| nein | nein | rund 200 |
| nein | ja | rund 170 |
| ja | nein | rund 100 |
| ja | ja | rund 80 |

Es gelten nur Einträge aus dem Wörterbuch. **Ableitungen erlauben** lässt auch Wörter
mit Präfixen und Suffixen zu, siehe [Wortprüfung](word-validation.md#ableitungen).

## Durchgänge

Alle spielen gleichzeitig, es gibt keinen Startspieler. Ein Durchgang dauert im
Standardfall drei Minuten, zur Wahl stehen zwei, drei oder fünf Minuten und ein freier
Wert. Die Uhr läuft am Server. Danach wertet er aus, und der Spielführer startet den
nächsten Durchgang mit **Nächster Durchgang**.

Eine Partie hat im Standardfall drei Durchgänge. Zusätzlich ist ein Punkteziel
einstellbar, es beendet die Partie nach dem Durchgang, in dem es erreicht wird. Beendet
der Spielführer die Partie vorher, zählt der laufende Durchgang mit den bis dahin
gefundenen Wörtern.

Wer kurz offline ist, behält seine Wörter. Wer den Raum verlässt oder Zuschauer wird,
verliert die Wörter des laufenden Durchgangs. NPCs spielen bei Boggle noch nicht mit.

## Auswertung und Wertung

Erst am Ende des Durchgangs prüft der Server, welche Wörter es gibt. Bis dahin sieht
niemand die Wörter der anderen, auch Zuschauer nicht und nicht in der heruntergeladenen
Partie.

- Jeder Buchstabe zählt wie beim
  [normalen Scrabble](scrabble-rules.md#wortbildung-und-wertung), Vokale zählen null.
  Kommt ein Würfel im Wort zweimal vor, zählt er zweimal.
- **Falsche Wörter** (im Standardfall ohne Abzug): 1 oder 2 Punkte Abzug pro Wort sind
  einstellbar. Der Punktestand kann negativ werden.
- **Gemeinsame Wörter zählen nicht** (im Standardfall aus): Ein Wort, das mehrere
  gefunden haben, zählt dann für niemanden, wie beim klassischen Boggle. Sonst zählt es
  für alle.

Im Spielbereich steht nach dem Durchgang für jedes Wort die Übersetzung, die Punkte und
wer es gefunden hat. Die Würfel sind verkleinert weiter zu sehen. Darunter stehen bis zu
20 Wörter aus dem Wörterbuch, die niemand gefunden hat, die mit den meisten Punkten
zuerst.

## Zuschauer

Während des Durchgangs sehen Zuschauer in der Spielerliste, wie viele Wörter jeder Spieler
schon hat. Ungeprüft heißt: Falsche Wörter zählen mit. Die Zahl ist einige Sekunden alt.
Spieler sehen sie nicht, die Wörter selbst sieht niemand.

Zuschauer können ohne Wertung mitraten, mit derselben Eingabe wie die Spieler. Nach der
Auswertung sehen nur sie selbst ihre Wörter, die Punkte dafür und den Platz, den sie damit
erreicht hätten. Ihre Wörter bleiben im Browser und sind nach dem Neuladen weg.

## Bedienung

- **Anklicken:** nimmt die Seite, die oben liegt. Ist der Würfel im Wort schon benutzt,
  bleibt er auf dieser Seite.
- **Drehen:** etwa eine halbe Sekunde drücken oder Mausrad, bei einem mit der Tastatur
  angesteuerten Würfel die Taste `R`. **Würfel drehen** dreht alle, die nicht im aktuellen
  Wort sind.
- **Tippen:** Das Spiel sucht die passenden Würfel und Seiten selbst. Es zählt die
  klingonische Schreibweise mit Groß- und Kleinbuchstaben.
- **Korrigieren:** `⌫` oder `Rücktaste` nimmt den letzten Buchstaben weg, `Esc` das ganze
  Wort.
- **Wort hinzufügen** oder `Enter` übernimmt das Wort in die eigene Liste. Was mit den
  Würfeln nicht geht, wird gleich abgelehnt. Ob es das Wort gibt, zeigt erst die
  Auswertung. Ein Klick auf ein Wort der Liste streicht es wieder.

Eine Liste hat höchstens 300 Wörter.

## Später

- NPCs.
- Ein Vokal- oder Jokerwürfel. Denkbar ist auch, dass das Trefoil für einen beliebigen
  Vokal steht.

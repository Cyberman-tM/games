# Boggle

Alle suchen gleichzeitig Worte in denselben neun Würfeln, auf Zeit und jeder für sich.
Raum, Rollen und Verbindungsabbruch stehen in den gemeinsamen
[Spielregeln](game-rules.md).

Der Standardregelcode ist `IAAA-AQAA-YCIN`. Er entspricht der
[Voreinstellung](game-rules.md#voreinstellungen) **Anfänger**.

## Würfel

Boggle verwendet die zwölf [normalen Würfel](scrabble-dice.md#seiten-der-normalen-würfel)
von Scrabble Dice. Der Starterwürfel kommt nicht vor. Für jeden Durchgang werden neun
Würfel zufällig gewählt, geworfen und in drei Reihen zu drei Würfeln ausgelegt. Alle
sehen dieselbe Anordnung.

Jeder Würfel bietet den Konsonanten und den Vokal seiner oberen Seite. Auf der
Trefoil-Seite gibt es nur den Konsonanten, neu geworfen wird nicht. Drehen kann jeder
nur für sich, die anderen sehen davon nichts.

## Worte bilden

**In einem Wort zeigt jeder Würfel nur eine Seite.** Zwischen zwei Worten darf man ihn
drehen, innerhalb eines Worts nicht. Mit den Würfeln `q`/`e`, `b`/`a` und `t`/`o`:

| Wort | Erlaubt | Grund |
| --- | --- | --- |
| `qaq` | ja | Der erste Würfel zeigt zweimal `q`. |
| `beb` | ja | Der zweite Würfel zeigt zweimal `b`. |
| `baq` | nein | `b` und `a` sind zwei Seiten desselben Würfels. |

**Derselbe Würfel zählt nie zweimal direkt hintereinander.** Für das `tt` in `qettaH`
braucht man also zwei Würfel mit `t`.

Anders als bei Scrabble müssen die Buchstaben nicht in einer Reihe liegen.

Zwei Regeln bestimmen, wie schwer die Suche ist. Sie sind unabhängig voneinander:

- **Nur benachbarte Würfel** (im Standardfall ein): Aufeinanderfolgende Buchstaben
  müssen auf Würfeln liegen, die sich berühren, auch diagonal. Hin und zurück ist
  erlaubt, `qaq` geht also auch hier. Ohne diese Regel ist die Lage der Würfel egal.
- **Jeder Würfel nur einmal pro Wort** (im Standardfall aus).

In 1000 zufälligen Feldern steckten im Mittel so viele Worte aus dem Wörterbuch:

| Benachbart | Nur einmal | Worte |
| --- | --- | ---: |
| nein | nein | rund 200 |
| nein | ja | rund 170 |
| ja | nein | rund 100 |
| ja | ja | rund 80 |

Es gelten nur Einträge aus dem Wörterbuch. **Ableitungen erlauben** lässt auch Worte
mit Präfixen und Suffixen zu, siehe [Wortprüfung](word-validation.md#ableitungen).

## Durchgänge

Alle spielen gleichzeitig, es gibt keinen Startspieler. Ein Durchgang dauert im
Standardfall drei Minuten, zur Wahl stehen zwei, drei oder fünf Minuten und ein freier
Wert. Die Uhr läuft am Server. Danach wertet er aus, und der Spielführer startet den
nächsten Durchgang mit **Nächster Durchgang**.

Mit **Runde beenden** wünscht sich ein Spieler das vorzeitige Ende des Durchgangs. In der
Spielerliste steht dann bei ihm „Möchte beenden“. Er kann weitersuchen und den Wunsch
zurücknehmen. Sobald alle Spieler beenden wollen, endet der Durchgang nach zwei Sekunden.
Wer offline ist, hält die anderen nicht auf.

Eine Partie hat im Standardfall drei Durchgänge. Zusätzlich ist ein Punkteziel
einstellbar, es beendet die Partie nach dem Durchgang, in dem es erreicht wird. Beendet
der Spielführer die Partie vorher, zählt der laufende Durchgang mit den bis dahin
gefundenen Worten.

Wer kurz offline ist, behält seine Worte. Wer den Raum verlässt oder Zuschauer wird,
verliert die Worte des laufenden Durchgangs.

[NPCs](../npc/README.md#boggle) suchen gleichzeitig mit. Je nach Stärke finden sie weniger
und billigere Worte, und manche ihrer Worte gibt es gar nicht. Beim vorzeitigen Beenden
werden sie nicht gefragt.

## Auswertung und Wertung

Erst am Ende des Durchgangs prüft der Server, welche Worte es gibt. Bis dahin sieht
niemand die Worte der anderen, auch Zuschauer nicht und nicht in der heruntergeladenen
Partie.

- Jeder Buchstabe zählt wie beim
  [normalen Scrabble](scrabble-rules.md#wortbildung-und-wertung), Vokale zählen null.
  Kommt ein Würfel im Wort zweimal vor, zählt er zweimal.
- **Falsche Worte** (im Standardfall ohne Abzug): 1 oder 2 Punkte Abzug pro Wort sind
  einstellbar. Der Punktestand kann negativ werden.
- **Gemeinsame Worte zählen nicht** (im Standardfall aus): Ein Wort, das mehrere
  gefunden haben, zählt dann für niemanden, wie beim klassischen Boggle. Sonst zählt es
  für alle.

Im Spielbereich steht nach dem Durchgang für jedes Wort die Übersetzung, die Punkte und
wer es gefunden hat. Die Würfel sind verkleinert weiter zu sehen. Zeigt man auf ein Wort
oder tippt es an, werden seine Würfel markiert und so gedreht, dass die verwendete Seite
oben liegt. Geht ein Wort auf mehrere Arten, ist es eine davon. Darunter stehen bis zu 10 Worte aus dem Wörterbuch, die
niemand gefunden hat, die mit den meisten Punkten zuerst.

## Zuschauer

Während des Durchgangs sehen Zuschauer in der Spielerliste, wie viele Worte jeder Spieler
schon hat. Ungeprüft heißt: Falsche Worte zählen mit. Die Zahl ist einige Sekunden alt.
Spieler sehen sie nicht, die Worte selbst sieht niemand.

Zuschauer können ohne Wertung mitraten, mit derselben Eingabe wie die Spieler. Nach der
Auswertung sehen nur sie selbst ihre Worte, die Punkte dafür und den Platz, den sie damit
erreicht hätten. Ihre Worte bleiben im Browser und sind nach dem Neuladen weg.

## Bedienung

- **Anklicken:** nimmt die Seite, die oben liegt. Der Würfel bekommt einen roten Rand, die
  benutzte Hälfte wird gelb. Bis das Wort fertig oder gelöscht ist, bleibt er auf dieser
  Seite. Ein zweiter Klick auf den zuletzt benutzten Würfel nimmt den Buchstaben wieder
  weg.
- **Drehen:** etwa eine halbe Sekunde drücken oder Mausrad, bei einem mit der Tastatur
  angesteuerten Würfel die Taste `R`. Eine Scrollbewegung dreht genau einmal, auch am
  Touchpad. **Würfel drehen** dreht alle. Ist ein Wort begonnen, heißt der Button **Übrige
  drehen** und lässt die Würfel des Worts liegen. Versucht man einen davon einzeln zu
  drehen, erklärt das eine Meldung.
- **Tippen:** Das Spiel sucht die passenden Würfel und Seiten selbst. Es zählt die
  klingonische Schreibweise mit Groß- und Kleinbuchstaben.
- **Korrigieren:** `⌫` oder `Rücktaste` nimmt den letzten Buchstaben weg, `Esc` das ganze
  Wort.
- **Wort hinzufügen** oder `Enter` übernimmt das Wort in die eigene Liste. Was mit den
  Würfeln nicht geht, wird gleich abgelehnt. Ob es das Wort gibt, zeigt erst die
  Auswertung. Ein Klick auf ein Wort der Liste streicht es wieder.

Eine Liste hat höchstens 300 Worte.

## Später

- Ein Vokal- oder Jokerwürfel. Denkbar ist auch, dass das Trefoil für einen beliebigen
  Vokal steht.

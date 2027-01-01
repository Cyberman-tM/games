# pIqaD-Unterstützung

## Dekorative Darstellung

Die pIqaD-Option der LandingPage stellt Seitentitel und Motto in der
Schriftart `KApIqaDRoman` dar. Beim Kopieren dieser Elemente erhält man
die Xifan-Hol-Zeichen, die der Font als pIqaD darstellt. Die Einstellung
bleibt im Browser. Initialen-Avatare haben eine eigene Schriftwahl und verwenden für
pIqaD dieselbe Schrift.

Vor der Darstellung wird klingonischer Text in die Eingabezeichen der
verwendeten Schrift umgesetzt. Die Mehrbuchstaben-Zeichen werden zuerst
behandelt:

```text
tlh → x
ch  → c
gh  → g
ng  → f
```

Danach folgen die Einzelzeichen gemäß der KApIqaDRoman-Zuordnung.
`Qapla'` wird zu `qaplaz` und `tlhIngan` zu `xifan`. Deutsche und
englische UI-Texte bleiben in normaler Schrift.

```css
@font-face {
  font-family: "KApIqaDRoman";
  src: url("https://klingonska.org/writing/play/kapiqadroman-medium.woff") format("woff");
  font-display: swap;
}

.piqad {
  font-family: "KApIqaDRoman", serif;
}
```

## Echte CSUR-Ausgabe

Eine spätere pIqaD-Tastatur kann CSUR-Zeichen aus dem
Unicode-Private-Use-Bereich erzeugen. Diese Variante wird nicht mit der
dekorativen Schriftvariante vermischt. Texte werden weiterhin standardmäßig
als lateinische Umschrift gespeichert.

Echte CSUR-Ausgabe benötigt eine kompatible Schriftart auf dem Zielsystem
oder eine mitgelieferte Schriftdatei. Ohne diese Schrift können Kästchen oder
unbekannte Symbole erscheinen.

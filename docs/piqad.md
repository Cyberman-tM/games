# pIqaD-Unterstützung

## Dekorative Darstellung

Für dekorative UI-Elemente verwendet das Projekt lateinischen Klingonisch-Text zusammen mit der Schriftart `KApIqaDRoman`. Der Text bleibt dadurch durchsuchbar und kopierbar.

Die LandingPage bietet dafür eine lokale Umschaltoption. Die Einstellung ist eine reine Darstellungseinstellung und ändert weder gespeicherte Texte noch die Übertragung an das Backend.

Vor der Darstellung wird klingonischer Text in die Eingabezeichen der verwendeten Schrift umgesetzt. Die Mehrbuchstaben-Zeichen werden zuerst behandelt:

```text
tlh → x
ch  → c
gh  → g
ng  → f
```

Danach folgen die Einzelzeichen gemäß der KApIqaDRoman-Zuordnung. Beispielsweise wird `Qapla'` zu `qaplz` und `tlhIngan` zu `xifan`. Deutsche, englische oder sonstige nicht-klingonische Texte werden nicht mit der pIqaD-Schrift formatiert.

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

Eine spätere pIqaD-Tastatur kann CSUR-Zeichen aus dem Unicode-Private-Use-Bereich erzeugen. Diese Variante wird nicht mit der dekorativen Schriftvariante vermischt. Texte werden weiterhin standardmäßig als lateinische Umschrift gespeichert.

Echte CSUR-Ausgabe benötigt eine kompatible Schriftart auf dem Zielsystem oder eine mitgelieferte Schriftdatei. Ohne diese Schrift können Kästchen oder unbekannte Symbole erscheinen.

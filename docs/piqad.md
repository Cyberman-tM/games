# pIqaD-Unterstützung

## Dekorative Darstellung

Die pIqaD-Option der LandingPage stellt Seitentitel und Motto in der
Schriftart `KApIqaDRoman` dar. Die Einstellung bleibt im Browser.
Initialen-Avatare haben eine eigene Schriftwahl und verwenden für
pIqaD dieselbe Schrift. Deutsche und englische UI-Texte bleiben in normaler
Schrift.

Der Text bleibt dabei die normale lateinische Umschrift, auch beim Kopieren.
Die Schrift enthält selbst die Regeln (Ligaturen), mit denen der Browser `tlh`,
`ch`, `gh` und `ng` als je ein Zeichen zeichnet. `ngh` zeichnet sie als n und gh.

- **Nicht nach Xifan Hol umsetzen:** Die Schrift zeigt `q` immer als q und nur `Q`
  als Q. Aus `qaplaz` würde deshalb ein Wort mit q statt Q.
- **Kein Buchstabenabstand:** Mit einem `letter-spacing` ungleich 0 schaltet der
  Browser die Ligaturen ab, und `tlh` erscheint als drei Zeichen.

```css
@font-face {
  font-family: "KApIqaDRoman";
  src: url("https://klingonska.org/writing/play/kapiqadroman-medium.woff") format("woff");
  font-display: swap;
}

.piqad {
  font-family: "KApIqaDRoman", serif;
  letter-spacing: 0;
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

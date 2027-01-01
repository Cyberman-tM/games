# Videos aus Partie-Exporten

Die beiden Node-Skripte erzeugen einen deutschsprachigen Spielbericht aus Scrabble,
Scrabble Dice oder Boggle. Sie verwenden die Zuschaueransicht des
[lokalen Testservers](../../docs/test-server.md) und ändern weder Frontend noch API.
Die Aufnahme besteht aus Standbildern pro Replay-Schritt. Animationen zwischen den
Schritten und die ursprünglichen Wartezeiten werden nicht aufgenommen.

## Einmal einrichten

Node ab 22.13 und FFmpeg mit libx264, AAC und ffprobe im Suchpfad verwenden.
Nur die Aufnahme braucht zusätzlich Playwright und einen Browser.
Im Repo-Stamm ausführen:

```powershell
npm install --prefix scripts/video --no-save --package-lock=false playwright@1.62.1
npx --prefix scripts/video playwright install chromium
```

Bei vorhandenem Edge oder Chrome entfällt die zweite Zeile. Dann beim Aufnehmen
hinter dem Port `msedge` oder `chrome` angeben. Keine Installation für den Testserver nötig.

## Aufnahme

```powershell
node scripts/video/capture.mjs ../partie.json ../aufnahme 7072
```

Der Zielordner muss neu sein. Die Skripte laden keine Partie ins Internet.
Der eigene Testserver startet auf einem freien localhost-Port (Standard 7072)
und wird anschließend beendet. Bei einem belegten Port eine andere Nummer wählen.
Der Browser lädt nur lokale Inhalte. Externe Avatare können daher fehlen.

Im Aufnahmeordner entstehen

- `intro.png` mit Spieltitel und Spielernamen sowie nummerierte Bilder ab `0.png`
- `schnitt.json` mit Bildfolge und Standzeiten in Sekunden
- `kommentar.txt` mit den Schrittnummern, Zugdaten und ggf. Endergebnis als Grundlage für den Sprechertext

Die Nummer im Bildnamen ist der Replay-Schritt. Die Ereignisnummer `sequence` kann
mehrfach vorkommen, etwa bei einer Worthilfe. Die Markierung folgt dem Autor des
abgeschlossenen Zugs. Bei Scrabble und Dice werden nur neu gelegte Steine markiert.
Die Unterzeile verwendet, soweit vorhanden, die erste kurze deutsche Wörterbuchbedeutung.
Mehrdeutige Einträge vor der Veröffentlichung prüfen.

## Kommentar und Schnitt

Die Sprachaufnahme ist optional. Eine fertige WAV- oder MP3-Datei kann aus jedem
Sprachwerkzeug stammen. Mit dem separat installierten lokalen Qwen3-TTS-Wrapper
kann ein überarbeiteter Sprechertext als ein zusammenhängender Auftrag erzeugt werden:

```powershell
& "$env:QWEN_TTS/tts.ps1" --text-file ../text.txt --output ../stimme.wav `
  --instruct "Warme, klare Radiostimme. Lebendig und flüssig, mit trockenem Humor." --seed 42
```

Dazu `QWEN_TTS` auf den Ordner mit `tts.ps1` setzen. Der Wrapper und das Modell sind
kein Teil dieses Repos. Die Stimme kann auch bei gleichem Seed je nach Text variieren.

Der Kommentar beginnt bei Sekunde null des Films. Für einen reinen Musikvorspann
die entsprechende Stille voranstellen, etwa für sechs Sekunden:

```powershell
ffmpeg -i ../stimme.wav -af "adelay=6000:all=1" ../kommentar.wav
```

In `schnitt.json` die Werte von `seconds` nach dem Anhören ändern. Die Dauer jedes
Bilds wird auf 1/25 Sekunde gerundet. Beispiel für zwei Einträge:

```json
[
  {"image": "intro.png", "seconds": 6},
  {"image": "0.png", "seconds": 1.5}
]
```

Einträge können entfallen oder wiederholt werden. Die Summe bestimmt die Filmlänge.
Sprechpausen möglichst nur zwischen Sätzen ändern. Kurze Sprachabschnitte lassen
sich durch frühere Bildwechsel oder längere Anzeige des letzten Zuges ausgleichen.
Die Bilder und der Schnitt bleiben bei erneutem Rendern erhalten.

## Ausgabe

```powershell
node scripts/video/render.mjs ../aufnahme ../stumm.mp4
node scripts/video/render.mjs ../aufnahme ../film.mp4 --voice ../kommentar.wav --music ../musik.mp3
```

Beide Tonoptionen sind unabhängig. `--db=-20` ist die Standardabsenkung der Musik
nach der Normalisierung. Mit `--db=-23` wird sie noch etwas leiser.
Unter dem Kommentar wird die Musik zusätzlich dynamisch abgesenkt.
Die Musik startet am Anfang und wird am Filmende ausgeblendet. Kürzere Musik
endet vorzeitig. Für musikalische Einsätze die Musik vorher passend schneiden.
Eine zu lange Sprachspur führt zum Abbruch. Bestehende Filme werden nicht überschrieben.

Ausgabe als MP4 mit 1600 × 900 Pixeln, 25 Bildern pro Sekunde, H.264 und optional AAC.
Vor dem Teilen Anfang, Wortzuordnung, Übergänge, Lesbarkeit und Schluss kontrollieren.
Aufnahmen können Spielernamen und Chat enthalten. Exporte, Sitzungsdaten und Medien
außerhalb des Repos aufbewahren.

## Wartung

Bei Änderungen an der Oberfläche die Selektoren in `capture.mjs` und `video.css` prüfen.
Mit einer abgeschlossenen Partie und einem laufenden Export testen. Die Kamera
muss jeden Schritt abholen, bevor das Bild gespeichert wird. Die Replay-API ist in
[docs/test-server.md](../../docs/test-server.md) dokumentiert. Die Skripte gehören
nicht zur veröffentlichten Website und benötigen keine Azure-Zugangsdaten.

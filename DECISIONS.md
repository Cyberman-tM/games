# Entscheidungen

## Spielraum-Darstellung

Der Spieltyp wird im Spielraum oben mittig und deutlich angezeigt. Die Teilnehmerliste zeigt nur aktive Teilnehmer. Aktive Spieler erhalten eine kompakte zweizeilige Darstellung: Name und Kommunikationssprache in der ersten Zeile, Gesamtpunkte und Punkte der letzten Runde nebeneinander in der zweiten Zeile. Die Punktwerte verwenden zunächst `0` als Standard und erklären ihre Bedeutung über Hover-/Fokus-Texte. Avatar- und weitere Profildaten werden über ein antippbares beziehungsweise anklickbares Popup geöffnet.

Querwörter gibt es im Spiel grundsätzlich nicht. Diese Regel ist global und nicht über den Regelcode veränderbar. Mehrere Wörter in einem Zug sind daher mehrere bewusst angelegte Wörter, keine zusätzlichen Wörter durch Kreuzungen.

## REST plus Polling

Die Spiele sind rundenbasiert. Der PoC verwendet ein einsekündiges Polling, damit Würfe für andere Browser unmittelbar wirken. Das Intervall bleibt leicht änderbar; bei höherer Teilnehmerzahl kann es aus Kostengründen wieder erhöht oder später durch Echtzeitkommunikation ersetzt werden.

## Azure Functions plus Table Storage

Functions skaliert bei geringer Nutzung kostenarm. Table Storage passt zum einfachen Zustand und benötigt kein relationales Schema. Der Raumzustand enthält eine monotone `Version`; Teilnehmer werden separat gespeichert.

## Regelcode und Bitbudget

Der kompakte Regelcode verwendet vier Bit für die Spielkennung, zwei Bit für die Schema-Version, 18 Bit für Regeloptionen und vier Bit Prüfsumme. Die ersten vier Zeichenbits werden als sichtbare Hex-Spielkennung ausgegeben; `F` bleibt für ein erweitertes Format reserviert. Eine allgemeine Handgröße belegt vier Regelbits: `0` bedeutet, dass das Spiel seinen Standard anhand der Spielregeln bestimmt, `1` bis `15` sind explizite Handgrößen. Das nächste Regelbit ist `allowMultipleWords`: `0` erlaubt höchstens ein vom Spieler angelegtes Wort pro Zug, `1` erlaubt beliebig viele. Die folgenden drei Bits codieren `wordValidationScope`: `0` neue eigene Steine, `1` neue eigene plus Starterstein, `2` neue eigene plus Starterstein und fremde Steine, `3` alle eigenen Steine, `4` alle eigenen plus Starterstein und `5` alle eigenen plus Starterstein und fremde Steine. Die Werte `6` und `7` bleiben reserviert. Da Querwörter global ausgeschlossen sind, gibt es dafür keine zusätzliche Kreuzungslogik. Bit 8 codiert `allowDiagonalContacts`: `0` verbietet neu entstehende diagonale Buchstabenfolgen, `1` erlaubt sie als Fortgeschrittenenvariante; sie werden weiterhin nicht als Wörter geprüft.

Nach dieser Option bleiben neun Regelbits frei. Sobald höchstens fünf Regelbits frei bleiben, muss bei jeder weiteren Regeländerung ausdrücklich auf das knappe Bitbudget hingewiesen und frühzeitig eine Erweiterung des Regelcodeformats geprüft werden.

## Konsistenz bei parallelen Würfen

Ein Wurf liest den Raum mit ETag und aktualisiert ihn mit `If-Match`. Bei einem ETag-Konflikt wird die Operation wiederholt. Dadurch erhält jeder erfolgreiche Wurf eine eigene Versionsnummer.

## Keine Abwärtskompatibilität während der Testphase

Bis auf Widerruf wird im unveröffentlichten PoC keine Abwärtskompatibilität benötigt. REST-Payloads, Regelcodes und gespeicherte Spielzustände dürfen direkt geändert werden; die Clients laden den aktuellen Stand neu. Diese Entscheidung gilt, solange nur der interne Einzeltest beziehungsweise eine kleine nicht veröffentlichte Testgruppe verwendet wird. Vor einer Veröffentlichung wird sie erneut bewertet.

## Identität im PoC

Es gibt keine Benutzerkonten. Die API stellt pro Beitritt eine zufällige Teilnehmerkennung aus. Das ist für den PoC ausreichend, aber keine belastbare Zugriffskontrolle für eine öffentliche Produktion.

Anzeigenamen werden während aktiver Sessions serverweit eindeutig reserviert. Die Reservierung liegt in `NameClaims` und wird beim Verlassen freigegeben; inaktive Teilnehmer blockieren einen Namen nur bis zum Ablauf des Online-Fensters. Das ersetzt keine Benutzerkonten.

Raumnamen werden für aktive Räume serverweit eindeutig gehalten. Räume ohne aktuell aktive Teilnehmer werden nicht gelistet und blockieren den Namen nicht. Der gemeinsame LandingPage-Einstieg interpretiert zuerst einen bestehenden Raumname, danach einen sechsstelligen Raumcode und erstellt ansonsten einen neuen Raum. Ein leerer Wert erzeugt einen automatisch benannten Raum.

Das öffentliche Profil bleibt browserbasiert. Kommunikationssprache, Land und Avatar-Konfiguration werden beim Beitritt mitgesendet; der Browser kann sie auf ausdrückliche Zustimmung lokal speichern. Die Avatar-Vorschau wird vollständig im Client erzeugt.

## Signal- und Historien-Blobs

Der Signal-Blob bleibt ein kleiner, allgemeiner Änderungsindikator pro Raum. Er enthält zunächst nur die aktuelle Versionsnummer und wird nach sichtbaren Zustandsänderungen aktualisiert. Der Client fragt ihn direkt und häufig ab; nur bei einer höheren Version wird die Function für den verbindlichen Zustand aufgerufen.

Spielhistorien und später Kommentare werden getrennt davon als öffentlich lesbare Blobs gespeichert. Das Format besteht aus einem kleinen allgemeinen JSON-Umschlag und spielabhängigen Daten. Die Function legt einen neuen Eintrag einmal ab; Clients lesen die Einträge direkt aus dem Blob Storage.

Die Synchronisation verwendet einen hybriden Weg: Kleine Lücken in Historie oder Kommentaren können beim ohnehin notwendigen Heartbeat gesammelt mitgeliefert werden. Größere oder normale Historienabfragen erfolgen direkt aus den Blobs. So werden vollständige Historienantworten und viele Function-Aufrufe vermieden.

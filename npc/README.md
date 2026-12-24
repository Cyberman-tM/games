# Wort-NPC-Modul

Der eigenständige Suchalgorithmus liegt in
[`frontend/npc/word-npc.mjs`](../frontend/npc/word-npc.mjs); der Worker liegt in
[`frontend/npc/word-npc-worker.mjs`](../frontend/npc/word-npc-worker.mjs).

Die festen Profile liegen in [`api/data/npc-catalog.json`](../api/data/npc-catalog.json).
Der Spielführer wählt öffentliche Profile in einem Popup. Namen, spielbezogene
Fähigkeiten, Avatar, Spezies, Geschlecht, optionale Notizen und Vorlieben liegen
zentral pro Profil. `abilities` wird nach `gameKey` indiziert und kann beliebige
Spielschlüssel enthalten; fehlt ein Eintrag, ist das Profil für dieses Spiel
nicht verfügbar. Die Präferenz `preferredPartsOfSpeech` bevorzugt passende
Stämme, ohne andere zulässige Stämme auszuschließen. `messages` ist nach
Ereignisnamen organisiert; `gameWon` wird derzeit automatisch in den Chat
geschrieben, wenn der NPC ein Spiel gewinnt, und `pass` beim Passen. Die Suche
liefert je nach Stärke nur einen begrenzten Kandidatenpool: Experten prüfen 20,
Fortgeschrittene 70 und Anfänger 120 Kandidaten. Anfänger passen zusätzlich
gelegentlich häufiger als stärkere NPCs.
Spezies, Geschlecht und Notizen werden derzeit noch nicht angezeigt. Einige
Stärken und Notizen sind vorläufig. Nur Profile mit `isPublic: true` können
ausgewählt werden; aktuell ist nur chaqI' freigegeben. `ETag` unterstützt
die Cache-Revalidierung.
Vorlieben können die Suche auf Wörterbuch-Nomen oder auf Nomen- und Verbstämme
einschränken und Nominal-Suffixe erlauben oder ausschließen.

Das Modul erwartet eine Wortliste, Nomen- und Verbstämme, öffentliche Brettsteine und die
private Hand des NPCs. `findMoves` liefert mögliche Züge, nach Anzahl gelegter
Steine sortiert. Anfänger verwenden exakte Wörterbucheinträge. Fortschrittliche
NPCs dürfen ein allgemeines Typ-1-Nomensuffix (`-'a'` oder `-Hom`) anfügen;
Experten dürfen geordnete Folgen von bis zu zwei nicht kategorienabhängigen
Nomensuffixen verwenden. Suffixsteine müssen in der NPC-Hand liegen. Die
Schwierigkeit bestimmt außerdem, aus welchem Bereich der sortierten Kandidaten
gewählt wird.

Sobald jemand Spielführer wird, prüft der Client die Wortlisten-Version mit
`ETag`. Die Liste landet im Browser-`localStorage` und wird nur bei fehlendem
oder veraltetem Cache neu übertragen. Die Kandidatensuche läuft im Worker,
damit sie die Oberfläche nicht blockiert. Ist kein Server-validierter Zug
gefunden, passt der NPC.

Der Suchcode liest keine Datenbank, verwaltet keine Sessions und ruft keine
externen Dienste auf. Im ersten Schritt unterstützt er das klassische
Scrabble-Brett. Nach der Serverprüfung verwirft der Client Züge, bei denen
mindestens ein gebildetes Kreuzwort keinen exakten Wörterbucheintrag hat. Ein
unbekanntes Hauptwort ist nur erlaubt, wenn es mit den erlaubten
Nomensuffixregeln aus einem Wörterbuch-Nomen gebildet wurde. Dadurch spielt der
NPC konservativer als die allgemeine, auch morphologische Wortformprüfung des
Servers. Der Server akzeptiert unbekannte Formen inzwischen nur noch als
erlaubte Nominalableitung eines bekannten Nomenstamms; ein reines Silbenmuster
genügt nicht.

# Wort-NPC-Modul

Der eigenständige Suchalgorithmus liegt in
[`frontend/npc/word-npc.mjs`](../frontend/npc/word-npc.mjs); der Worker liegt in
[`frontend/npc/word-npc-worker.mjs`](../frontend/npc/word-npc-worker.mjs).

Das Modul erwartet eine Wortliste, öffentliche Brettsteine und die private
Hand des NPCs. `findMoves` liefert mögliche Züge, nach Anzahl gelegter Steine
sortiert. Der Client lässt Kandidaten vom Server prüfen und reicht den ersten
gültigen Zug ein. Die Schwierigkeit steuert, aus welchem Bereich der
sortierten Kandidatenliste gewählt wird.

Sobald jemand Spielführer wird, prüft der Client die Wortlisten-Version mit
`ETag`. Die Liste landet im Browser-`localStorage` und wird nur bei fehlendem
oder veraltetem Cache neu übertragen. Die Kandidatensuche läuft im Worker,
damit sie die Oberfläche nicht blockiert. Ist kein Server-validierter Zug
gefunden, passt der NPC.

Der Suchcode liest keine Datenbank, verwaltet keine Sessions und ruft keine
externen Dienste auf. Im ersten Schritt unterstützt er das klassische
Scrabble-Brett.

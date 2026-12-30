# Namensmoderation

Beim Erstellen oder Betreten eines Raums sind bis zu 20 Zeichen im
Anzeigenamen erlaubt. Das gilt auch für Managed-Profile.

Der Anzeigename `beq` ist für den System-Zuschauer reserviert. Die Prüfung
ignoriert Groß-/Kleinschreibung und Leerraum am Anfang und Ende.

Weitere Namensprüfungen verwenden drei Gruppen:

1. `NameClaims` verhindert gleichzeitig aktive Namen.
2. `ManagedProfiles` reserviert Namen für serverseitig verwaltete Profile.
3. `BlockedNames` enthält zusätzliche manuelle Sperren.

`BlockedNames` liegt im privaten Haupt-Storage. Partition Key ist `name`,
Row Key ist der SHA-256-Namensschlüssel. Zum Deaktivieren einer Sperre
`Active` auf die Zeichenfolge `false` in Kleinschreibung setzen.

## Externe Wortlisten

Externe Listen können als Ausgangspunkt für die Pflege von `BlockedNames`
dienen, sollten aber nicht ungeprüft als automatische Sperrliste verwendet
werden. Kontext, Dialekte, Eigennamen und falsch-positive Treffer sind bei
solchen Listen unvermeidbar.

- [cuss](https://github.com/words/cuss) bietet bewertete Listen und steht
  unter MIT. Das Projekt weist selbst darauf hin, dass es nicht als blindes
  Profanity-Filter gedacht ist.
- [malapropos](https://github.com/Thoughtrights/malapropos) trennt unter
  anderem Englisch, Deutsch und weitere Sprachen in unterschiedlich
  problematische Kategorien und dokumentiert seine Einschränkungen.

Für unser Projekt ist eine eigene, kleine, manuell überprüfte Sperrliste
besser geeignet. Die Anwendung sollte Namen nicht automatisch aufgrund
beliebiger Teilzeichenfolgen sperren; geprüft werden sollten normalisierte
vollständige Namen und explizit definierte Varianten.

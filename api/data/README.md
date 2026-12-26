# Game data

## Klingon dictionary

`qawHaq.db` is generated dictionary data from the `beq_codex` project:

<https://github.com/Cyberman-tM/beq_codex/tree/main/bot/data>

That project documents the upstream source as the boQwI' data repository:

<https://github.com/De7vID/klingon-assistant-data>

The API uses the database read-only. A word must be an exact entry, a listed
exception, or a known stem combined with affixes from
[`word-affixes.json`](word-affixes.json). See the
[word validation rules](../../docs/klingon-word-validation-proposal.md).

`GET /api/dictionary/words` serves the distinct, binary-sorted `entry_name`
values and noun and verb stems for the client NPC search. Its `version` is a SHA-256
hash of all three lists, so the browser cache changes only when the served data
changes. The upstream database snapshot does not expose a standalone release
field in its SQLite schema; this content hash versions the exact data used by
the NPC.

[`npc-catalog.json`](npc-catalog.json) defines the named NPC profiles, their
avatars, per-game abilities, species, gender, optional flavor notes,
word-search preferences, and the `isPublic` flag. `abilities` is an object keyed
by game key, such as `{ "scrabble": "medium", "dice": "strong" }`.
`preferredPartsOfSpeech` ranks matching candidate moves ahead of other
allowed candidates and falls back to those when no preferred move is possible.
`messages` is an optional object keyed by event name; `gameWon` messages are
currently posted to chat when an NPC is among the winners.
Only profiles with `isPublic: true` are returned by the public catalog endpoint
or accepted by the NPC add endpoint. Currently only chaqI' is public; the
other profiles remain private. The endpoint returns an `ETag` so clients can
revalidate cached catalog data.

[`word-exceptions.json`](word-exceptions.json) is the list of
case-sensitive spelling exceptions. Listed words
are accepted even if their syllable structure fails validation or the
dictionary has no exact match. Each entry is one playable word.

## Scrabble Dice

The API reads [`scrabble-dice.json`](scrabble-dice.json). The six
entries in `vowels` match the six consonant positions for each normal die.
A `null` vowel represents the Trefoil. Each entry in `starter` is a
pair of consonants on one of the six faces of die `00`. See the
[Scrabble Dice rules](../../docs/scrabble-dice.md#starterwürfel).

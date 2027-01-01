# Game data

## Klingon dictionary

`qawHaq.db` is generated dictionary data from the `beq_codex` project:

<https://github.com/Cyberman-tM/beq_codex/tree/main/bot/data>

That project documents the upstream source as the boQwI' data repository:

<https://github.com/De7vID/klingon-assistant-data>

The API uses the database read-only. A word must be an exact entry, a listed
exception, or a known stem combined with affixes from
[`word-affixes.json`](word-affixes.json). See the
[word validation rules](../../docs/word-validation.md).

`GET /api/dictionary/words` serves the distinct, binary-sorted `entry_name`
values for the client NPC search, each marked as noun, transitive or intransitive
verb. The marks come from `part_of_speech`: `t` and `t_c` are transitive, `i`, `i_c`
and `is` intransitive, `ambi` is both. It also lists the words of each
[topic](../../npc/README.md#themen), such as `klcp1` or `food`, from the same column. The
`version` is a SHA-256 hash of the words, marks and topics, so the browser cache changes only when the served data changes. The
upstream database snapshot does not expose a standalone release field in its
SQLite schema; this content hash versions the exact data used by the NPC.

[`npc-catalog.json`](npc-catalog.json) defines the NPC profiles. See the
[NPC documentation](../../npc/README.md).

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

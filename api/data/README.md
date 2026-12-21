# Game data

## Klingon dictionary

`qawHaq.db` is generated dictionary data from the `beq_codex` project:

<https://github.com/Cyberman-tM/beq_codex/tree/main/bot/data>

That project documents the upstream source as the boQwI' data repository:

<https://github.com/De7vID/klingon-assistant-data>

Both backends use the database read-only. Exactly two Klingon letters after
normalization require a dictionary match on the original spelling. Longer
forms are checked for syntax and may pass without a dictionary match.

[`word-exceptions.json`](word-exceptions.json) is the shared list of
case-sensitive spelling exceptions for both backends. Listed words
are accepted even if their syllable structure fails validation or the
dictionary has no exact match. Each entry is one playable word.

## Scrabble Dice

Both backends read [`scrabble-dice.json`](scrabble-dice.json). The six
entries in `vowels` match the six consonant positions for each normal die.
A `null` vowel represents the Trefoil. Each entry in `starter` is a
pair of consonants on one of the six faces of die `00`. See the
[Scrabble Dice rules](../../docs/scrabble-dice.md#starterwürfel).

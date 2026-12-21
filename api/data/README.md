# Game data

## Klingon dictionary

`qawHaq.db` is generated dictionary data from the `beq_codex` project:

<https://github.com/Cyberman-tM/beq_codex/tree/main/bot/data>

That project documents the upstream source as the boQwI' data repository:

<https://github.com/De7vID/klingon-assistant-data>

Both backends use the database read-only. Exactly two Klingon letters after
normalization require a dictionary match on the original spelling. Longer
forms are checked for syntax and may pass without a dictionary match.

## Scrabble Dice

Both backends read [`scrabble-dice.json`](scrabble-dice.json). The six
entries in `vowels` match the six consonant positions for each normal die.
A `null` vowel represents the Trefoil. The `starter` list supplies the
eleven consonant-only faces for die `00`. See the [Scrabble Dice rules](../../docs/scrabble-dice.md#seiten-der-normalen-würfel).

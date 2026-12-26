const VOWELS = new Set(['a', 'e', 'I', 'o', 'u']);
const CONSONANTS = [
  'tlh',
  'ch',
  'gh',
  'ng',
  "'",
  'b',
  'D',
  'H',
  'j',
  'l',
  'm',
  'n',
  'p',
  'q',
  'Q',
  'r',
  'S',
  't',
  'v',
  'w',
  'y'
];
const DIRECTIONS = [[0, 1], [1, 0]];
const HALF_WIDTHS = [9, 10, 10, 10, 10, 10, 9, 8, 8, 7, 7, 4];
const GENERAL_NOUN_SUFFIXES = ["'a'", 'Hom'];
const EXPERT_SUFFIX_GROUPS = [
  GENERAL_NOUN_SUFFIXES,
  ['qoq', 'Hey', "na'"],
  ['vam', 'vetlh'],
  ['Daq', "mo'", 'vaD', "vo'", "'e'"]
];

// 0 aims at the fewest placed tiles, 1 at the most.
const REACH = {easy: 0.25, medium: 0.6, strong: 1};
// Moves offered for the server check. Usually the first one is accepted.
const MAX_ATTEMPTS = 20;

// Moves have to be sorted by placed tiles, longest first, as findMoves returns them.
export function selectMoves(moves, {difficulty = 'easy', preferences = null, random = Math.random} = {}) {
  const preferredParts = preferences?.preferredPartsOfSpeech ?? [];
  const preferred = moves.filter(move => preferredParts.includes(move.partOfSpeech));
  const pool = preferred.length ? preferred : moves;
  if (!pool.length) return [];
  const longest = pool[0].tiles.length;
  const shortest = pool.at(-1).tiles.length;
  const target = shortest + Math.round((longest - shortest) * (REACH[difficulty] ?? REACH.easy));
  return pool
    .map(move => ({move, distance: Math.abs(move.tiles.length - target), order: random()}))
    .sort((a, b) => a.distance - b.distance || a.order - b.order)
    .slice(0, MAX_ATTEMPTS)
    .map(entry => entry.move);
}

export function createWordNpc({words, nounStems = [], verbStems = []}) {
  if (!Array.isArray(words)) throw new TypeError('words must be an array');
  const lexicon = [...new Set(words.filter(word => typeof word === 'string').map(word => word.trim()).filter(Boolean))];
  const nouns = [...new Set(nounStems
    .filter(word => typeof word === 'string')
    .map(word => word.trim())
    .filter(Boolean))];
  const verbs = [...new Set(verbStems
    .filter(word => typeof word === 'string')
    .map(word => word.trim())
    .filter(Boolean))];
  const stems = [...new Set([...nouns, ...verbs])];
  const knownWords = new Set(lexicon);
  const nounSet = new Set(nouns);
  const verbSet = new Set(verbs);
  return {
    findMoves({boardTiles = [], hand = [], difficulty = 'easy', preferences = {}} = {}) {
      const board = new Map(boardTiles.map(tile => [key(tile.row, tile.column), tile]));
      const moves = [];
      const sourceWords = preferences.wordScope === 'stems'
        ? stems
        : preferences.partsOfSpeech?.includes('noun') ? nouns : lexicon;
      const candidates = new Map(sourceWords.map(word =>
        [
          word,
          {word, derived: false, partOfSpeech: nounSet.has(word) ? 'noun' : verbSet.has(word) ? 'verb' : null}
        ]));
      const suffixes = !preferences.allowNounSuffixes || difficulty === 'easy' ? [] : difficulty === 'medium'
        ? GENERAL_NOUN_SUFFIXES.map(suffix => [suffix])
        : expertSuffixCombinations();
      const handCounts = countBy(hand, tile => tile.consonant);
      const boardCounts = countBy(boardTiles, tile => tile.face);
      const usableSuffixes = suffixes
        .map(combination => ({text: combination.join('')}))
        .filter(suffix => lettersAvailable(tokenize(suffix.text), handCounts, hand.length));
      for (const stem of nouns) {
        if (!tokenize(stem)) continue;
        for (const suffix of usableSuffixes) {
          const word = stem + suffix.text;
          if (!candidates.has(word)) candidates.set(word, {word, derived: true, partOfSpeech: 'noun'});
        }
      }
      for (const candidate of candidates.values()) {
        const {word} = candidate;
        const faces = tokenize(word);
        if (!faces || faces.length < 2 || !lettersAvailable(faces, handCounts, hand.length, boardCounts)) continue;
        for (const [dr, dc] of DIRECTIONS) {
          for (let row = 0; row <= 11; row++) for (let column = 1; column <= 21; column++) {
            const tiles = placeWord(faces, row, column, dr, dc, board, hand);
            if (tiles && crossWordsKnown(tiles, dr, dc, board, knownWords)) moves.push({...candidate, tiles});
          }
        }
      }
      moves.sort((a, b) => b.tiles.length - a.tiles.length);
      return moves;
    }
  };
}

function expertSuffixCombinations() {
  const combinations = [];
  function extend(start, suffixes) {
    if (suffixes.length) combinations.push(suffixes);
    if (suffixes.length === 2) return;
    for (let group = start; group < EXPERT_SUFFIX_GROUPS.length; group++)
      for (const suffix of EXPERT_SUFFIX_GROUPS[group]) extend(group + 1, [...suffixes, suffix]);
  }
  extend(0, []);
  return combinations;
}

function countBy(items, letter) {
  const counts = new Map();
  for (const item of items) counts.set(letter(item), (counts.get(letter(item)) ?? 0) + 1);
  return counts;
}

// Quick check before trying all positions. Every tile can show a vowel, a consonant needs its own tile.
function lettersAvailable(faces, handCounts, handSize, boardCounts = new Map()) {
  for (const [face, count] of countBy(faces, value => value)) {
    if (VOWELS.has(face)) continue;
    if (count > (handCounts.get(face) ?? 0) + (boardCounts.get(face) ?? 0)) return false;
  }
  const boardSize = [...boardCounts.values()].reduce((sum, count) => sum + count, 0);
  return faces.length <= handSize + boardSize;
}

function tokenize(word) {
  const faces = [];
  for (let index = 0; index < word.length;) {
    const consonant = CONSONANTS.find(value => word.startsWith(value, index));
    if (consonant) {
      faces.push(consonant);
      index += consonant.length;
      continue;
    }
    const vowel = word[index];
    if (!VOWELS.has(vowel)) return null;
    faces.push(vowel);
    index++;
  }
  return faces;
}

function placeWord(faces, row, column, dr, dc, board, hand) {
  if (board.has(key(row - dr, column - dc)) || board.has(key(row + dr * faces.length, column + dc * faces.length)))
    return null;
  const placed = [];
  let attached = board.size === 0;
  for (let index = 0; index < faces.length; index++) {
    const position = {row: row + dr * index, column: column + dc * index};
    if (!playable(position)) return null;
    const existing = board.get(key(position.row, position.column));
    if (existing) {
      if (existing.face !== faces[index]) return null;
      attached = true;
      continue;
    }
    attached ||= board.has(key(position.row - dr, position.column - dc))
      || board.has(key(position.row + dr, position.column + dc)) ||
      board.has(key(position.row + dc, position.column - dr)) || board.has(key(position.row - dc, position.column + dr));
    placed.push({...position, face: faces[index]});
  }
  return attached && placed.length ? takeTiles(placed, hand) : null;
}

// The placed tiles can also form words across the main word.
function crossWordsKnown(tiles, dr, dc, board, knownWords) {
  return tiles.every(({row, column, face}) => {
    let word = face;
    for (let step = 1; board.has(key(row - dc * step, column - dr * step)); step++)
      word = board.get(key(row - dc * step, column - dr * step)).face + word;
    for (let step = 1; board.has(key(row + dc * step, column + dr * step)); step++)
      word += board.get(key(row + dc * step, column + dr * step)).face;
    return word === face || knownWords.has(word);
  });
}

// Consonants first. Any remaining tile can show a vowel, the least valuable one is used.
function takeTiles(placed, hand) {
  const rest = [...hand].sort((a, b) => (a.points ?? 0) - (b.points ?? 0));
  const chosen = new Map();
  for (const wantsVowel of [false, true]) {
    for (const position of placed) {
      if (VOWELS.has(position.face) !== wantsVowel) continue;
      const index = wantsVowel ? 0 : rest.findIndex(tile => tile.consonant === position.face);
      const [tile] = index < 0 ? [] : rest.splice(index, 1);
      if (!tile) return null;
      chosen.set(position, tile);
    }
  }
  return placed.map(position => ({
    id: chosen.get(position).id,
    row: position.row,
    column: position.column,
    consonant: chosen.get(position).consonant,
    face: position.face
  }));
}

function playable({row, column}) {
  return row >= 0
    && row <= 11
    && column >= 1
    && column <= 21
    && (row === 0 ? column <= 9 || column >= 13 : Math.abs(column - 11) <= HALF_WIDTHS[row]);
}
const key = (row, column) => `${row}:${column}`;

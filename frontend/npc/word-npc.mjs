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

export function createWordNpc({words, nounStems = [], verbStems = [], random = Math.random}) {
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
  return {
    chooseMove({boardTiles = [], hand = [], difficulty = 'easy'} = {}) {
      const moves = this.findMoves({boardTiles, hand, difficulty});
      if (!moves.length) return null;
      const poolSize = difficulty === 'strong'
        ? Math.min(20, moves.length)
        : difficulty === 'medium' ? Math.min(60, moves.length) : moves.length;
      const choice = difficulty === 'strong' ? moves[0] : moves[Math.floor(random() * poolSize)];
      return {type: 'end_turn', payload: {tiles: choice.tiles}};
    },
    findMoves({boardTiles = [], hand = [], difficulty = 'easy', preferences = {}} = {}) {
      const board = new Map(boardTiles.map(tile => [key(tile.row, tile.column), tile]));
      const moves = [];
      const sourceWords = preferences.wordScope === 'stems'
        ? stems
        : preferences.partsOfSpeech?.includes('noun') ? nouns : lexicon;
      const candidates = new Map(sourceWords.map(word =>
        [
          word,
          {word, derived: false, partOfSpeech: nouns.includes(word) ? 'noun' : verbs.includes(word) ? 'verb' : null}
        ]));
      const suffixes = !preferences.allowNounSuffixes || difficulty === 'easy' ? [] : difficulty === 'medium'
        ? GENERAL_NOUN_SUFFIXES.map(suffix => [suffix])
        : expertSuffixCombinations();
      const handCounts = tileCounts(hand);
      const usableSuffixes = suffixes
        .map(combination => ({text: combination.join('')}))
        .filter(suffix => suffixFitsHand(suffix.text, handCounts));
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
        if (!faces || faces.length < 2) continue;
        for (const [dr, dc] of DIRECTIONS) {
          for (let row = 0; row <= 11; row++) for (let column = 1; column <= 21; column++) {
            const tiles = placeWord(faces, row, column, dr, dc, board, hand);
            if (tiles) moves.push({...candidate, tiles});
          }
        }
      }
      moves.sort((a, b) => b.tiles.length - a.tiles.length || a.word.localeCompare(b.word));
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

function tileCounts(hand) {
  const counts = new Map();
  for (const tile of hand) counts.set(tile.consonant, (counts.get(tile.consonant) ?? 0) + 1);
  return counts;
}

function suffixFitsHand(suffix, handCounts) {
  const required = new Map();
  for (const face of tokenize(suffix) ?? []) {
    const tile = VOWELS.has(face) ? 'n' : face;
    required.set(tile, (required.get(tile) ?? 0) + 1);
  }
  return [...required].every(([tile, count]) => (handCounts.get(tile) ?? 0) >= count);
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
  const used = new Set(), tiles = [];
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
    const tile = hand.find(item =>
      !used.has(item.id) && (faces[index] === item.consonant || (VOWELS.has(faces[index]) && item.consonant === 'n')));
    if (!tile) return null;
    used.add(tile.id);
    tiles.push({
      id: tile.id,
      row: position.row,
      column: position.column,
      consonant: tile.consonant,
      face: faces[index]
    });
  }
  return attached && tiles.length ? tiles : null;
}
function playable({row, column}) {
  return row >= 0
    && row <= 11
    && column >= 1
    && column <= 21
    && (row === 0 ? column <= 9 || column >= 13 : Math.abs(column - 11) <= HALF_WIDTHS[row]);
}
const key = (row, column) => `${row}:${column}`;

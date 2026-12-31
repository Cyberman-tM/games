export const VOWELS = new Set(['a', 'e', 'I', 'o', 'u']);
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

// Prefixes without an object fit every verb, the others need a transitive one.
// yI- can also stand for an object, but fits every verb.
const VERB_PREFIX_GROUPS = [
  {
    level: 'simple',
    withoutObject: ['jI', 'bI', 'ma', 'yI'],
    withObject: ['vI', 'Da', 'qa']
  },
  {
    level: 'moderate',
    withoutObject: ['Su', 'pe'],
    withObject: ['wI', 'DI', 'bo', 'lu', 'cho', 'mu', 'Du', 'HI']
  },
  {
    level: 'all',
    withoutObject: [],
    withObject: ['nu', 'ju', 'tu', 'che', 'Sa', 'pI', 're', 'lI', 'nI', 'gho', 'tI']
  }
];
// The letters the word list uses for each part of speech.
const KINDS_BY_PART = {noun: 'n', verb: 'ti', transitiveVerb: 't'};

// How close a move should come to the best one: 1 is the best move, 0.35 about a third of it.
// In Boggle, words worth more than this share of the best one stay hidden from the NPC.
export const SHARE_OF_BEST = {easy: 0.35, medium: 0.65, strong: 1};
// Moves offered for the server check. Usually the first one is accepted.
const MAX_ATTEMPTS = 20;

// strategy 'tiles' measures a move by its placed tiles, everything else by its points.
// preferMoreTiles: among equally good moves, the ones with more tiles come first.
export function selectMoves(
  moves,
  {difficulty = 'easy', preferences = null, preferMoreTiles = false, random = Math.random} = {}
) {
  const tileCount = move => preferMoreTiles ? move.tiles.length : 0;
  const preferredKinds = kindsOf(preferences?.preferredPartsOfSpeech ?? []);
  const preferred = moves.filter(move => hasKind(move.kinds, preferredKinds));
  const pool = preferred.length ? preferred : moves;
  const worth = move => preferences?.strategy === 'tiles' ? move.tiles.length : move.points;
  const best = pool.reduce((highest, move) => Math.max(highest, worth(move)), 0);
  const target = best * (SHARE_OF_BEST[difficulty] ?? SHARE_OF_BEST.easy);
  return pool
    .map(move => ({move, distance: Math.abs(worth(move) - target), order: random()}))
    .sort((a, b) => a.distance - b.distance || tileCount(b.move) - tileCount(a.move) || a.order - b.order)
    .slice(0, MAX_ATTEMPTS)
    .map(entry => entry.move);
}

// The word help shows words of different worth, not only the best ones.
// Each word appears once, with its best move, at a random one of equally good places. The moves are sorted by points
// and cut into as many parts as words are shown. The result takes one random move of each part in turn, the rest are
// spares for the server check.
export function selectHints(moves, {count, random = Math.random}) {
  const shuffle = list => list
    .map(move => ({move, order: random()}))
    .sort((a, b) => a.order - b.order)
    .map(entry => entry.move);
  const bestByWord = new Map();
  for (const move of shuffle(moves))
    if (!(bestByWord.get(move.word)?.points >= move.points)) bestByWord.set(move.word, move);
  const ranked = [...bestByWord.values()].sort((a, b) => b.points - a.points);
  const parts = Array.from({length: count}, (_, index) => shuffle(ranked
    .slice(Math.floor(index * ranked.length / count), Math.floor((index + 1) * ranked.length / count))));
  const longest = Math.max(...parts.map(part => part.length));
  return Array.from({length: longest}, (_, index) => parts.map(part => part[index]))
    .flat()
    .filter(Boolean)
    .slice(0, MAX_ATTEMPTS);
}

// words: every word with its kinds, for example {legh: 't', maS: 'nt'}.
export function readWords(words) {
  const lexicon = new Map(Object.entries(words));
  const ofKind = kinds => new Set([...lexicon.keys()].filter(word => hasKind(lexicon.get(word), kinds)));
  return {
    lexicon,
    nouns: ofKind(KINDS_BY_PART.noun),
    verbs: ofKind(KINDS_BY_PART.verb),
    stems: ofKind(KINDS_BY_PART.noun + KINDS_BY_PART.verb)
  };
}

export function hasKind(wordKinds, kinds) {
  return [...kinds].some(kind => wordKinds?.includes(kind));
}

export function kindsOf(partsOfSpeech) {
  return partsOfSpeech.map(part => KINDS_BY_PART[part] ?? '').join('');
}

// The dictionary words an NPC uses. lists: the result of readWords.
export function ownWords(preferences, {lexicon, nouns, stems}) {
  if (preferences.wordScope === 'stems') return stems;
  return preferences.partsOfSpeech?.includes('noun') ? nouns : lexicon;
}

export function createWordNpc({words}) {
  const lists = readWords(words);
  const {lexicon, nouns, verbs} = lists;
  const facesByWord = new Map([...lexicon.keys()].map(word => [word, tokenize(word)]));

  // boardTiles[].points and hand[].points are the points a tile adds to a word.
  // fullHandBonus: points for a move that uses the whole hand.
  function findMoves({boardTiles = [], hand = [], difficulty = 'easy', preferences = {}, fullHandBonus = 0} = {}) {
    const position = createPosition(boardTiles, hand);
    const sourceWords = ownWords(preferences, lists);
    const candidates = new Map();
    const addDerived = (word, faces, kinds) => {
      if (!sourceWords.has(word) && !candidates.has(word) && lettersAvailable(faces, position))
        candidates.set(word, {word, faces, derived: true, kinds});
    };
    for (const word of sourceWords.keys()) {
      const faces = facesByWord.get(word);
      if (faces?.length >= 2 && lettersAvailable(faces, position))
        candidates.set(word, {word, faces, derived: false, kinds: lexicon.get(word)});
    }
    const suffixes = !preferences.allowNounSuffixes ? [] : nounSuffixes(difficulty)
      .map(text => ({text, faces: tokenize(text)}))
      .filter(suffix => lettersAvailable(suffix.faces, {...position, boardCounts: new Map(), boardSize: 0}));
    for (const stem of suffixes.length ? nouns : []) {
      const stemFaces = facesByWord.get(stem);
      if (!stemFaces || !lettersAvailable(stemFaces, position)) continue;
      for (const suffix of suffixes) addDerived(stem + suffix.text, [...stemFaces, ...suffix.faces], 'n');
    }
    const prefixes = verbPrefixes(preferences).map(prefix => ({...prefix, faces: tokenize(prefix.text)}));
    for (const stem of prefixes.length ? verbs : []) {
      const stemFaces = facesByWord.get(stem);
      if (!stemFaces || !lettersAvailable(stemFaces, position)) continue;
      const kinds = lexicon.get(stem);
      for (const prefix of prefixes) {
        if (hasKind(kinds, prefix.stemKinds))
          addDerived(prefix.text + stem, [...prefix.faces, ...stemFaces], verbKinds(kinds, prefix));
      }
    }
    const moves = [];
    for (const {faces, ...candidate} of candidates.values()) {
      for (const direction of DIRECTIONS) {
        for (const start of startCells(faces, direction, position)) {
          const placement = placeWord(faces, start, direction, position, lexicon);
          if (!placement) continue;
          const bonus = placement.tiles.length === hand.length ? fullHandBonus : 0;
          moves.push({...candidate, ...placement, points: placement.points + bonus});
        }
      }
    }
    return moves;
  }
  return {findMoves};
}

// The prefixes an NPC likes to use. Each level includes the ones before it.
// stemKinds: the kinds of verbs a prefix fits.
export function verbPrefixes({verbPrefixes: level = 'none'} = {}) {
  const lastGroup = VERB_PREFIX_GROUPS.findIndex(group => group.level === level);
  return VERB_PREFIX_GROUPS.slice(0, lastGroup + 1).flatMap(({withoutObject, withObject}) => [
    ...withoutObject.map(text => ({text, stemKinds: KINDS_BY_PART.verb})),
    ...withObject.map(text => ({text, stemKinds: KINDS_BY_PART.transitiveVerb}))
  ]);
}

// The kinds of a verb that remain with this prefix, without a noun of the same spelling.
export function verbKinds(kinds, {stemKinds}) {
  return [...stemKinds].filter(kind => kinds.includes(kind)).join('');
}

// What a player of this skill may append to a noun.
export function nounSuffixes(difficulty) {
  if (difficulty === 'easy') return [];
  return difficulty === 'medium'
    ? GENERAL_NOUN_SUFFIXES
    : expertSuffixCombinations().map(combination => combination.join(''));
}

// Everything the search needs to know about board and hand, prepared once per turn.
function createPosition(boardTiles, hand) {
  const board = new Map(boardTiles.map(tile => [key(tile.row, tile.column), tile]));
  const tilesByFace = new Map();
  for (const tile of boardTiles) tilesByFace.set(tile.face, [...(tilesByFace.get(tile.face) ?? []), tile]);
  // Cells next to the board. A word has to use one of them or a tile on the board.
  const neighbours = new Map();
  for (const {row, column} of boardTiles) {
    for (const [dr, dc] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
      const cell = {row: row + dr, column: column + dc};
      const cellKey = key(cell.row, cell.column);
      if (playable(cell) && !board.has(cellKey)) neighbours.set(cellKey, cell);
    }
  }
  return {
    board,
    boardTiles,
    boardSize: boardTiles.length,
    boardCounts: countBy(boardTiles, tile => tile.face),
    tilesByFace,
    neighbours: [...neighbours.values()],
    // Least valuable first, so that vowels use up the cheapest tiles.
    hand: [...hand].sort((a, b) => (a.points ?? 0) - (b.points ?? 0)),
    handCounts: countBy(hand, tile => tile.consonant),
    crossings: new Map()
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

// Quick check before trying positions. Every tile can show a vowel, a consonant needs its own tile.
function lettersAvailable(faces, {hand, handCounts, boardCounts, boardSize}) {
  if (faces.length > hand.length + boardSize) return false;
  return faces.every((face, index) => VOWELS.has(face)
    || occurrences(faces, face, index) <= (handCounts.get(face) ?? 0) + (boardCounts.get(face) ?? 0));
}

// Counts a face up to and including the given index.
function occurrences(faces, face, index) {
  let count = 0;
  for (let position = 0; position <= index; position++) if (faces[position] === face) count++;
  return count;
}

// Only starts where the word can touch the board. If the hand lacks a consonant, it has to come from the board.
function startCells(faces, [dr, dc], position) {
  const {board, boardTiles, tilesByFace, neighbours, hand, handCounts} = position;
  const missing = faces.find((face, index) =>
    !VOWELS.has(face) && occurrences(faces, face, index) > (handCounts.get(face) ?? 0));
  const starts = new Map();
  const add = (row, column) => {
    if (playable({row, column})) starts.set(key(row, column), {row, column});
  };
  if (!board.size) {
    for (let row = 0; row <= 11; row++) for (let column = 1; column <= 21; column++) add(row, column);
    return starts.values();
  }
  const cells = missing
    ? tilesByFace.get(missing)
    : faces.length > hand.length ? boardTiles : [...boardTiles, ...neighbours];
  for (const cell of cells) {
    for (let index = 0; index < faces.length; index++) {
      if (!missing || faces[index] === missing) add(cell.row - dr * index, cell.column - dc * index);
    }
  }
  return starts.values();
}

// Null if the word has characters that are no Klingon letters.
export function tokenize(word) {
  const faces = [];
  for (let index = 0; index < word.length;) {
    // "ngh" is n and gh, because there is no letter h.
    const consonant = word.startsWith('ngh', index) ? 'n' : CONSONANTS.find(value => word.startsWith(value, index));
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

// Returns the placed tiles and their points, or null if the word does not fit.
function placeWord(faces, start, [dr, dc], position, knownWords) {
  const {board, hand} = position;
  const {row, column} = start;
  if (board.has(key(row - dr, column - dc)) || board.has(key(row + dr * faces.length, column + dc * faces.length)))
    return null;
  const placed = [];
  let attached = board.size === 0;
  let points = 0;
  for (let index = 0; index < faces.length; index++) {
    const face = faces[index];
    const cell = {row: row + dr * index, column: column + dc * index};
    if (!playable(cell)) return null;
    const existing = board.get(key(cell.row, cell.column));
    if (existing) {
      if (existing.face !== face) return null;
      attached = true;
      points += existing.points ?? 0;
      continue;
    }
    if (placed.length === hand.length) return null;
    const crossing = crossingAt(cell, [dc, dr], position);
    if (crossing && !knownWords.has(crossing.before + face + crossing.after)) return null;
    attached ||= Boolean(crossing);
    points += crossing?.points ?? 0;
    placed.push({...cell, face, words: crossing ? 2 : 1});
  }
  const tiles = attached && placed.length ? takeTiles(placed, hand) : null;
  if (!tiles) return null;
  tiles.forEach((tile, index) => {
    if (!VOWELS.has(tile.face)) points += (tile.points ?? 0) * placed[index].words;
  });
  return {tiles: tiles.map(({points: _, ...tile}) => tile), points};
}

// The board tiles before and after an empty cell, or null if there are none.
function crossingAt({row, column}, [dr, dc], {board, crossings}) {
  const cacheKey = `${key(row, column)}:${dr}`;
  if (crossings.has(cacheKey)) return crossings.get(cacheKey);
  const crossing = {before: '', after: '', points: 0};
  const collect = (direction, add) => {
    for (let step = direction; ; step += direction) {
      const tile = board.get(key(row + dr * step, column + dc * step));
      if (!tile) return;
      add(tile.face);
      crossing.points += tile.points ?? 0;
    }
  };
  collect(-1, face => {crossing.before = face + crossing.before;});
  collect(1, face => {crossing.after += face;});
  const result = crossing.before || crossing.after ? crossing : null;
  crossings.set(cacheKey, result);
  return result;
}

// Consonants first. Any remaining tile can show a vowel, the least valuable one is used.
function takeTiles(placed, hand) {
  const rest = [...hand];
  const chosen = new Map();
  for (const wantsVowel of [false, true]) {
    for (const cell of placed) {
      if (VOWELS.has(cell.face) !== wantsVowel) continue;
      const index = wantsVowel ? 0 : rest.findIndex(tile => tile.consonant === cell.face);
      const [tile] = index < 0 ? [] : rest.splice(index, 1);
      if (!tile) return null;
      chosen.set(cell, tile);
    }
  }
  return placed.map(cell => ({
    id: chosen.get(cell).id,
    row: cell.row,
    column: cell.column,
    consonant: chosen.get(cell).consonant,
    face: cell.face,
    points: chosen.get(cell).points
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

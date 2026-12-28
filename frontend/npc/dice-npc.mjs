import {VOWELS, hasKind, nounSuffixes, readWords, verbKinds, verbPrefixes} from './word-npc.mjs';

const ROWS = 7;
const COLUMNS = 13;
const DIRECTIONS = [[0, 1], [1, 0]];
// A leg opens near the middle, so that there is room on all sides.
const OPENING_CELL = {row: 3, column: 6};

// A hand has at most three dice, so every arrangement of them can be tried.
export function createDiceNpc({words}) {
  const {lexicon, nouns, stems} = readWords(words);

  // boardTiles[].points and hand[].points are the points a die adds to a word.
  // enclosedVowelPenalty: points lost for enclosing a vowel, null if that is forbidden.
  function findMoves({boardTiles = [], hand = [], difficulty = 'easy', preferences = {}, rules = {}} = {}) {
    const {minimumTwoDice = false, firstWordAllDice = false, enclosedVowelPenalty = 0} = rules;
    const board = new Map(boardTiles.map(tile => [key(tile.row, tile.column), tile]));
    const ownWords = preferences.wordScope === 'stems'
      ? stems
      : preferences.partsOfSpeech?.includes('noun') ? nouns : lexicon;
    const suffixes = preferences.allowNounSuffixes ? nounSuffixes(difficulty) : [];
    const prefixes = verbPrefixes(preferences);
    // The kinds of a word with a prefix or suffixes, null if the NPC does not know it.
    const derivedKinds = word => {
      if (suffixes.some(suffix => word.endsWith(suffix) && nouns.has(word.slice(0, -suffix.length)))) return 'n';
      for (const prefix of prefixes) {
        const kinds = word.startsWith(prefix.text) ? lexicon.get(word.slice(prefix.text.length)) : null;
        if (hasKind(kinds, prefix.stemKinds)) return verbKinds(kinds, prefix);
      }
      return null;
    };
    const allDice = firstWordAllDice && !board.size;
    const fewestDice = allDice ? hand.length : minimumTwoDice && hand.length >= 2 ? 2 : 1;
    const sequences = diceSequences(hand).filter(dice => dice.length >= fewestDice);
    const moves = new Map();

    for (const direction of board.size ? DIRECTIONS : DIRECTIONS.slice(0, 1)) {
      for (const start of board.size ? freeCells(board) : [OPENING_CELL]) {
        const cells = cellsFrom(start, direction, board, hand.length);
        for (const dice of sequences) {
          if (dice.length > cells.length) continue;
          const placed = new Map(dice.map((die, index) =>
            [key(cells[index].row, cells[index].column), {...die, ...cells[index]}]));
          const formed = formedWords(placed, direction, board);
          if (!formed) continue;
          // The NPC chooses the main word itself. Words it forms on the side only have to exist.
          const [main, ...crossings] = formed;
          const kinds = lexicon.get(main.word) ?? derivedKinds(main.word);
          const derived = !lexicon.has(main.word) && kinds !== null;
          if (!ownWords.has(main.word) && !derived) continue;
          if (!crossings.every(({word}) => lexicon.has(word))) continue;
          const enclosing = enclosesVowel(placed, boardTiles);
          if (enclosing && enclosedVowelPenalty === null) continue;
          const wordPoints = formed.reduce((sum, word) => sum + word.points, 0);
          const tiles = [...placed.values()].map(({points: _, ...tile}) => tile);
          // A single die can be found in both directions.
          const moveKey = tiles.map(tile => `${tile.id}:${tile.face}:${key(tile.row, tile.column)}`).sort().join('|');
          if (moves.has(moveKey)) continue;
          moves.set(moveKey, {
            word: main.word,
            derived,
            kinds,
            tiles,
            points: Math.max(0, wordPoints - (enclosing ? enclosedVowelPenalty : 0))
          });
        }
      }
    }
    return [...moves.values()];
  }
  return {findMoves};
}

// Every order of one or more dice with every face they can show.
function diceSequences(hand) {
  const sequences = [];
  function extend(used, dice) {
    if (dice.length) sequences.push(dice);
    hand.forEach((die, index) => {
      if (used.includes(index)) return;
      for (const face of [die.consonant, die.vowel, die.alternateConsonant]) {
        if (!face) continue;
        const points = VOWELS.has(face) ? 0 : die.points ?? 0;
        extend([...used, index], [...dice, {id: die.id, consonant: die.consonant, face, points}]);
      }
    });
  }
  extend([], []);
  return sequences;
}

function freeCells(board) {
  const cells = [];
  for (let row = 0; row < ROWS; row++)
    for (let column = 1; column <= COLUMNS; column++)
      if (!board.has(key(row, column))) cells.push({row, column});
  return cells;
}

// The next free cells in a line. Dice on the board are skipped.
function cellsFrom({row, column}, [dr, dc], board, count) {
  const cells = [];
  for (; row < ROWS && column <= COLUMNS && cells.length < count; row += dr, column += dc)
    if (!board.has(key(row, column))) cells.push({row, column});
  return cells;
}

// The main word first, then the words across it. Null if the dice do not form one line touching the board.
function formedWords(placed, [dr, dc], board) {
  const lineThrough = ({row, column}, [stepRow, stepColumn]) => {
    const at = (r, c) => placed.get(key(r, c)) ?? board.get(key(r, c));
    while (at(row - stepRow, column - stepColumn)) {
      row -= stepRow;
      column -= stepColumn;
    }
    const line = {word: '', points: 0, length: 0, placed: 0};
    for (let tile = at(row, column); tile; tile = at(row, column)) {
      line.word += tile.face;
      line.points += tile.points ?? 0;
      line.length++;
      if (placed.has(key(row, column))) line.placed++;
      row += stepRow;
      column += stepColumn;
    }
    return line;
  };
  const dice = [...placed.values()];
  const main = lineThrough(dice[0], [dr, dc]);
  if (main.length < 2 || main.placed < dice.length) return null;
  const crossings = dice.map(die => lineThrough(die, [dc, dr])).filter(line => line.length >= 2);
  const attached = !board.size || main.length > dice.length || crossings.length > 0;
  return attached ? [main, ...crossings] : null;
}

// The same check as EnclosesVowel in the API.
function enclosesVowel(placed, boardTiles) {
  return boardTiles.some(({row, column, face}) => VOWELS.has(face) && DIRECTIONS.some(([dr, dc]) =>
    placed.has(key(row - dr, column - dc)) && placed.has(key(row + dr, column + dc))));
}

const key = (row, column) => `${row}:${column}`;

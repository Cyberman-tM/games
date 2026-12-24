const VOWELS = new Set(['a', 'e', 'I', 'o', 'u']);
const CONSONANTS = ["'", 'b', 'ch', 'D', 'gh', 'H', 'j', 'l', 'm', 'n', 'ng', 'p', 'q', 'Q', 'r', 'S', 't', 'tlh', 'v', 'w', 'y'];
const DIRECTIONS = [[0, 1], [1, 0]];
const HALF_WIDTHS = [9, 10, 10, 10, 10, 10, 9, 8, 8, 7, 7, 4];

export function createWordNpc({words, random = Math.random}) {
  if (!Array.isArray(words)) throw new TypeError('words must be an array');
  const lexicon = [...new Set(words.filter(word => typeof word === 'string').map(word => word.trim()).filter(Boolean))];
  return {
    chooseMove({boardTiles = [], hand = [], difficulty = 'easy'} = {}) {
      const moves = this.findMoves({boardTiles, hand});
      if (!moves.length) return null;
      const poolSize = difficulty === 'strong' ? Math.min(20, moves.length) : difficulty === 'medium' ? Math.min(60, moves.length) : moves.length;
      const choice = difficulty === 'strong' ? moves[0] : moves[Math.floor(random() * poolSize)];
      return {type:'end_turn', payload:{tiles:choice.tiles}};
    },
    findMoves({boardTiles = [], hand = []} = {}) {
      const board = new Map(boardTiles.map(tile => [key(tile.row, tile.column), tile]));
      const moves = [];
      for (const word of lexicon) {
        const faces = tokenize(word);
        if (!faces || faces.length < 2) continue;
        for (const [dr, dc] of DIRECTIONS) {
          for (let row = 0; row <= 11; row++) for (let column = 1; column <= 21; column++) {
            const tiles = placeWord(faces, row, column, dr, dc, board, hand);
            if (tiles) moves.push({word, tiles});
          }
        }
      }
      moves.sort((a, b) => b.tiles.length - a.tiles.length || a.word.localeCompare(b.word));
      return moves;
    }
  };
}

function tokenize(word) {
  const faces = [];
  for (let index = 0; index < word.length;) {
    const consonant = CONSONANTS.find(value => word.startsWith(value, index));
    if (consonant) { faces.push(consonant); index += consonant.length; continue; }
    const vowel = word[index];
    if (!VOWELS.has(vowel)) return null;
    faces.push(vowel); index++;
  }
  return faces;
}
function placeWord(faces, row, column, dr, dc, board, hand) {
  if (board.has(key(row-dr, column-dc)) || board.has(key(row+dr*faces.length, column+dc*faces.length))) return null;
  const used = new Set(), tiles = [];
  let attached = board.size === 0;
  for (let index = 0; index < faces.length; index++) {
    const position = {row:row+dr*index, column:column+dc*index};
    if (!playable(position)) return null;
    const existing = board.get(key(position.row, position.column));
    if (existing) { if (existing.face !== faces[index]) return null; attached = true; continue; }
    attached ||= board.has(key(position.row-dr, position.column-dc)) || board.has(key(position.row+dr, position.column+dc)) ||
      board.has(key(position.row+dc, position.column-dr)) || board.has(key(position.row-dc, position.column+dr));
    const tile = hand.find(item => !used.has(item.id) && (faces[index] === item.consonant || (VOWELS.has(faces[index]) && item.consonant === 'n')));
    if (!tile) return null;
    used.add(tile.id);
    tiles.push({id:tile.id,row:position.row,column:position.column,consonant:tile.consonant,face:faces[index]});
  }
  return attached && tiles.length ? tiles : null;
}
function playable({row,column}) {
  return row >= 0 && row <= 11 && column >= 1 && column <= 21 && (row === 0 ? column <= 9 || column >= 13 : Math.abs(column-11) <= HALF_WIDTHS[row]);
}
const key = (row,column) => `${row}:${column}`;

import {createWordNpc, selectHints, selectMoves} from './word-npc.mjs';
import {createDiceNpc} from './dice-npc.mjs';
import {createBoggleNpc} from './boggle-npc.mjs';

// Maps, because a plain object would also find inherited names like "constructor".
const createNpc = new Map([['scrabble', createWordNpc], ['dice', createDiceNpc], ['boggle', createBoggleNpc]]);
const npcs = new Map();
let dictionary = {version: null, words: {}, tags: {}};

function npcFor(gameKey) {
  if (!npcs.has(gameKey)) {
    const create = createNpc.get(gameKey);
    if (typeof create !== 'function') throw new Error('Unknown game');
    npcs.set(gameKey, create(dictionary));
  }
  return npcs.get(gameKey);
}

self.addEventListener('message', event => {
  const {requestId, version, words, tags, ...search} = event.data ?? {};
  const {gameKey, difficulty, preferences} = search;
  if (dictionary.version !== version) {
    dictionary = {version, words: words ?? {}, tags: tags ?? {}};
    npcs.clear();
  }
  const npc = npcFor(gameKey);
  // Boggle has no moves, but a list of words for the whole leg.
  if (gameKey === 'boggle') {
    self.postMessage({requestId, moves: npc.planWords({...search, preferences: preferences ?? {}})});
    return;
  }
  const moves = npc.findMoves({...search, preferences: preferences ?? {}});
  // hintCount: the word help for a player asks for that many words.
  if (search.hintCount) {
    self.postMessage({requestId, moves: selectHints(moves, {count: search.hintCount})});
    return;
  }
  // In Dice, vowels and the starter die are worth nothing. More dice still help the next player to add a word.
  const preferMoreTiles = gameKey === 'dice';
  self.postMessage({requestId, moves: selectMoves(moves, {difficulty, preferences, preferMoreTiles})});
});

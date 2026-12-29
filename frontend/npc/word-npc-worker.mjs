import {createWordNpc, selectHints, selectMoves} from './word-npc.mjs';
import {createDiceNpc} from './dice-npc.mjs';

const createNpc = {scrabble: createWordNpc, dice: createDiceNpc};
let dictionary = {version: null, words: {}};
let npcs = {};
self.addEventListener('message', event => {
  const {requestId, version, words, ...search} = event.data ?? {};
  const {gameKey, difficulty, preferences} = search;
  if (dictionary.version !== version) {
    dictionary = {version, words: words ?? {}};
    npcs = {};
  }
  npcs[gameKey] ??= createNpc[gameKey](dictionary);
  const moves = npcs[gameKey].findMoves({...search, preferences: preferences ?? {}});
  // hintCount: the word help for a player asks for that many words.
  if (search.hintCount) {
    self.postMessage({requestId, moves: selectHints(moves, {count: search.hintCount})});
    return;
  }
  // In Dice, vowels and the starter die are worth nothing. More dice still help the next player to add a word.
  const preferMoreTiles = gameKey === 'dice';
  self.postMessage({requestId, moves: selectMoves(moves, {difficulty, preferences, preferMoreTiles})});
});

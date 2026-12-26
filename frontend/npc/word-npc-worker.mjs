import {createWordNpc, selectMoves} from './word-npc.mjs';
import {createDiceNpc} from './dice-npc.mjs';

const createNpc = {scrabble: createWordNpc, dice: createDiceNpc};
let dictionary = {version: null, words: []};
let npcs = {};
self.addEventListener('message', event => {
  const {requestId, version, words, nounStems, verbStems, ...search} = event.data ?? {};
  const {gameKey, difficulty, preferences} = search;
  if (dictionary.version !== version) {
    dictionary = {version, words: words ?? [], nounStems: nounStems ?? [], verbStems: verbStems ?? []};
    npcs = {};
  }
  npcs[gameKey] ??= createNpc[gameKey](dictionary);
  const moves = npcs[gameKey].findMoves({...search, preferences: preferences ?? {}});
  self.postMessage({requestId, moves: selectMoves(moves, {difficulty, preferences})});
});

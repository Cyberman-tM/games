import {createWordNpc, selectMoves} from './word-npc.mjs';

let cachedVersion = null;
let cachedNpc = null;
self.addEventListener('message', event => {
  const {requestId, version, words, nounStems, verbStems, boardTiles, hand, difficulty, preferences} = event.data ?? {};
  if (!cachedNpc || cachedVersion !== version) {
    cachedVersion = version;
    cachedNpc = createWordNpc({words: words ?? [], nounStems: nounStems ?? [], verbStems: verbStems ?? []});
  }
  const moves = cachedNpc.findMoves({boardTiles, hand, difficulty, preferences: preferences ?? {}});
  self.postMessage({requestId, moves: selectMoves(moves, {difficulty, preferences})});
});

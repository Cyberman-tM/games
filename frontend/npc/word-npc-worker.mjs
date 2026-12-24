import {createWordNpc} from './word-npc.mjs';

let cachedVersion = null;
let cachedNpc = null;
self.addEventListener('message', event => {
  const {requestId, version, words, boardTiles, hand, difficulty} = event.data ?? {};
  if (!cachedNpc || cachedVersion !== version) {
    cachedVersion = version;
    cachedNpc = createWordNpc({words:words ?? []});
  }
  const allMoves = cachedNpc.findMoves({boardTiles, hand});
  const selected = difficulty === 'strong' ? allMoves.slice(0,20)
    : difficulty === 'medium' ? allMoves.slice(10,70)
      : allMoves.slice(-120).reverse();
  if (!selected.length && allMoves.length) selected.push(allMoves[0]);
  self.postMessage({requestId, moves:selected});
});

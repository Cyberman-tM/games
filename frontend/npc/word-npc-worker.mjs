import {createWordNpc} from './word-npc.mjs';

let cachedVersion = null;
let cachedNpc = null;
self.addEventListener('message', event => {
  const {requestId, version, words, nounStems, verbStems, boardTiles, hand, difficulty, preferences} = event.data ?? {};
  if (!cachedNpc || cachedVersion !== version) {
    cachedVersion = version;
    cachedNpc = createWordNpc({words: words ?? [], nounStems: nounStems ?? [], verbStems: verbStems ?? []});
  }
  const allMoves = cachedNpc.findMoves({boardTiles, hand, difficulty, preferences});
  const preferredParts = preferences?.preferredPartsOfSpeech ?? [];
  const preferredMoves = preferredParts.length
    ? allMoves.filter(move => preferredParts.includes(move.partOfSpeech))
    : [];
  const movePool = preferredMoves.length ? preferredMoves : allMoves;
  const selected = difficulty === 'strong' ? movePool.slice(0, 20)
    : difficulty === 'medium' ? movePool.slice(0, 70)
      : movePool.slice(0, 120);
  if (!selected.length && movePool.length) selected.push(movePool[0]);
  self.postMessage({requestId, moves: selected});
});

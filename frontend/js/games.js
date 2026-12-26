// What each game offers. A new game gets its entry here and in api/GameCatalog.cs.

// id is the game number in the rules code.
const gameCatalog = {
  scrabble: {id: 0, name: 'Scrabble', hasStarterTile: true, supportsNpcs: true},
  dice: {id: 1, name: 'Scrabble Dice', hasStarterTile: false, supportsNpcs: false}
};

function gameOf(state) {
  return gameCatalog[state?.gameKey] ?? gameCatalog.scrabble;
}

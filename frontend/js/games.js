// What each game offers. A new game gets its entry here and in api/GameCatalog.cs.

// id is the game number in the rules code. The limits are the values of the rule profiles from 1 on,
// the same lists are in api/RuleCode.cs. The base rules apply to all presets, see rule-presets.js.
const gameCatalog = {
  scrabble: {
    id: 0,
    name: 'Scrabble',
    hasHand: true,
    hasStarterTile: true,
    hasLegs: false,
    supportsNpcs: true,
    baseRules: {refillHand: 1},
    limits: {
      scoreTarget: [50, 100, 150, 250, 500],
      totalTime: [15, 30, 60, 90, 120, 180],
      roundCount: [5, 10, 15, 20, 30]
    }
  },
  dice: {
    id: 1,
    name: 'Scrabble Dice',
    hasHand: true,
    hasStarterTile: false,
    hasLegs: true,
    supportsNpcs: true,
    baseRules: {roundCount: 2, allPass: 2, firstWordAllDice: 1},
    limits: {
      scoreTarget: [25, 50, 75, 100, 150],
      totalTime: [5, 10, 15, 20, 30, 45],
      roundCount: [1, 2, 3, 4, 5]
    }
  },
  boggle: {
    id: 2,
    name: 'Boggle',
    hasHand: false,
    hasStarterTile: false,
    hasLegs: true,
    supportsNpcs: true,
    baseRules: {roundCount: 3, adjacentDice: 1},
    limits: {
      scoreTarget: [50, 100, 150, 250, 500],
      totalTime: [],
      roundCount: [1, 2, 3, 4, 5]
    }
  }
};

function gameOf(state) {
  return gameCatalog[state?.gameKey] ?? gameCatalog.scrabble;
}

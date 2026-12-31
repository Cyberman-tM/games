// What the tutorial shows for each game: the steps, the words on the practice board, the own hand and an example move.
// A new game only needs its entry in tutorialGames. The tour itself is in tutorial.js.

const tutorialPlayerId = 'tutorial-you';

// Steps have these fields:
// text: every "\n" starts a new paragraph.
// target: the explained elements. Without a target the text stands in the middle.
// prepare: brings the practice room into the state the text talks about.
const tutorialSharedSteps = {
  welcome: {
    title: () => uiText('Willkommen im Übungsraum', 'Welcome to the practice room'),
    text: () => uiText(
      `So sieht eine laufende Partie ${tutorialGameName()} aus.\n`
        + 'Die Mitspieler sind erfunden, und du kannst nichts kaputt machen.\n'
        + 'Mit „Weiter“ gehst du von Bereich zu Bereich, mit „Beenden“ hörst du jederzeit auf.',
      `This is what a running game of ${tutorialGameName()} looks like.\n`
        + 'The other players are made up, and you cannot break anything.\n'
        + '“Next” takes you from area to area, “Quit” ends the tour at any time.'
    )
  },
  players: {
    target: () => [$('participants')],
    title: () => uiText('Spieler und Zuschauer', 'Players and spectators'),
    text: () => uiText(
      'Hier siehst du, wer mitspielt, wer gerade am Zug ist und wie viele Punkte jeder hat.\n'
        + 'NPCs sind Mitspieler, die der Computer steuert.\n'
        + 'Ein Klick auf einen Namen zeigt mehr.\nbeq ist kein Mensch, sondern meldet Ereignisse im Chat.',
      'Here you can see who is playing, whose turn it is and how many points everyone has.\n'
        + 'NPCs are players controlled by the computer.\n'
        + 'Click a name to see more.\nbeq is not a person but reports events in the chat.'
    )
  },
  actions: {
    prepare: () => placeTutorialMove(),
    target: () => [document.querySelector('.game-actions')],
    title: () => uiText('Deinen Zug machen', 'Making your move'),
    text: () => uiText(
      '„Zug prüfen“ zeigt Punkte und Übersetzung, ohne dass etwas passiert.\n„Zug beenden“ macht den Zug gültig.\n'
        + 'Fällt dir nichts ein, kannst du passen oder die Worthilfe fragen. Die Worthilfe meldet beq im Chat.',
      '“Check move” shows points and translation without any consequences.\n“End turn” submits your move.\n'
        + 'If you are stuck, you can pass or ask the word help. beq reports the word help in the chat.'
    )
  },
  chat: {
    target: () => [$('roomFeed')],
    title: () => uiText('Chat', 'Chat'),
    text: () => uiText(
      'Hier unterhältst du dich mit allen im Raum. Die neueste Nachricht steht oben.',
      'Talk to everyone in the room here. The newest message is at the top.'
    )
  },
  history: {
    prepare: () => selectFeedTab('history'),
    target: () => [$('roomFeed')],
    title: () => uiText('Historie', 'History'),
    text: () => uiText(
      'Die Historie zeigt alle Züge mit ihren Punkten.\nFährst du über ein Wort, siehst du die Übersetzung, '
        + 'und der Zug wird auf dem Brett markiert.\nMit ☺ reagierst du auf einen Zug.',
      'The history shows all moves with their points.\nHover over a word to see its translation '
        + 'and to mark the move on the board.\nUse ☺ to react to a move.'
    )
  },
  rules: {
    prepare: () => {
      $('rulesPanel').hidden = false;
      updateRulesToggleLabel();
    },
    target: () => [$('roomFeed')],
    title: () => uiText('Regeln', 'Rules'),
    text: () => uiText(
      'Der Knopf „Regeln anzeigen“ im Kopf öffnet die Regeln an dieser Stelle.\n'
        + 'Alle können sie nachlesen. Ändern kann sie nur der Spielführer, solange keine Partie läuft.',
      'The button for the rules in the header opens them here.\n'
        + 'Everyone can read them. Only the leader can change them, and only while no game is running.'
    )
  },
  leader: {
    target: () => [$('leaderActions')],
    title: () => uiText('Spielführung', 'Game management'),
    text: () => uiText(
      'Wer einen Raum erstellt, ist Spielführer und sieht diese Knöpfe.\n'
        + 'Damit startest und beendest du die Partie, legst die Reihenfolge fest und holst NPCs dazu.\n'
        + 'So kannst du auch allein üben.',
      'Whoever creates a room is its leader and sees these buttons.\n'
        + 'Use them to start and end the game, set the player order and add NPCs.\n'
        + 'That way you can also practice alone.'
    )
  },
  header: {
    target: () => [document.querySelector('.game-room-header')],
    title: () => uiText('Raumcode und Verlassen', 'Room code and leaving'),
    text: () => uiText(
      'Mit dem Raumcode lädst du andere ein.\nDer Regelcode enthält alle Regeln, '
        + 'damit kannst du später einen Raum mit denselben Regeln erstellen.\n'
        + 'Hier verlässt du den Raum auch wieder.',
      'Invite others with the room code.\nThe rules code contains all rules, '
        + 'so you can create another room with the same rules later.\n'
        + 'This is also where you leave the room.'
    )
  },
  end: {
    title: () => uiText("Das war's. Qapla'!", "That's it. Qapla'!"),
    text: () => uiText(
      'Gib auf der Startseite deinen Namen ein und erstelle einen Raum, oder tritt einem bei.\n'
        + 'Ganz unten findest du dort die Spielanleitung und die Tutorials zu allen Spielen.',
      'Enter your name on the start page and create a room, or join one.\n'
        + 'At the very bottom of that page you will find the instructions and the tutorials for all games.'
    )
  }
};

const tutorialScrabbleSteps = {
  board: {
    target: () => [document.querySelector('.board-scroll')],
    title: () => uiText('Das Spielbrett', 'The board'),
    text: () => uiText(
      'Hier entstehen die klingonischen Worte, waagrecht und senkrecht.\n'
        + 'Oben stehen der Spieler am Zug, die Runde und die Spielzeit, unten die verbleibenden Steine.\n'
        + 'Am Handy ist das Brett breiter als der Bildschirm. Wische dann zur Seite.',
      'This is where the Klingon words are formed, across and down.\n'
        + 'The current player, the round and the game time are at the top, the remaining tiles at the bottom.\n'
        + 'On a phone, the board is wider than the screen. Swipe sideways to see the rest.'
    )
  },
  hand: {
    target: () => [document.querySelector('.tile-rack')],
    title: () => uiText('Deine Steine', 'Your tiles'),
    text: () => uiText(
      'Jeder Stein hat einen Konsonanten und die fünf Vokale a, e, I, o, u.\n'
        + 'Drehe ihn mit dem Mausrad, oder halte ihn gedrückt und wähle einen Buchstaben.\n'
        + 'Rechts oben erscheinen Meldungen zu deinem Zug.',
      'Each tile has one consonant and the five vowels a, e, I, o, u.\n'
        + 'Turn it with the mouse wheel, or hold it down and pick a letter.\n'
        + 'Messages about your move appear at the top right.'
    )
  },
  word: {
    prepare: () => placeTutorialMove(),
    // The whole word: the b is already on the board.
    target: () => [13, 14, 15]
      .map(column => document.querySelector(`.board-cell[data-board-row="2"][data-board-column="${column}"]`)),
    title: () => uiText('Ein Wort legen', 'Placing a word'),
    text: () => uiText(
      'Ziehe einen Stein auf ein Feld, oder klicke erst den Stein und dann das Feld an.\n'
        + 'Neue Worte schließen an vorhandene an. Hier wird das b von „be\'“ zu „bom“ (Lied) verlängert.\n'
        + 'Ein Doppelklick holt einen Stein zurück.',
      'Drag a tile onto a square, or click the tile first and then the square.\n'
        + 'New words connect to existing ones. Here the b of “be\'” is extended to “bom” (song).\n'
        + 'Double-click a tile to take it back.'
    )
  }
};

const tutorialDiceSteps = {
  board: {
    target: () => [document.querySelector('.dice-grid')],
    title: () => uiText('Das Spielbrett', 'The board'),
    text: () => uiText(
      'Hier entstehen die klingonischen Worte, waagrecht und senkrecht.\n'
        + 'Die Würfel stehen auf der Spitze. Es gilt immer der Buchstabe, der oben steht.\n'
        + 'Am Handy siehst du nur den bespielten Teil des Bretts. Er wächst beim Legen mit.',
      'This is where the Klingon words are formed, across and down.\n'
        + 'The dice stand on their corners. The letter at the top is always the one that counts.\n'
        + 'On a phone, you only see the part of the board in use. It grows as you place dice.'
    )
  },
  hand: {
    target: () => [document.querySelector('.tile-rack')],
    title: () => uiText('Deine Würfel', 'Your dice'),
    text: () => uiText(
      'Jeder bekommt zwei gewürfelte Würfel. Die meisten Seiten zeigen einen Konsonanten und einen Vokal, '
        + 'du entscheidest dich für einen davon.\nDrehe den Würfel mit dem Mausrad, oder halte ihn kurz gedrückt.\n'
        + 'Rechts oben erscheinen Meldungen zu deinem Zug.',
      'Everyone gets two rolled dice. Most sides show a consonant and a vowel, and you choose one of them.\n'
        + 'Turn the die with the mouse wheel, or hold it down for a moment.\n'
        + 'Messages about your move appear at the top right.'
    )
  },
  trefoil: {
    target: () => [document.querySelector('.dice-rack .dice-die[data-trefoil]')],
    title: () => uiText('Das Trefoil', 'The trefoil'),
    text: () => uiText(
      'Dieser Würfel zeigt statt eines Vokals ein Trefoil, das Zeichen des Klingonischen Reichs.\n'
        + 'Gefällt dir der Konsonant nicht, wähle den Würfel aus und klicke auf „Neu würfeln“.',
      'This die shows a trefoil, the emblem of the Klingon Empire, instead of a vowel.\n'
        + 'If you do not like the consonant, select the die and click “Reroll die”.'
    )
  },
  word: {
    prepare: () => placeTutorialMove(),
    // The whole word: the S is already on the board.
    target: () => [3, 4, 5].map(row => document.querySelectorAll('.dice-grid .dice-slot')[row * dicePreviewColumns + 5]),
    title: () => uiText('Ein Wort legen', 'Placing a word'),
    text: () => uiText(
      'Ziehe einen Würfel auf ein Feld, oder klicke erst den Würfel und dann das Feld an.\n'
        + 'Neue Worte schließen an vorhandene an. Hier wird das S von „Soj“ zu „Sogh“ (Lieutenant), '
        + 'dafür wurde das H zum o gedreht.\nEin Doppelklick holt einen Würfel zurück.',
      'Drag a die onto a square, or click the die first and then the square.\n'
        + 'New words connect to existing ones. Here the S of “Soj” becomes “Sogh” (lieutenant). '
        + 'For this, the H was turned to o.\nDouble-click a die to take it back.'
    )
  },
  sets: {
    target: () => [document.querySelector('.dice-preview-label')],
    title: () => uiText('Durchgänge', 'Sets'),
    text: () => uiText(
      'Eine Partie besteht aus mehreren kurzen Durchgängen. War jeder einmal dran, wird das Brett geleert '
        + 'und neu gewürfelt, die Punkte laufen weiter.\nWer beginnt, bekommt zusätzlich den roten Starterwürfel.\n'
        + 'Hier siehst du, wer am Zug ist und welcher Durchgang läuft.',
      'A game consists of several short sets. After everyone has had one turn, the board is cleared '
        + 'and the dice are rolled again, while the scores continue.\nWhoever begins also gets the red starter die.\n'
        + 'Here you can see whose turn it is and which set is being played.'
    )
  }
};

// words: the moves so far, each with the placed tiles and those of the word that were on the board before.
// A Scrabble tile is [row, column, consonant, face]. A face that is not the consonant is one of its vowels.
// A die is [row, column, consonant, face, number of the die, vowel, second consonant of the starter die].
// All dice show sides that exist in api/data/scrabble-dice.json.
const tutorialGames = {
  scrabble: {
    description: () => uiText('Steine legen auf dem großen Brett', 'Placing tiles on the large board'),
    steps: [
      tutorialSharedSteps.welcome,
      tutorialSharedSteps.players,
      tutorialScrabbleSteps.board,
      tutorialScrabbleSteps.hand,
      tutorialScrabbleSteps.word,
      tutorialSharedSteps.actions,
      tutorialSharedSteps.chat,
      tutorialSharedSteps.history,
      tutorialSharedSteps.rules,
      tutorialSharedSteps.leader,
      tutorialSharedSteps.header,
      tutorialSharedSteps.end
    ],
    playerOrder: [tutorialPlayerId, 'tutorial-valkris', 'tutorial-torg'],
    words: [
      {
        playerId: tutorialPlayerId,
        word: "Qapla'",
        points: 8,
        placed: [
          [4, 8, 'Q', 'Q'],
          [4, 9, 'm', 'a'],
          [4, 10, 'p', 'p'],
          [4, 11, 'l', 'l'],
          [4, 12, 'D', 'a'],
          [4, 13, "'", "'"]
        ]
      },
      {
        playerId: 'tutorial-valkris',
        word: 'batlh',
        points: 6,
        placed: [[3, 9, 'b', 'b'], [5, 9, 'tlh', 'tlh']],
        existing: [[4, 9, 'm', 'a']]
      },
      {
        playerId: 'tutorial-torg',
        word: "be'",
        points: 3,
        placed: [[2, 13, 'b', 'b'], [3, 13, 'j', 'e']],
        existing: [[4, 13, "'", "'"]]
      }
    ],
    hand: ['q', 'm', 'S', 'H', 'gh', 'v', 'r']
      .map((consonant, index) => ({id: `tutorial-tile-${index}`, consonant, points: tilePointValues[consonant]})),
    // Extends the b of "be'" to "bom".
    move: [
      {id: 'tutorial-tile-0', consonant: 'q', face: 'o', row: 2, column: 14},
      {id: 'tutorial-tile-1', consonant: 'm', face: 'm', row: 2, column: 15}
    ],
    state: {scrabbleRound: 2, remainingTiles: 54}
  },
  dice: {
    description: () => uiText('Kurze Durchgänge mit zwei Würfeln pro Zug', 'Short sets with two dice per turn'),
    steps: [
      tutorialSharedSteps.welcome,
      tutorialSharedSteps.players,
      tutorialDiceSteps.board,
      tutorialDiceSteps.hand,
      tutorialDiceSteps.trefoil,
      tutorialDiceSteps.word,
      tutorialSharedSteps.actions,
      tutorialDiceSteps.sets,
      tutorialSharedSteps.chat,
      tutorialSharedSteps.history,
      tutorialSharedSteps.rules,
      tutorialSharedSteps.leader,
      tutorialSharedSteps.header,
      tutorialSharedSteps.end
    ],
    playerOrder: ['tutorial-valkris', 'tutorial-torg', tutorialPlayerId],
    words: [
      {
        playerId: 'tutorial-valkris',
        word: 'Soj',
        points: 2,
        placed: [
          [3, 6, 'S', 'S', '00', null, 'ch'],
          [3, 7, 'm', 'o', '12', 'o'],
          [3, 8, 'j', 'j', '05', 'o']
        ]
      },
      {
        playerId: 'tutorial-torg',
        word: 'jaj',
        points: 2,
        placed: [[4, 8, 'v', 'a', '06', 'a'], [5, 8, 'j', 'j', '11']],
        existing: [[3, 8, 'j', 'j', '05', 'o']]
      }
    ],
    hand: [
      {id: 'tutorial-die-0', consonant: 'H', points: tilePointValues.H, vowel: 'o', dieId: '03'},
      {id: 'tutorial-die-1', consonant: 'gh', points: tilePointValues.gh, vowel: null, dieId: '04'}
    ],
    // Goes down from the S of "Soj".
    move: [
      {id: 'tutorial-die-0', face: 'o', row: 4, column: 6},
      {id: 'tutorial-die-1', face: 'gh', row: 5, column: 6}
    ],
    state: {diceTurn: 3, diceLeg: 1, diceRound: 1, roundLimit: 2, remainingTiles: 6}
  }
};

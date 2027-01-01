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
    target: () => {
      const slots = document.querySelectorAll('.dice-grid .dice-slot');
      return [3, 4, 5].map(row => slots[row * dicePreviewColumns + 5]);
    },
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

const tutorialBoggleSteps = {
  players: {
    target: () => [$('participants')],
    title: () => uiText('Spieler und Zuschauer', 'Players and spectators'),
    text: () => uiText(
      'Bei Boggle spielen alle gleichzeitig, jeder für sich. Niemand muss warten, bis er am Zug ist.\n'
        + 'Hier siehst du, wer mitspielt und wie viele Punkte jeder hat.\n'
        + 'Ein Klick auf einen Namen zeigt mehr.\nbeq ist kein Mensch, sondern meldet Ereignisse im Chat.',
      'In Boggle, everyone plays at the same time and on their own. Nobody has to wait for a turn.\n'
        + 'Here you can see who is playing and how many points everyone has.\n'
        + 'Click a name to see more.\nbeq is not a person but reports events in the chat.'
    )
  },
  dice: {
    target: () => [boggleView.grid],
    title: () => uiText('Die neun Würfel', 'The nine dice'),
    text: () => uiText(
      'Alle sehen dieselben neun Würfel und suchen darin klingonische Worte.\n'
        + 'Fast jeder Würfel zeigt einen Konsonanten und einen Vokal. Du kannst beide verwenden.\n'
        + 'Zeigt er statt des Vokals ein Trefoil, gibt es nur den Konsonanten.',
      'Everyone sees the same nine dice and looks for Klingon words in them.\n'
        + 'Almost every die shows a consonant and a vowel. You can use both.\n'
        + 'If it shows a trefoil instead of the vowel, there is only the consonant.'
    )
  },
  word: {
    prepare: () => clickTutorialBoggleWord(),
    target: () => [boggleView.grid],
    title: () => uiText('Ein Wort anklicken', 'Clicking a word'),
    text: () => uiText(
      'Klicke die Würfel der Reihe nach an. Es gilt der Buchstabe, der oben steht.\n'
        + 'Der nächste Würfel muss den vorigen berühren, auch diagonal.\n'
        + 'Mit dem Mausrad oder durch langes Drücken drehst du einen Würfel.\n'
        + 'Hier entsteht „Qapla\'“ (Erfolg). Die Würfel des Worts sind rot umrandet, der benutzte Buchstabe ist gelb.\n'
        + 'Ein zweiter Klick auf den letzten Würfel nimmt den Buchstaben zurück.',
      'Click the dice one after the other. The letter at the top is the one that counts.\n'
        + 'Each die must touch the one before it, diagonally is fine as well.\n'
        + 'Turn a die with the mouse wheel or a long press.\n'
        + 'Here “Qapla\'” (success) is formed. The dice of the word have a red border, the letter in use is yellow.\n'
        + 'A second click on the last die takes the letter back.'
    )
  },
  sides: {
    prepare: () => clickTutorialBoggleWord(),
    target: () => [boggleView.grid.children[tutorialBoggleSharedDie]],
    title: () => uiText('Ein Würfel, eine Seite', 'One die, one side'),
    text: () => uiText(
      'Ein Würfel darf in einem Wort mehrmals vorkommen, aber immer mit derselben Seite. '
        + 'Dieser hier liefert beide a von „Qapla\'“.\n'
        + '„ma\'“ geht hier nicht, denn m und a sind zwei Seiten desselben Würfels.\n'
        + 'Direkt hintereinander zählt derselbe Würfel nie.\n'
        + 'Schwieriger wird es mit der Regel „Jeder Würfel nur einmal pro Wort“.',
      'A die may appear several times in a word, but always with the same side. '
        + 'This one provides both letters a of “Qapla\'”.\n'
        + '“ma\'” is not possible here, because m and a are two sides of the same die.\n'
        + 'The same die never counts twice in a row.\n'
        + 'It gets harder with the rule “Each die only once per word”.'
    )
  },
  entry: {
    prepare: () => clickTutorialBoggleWord(),
    target: () => [boggleView.entry],
    title: () => uiText('Deine Worte', 'Your words'),
    text: () => uiText(
      'Du kannst ein Wort auch einfach tippen, das Spiel findet die Würfel selbst. '
        + 'Achte auf Groß- und Kleinbuchstaben.\n'
        + '„Wort hinzufügen“ oder die Eingabetaste übernimmt es in deine Liste.\n'
        + 'Ein Klick auf ein Wort der Liste streicht es wieder.\n'
        + 'Ob es ein Wort wirklich gibt, erfährst du erst in der Auswertung.',
      'You can also simply type a word, and the game finds the dice itself. '
        + 'Mind upper and lower case.\n'
        + '“Add word” or the Enter key puts it into your list.\n'
        + 'Click a word in the list to remove it again.\n'
        + 'Whether a word really exists is only shown in the evaluation.'
    )
  },
  time: {
    target: () => [document.querySelector('.boggle .dice-preview-label')],
    title: () => uiText('Durchgänge und Zeit', 'Sets and time'),
    text: () => uiText(
      'Eine Partie besteht aus mehreren Durchgängen, jeder mit neuen Würfeln.\n'
        + 'Hier siehst du, welcher Durchgang läuft und wie viel Zeit noch bleibt. Üblich sind drei Minuten.\n'
        + 'Im Übungsraum steht die Uhr still.',
      'A game consists of several sets, each with new dice.\n'
        + 'Here you can see which set is being played and how much time is left. Three minutes are usual.\n'
        + 'In the practice room, the clock stands still.'
    )
  },
  actions: {
    target: () => boggleView.actions,
    title: () => uiText('Drehen und beenden', 'Turning and ending'),
    text: () => uiText(
      '„Würfel drehen“ dreht alle Würfel auf einmal. Das siehst nur du.\n'
        + 'Fällt dir nichts mehr ein, klicke auf „Runde beenden“. Der Durchgang endet vorzeitig, '
        + 'sobald alle Spieler das wollen. Bis dahin kannst du weitersuchen.',
      '“Turn dice” turns all dice at once. Only you can see that.\n'
        + 'If you are out of ideas, click “End round”. The set ends early '
        + 'as soon as all players want it. Until then you can go on looking for words.'
    )
  },
  result: {
    prepare: () => showTutorialBoggleResult(),
    target: () => [boggleView.results.querySelector('.boggle-summary')],
    title: () => uiText('Die Auswertung', 'The evaluation'),
    text: () => uiText(
      'Nach dem Durchgang siehst du, wie viele Punkte und gültige Worte jeder hat. '
        + 'Konsonanten bringen Punkte, Vokale nicht.\n'
        + 'Darunter stehen alle gefundenen Worte mit Übersetzung.\n'
        + 'Zeigst du auf ein Wort oder tippst es an, werden seine Würfel markiert, hier „Qapla\'“.',
      'After the set you can see how many points and valid words everyone has. '
        + 'Consonants score points, vowels do not.\n'
        + 'Below are all words that were found, with their translation.\n'
        + 'Point at a word or tap it to mark its dice, here “Qapla\'”.'
    )
  },
  missed: {
    prepare: () => showTutorialBoggleResult(),
    // The word that does not exist and the table below it.
    // The table comes first, so that all of it is scrolled into view.
    target: () => [
      boggleView.results.querySelector('.boggle-table:last-child'),
      boggleView.results.querySelector('.boggle-wrong')
    ],
    title: () => uiText('Falsche und verpasste Worte', 'Wrong and missed words'),
    text: () => uiText(
      'Worte, die es nicht gibt, sind durchgestrichen. Ob sie Punkte kosten, legen die Regeln fest.\n'
        + 'Ganz unten stehen die besten Worte, die niemand gefunden hat. So lernst du mit jedem Durchgang neue dazu.',
      'Words that do not exist are crossed out. The rules decide whether they cost points.\n'
        + 'At the very bottom are the best words that nobody found. That way you learn new ones with every set.'
    )
  },
  history: {
    prepare: () => {
      showTutorialBoggleResult();
      selectFeedTab('history');
    },
    target: () => [$('roomFeed')],
    title: () => uiText('Historie', 'History'),
    text: () => uiText(
      'Die Historie zeigt, wann ein Durchgang begonnen und geendet hat und wie viele Punkte er jedem gebracht hat.',
      'The history shows when a set began and ended and how many points it brought everyone.'
    )
  },
  leader: {
    prepare: () => showTutorialBoggleResult(),
    target: () => [$('leaderActions')],
    title: () => uiText('Spielführung', 'Game management'),
    text: () => uiText(
      'Wer einen Raum erstellt, ist Spielführer und sieht diese Knöpfe.\n'
        + 'Damit startest und beendest du die Partie. Nach jeder Auswertung geht es erst weiter, '
        + 'wenn du auf „Nächster Durchgang“ klickst.\n'
        + 'Vor dem Start kannst du NPCs als Mitspieler hinzufügen.',
      'Whoever creates a room is its leader and sees these buttons.\n'
        + 'Use them to start and end the game. After each evaluation, the game only continues '
        + 'when you click “Next set”.\n'
        + 'Before the start you can add NPCs as players.'
    )
  }
};

const tutorialBoggleWord = [1, 4, 7, 3, 4, 0]; // The dice of "Qapla'".
const tutorialBoggleSharedDie = 4; // Provides both letters a.
const tutorialBoggleOwnWords = ['batlh', "be'", 'HoS']; // Found before the tour begins.

// The set of the tour: [consonant, vowel, number of the die], row by row.
// All found and missed words fit with neighboring dice only, as in the rules for beginners.
const tutorialBoggleDice = [
  ["'", 'I', '08'], ['Q', 'e', '09'], ['b', 'u', '02'],
  ['l', 'u', '04'], ['m', 'a', '12'], ['S', 'o', '07'],
  ['tlh', null, '06'], ['p', 'o', '10'], ['H', 'I', '11']
].map(([consonant, vowel, dieId]) => ({consonant, vowel, dieId}));

// Found words: [word, points, positions of the finders in the player order, part of speech, German, English].
// Without a meaning the word does not exist.
const tutorialBoggleFound = [
  ["Qapla'", 8, [0], 'n', 'Erfolg', 'success'],
  ['Qob', 6, [1], 'v', 'gefährlich sein', 'be dangerous'],
  ['batlh', 6, [0, 1], 'n', 'Ehre', 'honor'],
  ['bom', 5, [2], 'n', 'Lied', 'song'],
  ["be'", 4, [0, 2], 'n', 'Frau', 'woman'],
  ['loS', 4, [1], 'v', 'warten (auf)', 'wait (for)'],
  ['HoS', 3, [0], 'v', 'stark sein', 'be strong'],
  ['Sel', 0, [2]]
];

// The best words of these dice that nobody found: [word, points, part of speech, German, English].
const tutorialBoggleMissed = [
  ['QopmoH', 8, 'v', 'abnutzen', 'wear out'],
  ['leSpal', 8, 'n', 'Saiteninstrument', 'type of stringed instrument']
];
const tutorialBogglePossible = 181;

function resetTutorialBoggle() {
  removeBoggle(); // Otherwise the dice would stay turned.
  setMoveMessage('');
  showTutorialRoom(tutorialState());
  boggleView.words = tutorialBoggleOwnWords;
  renderBoggleWords(boggleView);
}

// Turns and clicks the dice like a player would.
function clickTutorialBoggleWord() {
  turnBoggleDie(boggleView, tutorialBoggleSharedDie);
  for (const die of tutorialBoggleWord) useBoggleDie(boggleView, die);
}

function tutorialBoggleHistory(players) {
  const scores = players.map(({id, displayName, totalPoints}) =>
    ({participantId: id, displayName, points: totalPoints}));
  return [
    {type: 'leg_result', data: {leg: 1, scores}},
    {type: 'leg_end', data: {leg: 1, reason: 'time_expired'}},
    {type: 'leg_start', data: {leg: 2}}
  ].map((item, index) => ({...item, sequence: index + 1, displayName: 'beq'}));
}

// The set is over, and everyone gets the points for the found words.
function showTutorialBoggleResult() {
  const {state} = session;
  const words = tutorialBoggleFound.map(([word, points, players, partOfSpeech]) =>
    ({word, points, players, valid: Boolean(partOfSpeech)}));
  const scores = state.playerOrder.map((id, position) => {
    const own = words.filter(word => word.players.includes(position));
    return {
      participantId: id,
      displayName: state.participants.find(player => player.id === id).displayName,
      points: own.reduce((sum, word) => sum + word.points, 0),
      words: own.filter(word => word.valid).length
    };
  });
  const result = {
    leg: state.diceLeg,
    dice: state.boggleDice,
    scores,
    words,
    missed: tutorialBoggleMissed.map(([word, points]) => ({word, points})),
    possible: tutorialBogglePossible
  };
  rememberTutorialMeanings();
  showTutorialRoom({
    ...state,
    diceLegFinished: true,
    turnDeadline: null,
    participants: state.participants.map(participant => {
      const points = scores.find(score => score.participantId === participant.id)?.points;
      return points === undefined
        ? participant
        : {...participant, totalPoints: participant.totalPoints + points, lastWordPoints: points};
    }),
    history: [
      ...state.history,
      {sequence: 4, type: 'leg_result', displayName: 'beq', data: result},
      {sequence: 5, type: 'leg_end', displayName: 'beq', data: {leg: state.diceLeg, reason: 'time_expired'}}
    ]
  });
  markBoggleResultWord(boggleView, tutorialBoggleFound[0][0]);
}

// With these translations the evaluation does not have to ask the dictionary on the server.
function rememberTutorialMeanings() {
  const found = tutorialBoggleFound.map(([word, , , ...meaning]) => [word, ...meaning]);
  const missed = tutorialBoggleMissed.map(([word, , ...meaning]) => [word, ...meaning]);
  for (const [word, partOfSpeech, german, english] of [...found, ...missed]) {
    if (partOfSpeech)
      boggleMeanings.set(word, {analyses: [[{text: word, meanings: [{partOfSpeech, german, english}]}]]});
  }
}

// words: the moves so far, each with the placed tiles and those of the word that were on the board before.
// A Scrabble tile is [row, column, consonant, face]. A face that is not the consonant is one of its vowels.
// A die is [row, column, consonant, face, number of the die, vowel, second consonant of the starter die].
// All dice show sides that exist in api/data/scrabble-dice.json.
// A game without words on a board has points and history instead.
// remainingSeconds: what the clock shows. reset: runs before each step. leave: runs at the end of the tour.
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
  },
  boggle: {
    description: () => uiText(
      'Alle suchen gleichzeitig Worte in neun Würfeln',
      'Everyone looks for words in nine dice at once'
    ),
    steps: [
      tutorialSharedSteps.welcome,
      tutorialBoggleSteps.players,
      tutorialBoggleSteps.dice,
      tutorialBoggleSteps.word,
      tutorialBoggleSteps.sides,
      tutorialBoggleSteps.entry,
      tutorialBoggleSteps.time,
      tutorialBoggleSteps.actions,
      tutorialBoggleSteps.result,
      tutorialBoggleSteps.missed,
      tutorialSharedSteps.chat,
      tutorialBoggleSteps.history,
      tutorialSharedSteps.rules,
      tutorialBoggleSteps.leader,
      tutorialSharedSteps.header,
      tutorialSharedSteps.end
    ],
    playerOrder: [tutorialPlayerId, 'tutorial-valkris', 'tutorial-torg'],
    points: {[tutorialPlayerId]: 8, 'tutorial-valkris': 14, 'tutorial-torg': 7},
    history: tutorialBoggleHistory,
    hand: [],
    remainingSeconds: 144,
    state: {
      diceLeg: 2,
      roundLimit: 3,
      turnTimeLimitSeconds: 180,
      currentTurnParticipantId: null,
      boggleDice: tutorialBoggleDice,
      boggleEndIds: []
    },
    reset: resetTutorialBoggle,
    leave: () => {
      removeBoggle();
      boggleMeanings.clear(); // The dictionary knows more than the tour, for example the links to the wiki.
    }
  }
};

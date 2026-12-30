// Guided tour through a practice room that exists only in this browser. Nothing is sent to the server.
// The tour lies in a modal dialog above the page, so the controls of the practice room cannot be used meanwhile.

const TUTORIAL_KEY = 'klingon-tutorial'; // In localStorage, once the tour was seen or declined.
const tutorialRoomCode = 'QUJQUJ';
const tutorialPlayerId = 'tutorial-you';
const tutorialGap = 48; // Space for the arrow between the text and the explained area.
let tutorialStep = 0;
let tutorialLandingInputs = null; // What was typed on the landing page, because leaving a room clears it.

// target: the explained elements. Without a target the text stands in the middle.
// prepare: brings the practice room into the state the text talks about.
const tutorialSteps = [
  {
    title: () => uiText('Willkommen im Übungsraum', 'Welcome to the practice room'),
    text: () => uiText(
      'So sieht eine laufende Partie Scrabble aus. Die Mitspieler sind erfunden, und du kannst nichts kaputt machen. '
        + 'Mit „Weiter“ gehst du von Bereich zu Bereich, mit „Beenden“ hörst du jederzeit auf.',
      'This is what a running game of Scrabble looks like. The other players are made up, and you cannot break anything. '
        + '“Next” takes you from area to area, “Quit” ends the tour at any time.'
    )
  },
  {
    target: () => [$('participants')],
    title: () => uiText('Spieler und Zuschauer', 'Players and spectators'),
    text: () => uiText(
      'Hier siehst du, wer mitspielt, wer gerade am Zug ist und wie viele Punkte jeder hat. '
        + 'NPCs sind Mitspieler, die der Computer steuert. '
        + 'Ein Klick auf einen Namen zeigt mehr. beq ist kein Mensch, sondern meldet Ereignisse im Chat.',
      'Here you can see who is playing, whose turn it is and how many points everyone has. '
        + 'NPCs are players controlled by the computer. '
        + 'Click a name to see more. beq is not a person but reports events in the chat.'
    )
  },
  {
    target: () => [document.querySelector('.board-scroll')],
    title: () => uiText('Das Spielbrett', 'The board'),
    text: () => uiText(
      'Hier entstehen die klingonischen Wörter, waagrecht und senkrecht. '
        + 'Oben stehen der Spieler am Zug, die Runde und die Spielzeit, unten die verbleibenden Steine. '
        + 'Am Handy ist das Brett breiter als der Bildschirm. Wische dann zur Seite.',
      'This is where the Klingon words are formed, across and down. '
        + 'The current player, the round and the game time are at the top, the remaining tiles at the bottom. '
        + 'On a phone, the board is wider than the screen. Swipe sideways to see the rest.'
    )
  },
  {
    target: () => [document.querySelector('.tile-rack')],
    title: () => uiText('Deine Steine', 'Your tiles'),
    text: () => uiText(
      'Jeder Stein hat einen Konsonanten und die fünf Vokale a, e, I, o, u. '
        + 'Drehe ihn mit dem Mausrad, oder halte ihn gedrückt und wähle einen Buchstaben. '
        + 'Rechts oben erscheinen Meldungen zu deinem Zug.',
      'Each tile has one consonant and the five vowels a, e, I, o, u. '
        + 'Turn it with the mouse wheel, or hold it down and pick a letter. '
        + 'Messages about your move appear at the top right.'
    )
  },
  {
    prepare: () => placeMove(tutorialMove),
    // The whole word: the b is already on the board.
    target: () => [13, 14, 15]
      .map(column => document.querySelector(`.board-cell[data-board-row="2"][data-board-column="${column}"]`)),
    title: () => uiText('Ein Wort legen', 'Placing a word'),
    text: () => uiText(
      'Ziehe einen Stein auf ein Feld, oder klicke erst den Stein und dann das Feld an. '
        + 'Neue Wörter schließen an vorhandene an. Hier wird das b von „be\'“ zu „bom“ (Lied) verlängert. '
        + 'Ein Doppelklick holt einen Stein zurück.',
      'Drag a tile onto a square, or click the tile first and then the square. '
        + 'New words connect to existing ones. Here the b of “be\'” is extended to “bom” (song). '
        + 'Double-click a tile to take it back.'
    )
  },
  {
    prepare: () => placeMove(tutorialMove),
    target: () => [document.querySelector('.game-actions')],
    title: () => uiText('Deinen Zug machen', 'Making your move'),
    text: () => uiText(
      '„Zug prüfen“ zeigt Punkte und Übersetzung, ohne dass etwas passiert. „Zug beenden“ macht den Zug gültig. '
        + 'Fällt dir nichts ein, kannst du passen oder die Worthilfe fragen. Die Worthilfe meldet beq im Chat.',
      '“Check move” shows points and translation without any consequences. “End turn” submits your move. '
        + 'If you are stuck, you can pass or ask the word help. beq reports the word help in the chat.'
    )
  },
  {
    target: () => [$('roomFeed')],
    title: () => uiText('Chat', 'Chat'),
    text: () => uiText(
      'Hier unterhältst du dich mit allen im Raum. Die neueste Nachricht steht oben.',
      'Talk to everyone in the room here. The newest message is at the top.'
    )
  },
  {
    prepare: () => selectFeedTab('history'),
    target: () => [$('roomFeed')],
    title: () => uiText('Historie', 'History'),
    text: () => uiText(
      'Die Historie zeigt alle Züge mit ihren Punkten. Fährst du über ein Wort, siehst du die Übersetzung, '
        + 'und der Zug wird auf dem Brett markiert. Mit ☺ reagierst du auf einen Zug.',
      'The history shows all moves with their points. Hover over a word to see its translation '
        + 'and to mark the move on the board. Use ☺ to react to a move.'
    )
  },
  {
    prepare: () => {
      $('rulesPanel').hidden = false;
      updateRulesToggleLabel();
    },
    target: () => [$('roomFeed')],
    title: () => uiText('Regeln', 'Rules'),
    text: () => uiText(
      'Der Knopf „Regeln anzeigen“ im Kopf öffnet die Regeln an dieser Stelle. '
        + 'Alle können sie nachlesen. Ändern kann sie nur der Spielführer, solange keine Partie läuft.',
      'The button for the rules in the header opens them here. '
        + 'Everyone can read them. Only the leader can change them, and only while no game is running.'
    )
  },
  {
    target: () => [$('leaderActions')],
    title: () => uiText('Spielführung', 'Game management'),
    text: () => uiText(
      'Wer einen Raum erstellt, ist Spielführer und sieht diese Knöpfe. '
        + 'Damit startest und beendest du die Partie, legst die Reihenfolge fest und holst NPCs dazu. '
        + 'So kannst du auch allein üben.',
      'Whoever creates a room is its leader and sees these buttons. '
        + 'Use them to start and end the game, set the player order and add NPCs. '
        + 'That way you can also practice alone.'
    )
  },
  {
    target: () => [document.querySelector('.game-room-header')],
    title: () => uiText('Raumcode und Verlassen', 'Room code and leaving'),
    text: () => uiText(
      'Mit dem Raumcode lädst du andere ein. Der Regelcode enthält alle Regeln, '
        + 'damit kannst du später einen Raum mit denselben Regeln erstellen. '
        + 'Hier verlässt du den Raum auch wieder.',
      'Invite others with the room code. The rules code contains all rules, '
        + 'so you can create another room with the same rules later. '
        + 'This is also where you leave the room.'
    )
  },
  {
    title: () => uiText("Das war's. Qapla'!", "That's it. Qapla'!"),
    text: () => uiText(
      'Gib auf der Startseite deinen Namen ein und erstelle einen Raum, oder tritt einem bei. '
        + 'Ganz unten findest du dort die Spielanleitung und dieses Tutorial.',
      'Enter your name on the start page and create a room, or join one. '
        + 'At the very bottom of that page you will find the instructions and this tutorial.'
    )
  }
];

// The words on the practice board. A face that is not the consonant is one of the vowels of the tile.
const tutorialWords = [
  {
    playerId: tutorialPlayerId,
    word: "Qapla'",
    points: 8,
    placed: [[4, 8, 'Q', 'Q'], [4, 9, 'm', 'a'], [4, 10, 'p', 'p'], [4, 11, 'l', 'l'], [4, 12, 'D', 'a'], [4, 13, "'", "'"]]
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
];

const tutorialHand = ['q', 'm', 'S', 'H', 'gh', 'v', 'r']
  .map((consonant, index) => ({id: `tutorial-tile-${index}`, consonant, points: tilePointValues[consonant]}));

// Extends the b of "be'" to "bom".
const tutorialMove = [
  {id: 'tutorial-tile-0', consonant: 'q', face: 'o', row: 2, column: 14},
  {id: 'tutorial-tile-1', consonant: 'm', face: 'm', row: 2, column: 15}
];

function tutorialTile([row, column, consonant, face]) {
  return {row, column, consonant, face};
}

function tutorialParticipant(id, displayName, motif, background, extra = {}) {
  const points = tutorialWords.find(move => move.playerId === id)?.points ?? 0;
  return {
    id,
    displayName,
    role: 'player',
    isLeader: false,
    online: true,
    isSystem: false,
    isNpc: false,
    profile: {name: displayName, avatar: {type: 'motif', motif, background}, language: 'tlh'},
    totalPoints: points,
    lastWordPoints: points,
    ...extra
  };
}

// Looks like the room state of the API, see BACKEND_CONTRACT.md.
function tutorialState() {
  const ownName = $('name').value.trim() || uiText('Du', 'You');
  const own = tutorialParticipant(tutorialPlayerId, ownName, 'batleth', 'crimson', {isLeader: true});
  own.profile.language = $('playerLanguage').value;
  const players = [
    own,
    tutorialParticipant('tutorial-valkris', 'Valkris', 'bop', 'steel'),
    tutorialParticipant('tutorial-torg', 'Torg', 'trefoil', 'gold', {isNpc: true, npcDifficulty: 'easy'})
  ];
  const system = {
    id: 'system-beq',
    displayName: 'beq',
    role: 'spectator',
    isLeader: false,
    online: true,
    isSystem: true,
    profile: {name: 'beq', language: '', avatar: {type: 'system', url: 'assets/avatar-beq.png'}}
  };
  const history = tutorialWords.map(({playerId, word, points, placed, existing = []}, index) => {
    const tiles = placed.map(tutorialTile);
    const wordTiles = [...tiles, ...existing.map(tutorialTile)]
      .sort((a, b) => a.row - b.row || a.column - b.column);
    return {
      sequence: index + 1,
      type: 'word',
      actorId: playerId,
      displayName: players.find(player => player.id === playerId).displayName,
      data: {move: index + 1, round: 1, word, points, tiles, words: [{word, tiles: wordTiles}]}
    };
  });
  const comments = [
    {displayName: 'beq', event: {type: 'game_start', gameKey: 'scrabble', data: {}}},
    {displayName: 'Valkris', color: '#e5b84b', text: "nuqneH! Qapla'!"},
    {displayName: ownName, text: uiText('Viel Erfolg euch allen!', 'Good luck, everyone!')}
  ];
  return {
    roomCode: tutorialRoomCode,
    roomName: uiText('Übungsraum', 'Practice room'),
    version: 1,
    participants: [...players, system],
    departedPlayers: [],
    playerOrder: players.map(player => player.id),
    gameStatus: 'active',
    gameId: 'tutorial',
    gameKey: 'scrabble',
    rulesCode: ruleCodeDefault,
    currentTurnParticipantId: tutorialPlayerId,
    scrabbleRound: 2,
    turnTimeLimitSeconds: 0,
    startedAt: new Date(Date.now() - 4 * 60 * 1000).toISOString(),
    remainingTiles: 54,
    boardTiles: history.flatMap(({sequence, data}) => data.tiles.map(tile => ({...tile, sequence}))),
    comments: comments.map((comment, index) => ({...comment, sequence: index + 1})),
    history
  };
}

function tutorialRunning() {return session?.roomCode === tutorialRoomCode;}

function applyTutorialLanguage() {
  $('tutorialOfferTitle').textContent = uiText('Neu hier?', 'New here?');
  $('tutorialOfferText').textContent = uiText(
    'Ein kurzes Tutorial zeigt dir in einem Übungsraum, was wo ist. Du kannst jederzeit aufhören.',
    'A short tutorial shows you around in a practice room. You can stop at any time.'
  );
  $('acceptTutorial').textContent = uiText('Tutorial ansehen', 'Show tutorial');
  $('declineTutorial').textContent = uiText('Nein, danke', 'No, thanks');
  $('tutorialButton').textContent = uiText('Tutorial', 'Tutorial');
}

// Without a saved profile this is probably somebody new. After a reload the way back into the room comes first.
function offerTutorial() {
  $('tutorialOffer').hidden = Boolean(
    localStorage.getItem(TUTORIAL_KEY) || localStorage.getItem(PROFILE_KEY) || sessionStorage.getItem(SESSION_KEY)
  );
}

function rememberTutorial() {
  localStorage.setItem(TUTORIAL_KEY, '1');
  $('tutorialOffer').hidden = true;
}

function startTutorial() {
  // Somebody who is in a room or on the way back into it must not lose the place there.
  if (session || sessionStorage.getItem(SESSION_KEY)) return;
  stopPolling();
  tutorialLandingInputs = ['roomName', 'joinRoomCode'].map(id => [id, $(id).value]);
  const state = tutorialState();
  session = {
    roomCode: tutorialRoomCode,
    participantId: tutorialPlayerId,
    sessionToken: null,
    state,
    hand: {tiles: tutorialHand, granted: true}
  };
  $('setup').hidden = true;
  $('room').hidden = false;
  document.querySelector('main').classList.add('game-room-active');
  setError('');
  setConnected(true);
  show(state);
  createTutorialDialog().showModal();
  showTutorialStep(0);
}

function createTutorialDialog() {
  const dialog = document.createElement('dialog');
  dialog.id = 'tutorialDialog';
  dialog.className = 'tutorial-dialog';
  dialog.setAttribute('aria-labelledby', 'tutorialTitle');
  dialog.innerHTML = `
    <div class="tutorial-spotlight"></div>
    <svg class="tutorial-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1 21 11h-6v12H9V11H3z"/></svg>
    <section class="tutorial-card">
      <div aria-live="polite">
        <h2 id="tutorialTitle"></h2>
        <p id="tutorialText"></p>
      </div>
      <footer>
        <button id="tutorialQuit" class="tutorial-secondary" type="button">${uiText('Beenden', 'Quit')}</button>
        <span id="tutorialProgress"></span>
        <button id="tutorialBack" class="tutorial-secondary" type="button">${uiText('Zurück', 'Back')}</button>
        <button id="tutorialNext" type="button"></button>
      </footer>
    </section>`;
  document.body.append(dialog);
  $('tutorialQuit').addEventListener('click', () => dialog.close());
  $('tutorialBack').addEventListener('click', () => showTutorialStep(tutorialStep - 1));
  $('tutorialNext').addEventListener('click', () => {
    if (tutorialStep === tutorialSteps.length - 1) dialog.close();
    else showTutorialStep(tutorialStep + 1);
  });
  // The Escape key closes the dialog as well.
  dialog.addEventListener('close', finishTutorial, {once: true});
  window.addEventListener('scroll', placeTutorialCard, {capture: true, passive: true});
  window.addEventListener('resize', placeTutorialCard);
  return dialog;
}

function finishTutorial() {
  window.removeEventListener('scroll', placeTutorialCard, {capture: true});
  window.removeEventListener('resize', placeTutorialCard);
  $('tutorialDialog').remove();
  rememberTutorial();
  if (!tutorialRunning()) return;
  stopPolling();
  session = null;
  showLanding();
  for (const [id, value] of tutorialLandingInputs) $(id).value = value;
  window.scrollTo(0, 0);
}

function showTutorialStep(index) {
  tutorialStep = index;
  const {title, text, prepare} = tutorialSteps[index];
  // Every step starts from the same room, so that going back works too.
  recallTiles();
  selectFeedTab('chat');
  $('rulesPanel').hidden = true;
  updateRulesToggleLabel();
  prepare?.();
  $('tutorialTitle').textContent = title();
  $('tutorialText').textContent = text();
  $('tutorialProgress').textContent = `${index + 1} / ${tutorialSteps.length}`;
  $('tutorialBack').hidden = index === 0;
  $('tutorialNext').textContent = index === tutorialSteps.length - 1
    ? uiText('Fertig', 'Done')
    : uiText('Weiter', 'Next');
  $('tutorialNext').focus({preventScroll: true});
  scrollToTutorialTarget();
  placeTutorialCard();
  // The height of the chat is adjusted in the next frame.
  requestAnimationFrame(placeTutorialCard);
}

function tutorialTargets() {
  return tutorialSteps[tutorialStep].target?.() ?? [];
}

// The rectangle around all explained elements, with a small margin.
function tutorialTargetArea() {
  const boxes = tutorialTargets().map(element => element.getBoundingClientRect());
  if (!boxes.length) return null;
  const margin = 6;
  return {
    left: Math.min(...boxes.map(box => box.left)) - margin,
    top: Math.min(...boxes.map(box => box.top)) - margin,
    right: Math.max(...boxes.map(box => box.right)) + margin,
    bottom: Math.max(...boxes.map(box => box.bottom)) + margin
  };
}

// Leaves room for the text: beside the area if there is space, otherwise below it.
function scrollToTutorialTarget() {
  const targets = tutorialTargets();
  if (!targets.length) {
    window.scrollTo(0, 0);
    return;
  }
  targets[0].scrollIntoView({block: 'nearest', inline: 'center'});
  const area = tutorialTargetArea();
  const card = document.querySelector('.tutorial-card').getBoundingClientRect();
  const {clientWidth, clientHeight} = document.documentElement;
  const beside = Math.max(area.left, clientWidth - area.right) >= card.width + tutorialGap;
  const needed = area.bottom - area.top + (beside ? 0 : card.height + tutorialGap);
  window.scrollBy(0, area.top - Math.max(8, (clientHeight - needed) / 2));
}

function placeTutorialCard() {
  const dialog = $('tutorialDialog');
  if (!dialog) return;
  const card = dialog.querySelector('.tutorial-card');
  const arrow = dialog.querySelector('.tutorial-arrow');
  const spotlight = dialog.querySelector('.tutorial-spotlight');
  const {clientWidth, clientHeight} = document.documentElement;
  const {width, height} = card.getBoundingClientRect();
  const margin = 8;
  const clamp = (value, size, limit) => Math.max(margin, Math.min(value, limit - size - margin));
  const area = tutorialTargetArea();
  arrow.toggleAttribute('hidden', !area);
  if (!area) {
    // Without an area everything is darkened.
    Object.assign(spotlight.style, {left: '50%', top: '50%', width: '0', height: '0'});
    card.style.left = `${clamp((clientWidth - width) / 2, width, clientWidth)}px`;
    card.style.top = `${clamp((clientHeight - height) / 2, height, clientHeight)}px`;
    return;
  }
  // Only the visible part of the area counts.
  const left = Math.max(area.left, 2);
  const top = Math.max(area.top, 2);
  const right = Math.min(area.right, clientWidth - 2);
  const bottom = Math.min(area.bottom, clientHeight - 2);
  Object.assign(spotlight.style, {
    left: `${left}px`,
    top: `${top}px`,
    width: `${Math.max(0, right - left)}px`,
    height: `${Math.max(0, bottom - top)}px`
  });

  const space = {right: clientWidth - right, left, below: clientHeight - bottom, above: top};
  const fits = side => space[side] >= (['left', 'right'].includes(side) ? width : height) + tutorialGap + margin;
  // An area that fills the screen is partly covered by the text, at the end with more space.
  const side = ['right', 'left', 'below', 'above'].find(fits) ?? (space.below >= space.above ? 'below' : 'above');
  const middleX = (left + right) / 2;
  const middleY = (top + bottom) / 2;
  const wanted = {
    right: [right + tutorialGap, middleY - height / 2],
    left: [left - tutorialGap - width, middleY - height / 2],
    below: [middleX - width / 2, bottom + tutorialGap],
    above: [middleX - width / 2, top - tutorialGap - height]
  }[side];
  const cardLeft = clamp(wanted[0], width, clientWidth);
  const cardTop = clamp(wanted[1], height, clientHeight);
  card.style.left = `${cardLeft}px`;
  card.style.top = `${cardTop}px`;

  // The arrow stands at the edge of the text and points to the area.
  const arrowSize = 40;
  const alongX = Math.max(cardLeft, Math.min(middleX - arrowSize / 2, cardLeft + width - arrowSize));
  const alongY = Math.max(cardTop, Math.min(middleY - arrowSize / 2, cardTop + height - arrowSize));
  const [arrowLeft, arrowTop] = {
    right: [cardLeft - arrowSize - 2, alongY],
    left: [cardLeft + width + 2, alongY],
    below: [alongX, cardTop - arrowSize - 2],
    above: [alongX, cardTop + height + 2]
  }[side];
  arrow.dataset.side = side;
  arrow.style.left = `${arrowLeft}px`;
  arrow.style.top = `${arrowTop}px`;
}

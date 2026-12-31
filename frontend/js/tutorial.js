// Guided tour through a practice room that exists only in this browser. Nothing is sent to the server.
// The tour lies in a modal dialog above the page, so the controls of the practice room cannot be used meanwhile.
// What it shows for each game is in tutorial-games.js.

const TUTORIAL_KEY = 'klingon-tutorial'; // In localStorage, once a tour was seen or declined.
const tutorialRoomCode = 'QUJQUJ';
const tutorialGap = 48; // Space for the arrow between the text and the explained area.
let tutorialGameKey = 'scrabble';
let tutorialStep = 0;
let tutorialLandingInputs = null; // What was typed on the landing page, because leaving a room clears it.

function tutorialGame() {return tutorialGames[tutorialGameKey];}

function tutorialGameName() {return gameCatalog[tutorialGameKey].name;}

function placeTutorialMove() {placeMove(tutorialGame().move);}

function tutorialTile([row, column, consonant, face, dieId, vowel, alternateConsonant]) {
  const tile = {row, column, consonant, face};
  return dieId ? {...tile, dieId, vowel, alternateConsonant} : tile;
}

// The total and the points of the last word or set.
function tutorialPoints(id) {
  const {points, words} = tutorialGame();
  if (points) return {totalPoints: points[id], lastWordPoints: points[id]};
  const wordPoints = words.find(move => move.playerId === id)?.points ?? 0;
  return {totalPoints: wordPoints, lastWordPoints: wordPoints};
}

function tutorialParticipant(id, displayName, motif, background, extra = {}) {
  return {
    id,
    displayName,
    role: 'player',
    isLeader: false,
    online: true,
    isSystem: false,
    isNpc: false,
    profile: {name: displayName, avatar: {type: 'motif', motif, background}, language: 'tlh'},
    ...tutorialPoints(id),
    ...extra
  };
}

function tutorialWordHistory({words, state}, players) {
  return words.map(({playerId, word, points, placed, existing = []}, index) => {
    const tiles = placed.map(tutorialTile);
    const wordTiles = [...tiles, ...existing.map(tutorialTile)]
      .sort((a, b) => a.row - b.row || a.column - b.column);
    return {
      sequence: index + 1,
      type: 'word',
      actorId: playerId,
      displayName: players.find(player => player.id === playerId).displayName,
      data: {
        move: index + 1,
        round: 1,
        leg: state.diceLeg,
        word,
        points,
        tiles,
        words: [{word, tiles: wordTiles}]
      }
    };
  });
}

// Looks like the room state of the API, see BACKEND_CONTRACT.md.
function tutorialState() {
  const game = tutorialGame();
  const ownName = $('name').value.trim() || uiText('Du', 'You');
  const own = tutorialParticipant(tutorialPlayerId, ownName, 'batleth', 'crimson', {isLeader: true});
  own.profile.language = $('playerLanguage').value;
  const players = [
    own,
    tutorialParticipant('tutorial-valkris', 'Valkris', 'bop', 'steel'),
    tutorialParticipant(
      'tutorial-torg',
      'Torg',
      'trefoil',
      'gold',
      gameCatalog[tutorialGameKey].supportsNpcs ? {isNpc: true, npcDifficulty: 'easy'} : {}
    )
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
  const history = game.history?.(players) ?? tutorialWordHistory(game, players);
  const comments = [
    {displayName: 'beq', event: {type: 'game_start', gameKey: tutorialGameKey, data: {}}},
    {displayName: 'Valkris', color: '#e5b84b', text: "nuqneH! Qapla'!"},
    {displayName: ownName, text: uiText('Viel Erfolg euch allen!', 'Good luck, everyone!')}
  ];
  return {
    roomCode: tutorialRoomCode,
    roomName: uiText('Übungsraum', 'Practice room'),
    version: 1,
    participants: [...players, system],
    departedPlayers: [],
    playerOrder: game.playerOrder,
    gameStatus: 'active',
    gameId: 'tutorial',
    gameKey: tutorialGameKey,
    rulesCode: presetRulesCode('beginner', tutorialGameKey),
    currentTurnParticipantId: tutorialPlayerId,
    turnTimeLimitSeconds: 0,
    turnDeadline: game.remainingSeconds ? new Date(Date.now() + game.remainingSeconds * 1000).toISOString() : null,
    startedAt: new Date(Date.now() - 4 * 60 * 1000).toISOString(),
    boardTiles: history.flatMap(({sequence, data}) => (data.tiles ?? []).map(tile => ({...tile, sequence}))),
    comments: comments.map((comment, index) => ({...comment, sequence: index + 1})),
    history,
    ...game.state
  };
}

function tutorialRunning() {return session?.roomCode === tutorialRoomCode;}

function showTutorialRoom(state) {
  session = {...session, state};
  show(state);
  // The remaining time stands still, because nobody should have to hurry through the tour.
  if (state.turnDeadline) clearInterval(roomClockTimer);
}

// Somebody who is in a room or on the way back into it must not lose the place there.
function tutorialPossible() {return !session && !sessionStorage.getItem(SESSION_KEY);}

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

// Asks for the game first, because every game has its own tour.
function chooseTutorial() {
  if (!tutorialPossible()) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'tutorial-choice';
  dialog.setAttribute('aria-labelledby', 'tutorialChoiceTitle');
  const games = Object.entries(tutorialGames).map(([key, {description}]) => `
    <button type="submit" value="${key}">
      <strong>${gameCatalog[key].name}</strong>
      <span>${description()}</span>
    </button>`);
  dialog.innerHTML = `
    <h2 id="tutorialChoiceTitle">${uiText('Welches Spiel möchtest du kennenlernen?', 'Which game would you like to learn?')}</h2>
    <form method="dialog">
      ${games.join('')}
      <button class="tutorial-secondary" type="submit" value="">${uiText('Abbrechen', 'Cancel')}</button>
    </form>`;
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (dialog.returnValue) startTutorial(dialog.returnValue);
  });
  document.body.append(dialog);
  dialog.showModal();
}

function startTutorial(gameKey) {
  if (!tutorialPossible()) return;
  tutorialGameKey = gameKey;
  stopPolling();
  tutorialLandingInputs = ['roomName', 'joinRoomCode'].map(id => [id, $(id).value]);
  const state = tutorialState();
  session = {
    roomCode: tutorialRoomCode,
    participantId: tutorialPlayerId,
    sessionToken: null,
    state,
    hand: {tiles: tutorialGame().hand, granted: true}
  };
  $('setup').hidden = true;
  $('room').hidden = false;
  document.querySelector('main').classList.add('game-room-active');
  setError('');
  setConnected(true);
  showTutorialRoom(state);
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
        <div id="tutorialText" class="paragraphs"></div>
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
    if (tutorialStep === tutorialGame().steps.length - 1) dialog.close();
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
  tutorialGame().leave?.();
  stopPolling();
  session = null;
  showLanding();
  for (const [id, value] of tutorialLandingInputs) $(id).value = value;
  window.scrollTo(0, 0);
}

function showTutorialStep(index) {
  tutorialStep = index;
  const {steps} = tutorialGame();
  const {title, text, prepare} = steps[index];
  // Every step starts from the same room, so that going back works too.
  recallTiles();
  tutorialGame().reset?.();
  selectFeedTab('chat');
  $('rulesPanel').hidden = true;
  updateRulesToggleLabel();
  prepare?.();
  $('tutorialTitle').innerHTML = textMarkup(title());
  $('tutorialText').innerHTML = paragraphsMarkup(text());
  $('tutorialProgress').textContent = `${index + 1} / ${steps.length}`;
  $('tutorialBack').hidden = index === 0;
  $('tutorialNext').textContent = index === steps.length - 1
    ? uiText('Fertig', 'Done')
    : uiText('Weiter', 'Next');
  $('tutorialNext').focus({preventScroll: true});
  scrollToTutorialTarget();
  placeTutorialCard();
  // The height of the chat is adjusted in the next frame.
  requestAnimationFrame(placeTutorialCard);
}

function tutorialTargets() {
  return tutorialGame().steps[tutorialStep].target?.() ?? [];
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

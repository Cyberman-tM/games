// The open room: entering, polling, display, start and end of a game.

let roomClockTimer = null;
let roomTimerDeadlineRequested = null;
let startRoundRun = null;
let nextLegRun = null;
let visibilityRun = null;
let connected = null;
let polling = false; // Off while leaving, because the server already rejects the session then.
let heartbeatPending = null; // The run whose heartbeat has not been answered yet.
let pollingErrorText = '';
let lastContact = 0;

async function copyRoomLink() {
  if (!session) return;
  const button = $('copyRoomLink');
  try {
    const value = session.roomCode;
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value); else {
      const field = document.createElement('textarea');
      field.value = value;
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.append(field);
      field.select();
      document.execCommand('copy');
      field.remove();
    }
    showCopySuccess('copyRoomLink');
  } catch {
    setError(uiText('Der Raumcode konnte nicht kopiert werden.', 'The room code could not be copied.'), true);
  }
}

function setConnected(value) {
  connected = value;
  renderConnection();
}

// A plain symbol while connected. Without a connection, it is crossed out and has a text beside it.
function renderConnection() {
  if (connected === null) return;
  const status = $('connection');
  const text = connected ? uiText('Verbunden', 'Connected') : uiText('Keine Verbindung', 'No connection');
  const label = status.querySelector('.connection-text');
  status.hidden = false;
  status.classList.toggle('connection-lost', !connected);
  status.title = connected ? text : uiText(`${text}, neuer Versuch läuft`, `${text}, trying again`);
  label.classList.toggle('sr-only', connected);
  // Only on a change, so that screen readers do not repeat it with every heartbeat.
  if (label.textContent !== text) label.textContent = text;
}

function ensureRoomControls() {
  const stage = document.querySelector('.game-stage');
  if (stage && !$('turnInfo')) {
    const info = document.createElement('div');
    info.id = 'turnInfo';
    info.className = 'room-shoulder-info';
    info.hidden = true;
    stage.append(info);
  }
  if (stage && !$('gameInfo')) {
    const info = document.createElement('div');
    info.id = 'gameInfo';
    info.className = 'room-shoulder-info';
    info.hidden = true;
    stage.append(info);
  }
  if (stage && !$('initialHandNotice')) {
    const notice = document.createElement('p');
    notice.id = 'initialHandNotice';
    notice.className = 'initial-hand-notice';
    notice.setAttribute('role', 'status');
    notice.hidden = true;
    stage.insertBefore(notice, stage.querySelector('.tile-rack'));
  }
}

const wheelPauseMs = 500;
const wheelMotionGapMs = 150;
let lastWheelTurn = -Infinity;
let lastWheelEvent = -Infinity;

// A touchpad reports one motion as many small steps. A die has only two sides and would flip back and forth,
// so only the first step turns it. keepPageStill runs after the handlers of the dice and notes the time.
function startsWheelMotion(event) {return event.timeStamp - lastWheelEvent >= wheelMotionGapMs;}

// The mouse wheel turns tiles and dice. The page must not scroll away when the mouse is just beside them:
// never over the rack, and nowhere in the room for a moment after a turn.
function keepPageStill(event) {
  lastWheelEvent = event.timeStamp;
  // A tile or die that has turned has already stopped the scrolling.
  if (event.defaultPrevented) {
    lastWheelTurn = event.timeStamp;
    return;
  }
  if (event.ctrlKey) return; // Zooms the page.
  if (event.target.closest('.tile-rack') || event.timeStamp - lastWheelTurn < wheelPauseMs) event.preventDefault();
}

function formatDuration(seconds) {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

function redealText({gameKey}) {
  return gameKey === 'dice'
    ? uiText('Würfel neu verteilt', 'Dice redealt')
    : uiText('Steine neu verteilt', 'Tiles redealt');
}

function startsNewLeg(previous, next) {
  return next.diceLeg > 1 && next.gameId === previous.gameId && next.diceLeg !== previous.diceLeg;
}

function startsNewRound(previous, next) {
  return next.diceRound !== previous.diceRound || next.scrabbleRound !== previous.scrabbleRound;
}

async function applyRoomState(next, run) {
  const current = session;
  if (!current || run !== sessionRun || next.version <= current.state.version) return;
  const isPlayer = next.participants.some(player => player.id === current.participantId && player.role === 'player');
  const newGame = next.gameId !== current.state.gameId || next.gameKey !== current.state.gameKey;
  const newDiceRound = next.gameKey === 'dice'
    && (next.diceRound !== current.state.diceRound || next.diceLeg !== current.state.diceLeg);
  // Whoever passes before the first word hands the starter die on to the next player.
  const starterMoved = next.starterDieParticipantId !== current.state.starterDieParticipantId;
  const redealt = next.redealSequence != null && next.redealSequence !== current.state.redealSequence;
  const initialHand = !current.hand?.granted && (next.gameKey !== 'dice' || next.diceRound != null);
  const hand = isPlayer && gameOf(next).hasHand && (redealt || (next.gameStatus === 'active'
    && (newGame || newDiceRound || starterMoved || initialHand)))
    ? await call(`/api/rooms/${current.roomCode}/hand`, {}, current)
    : null;
  if (!session || run !== sessionRun || next.version <= session.state.version) return;
  const previous = session.state;
  if (newGame) {
    discardPendingMove();
    setMoveMessage('');
    feedUnread.history = 0;
  }
  // The rules are out of the way during the game. They can be opened again at any time.
  if (next.gameStatus === 'active' && (newGame || previous.gameStatus !== 'active')) $('rulesPanel').hidden = true;
  if (startsNewRound(previous, next)) setMoveMessage('');
  if (redealt && isPlayer && next.redealSequence !== previous.redealSequence) {
    discardPendingMove();
    setMoveMessage(redealText(next));
  }
  if (startsNewLeg(previous, next)) setMoveMessage(legStartText(next));
  const previousTimeouts = new Set((previous.history || [])
    .filter(item => item.type === 'timeout')
    .map(item => item.sequence));
  const hasNewTimeout = (next.history || []).some(item => item.type === 'timeout'
    && (item.data?.skippedParticipantId ?? item.actorId) === current.participantId
    && !previousTimeouts.has(item.sequence));
  if (next.gameStatus === 'ended' || hasNewTimeout) discardPendingMove();
  const wasPlayer = ownRole(session) === 'player';
  session = {...session, state: next, hand: hand ?? (newGame || !isPlayer ? null : session.hand)};
  if (wasPlayer !== isPlayer) {
    discardPendingMove();
    setMoveMessage(isPlayer
      ? uiText('Der Spielführer hat dich zum Spieler gemacht.', 'The leader made you a player.')
      : uiText('Der Spielführer hat dich zum Zuschauer gemacht.', 'The leader made you a spectator.'));
    storeSession(session);
  }
  show(next);
}

function renderRoomInfo(state) {
  ensureRoomControls();
  renderInitialHandNotice(state);
  renderLegBanner(state);
  const boggle = state?.gameKey === 'boggle';
  // Scrabble Dice and Boggle show the time on the board, next to the number of the leg.
  const {hasLegs} = gameOf(state);
  const left = $('turnInfo');
  const right = $('gameInfo');
  if (!left || !right) return;
  left.hidden = right.hidden = hasLegs;
  const players = state.participants?.filter(item => item.role === 'player') || [];
  const current = players.find(item => item.id === state.currentTurnParticipantId);
  const ended = state.gameStatus === 'ended';
  const endEvent = ended ? state.history?.findLast(item => item.type === 'game_end') : null;
  // The game time stands still between two legs.
  const clockStop = state.diceLegFinished ? state.history?.findLast(item => item.type === 'leg_end') : endEvent;
  const name = current?.displayName
    || (state.gameStatus === 'active'
      ? uiText('noch niemand', 'nobody yet')
      : uiText('Noch nicht gestartet', 'Not started yet'));
  // In Dice, the current leg is finished after the total time, so nothing happens at that moment.
  const totalDeadline = !hasLegs && state.startedAt && state.totalTimeLimitSeconds
    ? new Date(state.startedAt).getTime() + state.totalTimeLimitSeconds * 1000 : 0;
  const render = () => {
    const deadline = state.turnDeadline ? new Date(state.turnDeadline).getTime() : 0;
    const remaining = deadline ? Math.ceil((deadline - Date.now()) / 1000) : 0;
    const evaluationDelay = boggle ? BOGGLE_EVALUATION_DELAY_MS : 0;
    const expiresAt = Math.min(deadline ? deadline + evaluationDelay : Infinity, totalDeadline || Infinity);
    if (expiresAt !== roomTimerDeadlineRequested) roomTimerDeadlineRequested = null;
    if (state.gameStatus === 'active'
      && expiresAt <= Date.now()
      && roomTimerDeadlineRequested !== expiresAt
      && session) {
      roomTimerDeadlineRequested = expiresAt;
      const current = session;
      const run = sessionRun;
      call(`/api/rooms/${current.roomCode}/state`, {}, current).then(next => applyRoomState(next, run)).catch(() => {});
    }
    const timeLeft = state.gameStatus === 'active' && (current || boggle) && state.turnTimeLimitSeconds > 0 && deadline
      ? `${formatDuration(remaining)} ${uiText('übrig', 'remaining')}`
      : '';
    const time = clockStop ? new Date(clockStop.createdAt).getTime() : Date.now();
    const elapsed = state.startedAt ? (time - new Date(state.startedAt).getTime()) / 1000 : 0;
    const limit = state.totalTimeLimitSeconds;
    const timeLabel = limit
      ? `${formatDuration(Math.min(elapsed, limit))} / ${formatDuration(limit)}`
      : formatDuration(elapsed);
    if (hasLegs) {
      const gameTime = limit && state.startedAt ? `${uiText('Spielzeit', 'Game time')} ${timeLabel}` : '';
      showDiceTime([timeLeft, gameTime].filter(Boolean).join(' · '));
      return;
    }
    const timer = timeLeft ? `<span class="turn-remaining">· ${timeLeft}</span>` : '';
    left.innerHTML = ended
      ? `<strong class="turn-ended">${escapeHtml(gameEndLabel(endEvent?.data?.reason))}</strong>`
      : `<span class="room-info-label">${uiText('Am Zug', 'Current turn')}</span><div class="turn-player">`
        + `<strong>${escapeHtml(name)}</strong>${timer}</div>`;
    right.innerHTML = `<span class="room-info-label">${uiText('Spielinformation', 'Game information')}</span>`
      + `<span>${uiText('Spielzeit', 'Game time')} <strong>${timeLabel}</strong></span>`;
  };
  render();
  if (roomClockTimer) clearInterval(roomClockTimer);
  roomClockTimer = ended ? null : setInterval(render, 1000);
}

function renderInitialHandNotice(state) {
  const notice = $('initialHandNotice');
  if (!notice) return;
  const shortage = state.initialHandShortage;
  const waiting = state.gameStatus === 'waiting';
  const message = shortage && (waiting || state.gameStatus === 'active')
    ? uiText(
      `Anfangshände: ${shortage.availableTiles} von ${shortage.requiredTiles} Steinen verfügbar. `
        + `${waiting ? 'Es wird' : 'Es wurde'} in Zugreihenfolge ausgeteilt, bis der Vorrat leer ${waiting ? 'ist' : 'war'}.`,
      `Starting hands: ${shortage.availableTiles} of ${shortage.requiredTiles} tiles available. `
        + `${waiting ? 'Hands will be dealt' : 'Hands were dealt'} in turn order until the bag ${waiting ? 'runs' : 'ran'} out.`
    )
    : '';
  if (notice.textContent !== message) notice.textContent = message;
  notice.hidden = !message;
}

function moveLeaveButtonToHeader() {
  const leave = $('leave');
  const meta = document.querySelector('.game-room-meta');
  if (!leave || !meta || leave.parentElement === meta) return;
  meta.append(leave);
}

let announcedOwnTurn = false;

// Scrabble Dice names the current player on the board, and in Boggle everyone plays at the same time.
function announceOwnTurn(state) {
  const players = state.participants.filter(person => person.role === 'player');
  const current = state.currentTurnParticipantId ?? (players.length === 1 ? players[0].id : null);
  const isOwnTurn = state.gameKey === 'scrabble' && state.gameStatus === 'active'
    && current === session?.participantId && !tutorialRunning();
  if (isOwnTurn && !announcedOwnTurn) announce(uiText('Du bist am Zug.', 'It is your turn.'));
  announcedOwnTurn = isOwnTurn;
}

// The list of players is drawn again with every change. Open details stay open, and the focus stays where it was.
function keepPlayerDetails(draw) {
  const panel = $('participants');
  const rowOf = id => panel.querySelector(`.participant-row[data-player-id="${CSS.escape(id)}"]`);
  const openIds = [...panel.querySelectorAll('details[open]')]
    .map(details => details.closest('.participant-row').dataset.playerId);
  const focused = panel.contains(document.activeElement) ? document.activeElement : null;
  const focusedId = focused?.closest('.participant-row')?.dataset.playerId;
  const action = focused?.getAttributeNames().find(name => name.startsWith('data-'));
  draw();
  for (const id of openIds) rowOf(id)?.querySelector('details').setAttribute('open', '');
  const row = focusedId && rowOf(focusedId);
  if (row) ((action && row.querySelector(`[${action}]:enabled`)) || row.querySelector('summary')).focus({preventScroll: true});
}

function show(state) {
  ensureRoomControls();
  ensureLeaderTools();
  ensureTurnActions();
  ensureRackControls();
  moveLeaveButtonToHeader();
  ensureRulesCodeDisplay();
  ensureRulesPanel();
  const dice = state.gameKey === 'dice';
  const boggle = state.gameKey === 'boggle';
  const player = state.participants.find(participant => participant.id === session?.participantId);
  const gameHeader = document.querySelector('.game-room-header');
  if (gameHeader) gameHeader.dataset.gameTitle = gameOf(state).name.toUpperCase();
  $('roomNameDisplay').textContent = state.roomName || state.roomCode;
  $('roomTitle').textContent = `${gameOf(state).name}, ${state.roomName || state.roomCode}`;
  $('roomPrivate').hidden = !state.isPrivate;
  $('roomPrivate').textContent = uiText('Privat', 'Private');
  $('roomPrivate').title = uiText('Steht nicht in der Raumliste', 'Not shown in the room list');
  $('roomCodeDisplay').textContent = state.roomCode || '';
  $('rulesCodeDisplay').textContent = formatRulesCode(state.rulesCode);
  updatePageNavigation();
  document.querySelector('label[for="rackSort"]').hidden = $('rackSort').hidden = dice || boggle;
  document.querySelector('.rack-slots').hidden = dice || boggle;
  for (const id of ['recallTiles', 'checkTurn', 'passTurn', 'endTurn'])
    $(id).hidden = boggle || (dice && player?.role !== 'player');
  $('result').classList.toggle('dice-board', dice);
  $('result').classList.toggle('boggle-board', boggle);
  $('result').classList.toggle('scrabble-board', !dice && !boggle);
  if (!dice) removeDicePreview($('result'));
  if (!boggle) removeBoggle();
  if (boggle) {
    renderBoggle($('result'), state);
  } else if (dice) {
    renderDicePreview($('result'), state, session?.participantId, document.documentElement.lang, session?.hand, () => {
      setMoveMessage('');
      updateTurnButton();
    }, rerollDice);
  } else {
    renderScrabbleBoard();
    const roundInfo = $('scrabbleRoundInfo');
    roundInfo.hidden = state.scrabbleRound == null;
    if (!roundInfo.hidden) {
      const limit = state.roundLimit == null ? '' : ` / ${state.roundLimit}`;
      roundInfo.textContent = `${uiText('Runde', 'Round')} ${state.scrabbleRound}${limit}`;
    }
    renderRemainingTiles(state);
    renderBoardState(state);
    renderRack(placedTiles.length ? rackTiles : (session?.hand?.tiles ?? []));
    bindRackInteraction();
    bindBoardInteraction();
  }
  renderRoomInfo(state); // After the board, because Dice and Boggle show the remaining time there.
  const isLeader = state.participants.some(participant =>
    participant.id === session?.participantId && participant.isLeader);
  updateRulesPanel(state);
  updateRulesToggleLabel();
  iconifyCopyButtons();
  renderPlayerOrderDialog(state);
  updateTurnButton();
  requestAnimationFrame(syncFeedHeight);
  const players = roomPlayersInTurnOrder(state);
  const spectators = state.participants.filter(p => p.role === 'spectator' && p.online);
  players.push(...(state.departedPlayers ?? []).map(player => ({...player, role: 'player', departed: true})));
  $('playersHeading').textContent = uiText('Spieler', 'Players');
  $('spectatorsHeading').textContent = uiText('Zuschauer', 'Spectators');
  keepPlayerDetails(() => {
    $('players').innerHTML = players.length
      ? players
        .map(player => participantMarkup(player, state.scoreTargetPoints))
        .join('')
      : `<li class="empty">${uiText('Keine aktiven Spieler', 'No active players')}</li>`;
    $('spectators').innerHTML = spectators.length
      ? spectators.map(player => participantMarkup(player)).join('')
      : `<li class="empty">${uiText('Keine Zuschauer', 'No spectators')}</li>`;
  });
  document
    .querySelectorAll('[data-remove-npc]')
    .forEach(button => button.addEventListener('click', () => removeNpc(button.dataset.removeNpc)));
  if (isLeader && gameOf(state).supportsNpcs && !tutorialRunning())
    ensureNpcWordCache()
      .then(() => maybeRunNpcTurn(state, isLeader))
      .catch(error => console.warn('[NPC] Wortliste nicht verfügbar', error));
  else {
    npcTurnHandled = null;
    npcWordListCheckedRun = null;
  }
  maybeRunNpcTurn(state, isLeader);
  runBoggleNpcs(state, isLeader);
  markCurrentTurn(players, state);
  markBoggleEndWishes(state);
  showBoggleWordCounts();
  renderFeed(state);
  announceOwnTurn(state); // After the moves of the others.
  renderAdminNotice(state);
  renderGameResults(state);
  updateStartButtons(state);
  applyGeneratedLanguage();
}

function stopPolling() {
  sessionRun++;
  polling = false;
  $('startRulesDialog')?.close();
  if (roomClockTimer) {
    clearInterval(roomClockTimer);
    roomClockTimer = null;
  }
}

function fail(error, run = sessionRun, {moveMessage = null} = {}) {
  if (run !== sessionRun) return;
  const removed = error.message === 'removed_by_leader';
  if (error.status === 401 && !removed && session && Date.now() - lastContact > LOST_PLACE_AFTER_MS) {
    rejoin(session.roomCode, ownParticipant(session));
    return;
  }
  if ([401, 410].includes(error.status) || (session && error.message === 'room_not_found')) {
    stopPolling();
    session = null;
    showLanding();
  }
  if (error.unreachable && !$('room').hidden) setConnected(false);
  if (moveMessage !== null && !$('room').hidden) {
    setMoveMessage(moveMessage);
    return;
  }
  setError(errorText(error), !$('room').hidden);
}

// The message disappears with the next successful heartbeat.
function failPolling(error, run) {
  error.retrying = Boolean(error.unreachable);
  fail(error, run);
  if (run === sessionRun) pollingErrorText = $('error').textContent;
}

function startPolling() {
  const run = ++sessionRun;
  polling = true;
  heartbeat(run);
  pollSignal(run);
}

async function leaveRoom() {
  const current = session;
  const button = $('leave');
  if (!current || button.disabled) return;
  if (!window.confirm(uiText('Möchtest du den Raum wirklich verlassen?', 'Are you sure you want to leave the room?')))
    return;
  button.disabled = true;
  stopPolling();
  const run = sessionRun;
  try {
    await call(`/api/rooms/${current.roomCode}/leave`, {method: 'POST'}, current);
  } catch (error) {
    if (run !== sessionRun) return;
    if (error.status !== 401 && error.status !== 410) {
      fail(error, run);
      if (error.message !== 'leave_pending') startPolling();
      return;
    }
  } finally {
    button.disabled = false;
  }
  if (run === sessionRun) {
    session = null;
    showLanding();
  }
}

// newRoom has the name, the rules and the visibility, if a room is created.
async function enter(path, role, newRoom = {}) {
  ensureRoomControls();
  stopPolling();
  setMoveMessage('');
  setError('', true);
  clearInvalid('name');
  if (!$('name').value.trim()) {
    markInvalid('name');
    setError(errorText(new Error('display_name_required')));
    return;
  }
  if ($('name').value.trim().length > $('name').maxLength) {
    markInvalid('name');
    setError(errorText(new Error('display_name_too_long')));
    return;
  }
  clearInvalid('initials');
  updateAvatarInitials();
  if ($('avatarType').value === 'initials'
    && $('initialsFont').value === 'piqad'
    && !validKlingonInitials($('initials').value.trim())) {
    markInvalid('initials');
    setError(errorText(new Error('initials_invalid')));
    return;
  }
  clearInvalid('gravatarEmail');
  if ($('avatarType').value === 'gravatar' && !$('gravatarEmail').value.trim() && !savedGravatarHash) {
    markInvalid('gravatarEmail');
    setError(errorText(new Error('gravatar_email_required')));
    return;
  }
  try {
    const currentProfile = await profile();
    await saveProfile();
    const body = {profile: currentProfile, role, ...newRoom};
    const nextSession = await call(path, {method: 'POST', body: JSON.stringify(body)}, null);
    const hand = await fetchOwnHand(nextSession);
    markAdminMessagesRead(nextSession.state); // Older messages were not meant for somebody who just comes in.
    openRoom({...nextSession, hand});
    if (role === 'player' && ownRole(nextSession) === 'spectator') {
      setMoveMessage(uiText(
        'Die Partie läuft bereits. Du bist als Zuschauer beigetreten.',
        'The game has already started. You joined as a spectator.'
      ));
    }
  } catch (e) {
    fail(e);
    return false;
  }
}

// The server removes players who were offline for too long. They come back as new participants,
// and as spectators while a game is running.
async function rejoin(roomCode, {profile, role}) {
  stopPolling();
  const run = sessionRun;
  session = null;
  showLanding();
  setError(uiText('Du wirst wieder mit dem Raum verbunden …', 'Reconnecting you to the room …'));
  try {
    const body = JSON.stringify({profile: withManagedProof(profile), role});
    const joined = await call(`/api/rooms/${roomCode}/participants`, {method: 'POST', body}, null);
    const hand = await fetchOwnHand(joined);
    if (run !== sessionRun) return;
    openRoom({...joined, hand});
    setMoveMessage(ownRole(joined) === 'spectator'
      ? uiText('Du warst zu lange offline und bist jetzt Zuschauer.', 'You were offline for too long and are now a spectator.')
      : uiText('Du warst zu lange offline und bist neu beigetreten.', 'You were offline for too long and have joined again.'));
  } catch (error) {
    fail(error, run);
  }
}

function ownParticipant({state, participantId}) {
  return state.participants.find(participant => participant.id === participantId);
}

function ownRole(current) {
  return ownParticipant(current)?.role;
}

async function fetchOwnHand(nextSession) {
  const {gameKey, gameStatus} = nextSession.state;
  const waitingForDice = gameKey === 'dice' && gameStatus === 'waiting';
  return ownRole(nextSession) === 'player' && gameOf(nextSession.state).hasHand && !waitingForDice
    ? call(`/api/rooms/${nextSession.roomCode}/hand`, {}, nextSession)
    : null;
}

function storeSession(current) {
  const {roomCode, participantId, sessionToken} = current;
  const {profile, role} = ownParticipant(current);
  sessionStorage.setItem(SESSION_KEY, JSON.stringify({roomCode, participantId, sessionToken, profile, role}));
}

function openRoom(nextSession) {
  session = nextSession;
  storeSession(nextSession);
  lastContact = Date.now();
  $('setup').hidden = true;
  // For the next time on the landing page.
  $('extraProfile').open = false;
  $('createPrivate').checked = false;
  $('room').hidden = false;
  document.querySelector('main').classList.add('game-room-active');
  setError('');
  startPolling(); // Before show, because it starts a new run and show may start the turn of an NPC in it.
  show(session.state);
  // The button that was used is gone now. Boggle may already have put the focus into its input field.
  if (!$('room').contains(document.activeElement)) $('roomTitle').focus({preventScroll: true});
}

// Returns to the room after a reload. Entering another room in the meantime ends the attempts.
async function resumeSession() {
  const stored = JSON.parse(sessionStorage.getItem(SESSION_KEY));
  if (!stored) return;
  const run = sessionRun;
  setError(uiText('Du wirst wieder mit dem Raum verbunden …', 'Reconnecting you to the room …'));
  let resumed = null;
  while (!resumed) {
    try {
      const state = await call(`/api/rooms/${stored.roomCode}/state`, {}, stored);
      const nextSession = {...stored, state};
      resumed = {...nextSession, hand: await fetchOwnHand(nextSession)};
    } catch (error) {
      if (run !== sessionRun) return;
      const removed = error.message === 'removed_by_leader';
      if (error.status === 401 && !removed) {
        rejoin(stored.roomCode, stored);
        return;
      }
      if (removed || [404, 410].includes(error.status)) {
        sessionStorage.removeItem(SESSION_KEY);
        setError(errorText(error));
        return;
      }
      await new Promise(resolve => setTimeout(resolve, RESUME_INTERVAL_MS));
    }
    if (run !== sessionRun) return;
  }
  openRoom(resumed);
}

async function startRound() {
  if (!session || $('startRound').disabled) return;
  const current = session;
  const run = sessionRun;
  const canStart = () => run === sessionRun && session && session.state.gameId === current.state.gameId &&
    session.state.gameStatus === 'waiting' && canConfigureGame(session.state);
  if (!canStart()) return;
  startRoundRun = run;
  updateStartButtons(current.state);
  try {
    if (!await confirmRulesBeforeStart(current.state, canStart) || !canStart()) return;
    const state = await call(`/api/rooms/${current.roomCode}/start`, {method: 'POST'}, session);
    await applyRoomState(state, run);
    if (run === sessionRun) setError('', true);
  } catch (error) {
    fail(error, run);
  } finally {
    if (startRoundRun === run) startRoundRun = null;
    if (run === sessionRun && session) updateStartButtons(session.state);
  }
}

// The finished leg stays on the board until the leader goes on.
async function startNextLeg() {
  if (!session?.state.diceLegFinished || nextLegRun === sessionRun) return;
  const run = nextLegRun = sessionRun;
  updateLeaderTools(session.state);
  try {
    const state = await call(`/api/rooms/${session.roomCode}/next-leg`, {method: 'POST'}, session);
    await applyRoomState(state, run);
    if (run === sessionRun) setError('', true);
  } catch (error) {
    fail(error, run);
  } finally {
    if (nextLegRun === run) nextLegRun = null;
    if (run === sessionRun && session) updateLeaderTools(session.state);
  }
}

// Makes a public room private and the other way round.
async function toggleRoomVisibility() {
  if (!session || visibilityRun === sessionRun) return;
  const current = session;
  const run = visibilityRun = sessionRun;
  updateLeaderTools(current.state);
  try {
    const body = JSON.stringify({isPrivate: !current.state.isPrivate});
    const state = await call(`/api/rooms/${current.roomCode}/visibility`, {method: 'POST', body}, current);
    await applyRoomState(state, run);
    if (run === sessionRun) setError('', true);
  } catch (error) {
    fail(error, run);
  } finally {
    if (visibilityRun === run) visibilityRun = null;
    if (run === sessionRun && session) updateLeaderTools(session.state);
  }
}

async function endGame() {
  if (!session || session.state?.gameStatus !== 'active') return;
  if (!window.confirm(uiText('Die Partie für alle beenden?', 'End the game for everyone?'))) return;
  const current = session;
  const run = sessionRun;
  const button = $('endGame');
  if (button) button.disabled = true;
  try {
    const state = await call(`/api/rooms/${current.roomCode}/end`, {method: 'POST'}, current);
    await applyRoomState(state, run);
    if (run === sessionRun) setMoveMessage(uiText('Partie manuell beendet', 'Game ended manually'));
  } catch (error) {
    fail(error, run);
    if (button && session?.state?.gameStatus === 'active') button.disabled = false;
  }
}

async function heartbeat(run) {
  const current = session;
  if (!current || !polling || run !== sessionRun || heartbeatPending === run) return;
  heartbeatPending = run;
  try {
    const info = await call(
      `/api/rooms/${current.roomCode}/heartbeat`,
      {method: 'POST'},
      current
    );
    if (run !== sessionRun) return;
    lastContact = Date.now();
    if ([pollingErrorText, errorText(new Error('too_many_requests'))].includes($('error').textContent))
      setError('', true);
    if (info.roomVersion > (current.state?.version ?? 0)) {
      const state = await call(`/api/rooms/${current.roomCode}/state`, {}, current);
      await applyRoomState(state, run);
    }
    if (run !== sessionRun) return;
    boggleWordCounts = info.boggleWordCounts ?? null;
    showBoggleWordCounts();
    setConnected(true);
  } catch (e) {failPolling(e, run);} finally {heartbeatPending = null;}
}

// Runs as long as the page is open and only does something in a room.
function startHeartbeatTimer() {
  const timer = new Worker('js/heartbeat-worker.js');
  timer.onmessage = () => heartbeat(sessionRun);
  timer.postMessage(HEARTBEAT_INTERVAL_MS);
}

async function pollSignal(run) {
  const current = session;
  if (!current || run !== sessionRun) return;
  try {
    const response = await fetch(`${signalBase}/${encodeURIComponent(current.roomCode)}.json`, {cache: 'no-store'})
      .catch(cause => {throw markUnreachable(cause);});
    // The signal of a closed room gets deleted. The API still knows why the room was closed.
    const deleted = response.status === 404;
    if (!deleted && !response.ok) throw markUnreachable(new Error('signal_unavailable'));
    const version = deleted ? null : Number((await response.text()).trim());
    if (run !== sessionRun) return;
    if (deleted || version > (current.state?.version ?? 0)) {
      const state = await call(`/api/rooms/${current.roomCode}/state`, {}, current);
      await applyRoomState(state, run);
    }
  } catch (e) {failPolling(e, run);}
  if (run === sessionRun && session) setTimeout(() => pollSignal(run), SIGNAL_INTERVAL_MS);
}

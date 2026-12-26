// The open room: entering, polling, display, start and end of a game.

let roomClockTimer = null;
let roomTimerDeadlineRequested = null;
let startRoundRun = null;
let connected = null;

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

function renderConnection() {
  if (connected !== null)
    $('connection').textContent = connected ? uiText('verbunden', 'connected') : uiText('Fehler', 'Error');
}

function ensureLeaderActions() {
  if ($('leaderActions')) return;
  const panel = document.querySelector('.room-players');
  if (!panel) return;
  const leaderActions = document.createElement('div');
  leaderActions.id = 'leaderActions';
  leaderActions.className = 'room-leader-actions';
  leaderActions.hidden = true;
  leaderActions.innerHTML = `<h2>${uiText('Spielführung', 'Game management')}</h2>`
    + `<button id="startRound" type="button">${uiText('Partie starten', 'Start game')}</button>`
    + `<button id="startLeaderRematch" type="button" hidden></button>`
    + `<button id="editPlayerOrder" type="button"></button><div class="npc-controls">`
    + `<button id="addNpc" type="button">${uiText('NPC auswählen…', 'Choose NPC…')}</button></div>`
    + `<button id="setStarter" type="button">${uiText('Starterstein setzen', 'Set starter tile')}</button>`
    + `<button id="endGame" type="button">${uiText('Partie beenden', 'End game')}</button>`;
  panel.append(leaderActions);
  $('startRound').addEventListener('click', startRound);
  $('startLeaderRematch').addEventListener('click', startRematch);
  $('editPlayerOrder').addEventListener('click', openPlayerOrder);
  $('addNpc').addEventListener('click', addNpc);
  $('setStarter').addEventListener('click', setStarter);
  $('endGame').addEventListener('click', endGame);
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

function formatDuration(seconds) {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

function redealText({gameKey}) {
  return gameKey === 'dice'
    ? uiText('Würfel neu verteilt', 'Dice redealt')
    : uiText('Steine neu verteilt', 'Tiles redealt');
}

async function applyRoomState(next, run) {
  const current = session;
  if (!current || run !== sessionRun || next.version <= current.state.version) return;
  const isPlayer = next.participants.some(player => player.id === current.participantId && player.role === 'player');
  const newGame = next.gameId !== current.state.gameId || next.gameKey !== current.state.gameKey;
  const newDiceRound = next.gameKey === 'dice' && next.diceRound !== current.state.diceRound;
  const redealt = next.redealSequence != null && next.redealSequence !== current.state.redealSequence;
  const initialHand = !current.hand?.granted && (next.gameKey !== 'dice' || next.diceRound != null);
  const hand = isPlayer && (redealt || (next.gameStatus === 'active' && (newGame || newDiceRound || initialHand)))
    ? await call(`/api/rooms/${current.roomCode}/hand`, {}, current)
    : null;
  if (!session || run !== sessionRun || next.version <= session.state.version) return;
  const previous = session.state;
  if (newGame) {
    discardPendingMove();
    setMoveMessage('');
    feedUnread.history = 0;
  }
  if (redealt && isPlayer && next.redealSequence !== previous.redealSequence) {
    discardPendingMove();
    setMoveMessage(redealText(next));
  }
  const previousTimeouts = new Set((previous.history || [])
    .filter(item => item.type === 'timeout')
    .map(item => item.sequence));
  if (next.gameStatus === 'ended' || (next.history || []).some(item => item.type === 'timeout' &&
    (item.data?.skippedParticipantId ?? item.actorId) === current.participantId && !previousTimeouts.has(item.sequence))) discardPendingMove();
  session = {...session, state: next, hand: hand ?? (newGame ? null : session.hand)};
  show(next);
}

function renderRoomInfo(state) {
  ensureRoomControls();
  renderInitialHandNotice(state);
  const visible = state?.gameKey !== 'dice';
  const left = $('turnInfo');
  const right = $('gameInfo');
  if (!left || !right) return;
  left.hidden = right.hidden = !visible;
  if (!visible) {
    if (roomClockTimer) {
      clearInterval(roomClockTimer);
      roomClockTimer = null;
    }
    return;
  }
  const players = state.participants?.filter(item => item.role === 'player') || [];
  const current = players.find(item => item.id === state.currentTurnParticipantId);
  const ended = state.gameStatus === 'ended';
  const endEvent = ended ? state.history?.findLast(item => item.type === 'game_end') : null;
  const name = current?.displayName
    || (state.gameStatus === 'active'
      ? uiText('noch niemand', 'nobody yet')
      : uiText('Runde noch nicht gestartet', 'Round has not started'));
  const totalDeadline = state.startedAt && state.totalTimeLimitSeconds
    ? new Date(state.startedAt).getTime() + state.totalTimeLimitSeconds * 1000 : 0;
  const render = () => {
    const deadline = state.turnDeadline ? new Date(state.turnDeadline).getTime() : 0;
    const remaining = deadline ? Math.ceil((deadline - Date.now()) / 1000) : 0;
    const expiresAt = Math.min(deadline || Infinity, totalDeadline || Infinity);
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
    const timer = state.gameStatus === 'active' && current && state.turnTimeLimitSeconds > 0 && deadline
      ? `<span class="turn-remaining">· ${formatDuration(remaining)} ${uiText('übrig', 'remaining')}</span>`
      : '';
    left.innerHTML = ended
      ? `<strong class="turn-ended">${escapeHtml(endEvent ? historyLabel(endEvent) : uiText('Partie beendet', 'Game ended'))}</strong>`
      : `<span class="room-info-label">${uiText('Am Zug', 'Current turn')}</span><div class="turn-player">`
        + `<strong>${escapeHtml(name)}</strong>${timer}</div>`;
    const time = endEvent ? new Date(endEvent.createdAt).getTime() : Date.now();
    const elapsed = state.startedAt ? (time - new Date(state.startedAt).getTime()) / 1000 : 0;
    const limit = state.totalTimeLimitSeconds;
    const timeLabel = limit
      ? `${formatDuration(Math.min(elapsed, limit))} / ${formatDuration(limit)}`
      : formatDuration(elapsed);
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

function show(state) {
  ensureRoomControls();
  ensureLeaderActions();
  ensureTurnActions();
  ensureRackControls();
  moveLeaveButtonToHeader();
  ensureRulesCodeDisplay();
  ensureRulesPanel();
  const dice = state.gameKey === 'dice';
  const player = state.participants.find(participant => participant.id === session?.participantId);
  const gameHeader = document.querySelector('.game-room-header');
  if (gameHeader) gameHeader.dataset.gameTitle = dice ? 'SCRABBLE DICE' : 'SCRABBLE';
  $('roomNameDisplay').textContent = state.roomName || state.roomCode;
  $('roomCodeDisplay').textContent = state.roomCode || '';
  $('rulesCodeDisplay').textContent = state.rulesCode || '';
  updatePageNavigation();
  renderRoomInfo(state);
  document.querySelector('label[for="rackSort"]').hidden = $('rackSort').hidden = dice;
  document.querySelector('.rack-slots').hidden = dice;
  $('checkTurn').hidden = $('endTurn').hidden = dice && player?.role !== 'player';
  $('result').classList.toggle('dice-board', dice);
  if (dice) {
    $('result').classList.remove('scrabble-board');
    renderDicePreview($('result'), state, session?.participantId, document.documentElement.lang, session?.hand, () => {
      setMoveMessage('');
      updateTurnButton();
    }, rerollDice);
  } else {
    removeDicePreview($('result'));
    $('result').classList.add('scrabble-board');
    renderScrabbleBoard();
    const roundInfo = $('scrabbleRoundInfo');
    roundInfo.hidden = state.scrabbleRound == null;
    if (!roundInfo.hidden)
      roundInfo.textContent = `${uiText('Runde', 'Round')} ${state.scrabbleRound}${state.roundLimit == null ? '' : ` / ${state.roundLimit}`}`;
    renderRemainingTiles(state);
    renderBoardState(state);
    renderRack(placedTiles.length ? rackTiles : (session?.hand?.tiles ?? []));
    bindRackInteraction();
    bindBoardInteraction();
  }
  const isLeader = state.participants.some(participant =>
    participant.id === session?.participantId && participant.isLeader);
  updateRulesPanel(state);
  updateRulesToggleLabel();
  iconifyCopyButtons();
  $('leaderActions').hidden = !isLeader;
  $('editPlayerOrder').textContent = uiText('Spieler-Reihenfolge', 'Player order');
  $('editPlayerOrder').disabled = !canConfigureGame(state);
  renderPlayerOrderDialog(state);
  $('startRound').hidden = state.gameStatus === 'ended';
  updateStartRoundButton(state);
  const starterSet = (state.boardTiles || []).some(tile => tile.isStarter);
  $('setStarter').hidden = dice;
  $('setStarter').textContent = uiText(
    (state.starter ? 'Starterstein ändern' : 'Starterstein setzen'),
    (state.starter ? 'Change starter tile' : 'Set starter tile')
  );
  $('setStarter').disabled = !['waiting', 'ended'].includes(state.gameStatus)
    || (state.gameStatus === 'waiting' && starterSet);
  $('endGame').disabled = state.gameStatus !== 'active';
  updateTurnButton();
  requestAnimationFrame(syncFeedHeight);
  const players = roomPlayersInTurnOrder(state);
  const spectators = state.participants.filter(p => p.role === 'spectator' && p.online);
  players.push(...(state.departedPlayers ?? []).map(player => ({...player, role: 'player', departed: true})));
  $('playersHeading').textContent = uiText('Spieler', 'Players');
  $('spectatorsHeading').textContent = uiText('Zuschauer', 'Spectators');
  $('players').innerHTML = players.length
    ? players
      .map(player => participantMarkup(player, state.gameKey === 'scrabble' ? state.scoreTargetPoints : null))
      .join('')
    : `<li class="empty">${uiText('Keine aktiven Spieler', 'No active players')}</li>`;
  $('spectators').innerHTML = spectators.length
    ? spectators.map(player => participantMarkup(player)).join('')
    : `<li class="empty">${uiText('Keine Zuschauer', 'No spectators')}</li>`;
  document
    .querySelectorAll('[data-remove-npc]')
    .forEach(button => button.addEventListener('click', () => removeNpc(button.dataset.removeNpc)));
  $('addNpc').hidden = state.gameKey !== 'scrabble' || !['waiting', 'ended'].includes(state.gameStatus);
  $('addNpc').disabled = state.participants.filter(item => item.role === 'player' && item.online).length >= 6;
  if (isLeader)
    ensureNpcWordCache()
      .then(() => maybeRunNpcTurn(state, isLeader))
      .catch(error => console.warn('[NPC] Wortliste nicht verfügbar', error));
  else {
    npcTurnHandled = null;
    npcWordListCheckedRun = null;
  }
  maybeRunNpcTurn(state, isLeader);
  markCurrentTurn(players, state);
  renderFeed(state);
  renderGameResults(state);
  updateRematchButtons(state);
  applyGeneratedLanguage();
}

function stopPolling() {
  sessionRun++;
  $('startRulesDialog')?.close();
  if (roomClockTimer) {
    clearInterval(roomClockTimer);
    roomClockTimer = null;
  }
}

function fail(error, run = sessionRun, {moveMessage = null} = {}) {
  if (run !== sessionRun) return;
  if (error.status === 401 || error.status === 410) {
    stopPolling();
    session = null;
    showLanding();
  }
  if (moveMessage !== null && !$('room').hidden) {
    setMoveMessage(moveMessage);
    return;
  }
  setError(errorText(error), !$('room').hidden);
  if (!$('room').hidden) setConnected(false);
}

function startPolling() {
  const run = ++sessionRun;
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

async function enter(path, role, roomName = '') {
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
  try {
    const currentProfile = await profile();
    saveProfile(currentProfile);
    const body = {profile: currentProfile, role};
    if (path === '/api/rooms') {
      body.roomName = roomName;
      body.rulesCode = $('rulesCode').value.trim();
    }
    const nextSession = await call(path, {method: 'POST', body: JSON.stringify(body)}, null);
    const joinedRole = nextSession.state.participants.find(participant => participant.id === nextSession.participantId)?.role;
    const waitingForDice = nextSession.state.gameKey === 'dice' && nextSession.state.gameStatus === 'waiting';
    const hand = joinedRole === 'player' && !waitingForDice
      ? await call(`/api/rooms/${nextSession.roomCode}/hand`, {}, nextSession)
      : null;
    session = {...nextSession, hand};
    $('setup').hidden = true;
    $('room').hidden = false;
    document.querySelector('main').classList.add('game-room-active');
    setError('');
    show(session.state);
    if (role === 'player' && joinedRole === 'spectator') {
      setMoveMessage(uiText(
        'Die Partie läuft bereits. Du bist als Zuschauer beigetreten.',
        'The game has already started. You joined as a spectator.'
      ));
    }
    startPolling();
  } catch (e) {
    fail(e);
    return false;
  }
}

function updateStartRoundButton(state) {
  $('startRound').disabled = state?.gameStatus !== 'waiting'
    || startRoundRun === sessionRun
    || rulesSaveRun === sessionRun;
}

async function startRound() {
  if (!session || $('startRound').disabled) return;
  const current = session;
  const run = sessionRun;
  const canStart = () => run === sessionRun && session && session.state.gameId === current.state.gameId &&
    session.state.gameStatus === 'waiting' && canConfigureGame(session.state);
  if (!canStart()) return;
  startRoundRun = run;
  updateStartRoundButton(current.state);
  try {
    if (!await confirmRulesBeforeStart(current.state, canStart) || !canStart()) return;
    const state = await call(`/api/rooms/${current.roomCode}/start`, {method: 'POST'}, session);
    await applyRoomState(state, run);
    if (run === sessionRun) setError('', true);
  } catch (error) {
    if (run !== sessionRun) return;
    if (current.state.gameKey === 'dice' && error.message === 'game_not_ready') {
      setError(uiText('Der Dice-Partiestart ist auf dem verbundenen Server noch nicht verfügbar.',
        'Starting Scrabble Dice is not available on the connected server yet.'), true);
      return;
    }
    fail(error, run);
  } finally {
    if (startRoundRun === run) startRoundRun = null;
    if (run === sessionRun) updateStartRoundButton(session?.state);
  }
}

async function endGame() {
  if (!session || session.state?.gameStatus !== 'active') return;
  if (!window.confirm(uiText('Die Partie für alle beenden?', 'End the game for everyone?'))) return;
  const button = $('endGame');
  if (button) button.disabled = true;
  try {
    const state = await call(`/api/rooms/${session.roomCode}/end`, {method: 'POST'}, session);
    discardPendingMove();
    session = {...session, state};
    setMoveMessage(uiText('Partie manuell beendet', 'Game ended manually'));
    show(state);
  } catch (error) {
    fail(error);
    if (session?.state?.gameStatus === 'active') button.disabled = false;
  }
}

async function heartbeat(run) {
  const current = session;
  if (!current || run !== sessionRun) return;
  try {
    const info = await call(
      `/api/rooms/${current.roomCode}/heartbeat`,
      {
        method: 'POST',
        body: JSON.stringify({
          roomVersion: current.state?.version ?? 0,
          clientVersion: window.APP_REVISION || 'unknown'
        })
      },
      current
    );
    if (run !== sessionRun) return;
    if (info.roomVersion > (current.state?.version ?? 0)) {
      const state = await call(`/api/rooms/${current.roomCode}/state`, {}, current);
      await applyRoomState(state, run);
    }
    if (run !== sessionRun) return;
    setConnected(true);
  } catch (e) {fail(e, run);}
  if (run === sessionRun && session) setTimeout(() => heartbeat(run), HEARTBEAT_INTERVAL_MS);
}

async function pollSignal(run) {
  const current = session;
  if (!current || run !== sessionRun) return;
  try {
    const response = await fetch(`${signalBase}/${encodeURIComponent(current.roomCode)}.json`, {cache: 'no-store'});
    if (response.status === 404) {
      const error = new Error('room_not_found');
      error.status = 410;
      throw error;
    }
    if (!response.ok) throw new Error('signal_unavailable');
    const version = Number((await response.text()).trim());
    if (run !== sessionRun) return;
    if (version > (current.state?.version ?? 0)) {
      const state = await call(`/api/rooms/${current.roomCode}/state`, {}, current);
      await applyRoomState(state, run);
    }
  } catch (e) {fail(e, run);}
  if (run === sessionRun && session) setTimeout(() => pollSignal(run), SIGNAL_INTERVAL_MS);
}

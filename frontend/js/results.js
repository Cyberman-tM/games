// Final standings and rematch.

let rematchRequest = null;

function ensureGameResults() {
  const board = $('result');
  const frame = document.createElement('div');
  frame.className = 'game-board-frame';
  board.before(frame);
  frame.append(board);

  const panel = document.createElement('section');
  panel.id = 'gameResults';
  panel.className = 'game-results';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-labelledby', 'gameResultsTitle');
  panel.innerHTML = `
    <div class="game-results-header">
      <h2 id="gameResultsTitle" tabindex="-1"></h2>
      <button id="closeGameResults" type="button">×</button>
    </div>
    <ol class="game-results-standings"></ol>
    <button id="startRematch" type="button"></button>
    <p id="rematchError" role="alert"></p>`;
  frame.append(panel);

  const reopen = document.createElement('button');
  reopen.type = 'button';
  reopen.id = 'showGameResults';
  reopen.setAttribute('aria-controls', panel.id);
  document.querySelector('.game-actions').append(reopen);

  let drag = null;
  function move(left, top) {
    panel.style.setProperty('--result-x', `${left}px`);
    panel.style.setProperty('--result-y', `${top}px`);
  }
  const handle = panel.querySelector('.game-results-header');
  handle.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || event.target.closest('button')) return;
    event.preventDefault();
    drag = {
      id: event.pointerId, startX: event.clientX, startY: event.clientY, bounds: panel.getBoundingClientRect(),
      x: parseFloat(panel.style.getPropertyValue('--result-x')) || 0,
      y: parseFloat(panel.style.getPropertyValue('--result-y')) || 0
    };
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const dx = Math.min(innerWidth - drag.bounds.right, Math.max(-drag.bounds.left, event.clientX - drag.startX));
    const dy = Math.min(innerHeight - drag.bounds.bottom, Math.max(-drag.bounds.top, event.clientY - drag.startY));
    move(drag.x + dx, drag.y + dy);
  });
  handle.addEventListener('lostpointercapture', () => {drag = null;});

  const close = () => {
    panel.hidden = true;
    reopen.hidden = false;
    reopen.focus();
  };
  $('closeGameResults').addEventListener('click', close);
  panel.addEventListener('keydown', event => {if (event.key === 'Escape') close();});
  reopen.addEventListener('click', () => {
    panel.hidden = false;
    reopen.hidden = true;
    move(0, 0);
    $('gameResultsTitle').focus();
  });
  $('startRematch').addEventListener('click', startRematch);
  return panel;
}

function renderGameResults(state) {
  const ended = state.gameStatus === 'ended';
  const panel = $('gameResults') ?? (ended ? ensureGameResults() : null);
  if (!panel) return;
  const game = JSON.stringify([state.roomCode, state.gameId]);
  const reopen = $('showGameResults');
  if (!ended) {
    panel.hidden = reopen.hidden = true;
    delete panel.dataset.game;
    return;
  }
  if (panel.dataset.game !== game) {
    panel.dataset.game = game;
    panel.hidden = false;
    panel.style.removeProperty('--result-x');
    panel.style.removeProperty('--result-y');
    $('rematchError').textContent = '';
  }
  const end = state.history?.findLast(event => event.type === 'game_end');
  const departedPlayers = state.departedPlayers ?? [];
  const departedIds = new Set(departedPlayers.map(player => player.id));
  const standings = [...(state.finalStandings ?? end?.data?.standings ?? [
    ...state.participants.filter(player => player.role === 'player'),
    ...departedPlayers.map(player => ({...player, departed: true}))
  ])]
    .sort((a, b) => b.totalPoints - a.totalPoints || a.displayName.localeCompare(b.displayName));
  const winners = standings.filter(player => player.totalPoints === standings[0].totalPoints);
  const names = new Intl.ListFormat(document.documentElement.lang).format(winners.map(player => player.displayName));
  const title = $('gameResultsTitle');
  title.textContent = winners.length === 1 ? uiText(`Sieger ist ${names}`, `Winner: ${names}`)
    : winners.length ? uiText(`Gleichstand: ${names}`, `Tie: ${names}`) : uiText('Partie beendet', 'Game ended');

  let rank = 0;
  panel.querySelector('ol').replaceChildren(...standings.map((player, index) => {
    if (index === 0 || player.totalPoints !== standings[index - 1].totalPoints) rank = index + 1;
    const row = document.createElement('li');
    row.value = rank;
    const name = document.createElement('span');
    name.textContent = player.displayName;
    if (player.departed || departedIds.has(player.participantId))
      name.insertAdjacentHTML('beforeend', offlinePlayerMarkup());
    const points = document.createElement('strong');
    points.textContent = pointsText(player.totalPoints);
    const details = document.createElement('div');
    details.append(name, points);
    row.append(details);
    return row;
  }));
  $('closeGameResults').setAttribute('aria-label', uiText('Ergebnis schließen', 'Close results'));
  reopen.textContent = uiText('Ergebnis anzeigen', 'Show results');
  reopen.hidden = !panel.hidden;
}

function updateRematchButtons(state) {
  const isLeader = state.participants.some(player => player.id === session?.participantId && player.isLeader);
  const available = state.gameStatus === 'ended' && isLeader;
  const pending = rematchRequest?.run === sessionRun && rematchRequest.gameId === state.gameId;
  for (const id of ['startRematch', 'startLeaderRematch']) {
    const button = $(id);
    if (!button) continue;
    button.textContent = uiText('Neue Partie starten', 'Start new game');
    button.hidden = !available;
    button.disabled = !available || pending || rulesSaveRun === sessionRun;
  }
}

async function startRematch() {
  const current = session;
  const run = sessionRun;
  if (!current || current.state.gameStatus !== 'ended' || rulesSaveRun === run ||
    !current.state.participants.some(player => player.id === current.participantId && player.isLeader)) return;
  const {gameId} = current.state;
  if (rematchRequest?.run === run && rematchRequest.gameId === gameId) return;
  const request = rematchRequest = {run, gameId};
  updateRematchButtons(current.state);
  if ($('rematchError')) $('rematchError').textContent = '';
  setError('', true);
  try {
    const canStart = () => run === sessionRun && session && session.state.gameId === gameId &&
      session.state.gameStatus === 'ended' && canConfigureGame(session.state);
    if (!await confirmRulesBeforeStart(current.state, canStart) || !canStart()) return;
    const state = await call(`/api/rooms/${current.roomCode}/rematch`, {
      method: 'POST',
      body: JSON.stringify({gameId})
    }, session);
    await applyRoomState(state, run);
  } catch (error) {
    if (run !== sessionRun || session?.state.gameId !== gameId) return;
    if (error.status === 401 || error.status === 410) fail(error, run);
    else if ($('gameResults')?.hidden === false) $('rematchError').textContent = errorText(error);
    else setError(errorText(error), true);
  } finally {
    if (rematchRequest === request) rematchRequest = null;
    if (run === sessionRun && session) updateRematchButtons(session.state);
  }
}

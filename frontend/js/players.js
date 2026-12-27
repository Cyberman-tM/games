// Player list, turn order and participant cards.

let playerOrderDraft = null;

function roomPlayersInTurnOrder(state) {
  const positions = new Map((state.playerOrder ?? []).map((id, index) => [id, index]));
  const last = Number.MAX_SAFE_INTEGER;
  return state.participants.filter(player => player.role === 'player')
    .sort((a, b) => (positions.get(a.id) ?? last) - (positions.get(b.id) ?? last));
}

function openPlayerOrder() {
  const state = session?.state;
  if (!state || !canConfigureGame(state)) return;
  const dialog = $('playerOrderDialog') ?? createPlayerOrderDialog();
  playerOrderDraft = {
    gameId: state.gameId,
    run: sessionRun,
    ids: roomPlayersInTurnOrder(state).map(player => player.id)
  };
  $('playerOrderTitle').textContent = uiText('Spieler-Reihenfolge', 'Player order');
  $('playerOrderError').textContent = '';
  dialog.showModal();
  renderPlayerOrderDialog(state);
}

function createPlayerOrderDialog() {
  const dialog = document.createElement('dialog');
  dialog.id = 'playerOrderDialog';
  dialog.className = 'player-order-dialog';
  dialog.setAttribute('aria-labelledby', 'playerOrderTitle');
  dialog.innerHTML = `
    <h2 id="playerOrderTitle"></h2>
    <div class="player-order-tools">
      <button id="shufflePlayerOrder" type="button"></button>
      <button id="sortPlayerOrder" type="button"></button>
    </div>
    <ol id="playerOrderList"></ol>
    <p id="playerOrderError" role="alert"></p>
    <footer>
      <button id="savePlayerOrder" type="button"></button>
      <button id="closePlayerOrder" type="button"></button>
    </footer>`;
  document.body.append(dialog);
  const list = $('playerOrderList');
  let dragged = null;
  let dropTarget = null;
  function clearDropTarget() {
    dropTarget?.classList.remove('player-order-drop-target');
    dropTarget = null;
  }
  function movePlayer(id, target) {
    const ids = playerOrderDraft.ids;
    const index = ids.indexOf(id);
    if (index < 0 || target < 0 || target >= ids.length || index === target) return;
    const [player] = ids.splice(index, 1);
    ids.splice(target, 0, player);
    renderPlayerOrderDialog(session.state);
  }
  list.addEventListener('dragstart', event => {
    const row = event.target.closest('li[data-player-id]');
    if (!row?.draggable) return;
    dragged = row.dataset.playerId;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', dragged);
  });
  list.addEventListener('dragover', event => {
    const row = event.target.closest('li[data-player-id]');
    if (!dragged || !row || playerOrderDraft?.pending) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (dropTarget !== row) {
      clearDropTarget();
      dropTarget = row;
      row.classList.add('player-order-drop-target');
    }
  });
  list.addEventListener('drop', event => {
    const row = event.target.closest('li[data-player-id]');
    if (!dragged || !row || playerOrderDraft?.pending) return;
    event.preventDefault();
    movePlayer(dragged, playerOrderDraft.ids.indexOf(row.dataset.playerId));
    clearDropTarget();
    dragged = null;
  });
  list.addEventListener('dragend', () => {
    clearDropTarget();
    dragged = null;
  });
  list.addEventListener('click', event => {
    const button = event.target.closest('[data-step]');
    if (!button || !playerOrderDraft || playerOrderDraft.pending) return;
    const id = button.closest('li').dataset.playerId;
    const step = Number(button.dataset.step);
    movePlayer(id, playerOrderDraft.ids.indexOf(id) + step);
    const row = [...list.children].find(entry => entry.dataset.playerId === id);
    (row?.querySelector(`[data-step="${step}"]:enabled`) ?? row?.querySelector('button:enabled'))?.focus();
  });
  $('shufflePlayerOrder').addEventListener('click', () => {
    const {ids} = playerOrderDraft;
    for (let index = ids.length - 1; index > 0; index--) {
      const peer = Math.floor(Math.random() * (index + 1));
      [ids[index], ids[peer]] = [ids[peer], ids[index]];
    }
    renderPlayerOrderDialog(session.state);
  });
  $('sortPlayerOrder').addEventListener('click', () => {
    const names = new Map(roomPlayersInTurnOrder(session.state).map(player => [player.id, player.displayName]));
    const collator = new Intl.Collator(document.documentElement.lang, {sensitivity: 'base', numeric: true});
    playerOrderDraft.ids.sort((a, b) => collator.compare(names.get(a), names.get(b)));
    renderPlayerOrderDialog(session.state);
  });
  $('savePlayerOrder').addEventListener('click', savePlayerOrder);
  $('closePlayerOrder').addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => {if (playerOrderDraft?.pending) event.preventDefault();});
  dialog.addEventListener('close', () => {if (!dialog.open) playerOrderDraft = null;});
  return dialog;
}

function renderPlayerOrderDialog(state) {
  const dialog = $('playerOrderDialog');
  if (!dialog?.open) return;
  const draft = playerOrderDraft;
  if (!draft || draft.run !== sessionRun || draft.gameId !== state.gameId || !canConfigureGame(state)) {
    dialog.close();
    return;
  }
  const players = new Map(roomPlayersInTurnOrder(state).map(player => [player.id, player]));
  draft.ids = [...new Set([...draft.ids.filter(id => players.has(id)), ...players.keys()])];
  const list = $('playerOrderList');
  const pending = draft.pending === true;
  $('playerOrderTitle').textContent = uiText('Spieler-Reihenfolge', 'Player order');
  $('shufflePlayerOrder').textContent = uiText('Zufällig', 'Shuffle');
  $('sortPlayerOrder').textContent = uiText('Nach Name', 'By name');
  $('savePlayerOrder').textContent = uiText('Speichern', 'Save');
  $('closePlayerOrder').textContent = uiText('Schließen', 'Close');
  $('shufflePlayerOrder').disabled = $('sortPlayerOrder').disabled = pending || draft.ids.length < 2;
  $('savePlayerOrder').disabled = pending;
  $('closePlayerOrder').disabled = pending;
  const renderKey = JSON.stringify([
    pending,
    document.documentElement.lang,
    draft.ids.map(id => [id, players.get(id).displayName])
  ]);
  if (list.dataset.renderKey === renderKey) return;
  list.dataset.renderKey = renderKey;
  list.replaceChildren(...draft.ids.map((id, index) => {
    const name = players.get(id).displayName;
    const row = document.createElement('li');
    row.dataset.playerId = id;
    row.draggable = !pending && draft.ids.length > 1;
    const content = document.createElement('div');
    const label = document.createElement('span');
    label.textContent = name;
    content.append(label);
    for (const step of [-1, 1]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.step = step;
      button.textContent = step < 0 ? '↑' : '↓';
      button.setAttribute('aria-label', step < 0 ? uiText(`${name} nach oben`, `Move ${name} up`) :
        uiText(`${name} nach unten`, `Move ${name} down`));
      button.disabled = pending || index + step < 0 || index + step >= draft.ids.length;
      content.append(button);
    }
    row.append(content);
    return row;
  }));
}

async function savePlayerOrder() {
  const draft = playerOrderDraft;
  const current = session;
  if (!current || !draft || draft.pending || !canConfigureGame(current.state)) return;
  draft.pending = true;
  $('playerOrderError').textContent = '';
  renderPlayerOrderDialog(current.state);
  try {
    const state = await call(`/api/rooms/${current.roomCode}/player-order`, {
      method: 'POST',
      body: JSON.stringify({gameId: draft.gameId, playerIds: draft.ids})
    }, current);
    await applyRoomState(state, draft.run);
    if (draft === playerOrderDraft) $('playerOrderDialog').close();
  } catch (error) {
    if (draft.run !== sessionRun || draft !== playerOrderDraft) return;
    if (error.status === 401 || error.status === 410) {
      $('playerOrderDialog').close();
      fail(error, draft.run);
      return;
    }
    $('playerOrderError').textContent = errorText(error);
    if (error.status === 409) {
      await call(`/api/rooms/${current.roomCode}/state`, {}, current)
        .then(state => applyRoomState(state, draft.run)).catch(() => {});
    }
  } finally {
    draft.pending = false;
    if (draft === playerOrderDraft && session) renderPlayerOrderDialog(session.state);
  }
}

const languageFlags = {de: 'assets/language-de.png', en: 'assets/language-en.png', tlh: 'assets/language-tlh.svg'};

function flag(code, language = false) {
  const raw = String(code || '').trim().toLowerCase();
  const url = language
    ? (Object.hasOwn(languageFlags, raw) ? languageFlags[raw] : null)
    : (/^[a-z]{2}$/.test(raw) ? `https://flagcdn.com/w40/${raw}.png` : null);
  if (!url) return '';
  const label = escapeHtml(language
    ? uiText(`Sprache ${code}`, `Language ${code}`)
    : uiText(`Land ${raw.toUpperCase()}`, `Country ${raw.toUpperCase()}`));
  return `<span class="participant-flag" role="img" aria-label="${label}" title="${label}">`
    + `<img class="language-flag" src="${url}" alt="${label}"></span>`;
}

function offlinePlayerMarkup() {
  return '<span class="participant-offline">Offline</span>';
}

// Someone who dropped out of the game may still be in the room, as a spectator or again as a player.
function departedPlayerMarkup(id) {
  const role = session?.state.participants.find(participant => participant.id === id)?.role;
  if (role === 'player') return '';
  return role === 'spectator'
    ? `<span class="participant-offline">${uiText('Zuschauer', 'Spectator')}</span>`
    : offlinePlayerMarkup();
}

// Buttons for the leader in the details of another person.
function manageParticipantMarkup(p) {
  const id = escapeHtml(p.id);
  const locked = p.role === 'spectator' && session.state.gameStatus === 'active';
  const lockedHint = uiText('Erst nach Partieende möglich', 'Only possible after the game');
  const [role, label] = p.role === 'player'
    ? ['spectator', uiText('Zum Zuschauer machen', 'Make spectator')]
    : ['player', uiText('Zum Spieler machen', 'Make player')];
  return `<button type="button" class="leader-transfer" data-change-role="${role}" data-participant="${id}"`
    + `${locked ? ` disabled title="${lockedHint}"` : ''}>${label}</button>`
    + `<button type="button" class="leader-transfer" data-remove-participant data-participant="${id}">`
    + `${uiText('Aus dem Raum entfernen', 'Remove from room')}</button>`;
}

async function manageParticipant(button) {
  const current = session;
  const run = sessionRun;
  const participant = current?.state.participants.find(item => item.id === button.dataset.participant);
  if (!participant) return;
  const name = participant.displayName;
  const role = button.dataset.changeRole;
  const dropsOut = participant.role === 'player' && current.state.gameStatus === 'active';
  const consequence = dropsOut
    ? uiText(' Die laufende Partie ist dann für diese Person vorbei.', ' The current game is then over for them.')
    : '';
  const question = role
    ? uiText(`${name} zum Zuschauer machen?`, `Make ${name} a spectator?`)
    : uiText(`${name} aus dem Raum entfernen?`, `Remove ${name} from the room?`);
  if ((!role || dropsOut) && !window.confirm(question + consequence)) return;
  button.disabled = true;
  const path = `/api/rooms/${current.roomCode}/participants/${encodeURIComponent(participant.id)}`;
  try {
    const state = role
      ? await call(`${path}/role`, {method: 'POST', body: JSON.stringify({role})}, current)
      : await call(path, {method: 'DELETE'}, current);
    await applyRoomState(state, run);
    if (run === sessionRun) setError('', true);
  } catch (error) {
    button.disabled = false;
    fail(error, run);
  }
}

function participantMarkup(p, scoreTarget) {
  const profile = p.profile || {};
  const avatar = avatarMarkup(profile);
  const languageCode = profile.language === 'tlh' ? 'tlh' : String(profile.language || '').toUpperCase();
  const language = profile.language
    ? `<span class="participant-language" title="${uiText('Kommunikationssprache', 'Communication language')}: ${escapeHtml(languageCode)}">${escapeHtml(languageCode)}</span>`
    : '';
  const languageNames = {
    de: uiText('Deutsch', 'German'),
    en: uiText('Englisch', 'English'),
    tlh: uiText('Klingonisch', 'Klingon')
  };
  const languageKey = languageCode.toLowerCase();
  const languageName = Object.hasOwn(languageNames, languageKey) ? languageNames[languageKey] : languageCode;
  const languageFlag = flag(languageKey, true);
  const spokenLanguage = languageName
    ? `<span class="participant-spoken-language">${uiText('Spricht', 'Speaks')} ${escapeHtml(languageName)}${languageFlag ? ` <span aria-hidden="true">${languageFlag}</span>` : ''}</span>`
    : '';
  const currentPoints = p.totalPoints ?? 0;
  const lastWordPoints = p.lastWordPoints ?? 0;
  const hasTarget = scoreTarget > 0;
  const total = `<span title="${uiText('Punkte insgesamt', 'Total points')}">${numberText(currentPoints)}</span>`;
  const detail = hasTarget
    ? `<span title="${uiText('Punkteziel', 'Score target')}">/ ${escapeHtml(scoreTarget)}</span>`
    : `<span aria-hidden="true">·</span>`
      + `<span title="${uiText('Punkte im letzten Wortzug', 'Points last word turn')}">${escapeHtml(lastWordPoints)}</span>`;
  const points = p.role === 'player'
    ? `<span class="participant-points${hasTarget ? ' participant-points-target' : ''}" data-points-label="${uiText('Punkte:', 'Points:')}">${total}${detail}</span>`
    : '';
  const systemBadge = p.isSystem ? '<span class="participant-system-badge">System</span>' : '';
  const country = flag(profile.country) || '<span>–</span>';
  const largeAvatar = avatar || '<span class="participant-placeholder" aria-hidden="true"></span>';
  const profileDetails = p.isSystem
    ? `<span>${uiText('Meldet automatische Spielereignisse.', 'Reports automatic game events.')}</span>`
    : `<span>${uiText('Will sprechen', 'Wants to speak')}: ${escapeHtml(languageName || '–')}</span>`
      + `<span>${uiText('Land', 'Country')}: ${country}</span>${p.role === 'player'
      ? `<span>${uiText('Punkte aktuell', 'Current score')}: ${escapeHtml(currentPoints)}</span>`
        + `<span>${uiText('Letzter Wortzug', 'Last word turn')}: ${escapeHtml(lastWordPoints)}</span>`
      : ''}`;
  const currentIsLeader = session?.state?.participants?.some(item => item.id === session.participantId && item.isLeader);
  const transfer = currentIsLeader && p.role === 'player' && !p.isNpc && p.online && !p.isLeader && !p.departed
    ? `<button type="button" class="leader-transfer" data-transfer-leader="${escapeHtml(p.id)}">${uiText('Anführer übertragen', 'Make leader')}</button>`
    : '';
  const removeNpc = currentIsLeader && p.isNpc && ['waiting', 'ended'].includes(session?.state?.gameStatus)
    ? `<button type="button" class="leader-transfer" data-remove-npc="${escapeHtml(p.id)}">${uiText('NPC entfernen', 'Remove NPC')}</button>` : '';
  const manageable = currentIsLeader && !p.isLeader && !p.isNpc && !p.isSystem && !p.departed;
  const manage = manageable ? manageParticipantMarkup(p) : '';
  const name = escapeHtml(p.displayName);
  const labelledName = p.isNpc ? `<span class="participant-npc-label">(NPC)</span> ${name}` : name;
  const avatarSlot = `<span class="participant-summary-avatar${avatar && p.isLeader ? ' leader-avatar-frame' : ''}">${avatar}</span>`;
  const offline = p.departed ? departedPlayerMarkup(p.id) : p.online ? '' : offlinePlayerMarkup();
  const nameLine = `<span class="participant-name" title="${name}">${labelledName}</span>`;
  // Keep the player name full-width; reserve the avatar column only for metadata.
  const summary = p.role === 'player'
    ? `<span class="participant-summary-content participant-player-summary">${nameLine}`
      + `<span class="participant-player-status">${avatarSlot}<span class="participant-player-meta">`
      + `<span class="participant-turn-status">${offline}</span>${spokenLanguage}${points}</span></span></span>`
    : `<span class="participant-summary-content">${avatarSlot}<span class="participant-summary-text">`
      + `<span class="participant-first-line">${nameLine}${systemBadge}${language}${offline}</span></span></span>`;
  const npcDifficulty = {
    easy: uiText('Anfänger', 'Beginner'),
    medium: uiText('Fortgeschritten', 'Advanced'),
    strong: uiText('Experte', 'Expert')
  }[p.npcDifficulty]
    || uiText('Anfänger', 'Beginner');
  const popup = `<div class="participant-popup"><div class="participant-popup-avatar">${largeAvatar}</div>`
    + `<div class="participant-popup-details">`
    + `<strong>${labelledName}</strong>${profileDetails}`
    + `${p.isNpc ? `<span>${uiText('Stärke', 'Skill')}: ${escapeHtml(npcDifficulty)}</span>` : ''}${transfer}${manage}${removeNpc}</div></div>`;
  return `<li class="participant-row participant-${escapeHtml(p.role)}"><details class="participant-details">`
    + `<summary>${summary}</summary>${popup}</details></li>`;
}

function markCurrentTurn(players, state) {
  if (state.gameStatus !== 'active') return;
  const activePlayers = state.participants.filter(player => player.role === 'player');
  const currentId = state.currentTurnParticipantId ||
    (state.gameKey !== 'dice' && activePlayers.length === 1 ? activePlayers[0].id : null);
  document.querySelectorAll('#players .participant-row').forEach((row, index) => {
    if (players[index]?.departed || players[index]?.id !== currentId) return;
    row.classList.add('participant-current-turn');
    const status = row.querySelector('.participant-turn-status');
    status?.insertAdjacentHTML('afterbegin', `<span class="current-turn-badge">${uiText('Am Zug', 'Current turn')}</span>`);
  });
}

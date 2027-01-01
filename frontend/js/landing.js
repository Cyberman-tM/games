// Landing page: room list and change history.

let roomListTimer = null;
let landingChangelog = [];

// The tutorial and the replay use the room view for themselves.
// Somebody who is in a room or on the way back into it must not lose the place there.
function hasNoRoom() {return !session && !sessionStorage.getItem(SESSION_KEY);}

// Called when the room was left or no longer accepts the session.
function showLanding() {
  sessionStorage.removeItem(SESSION_KEY);
  if ($('playerOrderDialog')?.open) $('playerOrderDialog').close();
  $('roomQrDialog')?.close();
  clearTileSelection();
  placedTiles = [];
  rackTiles = [];
  setMoveMessage('');
  document.querySelectorAll('#result .board-cell .rack-tile').forEach(tile => tile.remove());
  const rulesPanel = $('rulesPanel');
  if (rulesPanel) rulesPanel.hidden = true;
  hideRulesInfo();
  const wasInRoom = !$('room').hidden;
  $('setup').hidden = false;
  $('room').hidden = true;
  $('roomName').value = '';
  $('joinRoomCode').value = '';
  document.querySelector('main').classList.remove('game-room-active');
  updatePageNavigation();
  if (wasInRoom) $('pageTitle').focus({preventScroll: true});
  setError('', false);
  setError('', true);
  loadRooms();
}

async function loadRooms() {
  try {
    const rooms = await call('/api/rooms', {}, null);
    $('roomCount').textContent = rooms.length === 1
      ? uiText('1 offener Raum', '1 open room')
      : uiText(`${rooms.length} offene Räume`, `${rooms.length} open rooms`);
    $('roomList').innerHTML = rooms.length ? rooms.map(room => {
      const code = escapeHtml(room.roomCode);
      const spectators = room.spectators > 0 ? ` · ${room.spectators} ${uiText('Zuschauer', 'spectators')}` : '';
      return `<li><div class="room-list-name"><strong>${escapeHtml(room.roomName)}</strong>
        <small>${code} · ${room.players}/${room.playerSlots} ${uiText('Spieler', 'players')}${spectators}</small></div>
        <div class="room-list-actions">
          <button type="button" data-join="${code}" data-role="player"
            ${room.players >= room.playerSlots ? 'disabled' : ''}
            >${uiText('Als Spieler beitreten', 'Join as player')}</button>
          <button type="button" class="room-secondary-action" data-join="${code}"
            data-role="spectator">${uiText('Zuschauen', 'Watch')}</button>
        </div></li>`;
    }).join('') : `<li class="empty">${uiText('Keine offenen Räume', 'No open rooms')}</li>`;
  } catch {
    $('roomCount').textContent = '';
    const message = uiText('Räume konnten nicht geladen werden', 'Rooms could not be loaded');
    $('roomList').innerHTML = `<li class="empty">${message}</li>`;
  }
}

function startRoomListPolling() {
  loadRooms();
  if (roomListTimer) clearInterval(roomListTimer);
  roomListTimer = setInterval(() => {
    if (!session) loadRooms();
  }, ROOM_LIST_INTERVAL_MS);
}

function renderLandingChangelog() {
  const details = $('landingChangelog');
  if (!details) return;
  details.hidden = landingChangelog.length === 0;
  $('landingChangelogTitle').textContent = uiText('Änderungshistorie', 'Change history');
  const formatter = new Intl.DateTimeFormat(document.documentElement.lang, {dateStyle: 'medium', timeStyle: 'short'});
  $('landingChangelogEntries').replaceChildren(...landingChangelog.map(({timestamp, summaries, url}) => {
    const row = document.createElement('li');
    const time = document.createElement('time');
    time.dateTime = timestamp;
    time.textContent = formatter.format(new Date(timestamp));
    const link = document.createElement('a');
    link.href = url;
    link.append(time);
    row.append(link);
    if (summaries.length) {
      const list = document.createElement('ul');
      list.replaceChildren(...summaries.map(summary => {
        const item = document.createElement('li');
        item.textContent = summary;
        return item;
      }));
      row.append(list);
    }
    return row;
  }));
}

async function loadLandingChangelog() {
  try {
    const url = new URL('changelog.json', document.baseURI);
    if (window.APP_REVISION) url.searchParams.set('v', window.APP_REVISION);
    const response = await fetch(url);
    if (!response.ok) return;
    const entries = await response.json();
    landingChangelog = entries.filter(entry => typeof entry?.timestamp === 'string' &&
      Number.isFinite(Date.parse(entry.timestamp)) && Array.isArray(entry.summaries) &&
      typeof entry.url === 'string' && entry.url.startsWith('https://'));
    renderLandingChangelog();
  } catch {
    // The local frontend works without a generated deployment changelog.
  }
}

function joinRoom(code, role) {
  return enter(`/api/rooms/${encodeURIComponent(code)}/participants`, role);
}

// Without a session the server answers 404 for an unknown code, 401 for an open room and 410 for a closed one.
async function roomExists(code) {
  try {
    await call(`/api/rooms/${encodeURIComponent(code)}/state`, {}, null);
  } catch (error) {
    if (error.status === 404) return false;
    if (![401, 410].includes(error.status)) throw error;
  }
  return true;
}

async function joinRoomFromForm(event) {
  event.preventDefault();
  clearInvalid('joinRoomCode');
  const value = $('joinRoomCode').value.trim();
  if (!value) {
    markInvalid('joinRoomCode');
    setError(errorText(new Error('room_required')));
    return;
  }
  const role = $('joinRoomRole').value;
  try {
    // The code comes first, so that a room cannot take its place by using it as a name.
    if (/^[A-Z0-9]{6}$/i.test(value) && await roomExists(value)) {
      await joinRoom(value.toUpperCase(), role);
      return;
    }
    const matches = await call(`/api/rooms?name=${encodeURIComponent(value)}`, {}, null);
    if (matches.length > 1) {
      markInvalid('joinRoomCode');
      setError(errorText(new Error('room_name_ambiguous')));
      return;
    }
    if (matches.length) await joinRoom(matches[0].roomCode, role);
    else {
      markInvalid('joinRoomCode');
      setError(errorText(new Error('room_not_found')));
    }
  } catch (error) {fail(error);}
}

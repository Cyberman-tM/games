// Scrabble board, tile rack and moves (submitting moves also covers Scrabble Dice).

let turnRequest = null;
const scrabbleBoardRowWidths = [9, 10.5, 10.5, 10.5, 10.5, 10.5, 9.5, 8.5, 8.5, 7.5, 7.5, 4.5];

function renderScrabbleBoard() {
  const board = $('result');
  if (!board || board.querySelector('.board-grid')) return;
  const grid = document.createElement('div');
  grid.className = 'board-grid';
  scrabbleBoardRowWidths.forEach((logicalSideCount, rowIndex) => {
    const sideCount = Math.floor(logicalSideCount);
    const row = document.createElement('div');
    row.className = 'board-row';
    // The middle of the first row shows the round instead of three squares.
    const centerSide = rowIndex === 0 ? 1 : 0;
    const firstColumn = 11 - centerSide - sideCount;
    const lastColumn = 11 + centerSide + sideCount;
    for (let column = firstColumn; column <= lastColumn; column += 1) {
      if (rowIndex === 0 && Math.abs(column - 11) <= centerSide) continue;
      const cell = document.createElement('span');
      cell.className = 'board-cell';
      cell.style.gridRow = '1';
      cell.style.gridColumn = `${column}`;
      cell.dataset.boardRow = rowIndex;
      cell.dataset.boardColumn = column;
      row.append(cell);
    }
    if (rowIndex === 0) {
      const round = document.createElement('span');
      round.id = 'scrabbleRoundInfo';
      round.hidden = true;
      row.append(round);
    }
    grid.append(row);
  });
  const remaining = document.createElement('span');
  remaining.id = 'remainingTiles';
  remaining.className = 'remaining-tiles';
  remaining.hidden = true;
  remaining.setAttribute('aria-live', 'polite');
  board.replaceChildren(grid, remaining);
  // On a phone only a part of the board is visible. Play starts in the middle.
  requestAnimationFrame(() => {
    const view = board.closest('.board-scroll');
    view.scrollLeft = (view.scrollWidth - view.clientWidth) / 2;
  });
}

function renderRemainingTiles(state) {
  const counter = $('remainingTiles');
  if (!counter) return;
  const count = state?.remainingTiles;
  const available = Number.isInteger(count) && count >= 0;
  counter.hidden = !available;
  if (available) counter.textContent = `${uiText('Verbleibende Steine', 'Tiles remaining')}: ${count}`;
}

function boardPosition({row, column}) {return `${row}:${column}`;}

function renderBoardState({boardTiles = [], starter}) {
  const board = new Map(boardTiles.map(tile => [boardPosition(tile), tile]));
  if (starter && !boardTiles.some(tile => tile.isStarter)) {
    for (const tile of starter.tiles) board.set(boardPosition(tile), {...tile, sequence: 0, isStarter: true});
  }
  if (placedTiles.some(tile => board.has(boardPosition(tile)))) discardPendingMove();
  const latestSequence = Math.max(0, ...boardTiles.map(tile => tile.sequence));
  for (const cell of document.querySelectorAll('.board-cell')) {
    const data = board.get(`${cell.dataset.boardRow}:${cell.dataset.boardColumn}`);
    let tile = cell.querySelector('.committed-tile');
    if (!data) {
      tile?.remove();
      continue;
    }
    const faceIndex = Math.max(0, [data.consonant, ...tileVowels].indexOf(data.face));
    if (tile && (tile.dataset.consonant !== data.consonant || Number(tile.dataset.faceIndex) !== faceIndex)) {
      tile.remove();
      tile = null;
    }
    if (!tile) {
      tile = createRackTile({id: `board-${data.row}-${data.column}`, consonant: data.consonant});
      tile.dataset.faceIndex = String(faceIndex);
      updateTileFace(tile);
      tile.classList.add('placed-tile', 'committed-tile');
      tile.draggable = false;
      cell.append(tile);
    }
    tile.classList.toggle('starter-tile', data.isStarter);
    tile.classList.toggle('history-tile', data.sequence !== latestSequence);
  }
  updateBoardKeys();
}

const tileVowels = ['a', 'e', 'I', 'o', 'u'];
const tilePointValues = {
  n: 1,
  H: 1,
  "'": 1,
  r: 2,
  q: 2,
  m: 2,
  p: 2,
  j: 2,
  S: 2,
  D: 2,
  l: 2,
  gh: 2,
  b: 3,
  tlh: 3,
  ch: 3,
  Q: 3,
  v: 3,
  ng: 3,
  y: 3,
  w: 3,
  t: 3
};
let rackTiles = [];
let selectedTile = null;
let hoveredTile = null;
let placedTiles = [];

function tilePoints(tile) {return tilePointValues[tile.consonant] ?? 0;}

// Face 0 is the consonant, the vowels follow in their order.
function setTileFace(tile, faceIndex) {
  if (!tile || tile.classList.contains('committed-tile')) return;
  tile.dataset.faceIndex = String(faceIndex);
  updateTileFace(tile);
}

// Goes through all faces and starts again. step -1 goes backwards.
function rotateTile(tile, step = 1) {
  if (!tile) return;
  const faces = tileVowels.length + 1;
  setTileFace(tile, (Number(tile.dataset.faceIndex) + step + faces) % faces);
}

function updateTileFace(element) {
  const faceIndex = Number(element.dataset.faceIndex) % (tileVowels.length + 1);
  const face = faceIndex === 0 ? element.dataset.consonant : tileVowels[faceIndex - 1];
  const points = faceIndex === 0 ? String(tilePoints({consonant: element.dataset.consonant})) : '';
  element.querySelector('.tile-face').textContent = face;
  element.querySelector('.tile-points').textContent = points;
  updateTileLabel(element);
}

function updateTileLabel(element) {
  const face = element.querySelector('.tile-face').textContent;
  const points = element.querySelector('.tile-points').textContent;
  const label = uiText(`Spielstein: ${face}`, `Tile: ${face}`);
  const unit = points === '1' ? uiText('Punkt', 'point') : uiText('Punkte', 'points');
  const parts = points ? [label, `${points} ${unit}`] : [label];
  const committed = element.classList.contains('committed-tile');
  const cell = element.closest('.board-cell');
  if (cell) parts.unshift(boardCellName(cell));
  if (cell && !committed) parts.push(uiText('noch nicht bestätigt', 'not confirmed yet'));
  element.setAttribute('aria-label', parts.join(', '));
  if (committed) element.removeAttribute('aria-pressed');
  else element.setAttribute('aria-pressed', String(element === selectedTile));
}

function clearTileSelection() {
  const tile = selectedTile;
  selectedTile = null;
  tile?.classList.remove('selected');
  if (tile) updateTileLabel(tile);
  updateRotateButton();
  document
    .querySelectorAll('.board-cell.board-target,.board-cell.board-hover')
    .forEach(cell => cell.classList.remove('board-target', 'board-hover'));
}

function selectTile(tile) {
  if (session?.state?.gameStatus === 'ended') return;
  if (tile.classList.contains('committed-tile')) return;
  const players = session?.state?.participants?.filter(player => player.role === 'player' && player.online) ?? [];
  const storedTurn = session?.state?.currentTurnParticipantId;
  const currentTurn = storedTurn && players.some(player => player.id === storedTurn)
    ? storedTurn
    : (session?.state?.gameStatus === 'active' && players.length === 1 ? players[0].id : null);
  if (currentTurn && currentTurn !== session?.participantId) return;
  if (selectedTile === tile) {
    clearTileSelection();
    return;
  }
  clearTileSelection();
  selectedTile = tile;
  tile.classList.add('selected');
  updateTileLabel(tile);
  updateRotateButton();
  document.querySelectorAll('.board-cell').forEach(cell => cell.classList.add('board-target'));
}

function placeTile(cell) {
  if (!selectedTile) return;
  const tile = selectedTile;
  if (cell.querySelector('.rack-tile')) return;
  placedTiles = placedTiles.filter(item => item.tile !== tile);
  cell.replaceChildren(tile);
  tile.classList.add('placed-tile');
  placedTiles.push({tile, row: Number(cell.dataset.boardRow), column: Number(cell.dataset.boardColumn)});
  rackTiles = rackTiles.filter(item => item !== tile._tileData);
  clearTileSelection();
  updateBoardKeys();
  updateTurnButton();
}

function returnTileToRack(tile, targetSlot = null) {
  if (!tile.classList.contains('placed-tile') || tile.classList.contains('committed-tile')) return;
  placedTiles = placedTiles.filter(item => item.tile !== tile);
  tile.classList.remove('placed-tile');
  const tileId = tile._tileData?.id;
  rackTiles = rackTiles.filter(item => item !== tile._tileData && (!tileId || item.id !== tileId));
  const slots = [...document.querySelectorAll('.rack-slot')];
  const targetIndex = targetSlot ? slots.indexOf(targetSlot) : -1;
  rackTiles.splice(targetIndex >= 0 ? Math.min(targetIndex, rackTiles.length) : rackTiles.length, 0, tile._tileData);
  tile.remove();
  clearTileSelection();
  renderRack(rackTiles);
  updateBoardKeys();
  setMoveMessage('');
  updateTurnButton();
}

function createRackTile(tileData) {
  const tile = document.createElement('button');
  tile.type = 'button';
  tile.className = 'rack-tile';
  tile.draggable = session?.state?.gameStatus !== 'ended';
  tile._tileData = tileData;
  tile.dataset.consonant = tileData.consonant;
  tile.dataset.faceIndex = '0';
  tile.innerHTML = '<span class="tile-face" lang="tlh"></span><span class="tile-points"></span>';
  updateTileFace(tile);
  tile.addEventListener('wheel', event => {
    if (tile.classList.contains('committed-tile')) return;
    event.preventDefault();
    rotateTile(tile, event.deltaY > 0 ? 1 : -1);
  }, {passive: false});
  tile.addEventListener('pointerenter', () => {hoveredTile = tile;});
  tile.addEventListener('pointerleave', () => {if (hoveredTile === tile) hoveredTile = null;});
  tile.addEventListener('click', () => selectTile(tile));
  tile.addEventListener('dragstart', event => {
    if (tile.classList.contains('committed-tile')) {
      event.preventDefault();
      return;
    }
    selectTile(tile);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setDragImage(tile, tile.offsetWidth / 2, -8);
  });
  tile.addEventListener('dragend', () => {if (selectedTile === tile) clearTileSelection();});
  return tile;
}

function ensureRackControls() {
  if ($('rackSort')) return;
  const rack = document.querySelector('.tile-rack');
  const slots = rack?.querySelector('.rack-slots');
  if (!rack || !slots) return;
  const tools = document.createElement('div');
  tools.className = 'rack-tools';
  tools.innerHTML = `<label for="rackSort">${uiText('Hand sortieren', 'Sort hand')}</label><select id="rackSort">`
    + `<option value="manual">${uiText('Eigene Reihenfolge', 'Original order')}</option>`
    + `<option value="points">${uiText('Nach Punktewert', 'By point value')}</option>`
    + `<option value="alphabetical">${uiText('Alphabetisch', 'Alphabetically')}</select>`
    + `<input id="moveMessage" type="text" readonly>`; // Its label and placeholder come from applyGeneratedLanguage.
  rack.insertBefore(tools, slots);
  const details = document.createElement('p');
  details.id = 'moveDetails';
  details.className = 'move-details';
  details.hidden = true;
  rack.insertBefore(details, slots);
  $('rackSort').addEventListener('change', event => sortRack(event.target.value));
}

// details: more lines below the message as HTML, for example the translation of the checked words.
function setMoveMessage(message, details = '') {
  const field = $('moveMessage');
  if (!field) return;
  field.value = message || '';
  // Screen readers do not notice when the value of a field changes.
  if (message) announce([escapeHtml(message), details].filter(Boolean).join('\n'));
  const more = $('moveDetails');
  if (more.dataset.shown === details) return;
  more.dataset.shown = details;
  more.innerHTML = details;
  more.hidden = !details;
  requestAnimationFrame(syncFeedHeight);
}

function sortRack(mode) {
  if (mode === 'points')
    rackTiles.sort((a, b) => tilePoints(b) - tilePoints(a) || a.consonant.localeCompare(b.consonant));
  if (mode === 'alphabetical') rackTiles.sort((a, b) => a.consonant.localeCompare(b.consonant));
  renderRack(rackTiles);
}

function ensureRackSlots(count) {
  const rack = document.querySelector('.rack-slots');
  if (!rack) return;
  while (rack.children.length < count) {
    const slot = document.createElement('span');
    slot.className = 'rack-slot';
    rack.append(slot);
  }
  while (rack.children.length > count) rack.lastElementChild.remove();
  rack.dataset.handSize = String(count);
  rack.style.setProperty('--rack-columns', String(count));
  rack.style.setProperty('--rack-tile-size', `${Math.min(2, Math.max(.72, 13 / count))}rem`);
  rack.style.maxWidth = `${count * 4}rem`;
}

function renderRack(tiles) {
  rackTiles = tiles
    .map((tile, index) => typeof tile === 'string' ? {id: `tile-${index}`, consonant: tile} : tile)
    .filter(tile => tile?.consonant);
  ensureRackControls();
  ensureRackSlots(configuredHandSize());
  // Tiles already in the rack stay, so that a chat message, for example, does not undo a chosen letter or selection.
  const existing = new Map([...document.querySelectorAll('.rack-slot .rack-tile')]
    .map(tile => [`${tile._tileData.id}:${tile.dataset.consonant}`, tile]));
  document.querySelectorAll('.rack-slot').forEach((slot, index) => {
    const data = rackTiles[index];
    if (!data) {
      slot.replaceChildren();
      return;
    }
    const tile = existing.get(`${data.id}:${data.consonant}`) ?? createRackTile(data);
    tile._tileData = data;
    tile.draggable = session?.state?.gameStatus !== 'ended';
    updateTileLabel(tile);
    if (tile.parentElement !== slot || slot.children.length !== 1) slot.replaceChildren(tile);
  });
  if (selectedTile && !selectedTile.isConnected) clearTileSelection();
}

function moveSelectedTileToSlot(slot) {
  if (selectedTile.classList.contains('placed-tile')) {
    returnTileToRack(selectedTile, slot);
    return;
  }
  const source = rackTiles.indexOf(selectedTile._tileData);
  const target = [...document.querySelectorAll('.rack-slot')].indexOf(slot);
  if (source < 0 || target < 0) return;
  const [tile] = rackTiles.splice(source, 1);
  rackTiles.splice(Math.min(target, rackTiles.length), 0, tile);
  clearTileSelection();
  renderRack(rackTiles);
}

function bindRackInteraction() {
  const rack = document.querySelector('.rack-slots');
  if (!rack || rack.dataset.interactionBound) return;
  rack.dataset.interactionBound = 'true';
  rack.addEventListener('dragover', event => {
    if (event.target.closest('.rack-slot') && selectedTile) event.preventDefault();
  });
  rack.addEventListener('drop', event => {
    const slot = event.target.closest('.rack-slot');
    if (!slot || !selectedTile) return;
    event.preventDefault();
    moveSelectedTileToSlot(slot);
  });
}

function bindBoardInteraction() {
  const board = $('result');
  if (!board || board.dataset.interactionBound) return;
  board.dataset.interactionBound = 'true';
  board.addEventListener('click', event => {
    const tile = event.target.closest('.rack-tile');
    const cell = event.target.closest('.board-cell');
    if (cell && !tile) placeTile(cell);
  });
  board.addEventListener('dblclick', event => {
    const tile = event.target.closest('.placed-tile:not(.committed-tile)');
    if (tile) returnTileToRack(tile);
  });
  board.addEventListener('dragover', event => {
    const cell = event.target.closest('.board-cell');
    if (!cell || !selectedTile) return;
    event.preventDefault();
    document.querySelectorAll('.board-cell.board-hover').forEach(item => item.classList.remove('board-hover'));
    cell.classList.add('board-hover');
  });
  board.addEventListener('dragleave', event => {
    const cell = event.target.closest('.board-cell');
    if (cell && (!event.relatedTarget || !cell.contains(event.relatedTarget))) cell.classList.remove('board-hover');
  });
  board.addEventListener('drop', event => {
    const cell = event.target.closest('.board-cell');
    if (!cell) return;
    event.preventDefault();
    placeTile(cell);
  });
  board.addEventListener('pointerover', event => {
    const cell = event.target.closest('.board-cell');
    if (!cell) return;
    document.querySelectorAll('.board-cell.board-hover').forEach(item => item.classList.remove('board-hover'));
    cell.classList.add('board-hover');
  });
  board.addEventListener('pointerout', event => {
    const cell = event.target.closest('.board-cell');
    if (!cell || (event.relatedTarget instanceof Node && cell.contains(event.relatedTarget))) return;
    cell.classList.remove('board-hover');
  });
  board.addEventListener('pointerleave', () => {
    document.querySelectorAll('.board-cell.board-hover').forEach(item => item.classList.remove('board-hover'));
  });
}

function discardPendingMove() {
  clearTileSelection();
  placedTiles.forEach(item => item.tile.remove());
  placedTiles = [];
  rackTiles = [];
  hoveredTile = null;
}

async function setStarter() {
  if (!session) return;
  const word = window.prompt(
    uiText(
      'Starterwort (gültiges klingonisches Wort, höchstens 11 Lautzeichen):',
      'Starter word (valid Klingon word, max. 11 letters):'
    ),
    session.state.starter?.word || ''
  );
  if (word === null || !word.trim()) return;
  const current = session;
  const run = sessionRun;
  try {
    const state = await call(
      `/api/rooms/${current.roomCode}/starter`,
      {method: 'POST', body: JSON.stringify({word: word.trim()})},
      current
    );
    await applyRoomState(state, run);
  } catch (error) {
    console.error('[Starterstein-Fehler]', {word, status: error.status ?? null, message: error.message, error});
    fail(error, run);
  }
}

// Both games show these buttons in the same order. Actions of a single game follow behind a separator,
// the buttons that end the turn stand on the right.
function ensureTurnActions() {
  if ($('endTurn')) return;
  const actions = document.querySelector('.game-actions');
  if (!actions) return;
  const rotateButton = document.createElement('button');
  rotateButton.id = 'rotateTile';
  rotateButton.type = 'button';
  rotateButton.addEventListener('click', () => rotateTile(selectedTile));
  actions.append(rotateButton);
  const gameSpecific = document.createElement('div');
  gameSpecific.className = 'game-specific-actions';
  const turnEnd = document.createElement('div');
  turnEnd.className = 'turn-end-actions';
  for (const [id, run, parent = actions] of [
    ['recallTiles', recallTiles],
    ['wordHint', showWordHints],
    ['checkTurn', checkTurn],
    ['endTurn', submitTurn, turnEnd],
    ['passTurn', passTurn, turnEnd]
  ]) {
    const button = document.createElement('button');
    button.id = id;
    button.type = 'button';
    button.disabled = true;
    button.addEventListener('click', run);
    parent.append(button);
  }
  actions.append(gameSpecific, turnEnd);
  applyTurnActionLanguage();
  updateRotateButton();
}

function applyTurnActionLanguage() {
  if (!$('endTurn')) return;
  const texts = {
    rotateTile: [
      uiText('Stein drehen', 'Rotate tile'),
      uiText(
        'Dreht den ausgewählten Stein um eine Seite weiter (Taste R)',
        'Turns the selected tile to its next side (R key)'
      )
    ],
    recallTiles: [
      uiText('Zurückholen', 'Take back'),
      uiText(
        'Holt alles Unbestätigte vom Brett in die Ablage zurück',
        'Returns everything you have not submitted to your rack'
      )
    ],
    wordHint: [
      uiText('Worthilfe', 'Word help'),
      uiText(
        'Zeigt mögliche Worte mit Übersetzung. Der Chat meldet das.',
        'Shows possible words with their translation. The chat reports this.'
      )
    ],
    checkTurn: [
      uiText('Zug prüfen', 'Check move'),
      uiText(
        'Prüft die gelegten Worte und zeigt Punkte und Übersetzung, ohne den Zug zu beenden',
        'Checks the placed words and shows points and translation without ending your turn'
      )
    ],
    endTurn: [
      uiText('Zug beenden', 'End turn'),
      uiText('Bestätigt die gelegten Worte und beendet deinen Zug', 'Submits the placed words and ends your turn')
    ],
    passTurn: [
      uiText('Passen', 'Pass'),
      uiText('Beendet deinen Zug, ohne ein Wort zu legen', 'Ends your turn without placing a word')
    ]
  };
  for (const [id, [label, hint]] of Object.entries(texts)) {
    $(id).textContent = label;
    $(id).title = hint;
  }
}

// The other games have their own buttons for this.
function updateRotateButton() {
  const button = $('rotateTile');
  if (!button) return;
  button.hidden = roomGameKey() !== 'scrabble';
  button.disabled = !selectedTile;
}

function updateTurnButton() {
  updateRotateButton();
  if (!$('endTurn')) return;
  const state = session?.state;
  const dice = state?.gameKey === 'dice';
  const players = session?.state?.participants?.filter(player => player.role === 'player') ?? [];
  const storedTurn = state?.currentTurnParticipantId;
  const currentTurn = players.some(player => player.id === storedTurn)
    ? storedTurn
    : (!dice && players.length === 1 ? players[0].id : null);
  const pending = turnRequest?.run === sessionRun;
  const ready = state?.gameStatus === 'active' && currentTurn === session?.participantId &&
    (!dice || (state.diceTurn != null && session.hand?.granted)) && !pending;
  dicePreviews.get($('result'))?.setBusy(!ready);
  const {empty} = turnPayload();
  $('passTurn').disabled = $('wordHint').disabled = !ready;
  $('wordHint').hidden = wordHintRule() === wordHintKinds.none
    || !players.some(player => player.id === session?.participantId);
  $('checkTurn').disabled = $('endTurn').disabled = !ready || empty;
  $('recallTiles').disabled = empty || pending;
}

// Takes everything back that is not confirmed yet.
function recallTiles() {
  if (session?.state?.gameKey === 'dice') dicePreviews.get($('result'))?.recall();
  else for (const {tile} of [...placedTiles]) returnTileToRack(tile);
}

// Puts the tiles of a suggested move on the board. Whatever was placed before goes back first.
function placeMove(tiles) {
  recallTiles();
  if (session.state.gameKey === 'dice') {
    dicePreviews.get($('result')).placeAll(tiles);
    return;
  }
  for (const {id, consonant, face, row, column} of tiles) {
    const tile = [...document.querySelectorAll('.rack-slot .rack-tile')].find(item => item._tileData.id === id);
    const cell = document.querySelector(`.board-cell[data-board-row="${row}"][data-board-column="${column}"]`);
    setTileFace(tile, [consonant, ...tileVowels].indexOf(face));
    clearTileSelection();
    selectTile(tile);
    placeTile(cell);
  }
}

function turnPayload() {
  if (session?.state?.gameKey === 'dice') {
    const tiles = dicePreviews.get($('result'))?.placements() ?? [];
    return {payload: {tiles}, empty: tiles.length === 0};
  }
  const tiles = placedTiles.map(item => ({
    id: item.tile._tileData?.id,
    row: item.row,
    column: item.column,
    consonant: item.tile.dataset.consonant,
    face: item.tile.querySelector('.tile-face').textContent
  }));
  return {payload: {tiles}, empty: tiles.length === 0};
}

function logTurnCheck(boardTiles, tiles) {
  const board = new Map([...boardTiles, ...tiles].map(tile => [boardPosition(tile), tile.face]));
  const words = [];
  const seen = new Set();
  for (const tile of tiles) {
    for (const [dr, dc] of [[0, 1], [1, 0]]) {
      let {row, column} = tile;
      while (board.has(boardPosition({row: row - dr, column: column - dc}))) {
        row -= dr;
        column -= dc;
      }
      const start = `${boardPosition({row, column})}:${dr}`;
      if (seen.has(start)) continue;
      seen.add(start);
      const letters = [];
      while (board.has(boardPosition({row, column}))) {
        letters.push(board.get(boardPosition({row, column})));
        row += dr;
        column += dc;
      }
      if (letters.length > 1) words.push(letters.join(''));
    }
  }
  console.info(`[Zugprüfung] ${words.join(' · ') || 'Keine Wortfolge'}`, {
    words, tiles: tiles.map(({row, column, face}) => ({row, column, face}))
  });
}

async function checkTurn() {
  if (!session || $('checkTurn')?.disabled) return;
  const current = session;
  const run = sessionRun;
  const prepared = turnPayload();
  if (prepared.empty) {
    updateTurnButton();
    return;
  }
  const payload = prepared.payload;
  const {gameId, diceTurn} = current.state;
  const matchesMove = () => run === sessionRun && session?.state.gameStatus === 'active' &&
    session.state.gameId === gameId && session.state.diceTurn === diceTurn &&
    JSON.stringify(turnPayload().payload) === JSON.stringify(payload);
  const request = turnRequest = {run};
  updateTurnButton();
  setMoveMessage(uiText('Zug wird geprüft …', 'Checking move …'));
  try {
    logTurnCheck(current.state.boardTiles ?? [], payload.tiles);
    const result = await call(`/api/rooms/${current.roomCode}/actions`, {
      method: 'POST', body: JSON.stringify({
        gameId, diceTurn, type: 'validate_turn', payload
      })
    }, current);
    if (matchesMove())
      setMoveMessage(
        `${uiText('Zug ist gültig', 'Move is valid')} · ${pointsText(result.points, result)}`,
        moveMeaningMarkup(result)
      );
  } catch (error) {
    if (run !== sessionRun) return;
    if (error.status === 401 || error.status === 410) {
      fail(error, run);
      return;
    }
    if (!matchesMove()) return;
    const message = `${uiText('Ungültiger Zug', 'Invalid move')}: ${errorText(error)}`;
    const dice = current.state.gameKey === 'dice';
    if (!dice) setMoveMessage(message);
    fail(error, run, {moveMessage: dice ? message : null});
  } finally {
    if (turnRequest === request) turnRequest = null;
    updateTurnButton();
  }
}

function submitTurn() {
  if (!session || $('endTurn')?.disabled) return;
  const {payload, empty} = turnPayload();
  if (!empty) endTurn(payload);
}

function passTurn() {
  if (!session || $('passTurn').disabled) return;
  const question = turnPayload().empty
    ? uiText('Wirklich passen?', 'Do you really want to pass?')
    : uiText(
      'Wirklich passen? Was du gelegt hast, kommt zurück auf die Hand.',
      'Do you really want to pass? What you placed goes back to your hand.'
    );
  if (window.confirm(question)) endTurn({emptyTurn: true});
}

async function endTurn(payload) {
  const current = session;
  const run = sessionRun;
  const passes = payload.emptyTurn === true;
  setError('', true);
  const request = turnRequest = {run};
  updateTurnButton();
  try {
    const state = await call(`/api/rooms/${current.roomCode}/actions`, {
      method: 'POST', body: JSON.stringify({
        gameId: current.state.gameId, diceTurn: current.state.diceTurn, type: 'end_turn', payload
      })
    }, current);
    if (run !== sessionRun || state.gameId !== session?.state?.gameId || state.version < session.state.version) return;
    const hand = await call(`/api/rooms/${current.roomCode}/hand`, {}, current);
    if (run !== sessionRun || state.gameId !== session?.state?.gameId || state.version < session.state.version) return;
    const committedMove = (state.history || [])
      .slice()
      .reverse()
      .find(item => item.type === 'word' && item.actorId === session.participantId);
    const committedPoints = committedMove?.data?.points;
    const redealt = state.redealSequence != null && state.redealSequence !== current.state.redealSequence;
    let message = `${uiText('Zug beendet', 'Turn ended')} · ${pointsText(committedPoints ?? 0, committedMove?.data)}`;
    if (passes) message = uiText('Gepasst', 'Passed');
    if (redealt) message = redealText(state);
    setMoveMessage(message);
    session = {...session, state, hand};
    if (passes) discardPendingMove();
    placedTiles.forEach(item => {
      item.tile.classList.add('committed-tile');
      item.tile.draggable = false;
    });
    placedTiles = [];
    setError('', true);
    show(state);
  } catch (error) {
    if (run !== sessionRun) return;
    fail(error, run, {moveMessage: current.state.gameKey === 'dice' ? errorText(error) : null});
  } finally {
    if (turnRequest === request) turnRequest = null;
    updateTurnButton();
  }
}

async function rerollDice(id) {
  const current = session;
  const run = sessionRun;
  if (!current || turnRequest?.run === run) return;
  const {gameId, diceTurn} = current.state;
  const matchesTurn = () => run === sessionRun && session?.state.gameId === gameId &&
    session.state.gameStatus === 'active' && session.state.diceTurn === diceTurn;
  const request = turnRequest = {run};
  updateTurnButton();
  try {
    const hand = await call(`/api/rooms/${current.roomCode}/actions`, {
      method: 'POST', body: JSON.stringify({
        gameId, diceTurn, type: 'reroll_die', payload: {id}
      })
    }, current);
    if (!matchesTurn()) return;
    session = {...session, hand};
    show(session.state);
    setMoveMessage(uiText('Würfel neu gewürfelt', 'Die rerolled'));
  } catch (error) {
    if (!matchesTurn()) return;
    fail(error, run, {moveMessage: errorText(error)});
    if (matchesTurn()) {
      // The server may have applied the roll before the response was lost.
      const hand = await call(`/api/rooms/${current.roomCode}/hand`, {}, current).catch(() => null);
      if (hand?.granted && matchesTurn()) {
        session = {...session, hand};
        show(session.state);
      }
    }
  } finally {
    if (turnRequest === request) turnRequest = null;
    updateTurnButton();
  }
}

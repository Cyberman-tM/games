// Scrabble tiles with a finger: a long press opens a bar with the six letters of the tile, and it takes the letter on
// which the finger is lifted. Moving before that drags the tile. The long press also works with a mouse button.

const LETTER_BAR_DELAY_MS = 500;
const DRAG_START_DISTANCE = 8;
let tilePress = null;
let ignoreNextClick = false;

function openLetterBar(press) {
  const {tile} = press;
  const bar = document.createElement('div');
  bar.className = 'letter-bar';
  bar.setAttribute('aria-hidden', 'true');
  [tile.dataset.consonant, ...tileVowels].forEach((letter, faceIndex) => {
    const option = document.createElement('span');
    option.className = 'letter-option';
    option.classList.toggle('current', faceIndex === Number(tile.dataset.faceIndex));
    option.dataset.faceIndex = String(faceIndex);
    option.textContent = letter;
    bar.append(option);
  });
  document.body.append(bar);

  // Above the tile, so that the finger does not cover the letters. Below it if there is no room above.
  const gap = 12;
  const bounds = tile.getBoundingClientRect();
  const left = bounds.left + bounds.width / 2 - bar.offsetWidth / 2;
  const top = bounds.top - bar.offsetHeight - gap;
  bar.style.left = `${Math.max(gap, Math.min(left, document.documentElement.clientWidth - bar.offsetWidth - gap))}px`;
  bar.style.top = `${top >= gap ? top : bounds.bottom + gap}px`;
  press.bar = bar;
  ignoreNextClick = true;
}

function endTilePress() {
  if (!tilePress) return;
  clearTimeout(tilePress.timer);
  tilePress.bar?.remove();
  if (tilePress.dragging && selectedTile === tilePress.tile) clearTileSelection();
  tilePress = null;
}

function letterOptionAt(event) {
  return document.elementFromPoint(event.clientX, event.clientY)?.closest('.letter-option') ?? null;
}

function startTileDrag(press) {
  clearTimeout(press.timer);
  if (selectedTile !== press.tile) selectTile(press.tile);
  // selectTile refuses when it is someone else's turn.
  if (selectedTile !== press.tile) return endTilePress();
  press.dragging = true;
  ignoreNextClick = true;
}

function dropTile(event) {
  const target = document.elementFromPoint(event.clientX, event.clientY);
  const cell = target?.closest('.board-cell');
  const slot = target?.closest('.rack-slot');
  if (cell) placeTile(cell);
  else if (slot) moveSelectedTileToSlot(slot);
}

document.addEventListener('pointerdown', event => {
  if (!event.isPrimary) return;
  endTilePress();
  ignoreNextClick = false;
  const tile = event.target.closest('.rack-tile:not(.committed-tile)');
  if (!tile || event.button !== 0 || session?.state?.gameStatus === 'ended') return;
  const press = {tile, id: event.pointerId, touch: event.pointerType !== 'mouse', x: event.clientX, y: event.clientY};
  press.timer = setTimeout(() => openLetterBar(press), LETTER_BAR_DELAY_MS);
  tilePress = press;
});

document.addEventListener('pointermove', event => {
  const press = tilePress;
  if (press?.id !== event.pointerId) return;
  if (press.bar) {
    const active = letterOptionAt(event);
    for (const option of press.bar.querySelectorAll('.letter-option'))
      option.classList.toggle('active', option === active);
    return;
  }
  if (!press.dragging) {
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < DRAG_START_DISTANCE) return;
    // With a mouse, the browser does the dragging.
    if (press.touch) startTileDrag(press);
    else endTilePress();
  }
  if (!tilePress?.dragging) return;
  const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest('.board-cell');
  document.querySelectorAll('.board-cell.board-hover').forEach(item => item.classList.remove('board-hover'));
  cell?.classList.add('board-hover');
});

document.addEventListener('pointerup', event => {
  if (tilePress?.id !== event.pointerId) return;
  const {tile, bar, dragging} = tilePress;
  const option = bar && letterOptionAt(event);
  if (option) setTileFace(tile, Number(option.dataset.faceIndex));
  if (dragging) dropTile(event);
  endTilePress();
});

document.addEventListener('pointercancel', event => {if (tilePress?.id === event.pointerId) endTilePress();});

// The browser must not start its own dragging or open a menu during a long press.
document.addEventListener('dragstart', event => {
  if (!tilePress) return;
  if (tilePress.touch || tilePress.bar) {
    event.preventDefault();
    event.stopPropagation();
  } else {
    endTilePress();
  }
}, true);
document.addEventListener('contextmenu', event => {
  if (tilePress && (tilePress.touch || tilePress.bar)) event.preventDefault();
});

// The click after a long press or a drag must not select the tile as well. Clicks by keyboard have detail 0.
document.addEventListener('click', event => {
  if (!ignoreNextClick || event.detail === 0) return;
  ignoreNextClick = false;
  event.preventDefault();
  event.stopPropagation();
}, true);

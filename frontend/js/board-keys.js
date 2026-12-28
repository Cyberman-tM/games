// Scrabble with the keyboard. The board is a single tab stop, the arrow keys go from square to square.
// A free square has the focus itself, on an occupied one its tile has it.

const boardArrows = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1]
};
const boardLastRow = scrabbleBoardRowWidths.length - 1;
const boardLastColumn = 21;
const boardMiddle = {row: 5, column: 11};
// The square to which Tab returns.
let boardTabCell = null;

function boardCellAt(row, column) {
  return document.querySelector(`.board-cell[data-board-row="${row}"][data-board-column="${column}"]`);
}

function boardCellPosition(cell) {
  return {row: Number(cell.dataset.boardRow), column: Number(cell.dataset.boardColumn)};
}

// Skips gaps in the board shape, such as the round display in the first row.
function nextBoardCell(cell, [rowStep, columnStep]) {
  let {row, column} = boardCellPosition(cell);
  while (row >= 0 && row <= boardLastRow && column >= 1 && column <= boardLastColumn) {
    row += rowStep;
    column += columnStep;
    const next = boardCellAt(row, column);
    if (next) return next;
  }
  return null;
}

function focusBoardCell(cell) {
  (cell.querySelector('.rack-tile') ?? cell).focus();
}

// Called after every change on the board, because placing a tile moves the focus target from the square to the tile.
function updateBoardKeys() {
  const cells = [...document.querySelectorAll('.board-cell')];
  if (!cells.length) return;
  if (!boardTabCell?.isConnected) boardTabCell = boardCellAt(boardMiddle.row, boardMiddle.column);
  const grid = cells[0].closest('.board-grid');
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', uiText('Scrabble-Spielfeld', 'Scrabble board'));
  for (const cell of cells) {
    const tile = cell.querySelector('.rack-tile');
    const tabIndex = cell === boardTabCell ? 0 : -1;
    if (tile) {
      cell.removeAttribute('role');
      cell.removeAttribute('aria-label');
      cell.removeAttribute('tabindex');
      tile.tabIndex = tabIndex;
      updateTileLabel(tile);
    } else {
      cell.setAttribute('role', 'button');
      cell.setAttribute('aria-label', `${boardCellName(cell)}, ${uiText('frei', 'free')}`);
      cell.tabIndex = tabIndex;
    }
  }
}

function boardCellName(cell) {
  const {row, column} = boardCellPosition(cell);
  return uiText(`Reihe ${row + 1}, Spalte ${column}`, `Row ${row + 1}, column ${column}`);
}

// Where a tile from the rack goes: the square visited last, or the next free one in the direction of the current word.
function boardEntryCell() {
  const vertical = placedTiles.length > 1 && placedTiles.every(item => item.column === placedTiles[0].column);
  const direction = vertical ? boardArrows.ArrowDown : boardArrows.ArrowRight;
  let cell = boardTabCell;
  while (cell?.querySelector('.rack-tile')) cell = nextBoardCell(cell, direction);
  return cell ?? [...document.querySelectorAll('.board-cell')].find(item => !item.querySelector('.rack-tile'));
}

// The mouse pointer decides first, then the focus, then the selection.
function tileForKeys() {
  const tile = hoveredTile ?? document.activeElement?.closest('.rack-tile') ?? selectedTile;
  return tile?.classList.contains('committed-tile') ? null : tile;
}

function changeFaceByKey(key) {
  const tile = tileForKeys();
  if (!tile) return false;
  const faces = {a: 1, e: 2, i: 3, o: 4, u: 5, 0: 0, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5};
  if (key === 'r') rotateTile(tile);
  else if (Object.hasOwn(faces, key)) setTileFace(tile, faces[key]);
  else return false;
  return true;
}

function returnTileByKey(tile) {
  const id = tile._tileData.id;
  returnTileToRack(tile);
  [...document.querySelectorAll('.rack-slot .rack-tile')].find(item => item._tileData.id === id)?.focus();
}

// Returns whether the key did something on the board.
function handleBoardKey(event, cell) {
  if (boardArrows[event.key]) {
    const next = nextBoardCell(cell, boardArrows[event.key]);
    if (next) focusBoardCell(next);
    return true;
  }
  const tile = cell.querySelector('.rack-tile');
  if (['Delete', 'Backspace'].includes(event.key) && tile && !tile.classList.contains('committed-tile')) {
    returnTileByKey(tile);
    return true;
  }
  if (!['Enter', ' '].includes(event.key)) return false;
  // Holding the key down must not place the tile that it has just selected.
  if (event.repeat) return true;
  // On a tile, the browser turns the key into a click.
  if (tile) return false;
  if (selectedTile) {
    placeTile(cell);
    focusBoardCell(cell);
  }
  return true;
}

document.addEventListener('keydown', event => {
  if (event.ctrlKey || event.altKey || event.metaKey || ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target?.tagName))
    return;
  // From here on the keyboard is in use, wherever the mouse pointer was left.
  if (boardArrows[event.key] || ['Tab', 'Enter', ' '].includes(event.key)) hoveredTile = null;
  if (event.key === 'Escape' && selectedTile) {
    const tile = selectedTile;
    clearTileSelection();
    tile.focus();
    return;
  }
  const cell = event.target.closest?.('.board-cell');
  if ((cell && handleBoardKey(event, cell)) || changeFaceByKey(event.key.toLowerCase())) event.preventDefault();
});

// Clicks by keyboard have detail 0. A selected tile from the rack leads directly to the board.
document.addEventListener('click', event => {
  if (event.detail !== 0 || !selectedTile || event.target.closest('.rack-slot .rack-tile') !== selectedTile) return;
  const cell = boardEntryCell();
  if (cell) focusBoardCell(cell);
});

document.addEventListener('focusin', event => {
  const cell = event.target.closest?.('.board-cell');
  if (!cell || cell === boardTabCell) return;
  boardTabCell = cell;
  updateBoardKeys();
});

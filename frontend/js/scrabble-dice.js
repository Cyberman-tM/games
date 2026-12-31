const dicePreviewColumns = 13;
const dicePreviewRows = 7;
// A phone only shows the columns around the dice, so that the squares are big enough for a finger.
const diceViewColumns = 7;
const diceViewMargin = 2;
const diceDragType = 'application/x-scrabble-dice';
const dicePreviews = new WeakMap();

function renderDicePreview(board, state, participantId, language, hand, onChange, onReroll) {
  const isPlayer = state.participants.some(player => player.id === participantId && player.role === 'player');
  const waiting = state.gameStatus === 'waiting';
  const canMove = isPlayer
    && state.gameStatus === 'active'
    && state.currentTurnParticipantId === participantId
    && Boolean(hand?.granted);
  const faces = isPlayer && !waiting ? hand?.tiles ?? [] : [];
  const key = JSON.stringify([
    state.roomCode,
    state.gameId,
    participantId,
    waiting,
    canMove,
    state.diceTurn,
    faces.map(face => face.dieId)
  ]);
  let preview = dicePreviews.get(board);
  if (preview?.key !== key || preview.element.parentElement !== board) {
    removeDicePreview(board);
    preview = {...createDicePreview(canMove, faces, state.boardTiles ?? [], onChange, onReroll), key};
    dicePreviews.set(board, preview);
    board.replaceChildren(preview.element);
    const stage = board.closest('.game-stage');
    stage.querySelector('.tile-rack').append(preview.rack);
    // The rotate button takes the place of the one for Scrabble.
    $('rotateTile').after(preview.rotate);
    stage.querySelector('.game-specific-actions').append(preview.reroll);
  }
  preview.setLanguage(language);
  preview.syncFaces(faces);
  preview.rotate.hidden = preview.reroll.hidden = !isPlayer;
  preview.setStatus(state);
}

// The time has its own element, so that screen readers do not read it out every second.
function showDiceTime(text) {
  const time = document.querySelector('.dice-time');
  if (time) time.textContent = text ? ` · ${text}` : '';
}

function removeDicePreview(board) {
  const preview = dicePreviews.get(board);
  if (!preview) return;
  preview.cancelPress();
  preview.element.remove();
  preview.rack.remove();
  preview.rotate.remove();
  preview.reroll.remove();
  dicePreviews.delete(board);
}

// First and last column that a phone shows: all dice with a margin, at least diceViewColumns, close to the middle.
function diceView(columns) {
  const middleFirst = (dicePreviewColumns - diceViewColumns) / 2 + 1;
  const middleLast = middleFirst + diceViewColumns - 1;
  if (!columns.length) return {first: middleFirst, last: middleLast};
  let first = Math.max(1, Math.min(...columns) - diceViewMargin);
  let last = Math.min(dicePreviewColumns, Math.max(...columns) + diceViewMargin);
  while (last - first + 1 < diceViewColumns) {
    if (first > middleFirst) first -= 1;
    else last += 1;
  }
  return {first, last};
}

function createDicePreview(canMove, faces, placed, onChange, onReroll) {
  const element = document.createElement('div');
  element.className = 'dice-preview';
  element.innerHTML = `
    <span class="dice-preview-label"><span role="status"></span><span class="dice-time"></span></span>
    <div class="dice-grid" role="group"></div>`;
  const grid = element.querySelector('.dice-grid');
  const rack = document.createElement('div');
  rack.className = 'dice-rack';
  rack.setAttribute('role', 'group');
  const rotate = document.createElement('button');
  rotate.type = 'button';
  rotate.className = 'dice-rotate';
  rotate.disabled = true;
  const reroll = document.createElement('button');
  reroll.type = 'button';
  reroll.disabled = true;
  const status = element.querySelector('[role="status"]');
  const gridTargets = [];
  const rackTargets = [];
  const handDice = new Map();
  let busy = false;
  let language;
  let selected = null;
  let dragTarget = null;
  let press = null;
  let suppressClick = null;
  rack.hidden = faces.length === 0;
  grid.style.setProperty('--dice-columns', dicePreviewColumns);

  function createSlot(parent, targets) {
    const slot = document.createElement('div');
    slot.className = 'dice-slot';
    const target = document.createElement('button');
    target.type = 'button';
    target.className = 'dice-target';
    target.disabled = !canMove;
    target.tabIndex = -1;
    targets.push(target);
    slot.append(target);
    parent.append(slot);
    return slot;
  }

  function createDie({id, dieId, consonant, vowel, alternateConsonant, face}, fixed = false) {
    const die = document.createElement('button');
    die.type = 'button';
    die.className = 'dice-die';
    die.draggable = canMove && !fixed;
    die.disabled = !canMove || fixed;
    die.classList.toggle('dice-committed', fixed);
    const alternate = alternateConsonant ?? vowel;
    die.classList.toggle('dice-flipped', Boolean(alternate && face === alternate));
    die.dataset.dieId = id ?? dieId ?? '';
    die.dataset.consonant = consonant;
    if (alternate) die.dataset.alternate = alternate;
    if (dieId === '00') die.dataset.starter = '';
    if (!fixed) die.setAttribute('aria-pressed', 'false');
    for (const letter of alternate ? [consonant, alternate] : [consonant]) {
      const half = document.createElement('span');
      half.className = 'dice-letter';
      half.lang = 'tlh';
      half.textContent = letter;
      die.append(half);
    }
    if (!vowel && dieId && dieId !== '00') {
      die.dataset.trefoil = '';
      const symbol = document.createElement('span');
      symbol.className = 'dice-letter dice-trefoil';
      symbol.setAttribute('aria-hidden', 'true');
      die.append(symbol);
    }
    return die;
  }

  function createRackDie(data) {
    const slot = createSlot(rack, rackTargets);
    const die = createDie(data);
    slot.firstElementChild.hidden = true;
    slot.append(die);
    handDice.set(data.dieId, die);
  }

  for (let index = 0; index < dicePreviewColumns * dicePreviewRows; index++) createSlot(grid, gridTargets);
  faces.forEach(createRackDie);
  for (const tile of placed) {
    const target = gridTargets[tile.row * dicePreviewColumns + tile.column - 1];
    if (!target) continue;
    target.hidden = true;
    target.parentElement.append(createDie(tile, true));
  }
  let view = diceView(placed.map(tile => tile.column));
  showView();

  // The style sheet hides the other columns, but only on a phone.
  function showView() {
    grid.style.setProperty('--dice-view-columns', view.last - view.first + 1);
    gridTargets.forEach((target, index) => {
      const column = index % dicePreviewColumns + 1;
      target.parentElement.classList.toggle('dice-out-of-view', column < view.first || column > view.last);
    });
  }

  // During a move the view only grows, so that the squares do not jump back when a die is taken back.
  function widenView(column) {
    const first = Math.max(1, Math.min(view.first, column - diceViewMargin));
    const last = Math.min(dicePreviewColumns, Math.max(view.last, column + diceViewMargin));
    if (first === view.first && last === view.last) return;
    view = {first, last};
    showView();
  }

  function labelRackTargets() {
    rackTargets.forEach((target, index) => {
      target.setAttribute('aria-label', language === 'en' ? `Rack slot ${index + 1}` : `Ablageplatz ${index + 1}`);
    });
  }

  function topFace(die) {
    const {consonant, alternate} = die.dataset;
    return die.classList.contains('dice-flipped') ? alternate : consonant;
  }

  function diceLabel(die) {
    const {consonant, alternate} = die.dataset;
    const en = language === 'en';
    const top = topFace(die);
    const points = 'starter' in die.dataset ? 0 : tilePoints({consonant: top});
    // Vowels never count, so they show no points.
    const vowel = tileVowels.includes(top);
    if (vowel) delete die.parentElement.dataset.dicePoints;
    else die.parentElement.dataset.dicePoints = en ? `${points} pts` : `${points} P`;
    const pointsLabel = en ? (points === 1 ? 'point' : 'points') : (points === 1 ? 'Punkt' : 'Punkte');
    let label = 'starter' in die.dataset ? (en ? 'Starter die' : 'Starterwürfel') : (en ? 'Die' : 'Würfel');
    label += en ? `, top ${top}` : `, oben ${top}`;
    if ('trefoil' in die.dataset) {
      label += ', Trefoil';
    } else if (alternate) {
      const bottom = top === consonant ? alternate : consonant;
      label += en ? `, bottom ${bottom}` : `, unten ${bottom}`;
    }
    if (!vowel) label += `, ${points} ${pointsLabel}`;
    const index = gridTargets.findIndex(target => target.parentElement === die.parentElement);
    if (index >= 0) {
      label = `${squareName(index)}, ${label}`;
      if (!die.classList.contains('dice-committed')) label += en ? ', not confirmed yet' : ', noch nicht bestätigt';
    }
    die.setAttribute('aria-label', label);
  }

  function squareName(index) {
    const row = Math.floor(index / dicePreviewColumns) + 1;
    const column = index % dicePreviewColumns + 1;
    return language === 'en' ? `Row ${row}, column ${column}` : `Reihe ${row}, Spalte ${column}`;
  }

  function setLanguage(nextLanguage) {
    if (language === nextLanguage) return;
    language = nextLanguage;
    const en = language === 'en';
    grid.setAttribute('aria-label', en ? 'Scrabble Dice board' : 'Scrabble-Dice-Spielfeld');
    rack.setAttribute('aria-label', en ? 'Dice rack' : 'Würfelablage');
    rotate.textContent = en ? 'Rotate die' : 'Würfel drehen';
    rotate.title = en
      ? 'Turns the selected die so that its other letter is on top (R key)'
      : 'Dreht den ausgewählten Würfel, sodass der andere Buchstabe oben liegt (Taste R)';
    reroll.textContent = en ? 'Reroll die' : 'Neu würfeln';
    reroll.title = en
      ? 'Rolls the selected Trefoil die again'
      : 'Wirft den ausgewählten Trefoil-Würfel erneut';
    gridTargets.forEach((target, index) => target.setAttribute('aria-label', squareName(index)));
    labelRackTargets();
    for (const area of [element, rack]) area.querySelectorAll('.dice-die').forEach(diceLabel);
  }

  function setStatus(state) {
    const en = language === 'en';
    const currentPlayer = state.participants.find(player => player.id === state.currentTurnParticipantId);
    let gameLabel = en ? 'Waiting for start' : 'Wartet auf den Start';
    if (state.gameStatus === 'ended') gameLabel = en ? 'Game ended' : 'Partie beendet';
    if (state.gameStatus === 'active') gameLabel = currentPlayer
      ? (en ? `Current turn: ${currentPlayer.displayName}` : `Am Zug: ${currentPlayer.displayName}`)
      : (en ? 'Game started' : 'Partie gestartet');
    if (state.diceLegFinished) gameLabel = en ? 'Set ended' : 'Durchgang beendet';
    const labels = [gameLabel];
    if (state.diceLeg != null) {
      const players = state.participants.filter(player => player.role === 'player' && player.online).length;
      const total = state.roundLimit ? ` / ${state.roundLimit * players}` : '';
      labels.push(`${en ? 'Set' : 'Durchgang'} ${state.diceLeg}${total}`);
      if (state.diceRound > 1) labels.push(en ? `Round ${state.diceRound}` : `Runde ${state.diceRound}`);
    }
    if (state.remainingTiles != null)
      labels.push(en ? `Dice in reserve: ${state.remainingTiles}` : `Würfel im Vorrat: ${state.remainingTiles}`);
    const text = labels.join(' · ');
    if (status.textContent !== text) status.textContent = text;
  }

  function rotateDie(die) {
    if (die.disabled || !die.dataset.alternate) return;
    die.classList.toggle('dice-flipped');
    diceLabel(die);
    onChange();
  }

  function setDragTarget(target) {
    dragTarget?.classList.remove('dice-drop-target');
    dragTarget = target;
    dragTarget?.classList.add('dice-drop-target');
  }

  function select(die) {
    selected?.setAttribute('aria-pressed', 'false');
    selected = die;
    selected?.setAttribute('aria-pressed', 'true');
    rotate.disabled = !selected?.dataset.alternate;
    setBusy(busy);
    element.classList.toggle('dice-selection', Boolean(selected));
    rack.classList.toggle('dice-selection', Boolean(selected));
    const center = Math.floor(gridTargets.length / 2);
    const entryTarget = gridTargets[center].hidden ? gridTargets.find(target => !target.hidden) : gridTargets[center];
    gridTargets.forEach(target => {target.tabIndex = selected && target === entryTarget ? 0 : -1;});
    rackTargets.forEach(target => {target.tabIndex = selected && !target.hidden ? 0 : -1;});
  }

  function setBusy(pending) {
    busy = pending;
    reroll.disabled = busy || !canMove || !selected || !('trefoil' in selected.dataset);
  }

  function syncFaces(faces) {
    for (const data of faces) {
      const previous = handDice.get(data.dieId);
      if (previous.dataset.dieId === data.id) continue;
      const die = createDie(data);
      cancelPress();
      previous.replaceWith(die);
      diceLabel(die);
      handDice.set(data.dieId, die);
      if (selected === previous) select(die);
    }
  }

  function place(target, focus) {
    if (!selected || target.disabled || target.hidden) return;
    const die = selected;
    delete die.parentElement.dataset.dicePoints;
    die.parentElement.firstElementChild.hidden = false;
    target.hidden = true;
    target.parentElement.append(die);
    diceLabel(die);
    select(null);
    const index = gridTargets.indexOf(target);
    if (index >= 0) widenView(index % dicePreviewColumns + 1);
    onChange();
    if (focus) die.focus();
  }

  // Returns all dice of the current move to the rack.
  function recall() {
    for (const die of element.querySelectorAll('.dice-die:not(.dice-committed)')) {
      select(die);
      place(rackTargets.find(target => !target.hidden), false);
    }
  }

  // Puts dice from the rack on the board, with the given letters on top.
  function placeAll(tiles) {
    for (const {id, face, row, column} of tiles) {
      const die = [...handDice.values()].find(item => item.dataset.dieId === id);
      if (topFace(die) !== face) rotateDie(die);
      select(die);
      place(gridTargets[row * dicePreviewColumns + column - 1], false);
    }
  }

  function onInteraction(type, handler, options) {
    element.addEventListener(type, handler, options);
    rack.addEventListener(type, handler, options);
  }

  rotate.addEventListener('click', () => {if (selected) rotateDie(selected);});
  reroll.addEventListener('click', () => {if (!reroll.disabled) onReroll(selected.dataset.dieId);});
  onInteraction('click', event => {
    const die = event.target.closest('.dice-die');
    const target = event.target.closest('.dice-target');
    if (die && !die.disabled) {
      if (suppressClick === die && event.detail !== 0) {
        suppressClick = null;
        return;
      }
      select(selected === die ? null : die);
      if (selected && event.detail === 0) grid.querySelector('[tabindex="0"]')?.focus();
    } else if (target) {
      place(target, true);
    }
  });
  element.addEventListener('dblclick', event => {
    const die = event.target.closest('.dice-die');
    const slot = rackTargets.find(target => !target.hidden);
    if (!die || die.disabled || !slot) return;
    select(die);
    place(slot, true);
  });

  function cancelPress() {
    if (press) clearTimeout(press.timer);
    press = null;
  }

  function dropTargetAt(event) {
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('.dice-target');
    return target && !target.disabled && (element.contains(target) || rack.contains(target)) ? target : null;
  }

  onInteraction('pointerdown', event => {
    const die = event.target.closest('.dice-die');
    if (!die || die.disabled || !event.isPrimary || event.button !== 0) return;
    cancelPress();
    suppressClick = null;
    press = {die, id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false};
    if (die.dataset.alternate) {
      press.timer = setTimeout(() => {
        suppressClick = die;
        rotateDie(die);
      }, 500);
    }
  });
  onInteraction('pointermove', event => {
    if (press?.id !== event.pointerId) return;
    if (!press.dragging && Math.hypot(event.clientX - press.x, event.clientY - press.y) < 8) return;
    clearTimeout(press.timer);
    if (event.pointerType === 'mouse') {
      cancelPress();
      return;
    }
    if (!press.dragging && suppressClick !== press.die) {
      press.dragging = true;
      suppressClick = press.die;
      press.die.setPointerCapture(event.pointerId);
      select(press.die);
    }
    if (press.dragging) setDragTarget(dropTargetAt(event));
  });
  onInteraction('pointerup', event => {
    if (press?.id !== event.pointerId) return;
    const dragging = press.dragging;
    cancelPress();
    if (!dragging) return;
    const target = dropTargetAt(event);
    setDragTarget(null);
    if (target) place(target, false);
    else select(null);
  });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    onInteraction(type, event => {
      if (press?.id !== event.pointerId) return;
      if (press.dragging) {
        setDragTarget(null);
        select(null);
      }
      cancelPress();
    });
  }
  onInteraction('contextmenu', event => {
    const die = event.target.closest('.dice-die');
    if (die && !die.disabled && (event.pointerType === 'touch' || suppressClick === die)) event.preventDefault();
  });
  onInteraction('wheel', event => {
    const die = event.target.closest('.dice-die');
    if (!die?.dataset.alternate || die.disabled) return;
    event.preventDefault();
    if (startsWheelMotion(event)) rotateDie(die);
  }, {passive: false});
  onInteraction('keydown', event => {
    if (event.key === 'Escape') {
      selected?.focus();
      select(null);
      return;
    }
    const die = event.target.closest('.dice-die') || selected;
    if (event.key.toLowerCase() === 'r' && die?.dataset.alternate && !die.disabled) {
      event.preventDefault();
      rotateDie(die);
      return;
    }
    const index = gridTargets.indexOf(event.target);
    const offsets = {ArrowUp: -dicePreviewColumns, ArrowDown: dicePreviewColumns, ArrowLeft: -1, ArrowRight: 1};
    const step = offsets[event.key];
    if (!selected || index < 0 || !step) return;
    event.preventDefault();
    const row = Math.floor(index / dicePreviewColumns);
    for (let next = index + step; gridTargets[next]; next += step) {
      if (Math.abs(step) === 1 && Math.floor(next / dicePreviewColumns) !== row) break;
      if (gridTargets[next].getClientRects().length) { // Neither taken nor out of view.
        gridTargets[next].focus();
        break;
      }
    }
  });
  onInteraction('dragstart', event => {
    const die = event.target.closest('.dice-die');
    if (!die || die.disabled) return;
    cancelPress();
    if (suppressClick === die) {
      event.preventDefault();
      return;
    }
    select(die);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(diceDragType, die.dataset.dieId);
  });
  onInteraction('dragover', event => {
    const target = event.target.closest('.dice-target');
    if (!selected || !target || target.hidden) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setDragTarget(target);
  });
  onInteraction('dragleave', event => {
    if (event.target === dragTarget) setDragTarget(null);
  });
  onInteraction('drop', event => {
    const target = event.target.closest('.dice-target');
    if (!target || !selected || event.dataTransfer.getData(diceDragType) !== selected.dataset.dieId) return;
    event.preventDefault();
    setDragTarget(null);
    place(target, false);
  });
  onInteraction('dragend', () => {
    setDragTarget(null);
    select(null);
  });

  function placements() {
    return gridTargets.flatMap((target, index) => {
      const die = target.parentElement.querySelector('.dice-die:not(.dice-committed)');
      if (!die) return [];
      const {dieId, consonant} = die.dataset;
      return [{
        id: dieId,
        row: Math.floor(index / dicePreviewColumns),
        column: index % dicePreviewColumns + 1,
        consonant,
        face: topFace(die)
      }];
    });
  }

  return {
    element,
    rack,
    rotate,
    reroll,
    setLanguage,
    setStatus,
    setBusy,
    syncFaces,
    placements,
    placeAll,
    recall,
    cancelPress
  };
}

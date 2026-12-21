const dicePreviewColumns = 13;
const dicePreviewRows = 7;
const diceDragType = 'application/x-scrabble-dice';
const dicePreviews = new WeakMap();

function renderDicePreview(board, state, participantId, language, hand, onChange) {
  const isPlayer = state.participants.some(player => player.id === participantId && player.role === 'player');
  const waiting = state.gameStatus === 'waiting';
  const canMove = isPlayer && state.gameStatus === 'active' && state.currentTurnParticipantId === participantId && Boolean(hand?.granted);
  const faces = isPlayer && !waiting ? hand?.tiles ?? [] : [];
  const key = JSON.stringify([state.roomCode, state.gameId, participantId, waiting, canMove, state.diceTurn, faces.map(face => face.id)]);
  let preview = dicePreviews.get(board);
  if (preview?.key !== key || preview.element.parentElement !== board) {
    removeDicePreview(board);
    preview = {...createDicePreview(canMove, faces, state.boardTiles ?? [], onChange), key};
    dicePreviews.set(board, preview);
    board.replaceChildren(preview.element);
    const stage = board.closest('.game-stage');
    stage.querySelector('.tile-rack').append(preview.rack);
    stage.querySelector('.game-actions').append(preview.rotate);
  }
  preview.setLanguage(language);
  preview.setStatus(state);
}

function removeDicePreview(board) {
  const preview = dicePreviews.get(board);
  if (!preview) return;
  preview.cancelPress();
  preview.element.remove();
  preview.rack.remove();
  preview.rotate.remove();
  dicePreviews.delete(board);
}

function createDicePreview(canMove, faces, placed, onChange) {
  const element = document.createElement('div');
  element.className = 'dice-preview';
  element.innerHTML = `
    <span class="dice-preview-label" role="status"></span>
    <div class="dice-grid" role="group"></div>`;
  const grid = element.querySelector('.dice-grid');
  const rack = document.createElement('div');
  rack.className = 'dice-rack';
  rack.setAttribute('role', 'group');
  const rotate = document.createElement('button');
  rotate.type = 'button';
  rotate.className = 'dice-rotate';
  rotate.disabled = true;
  const status = element.querySelector('.dice-preview-label');
  const gridTargets = [];
  const rackTargets = [];
  let language;
  let selected = null;
  let dragTarget = null;
  let press = null;
  let suppressClick = null;
  rack.hidden = faces.length === 0;
  rotate.hidden = !canMove;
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

  function createDie({id, dieId, consonant, vowel, face}, fixed = false) {
    const die = document.createElement('button');
    die.type = 'button';
    die.className = 'dice-die';
    die.draggable = canMove && !fixed;
    die.disabled = !canMove || fixed;
    die.classList.toggle('dice-committed', fixed);
    die.classList.toggle('dice-flipped', Boolean(vowel && face === vowel));
    die.dataset.dieId = id ?? dieId ?? '';
    die.dataset.consonant = consonant;
    if (vowel) die.dataset.vowel = vowel;
    if (!fixed) die.setAttribute('aria-pressed', 'false');
    for (const letter of vowel ? [consonant, vowel] : [consonant]) {
      const half = document.createElement('span');
      half.className = 'dice-letter';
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
    return die;
  }

  for (let index = 0; index < dicePreviewColumns * dicePreviewRows; index++) createSlot(grid, gridTargets);
  faces.forEach(createRackDie);
  for (const tile of placed) {
    const target = gridTargets[tile.row * dicePreviewColumns + tile.column - 1];
    if (!target) continue;
    target.hidden = true;
    target.parentElement.append(createDie(tile, true));
  }

  function labelRackTargets() {
    rackTargets.forEach((target, index) => {
      target.setAttribute('aria-label', language === 'en' ? `Rack slot ${index + 1}` : `Ablageplatz ${index + 1}`);
    });
  }

  function diceLabel(die) {
    const {consonant, vowel} = die.dataset;
    if ('trefoil' in die.dataset) {
      die.setAttribute('aria-label', language === 'en' ? `Die, top ${consonant}, Trefoil` : `Würfel, oben ${consonant}, Trefoil`);
      return;
    }
    if (!vowel) {
      die.setAttribute('aria-label', language === 'en' ? `Starter die, top ${consonant}` : `Starterwürfel, oben ${consonant}`);
      return;
    }
    const [top, bottom] = die.classList.contains('dice-flipped') ? [vowel, consonant] : [consonant, vowel];
    die.setAttribute('aria-label', language === 'en'
      ? `Die, top ${top}, bottom ${bottom}`
      : `Würfel, oben ${top}, unten ${bottom}`);
  }

  function setLanguage(nextLanguage) {
    if (language === nextLanguage) return;
    language = nextLanguage;
    const en = language === 'en';
    grid.setAttribute('aria-label', en ? 'Scrabble Dice board' : 'Scrabble-Dice-Spielfeld');
    rack.setAttribute('aria-label', en ? 'Dice rack' : 'Würfelablage');
    rotate.textContent = en ? 'Rotate die' : 'Würfel drehen';
    gridTargets.forEach((target, index) => {
      const row = Math.floor(index / dicePreviewColumns) + 1;
      const column = index % dicePreviewColumns + 1;
      target.setAttribute('aria-label', en ? `Row ${row}, column ${column}` : `Reihe ${row}, Spalte ${column}`);
    });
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
    const roundLabel = en ? `Round ${state.diceRound}` : `Runde ${state.diceRound}`;
    const text = state.diceRound ? `${gameLabel} · ${roundLabel}` : gameLabel;
    if (status.textContent !== text) status.textContent = text;
  }

  function rotateDie(die) {
    if (die.disabled || !die.dataset.vowel) return;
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
    rotate.disabled = !selected?.dataset.vowel;
    element.classList.toggle('dice-selection', Boolean(selected));
    rack.classList.toggle('dice-selection', Boolean(selected));
    const center = Math.floor(gridTargets.length / 2);
    const entryTarget = gridTargets[center].hidden ? gridTargets.find(target => !target.hidden) : gridTargets[center];
    gridTargets.forEach(target => { target.tabIndex = selected && target === entryTarget ? 0 : -1; });
    rackTargets.forEach(target => { target.tabIndex = selected && !target.hidden ? 0 : -1; });
  }

  function place(target, focus) {
    if (!selected || target.disabled || target.hidden) return;
    const die = selected;
    die.parentElement.firstElementChild.hidden = false;
    target.hidden = true;
    target.parentElement.append(die);
    select(null);
    onChange();
    if (focus) die.focus();
  }

  function onInteraction(type, handler, options) {
    element.addEventListener(type, handler, options);
    rack.addEventListener(type, handler, options);
  }

  rotate.addEventListener('click', () => { if (selected) rotateDie(selected); });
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
    press = {die, id:event.pointerId, x:event.clientX, y:event.clientY, dragging:false};
    if (die.dataset.vowel) {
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
    if (!die?.dataset.vowel || die.disabled) return;
    event.preventDefault();
    rotateDie(die);
  }, {passive:false});
  onInteraction('keydown', event => {
    if (event.key === 'Escape') {
      selected?.focus();
      select(null);
      return;
    }
    const die = event.target.closest('.dice-die') || selected;
    if (event.key.toLowerCase() === 'r' && die?.dataset.vowel && !die.disabled) {
      event.preventDefault();
      rotateDie(die);
      return;
    }
    const index = gridTargets.indexOf(event.target);
    const offsets = {ArrowUp:-dicePreviewColumns, ArrowDown:dicePreviewColumns, ArrowLeft:-1, ArrowRight:1};
    const step = offsets[event.key];
    if (!selected || index < 0 || !step) return;
    event.preventDefault();
    const row = Math.floor(index / dicePreviewColumns);
    for (let next = index + step; gridTargets[next]; next += step) {
      if (Math.abs(step) === 1 && Math.floor(next / dicePreviewColumns) !== row) break;
      if (!gridTargets[next].hidden) {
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
      const {dieId, consonant, vowel} = die.dataset;
      const face = die.classList.contains('dice-flipped') ? vowel : consonant;
      return [{id:dieId, row:Math.floor(index / dicePreviewColumns), column:index % dicePreviewColumns + 1, consonant, face}];
    });
  }

  return {element, rack, rotate, setLanguage, setStatus, placements, cancelPress};
}

const dicePreviewColumns = 13;
const dicePreviewRows = 7;
const diceDragType = 'application/x-scrabble-dice';
const dicePreviewFaces = [
  {id:'09', consonant:'tlh', vowel:'u'},
  {id:'11', consonant:'ng', vowel:'a'}
];
const dicePreviews = new WeakMap();

function renderDicePreview(board, state, participantId, language) {
  const canMove = state.participants.some(player => player.id === participantId && player.role === 'player');
  const key = JSON.stringify([state.roomCode, state.gameId, participantId, canMove]);
  let preview = dicePreviews.get(board);
  if (preview?.key !== key || preview.element.parentElement !== board) {
    preview = {...createDicePreview(canMove), key};
    dicePreviews.set(board, preview);
    board.replaceChildren(preview.element);
  }
  preview.setLanguage(language);
  preview.setStarterDie(canMove && state.starterDieParticipantId === participantId);
  preview.setStatus(state);
}

function createDicePreview(canMove) {
  const element = document.createElement('div');
  element.className = 'dice-preview';
  element.innerHTML = `
    <div class="dice-grid" role="group"></div>
    <div class="dice-preview-tools">
      <div class="dice-rack" role="group"></div>
      <button class="dice-rotate" type="button" disabled></button>
      <span class="dice-preview-label" role="status"></span>
    </div>`;
  const grid = element.querySelector('.dice-grid');
  const rack = element.querySelector('.dice-rack');
  const rotate = element.querySelector('.dice-rotate');
  const status = element.querySelector('.dice-preview-label');
  const gridTargets = [];
  const rackTargets = [];
  let language;
  let selected = null;
  let starterDie = null;
  let dragTarget = null;
  rack.hidden = rotate.hidden = !canMove;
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

  function createRackDie({id, consonant, vowel}) {
    const slot = createSlot(rack, rackTargets);
    const die = document.createElement('button');
    die.type = 'button';
    die.className = 'dice-die';
    die.draggable = true;
    die.dataset.dieId = id;
    die.setAttribute('aria-pressed', 'false');
    for (const letter of vowel ? [consonant, vowel] : [consonant]) {
      const half = document.createElement('span');
      half.className = 'dice-letter';
      half.textContent = letter;
      die.append(half);
    }
    slot.firstElementChild.hidden = true;
    slot.append(die);
    return die;
  }

  for (let index = 0; index < dicePreviewColumns * dicePreviewRows; index++) createSlot(grid, gridTargets);
  if (canMove) dicePreviewFaces.forEach(createRackDie);

  function labelRackTargets() {
    rackTargets.forEach((target, index) => {
      target.setAttribute('aria-label', language === 'en' ? `Rack slot ${index + 1}` : `Ablageplatz ${index + 1}`);
    });
  }

  function setStarterDie(granted) {
    if (granted === Boolean(starterDie)) return;
    if (granted) {
      starterDie = createRackDie({id:'00', consonant:'ch'});
      diceLabel(starterDie);
    } else {
      if (selected === starterDie) {
        setDragTarget(null);
        select(null);
      }
      starterDie.parentElement.firstElementChild.hidden = false;
      starterDie.remove();
      starterDie = null;
      const emptyIndex = rackTargets.findLastIndex(target => !target.hidden);
      const [emptyTarget] = rackTargets.splice(emptyIndex, 1);
      emptyTarget.parentElement.remove();
    }
    labelRackTargets();
    select(selected);
  }

  function diceLabel(die) {
    const [consonant, vowel] = Array.from(die.children, half => half.textContent);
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
    element.querySelectorAll('.dice-die').forEach(diceLabel);
  }

  function setStatus(state) {
    const en = language === 'en';
    const currentPlayer = state.participants.find(player => player.id === state.currentTurnParticipantId);
    const previewLabel = en ? 'Local preview' : 'Lokale Vorschau';
    let gameLabel = en ? 'Waiting for start' : 'Wartet auf den Start';
    if (state.gameStatus === 'ended') gameLabel = en ? 'Game ended' : 'Partie beendet';
    if (state.gameStatus === 'active') gameLabel = currentPlayer
      ? (en ? `Current turn: ${currentPlayer.displayName}` : `Am Zug: ${currentPlayer.displayName}`)
      : (en ? 'Game started' : 'Partie gestartet');
    const text = `${gameLabel} · ${previewLabel}`;
    if (status.textContent !== text) status.textContent = text;
  }

  function rotateDie(die) {
    if (die.children.length !== 2) return;
    die.classList.toggle('dice-flipped');
    diceLabel(die);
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
    rotate.disabled = selected?.children.length !== 2;
    element.classList.toggle('dice-selection', Boolean(selected));
    const center = Math.floor(gridTargets.length / 2);
    const entryTarget = gridTargets[center].hidden ? gridTargets.find(target => !target.hidden) : gridTargets[center];
    gridTargets.forEach(target => { target.tabIndex = selected && target === entryTarget ? 0 : -1; });
    rackTargets.forEach(target => { target.tabIndex = selected && !target.hidden ? 0 : -1; });
  }

  function place(target, focus) {
    if (!selected || target.hidden) return;
    const die = selected;
    die.parentElement.firstElementChild.hidden = false;
    target.hidden = true;
    target.parentElement.append(die);
    select(null);
    if (focus) die.focus();
  }

  element.addEventListener('click', event => {
    const die = event.target.closest('.dice-die');
    const target = event.target.closest('.dice-target');
    if (die) {
      select(selected === die ? null : die);
      if (selected && event.detail === 0) grid.querySelector('[tabindex="0"]')?.focus();
    } else if (target) {
      place(target, true);
    } else if (event.target === rotate && selected) {
      rotateDie(selected);
    }
  });
  element.addEventListener('wheel', event => {
    const die = event.target.closest('.dice-die');
    if (die?.children.length !== 2) return;
    event.preventDefault();
    rotateDie(die);
  }, {passive:false});
  element.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      selected?.focus();
      select(null);
      return;
    }
    const die = event.target.closest('.dice-die') || selected;
    if (event.key.toLowerCase() === 'r' && die?.children.length === 2) {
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
  element.addEventListener('dragstart', event => {
    const die = event.target.closest('.dice-die');
    if (!die) return;
    select(die);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(diceDragType, die.dataset.dieId);
  });
  element.addEventListener('dragover', event => {
    const target = event.target.closest('.dice-target');
    if (!selected || !target || target.hidden) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setDragTarget(target);
  });
  element.addEventListener('dragleave', event => {
    if (event.target === dragTarget) setDragTarget(null);
  });
  element.addEventListener('drop', event => {
    const target = event.target.closest('.dice-target');
    if (!target || !selected || event.dataTransfer.getData(diceDragType) !== selected.dataset.dieId) return;
    event.preventDefault();
    setDragTarget(null);
    place(target, false);
  });
  element.addEventListener('dragend', () => {
    setDragTarget(null);
    select(null);
  });

  return {element, setLanguage, setStarterDie, setStatus};
}

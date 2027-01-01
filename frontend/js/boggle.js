// Boggle: nine dice for everyone, the own words and the evaluation after each set. See docs/boggle.md.

const boggleColumns = 3;
const boggleDiceCount = 9;
const maxBoggleWords = 300;
const maxBoggleLetters = 40;
const maxBoggleRequestLength = 4000; // A little less than the server accepts.
const BOGGLE_SEND_DELAY_MS = 1000;
const BOGGLE_RETRY_DELAY_MS = 2000;
const BOGGLE_TURN_DELAY_MS = 500;
// The server evaluates 3 seconds after the end, so that the last words can arrive.
const BOGGLE_EVALUATION_DELAY_MS = 3200;
const meaningsPerRequest = 50;
const boggleSides = {consonant: 1, vowel: 2};
// "ngh" is n and gh, because there is no letter h.
const boggleLetterPattern = /n(?=gh)|tlh|ng|gh|ch|[bDHjlmnpqQrStvwy'aeIou]/gy;

let boggleView = null; // What is shown now: the running set, its evaluation or the empty field before the start.
const boggleMeanings = new Map(); // Word -> dictionary entry, for the evaluation.
let boggleMeaningsPending = false;
let boggleWordCounts = null; // Participant id -> number of words. Only spectators get it, with the heartbeat.
let boggleGuesses = null; // {gameId, leg, words}: what a spectator found in the last set. It never leaves the browser.

// ----- Words and dice -----

// Null if the text has characters that are no Klingon letters.
function splitKlingonLetters(text) {
  const letters = text.match(boggleLetterPattern) ?? [];
  return letters.join('') === text ? letters : null;
}

function boggleRules() {
  const payload = currentRulePayload();
  return {
    adjacent: ruleValue(payload, 'adjacentDice') === 1,
    once: ruleValue(payload, 'eachDieOnce') === 1
  };
}

function boggleDiceTouch(first, second) {
  const rows = Math.floor(first / boggleColumns) - Math.floor(second / boggleColumns);
  const columns = first % boggleColumns - second % boggleColumns;
  return first !== second && Math.abs(rows) <= 1 && Math.abs(columns) <= 1;
}

// The dice and their sides for the letters, or null. The same die never comes twice in a row.
// FitsBoggleDice in the API and fitsDice in npc/boggle-npc.mjs search in the same way.
function findBogglePath(letters, dice, {adjacent, once}) {
  const tried = new Set();
  const path = [];

  // shown: two bits for each die. 0 = not used yet, otherwise one of boggleSides.
  function place(index, previous, shown) {
    if (index === letters.length) return true;
    const key = `${index}:${previous}:${shown}`;
    if (tried.has(key)) return false;
    tried.add(key);
    for (let die = 0; die < dice.length; die++) {
      if (die === previous) continue;
      const side = boggleSideOf(dice[die], letters[index]);
      const shownSide = (shown >> (die * 2)) & 3;
      if (!side || (shownSide && (once || shownSide !== side))) continue;
      if (adjacent && previous >= 0 && !boggleDiceTouch(previous, die)) continue;
      path.push({die, side});
      if (place(index + 1, die, shown | (side << (die * 2)))) return true;
      path.pop();
    }
    return false;
  }

  return place(0, -1, 0) ? path : null;
}

function boggleSideOf({consonant, vowel}, letter) {
  if (letter === consonant) return boggleSides.consonant;
  return letter === vowel ? boggleSides.vowel : 0;
}

function boggleLetterOn({consonant, vowel}, side) {return side === boggleSides.vowel ? vowel : consonant;}

// Whether exactly these dice, in this order, are allowed as the beginning of a word.
function isBogglePathAllowed(path, {adjacent, once}) {
  return path.every(({die, side}, index) => {
    if (path[index - 1]?.die === die) return false;
    const earlier = path.slice(0, index).filter(step => step.die === die);
    if (earlier.length && (once || earlier[0].side !== side)) return false;
    return !adjacent || index === 0 || boggleDiceTouch(path[index - 1].die, die);
  });
}

// ----- Display -----

function renderBoggle(board, state) {
  const isPlayer = ownRole(session) === 'player';
  const result = state.history?.findLast(item => item.type === 'leg_result' && item.data?.leg === state.diceLeg);
  let phase = 'idle';
  if (result) phase = 'result';
  else if (state.gameStatus === 'active') phase = 'running';
  const key = JSON.stringify([sessionRun, state.roomCode, state.gameId, state.diceLeg, phase, isPlayer]);
  if (boggleView?.key !== key || boggleView.element.parentElement !== board) {
    removeBoggle();
    boggleView = createBoggleView(state, phase);
    boggleView.key = key;
    board.replaceChildren(boggleView.element);
    if (phase === 'running' && !replayRunning()) addBoggleEntry(boggleView, state, !isPlayer);
    if (phase === 'result') {
      boggleView.guesses = isPlayer || replayRunning() ? [] : boggleGuessesOf(state);
      setMoveMessage(''); // The evaluation is no longer pending.
    }
  }
  if (phase === 'running' && !tutorialRunning() && !replayRunning()) setBoggleDeadline(boggleView, state.turnDeadline);
  setBoggleStatus(state);
  boggleView.setTexts();
  if (result) renderBoggleResult(boggleView, result.data);
}

function removeBoggle() {
  if (!boggleView) return;
  const {element, entry, actions = [], timers} = boggleView;
  Object.values(timers).forEach(clearTimeout);
  for (const part of [element, entry, ...actions]) part?.remove();
  boggleView = null;
  boggleWordCounts = null; // They belong to the set that was shown.
}

function boggleGuessesOf({gameId, diceLeg}) {
  return boggleGuesses?.gameId === gameId && boggleGuesses.leg === diceLeg ? boggleGuesses.words : [];
}

// Added to the finished list of players, so that the open details of a player stay open.
function showBoggleWordCounts() {
  document.querySelectorAll('.participant-word-count').forEach(element => element.remove());
  if (!boggleWordCounts || !boggleView?.guessing) return;
  for (const row of document.querySelectorAll('#players .participant-row')) {
    const count = boggleWordCounts[row.dataset.playerId];
    if (count === undefined) continue;
    const label = document.createElement('span');
    label.className = 'participant-word-count';
    label.textContent = count === 1
      ? uiText('1 Wort (ungeprüft)', '1 word (unchecked)')
      : uiText(`${count} Worte (ungeprüft)`, `${count} words (unchecked)`);
    row.querySelector('.participant-player-meta').append(label);
  }
}

// Everyone sees who wants to end the set, so that the others know who is waiting for them.
function markBoggleEndWishes({boggleEndIds}) {
  if (!boggleEndIds?.length) return;
  for (const row of document.querySelectorAll('#players .participant-row')) {
    if (!boggleEndIds.includes(row.dataset.playerId)) continue;
    const badge = document.createElement('span');
    badge.className = 'current-turn-badge';
    badge.textContent = uiText('Möchte beenden', 'Wants to end');
    row.querySelector('.participant-turn-status')?.append(badge);
  }
}

function createBoggleView(state, phase) {
  const element = document.createElement('div');
  element.className = `boggle boggle-${phase}`;
  // The time has its own element, so that screen readers do not read it out every second.
  element.innerHTML = '<span class="dice-preview-label">'
    + '<span role="status"></span><span class="dice-time"></span></span>';
  const view = {
    element,
    dice: state.boggleDice ?? [],
    timers: {},
    setTexts: () => {}
  };
  if (phase === 'result') {
    view.results = document.createElement('div');
    view.results.className = 'boggle-results';
    element.append(view.results);
    bindBoggleResults(view);
    return view;
  }
  view.grid = createBoggleGrid(view.dice, phase === 'running' && !replayRunning());
  element.append(view.grid);
  return view;
}

function boggleDieMarkup({consonant, vowel}, playable) {
  const second = vowel
    ? `<span class="dice-letter" lang="tlh">${escapeHtml(vowel)}</span>`
    : '<span class="dice-letter dice-trefoil" aria-hidden="true"></span>';
  return `<div class="dice-slot"><button type="button" class="dice-die"${playable ? '' : ' disabled'}>`
    + `<span class="dice-letter" lang="tlh">${escapeHtml(consonant)}</span>${second}</button></div>`;
}

// Before the start there are no dice yet, only their places.
function createBoggleGrid(dice, playable) {
  const grid = document.createElement('div');
  grid.className = 'boggle-grid';
  grid.setAttribute('role', 'group');
  grid.innerHTML = dice.length
    ? dice.map(die => boggleDieMarkup(die, playable)).join('')
    : '<div class="dice-slot"><span class="dice-target"></span></div>'.repeat(boggleDiceCount);
  return grid;
}

function setBoggleStatus(state) {
  const {adjacent, once} = boggleRules();
  const total = state.roundLimit ? ` / ${state.roundLimit}` : '';
  const leg = state.diceLeg != null ? `${uiText('Durchgang', 'Set')} ${state.diceLeg}${total}` : '';
  let labels = [leg];
  if (state.gameStatus === 'waiting') labels = [uiText('Wartet auf den Start', 'Waiting for start')];
  else if (state.gameStatus === 'ended') labels = [uiText('Partie beendet', 'Game ended'), leg];
  else if (state.diceLegFinished) labels.push(uiText('beendet', 'ended'));
  else {
    if (adjacent) labels.push(uiText('nur benachbarte Würfel', 'only neighboring dice'));
    if (once) labels.push(uiText('jeder nur einmal pro Wort', 'each only once per word'));
  }
  const text = labels.filter(Boolean).join(' · ');
  const status = boggleView.element.querySelector('[role="status"]');
  if (status.textContent !== text) status.textContent = text;
}

// The side that lies on top. Within the current word a die keeps the side that the word uses.
function boggleTopSide(view, die) {
  return view.path?.find(step => step.die === die)?.side ?? view.turned?.[die] ?? boggleSides.consonant;
}

function labelBoggleDice(view) {
  view.grid.setAttribute('aria-label', uiText('Boggle-Würfel', 'Boggle dice'));
  view.actions[0].textContent = view.path?.length
    ? uiText('Übrige drehen', 'Turn the rest')
    : uiText('Würfel drehen', 'Turn dice');
  view.grid.querySelectorAll('.dice-die').forEach((element, index) => {
    const die = view.dice[index];
    const side = boggleTopSide(view, index);
    const top = boggleLetterOn(die, side);
    const bottom = side === boggleSides.vowel ? die.consonant : die.vowel;
    const used = Boolean(view.path?.some(step => step.die === index));
    const place = uiText(
      `Reihe ${Math.floor(index / boggleColumns) + 1}, Spalte ${index % boggleColumns + 1}`,
      `Row ${Math.floor(index / boggleColumns) + 1}, column ${index % boggleColumns + 1}`
    );
    const sides = uiText(`oben ${top}, unten ${bottom ?? 'Trefoil'}`, `top ${top}, bottom ${bottom ?? 'Trefoil'}`);
    element.classList.toggle('dice-flipped', side === boggleSides.vowel);
    element.setAttribute('aria-label', `${place}: ${sides}`);
    element.setAttribute('aria-pressed', String(used));
    // Vowels never count, so they show no points.
    if (tileVowels.includes(top)) delete element.parentElement.dataset.dicePoints;
    else element.parentElement.dataset.dicePoints = pointsText(tilePoints({consonant: top}));
  });
}

// ----- Finding words -----

// guessing: spectators may look for words as well, but only for themselves. Nothing is sent to the server.
function addBoggleEntry(view, state, guessing) {
  Object.assign(view, {
    guessing,
    session,
    run: sessionRun,
    gameId: state.gameId,
    leg: state.diceLeg,
    rules: boggleRules(),
    turned: view.dice.map(() => boggleSides.consonant),
    path: [],
    words: guessing ? boggleGuessesOf(state) : [],
    loaded: false,
    changed: false,
    syncing: false
  });
  const entry = document.createElement('div');
  entry.className = 'boggle-entry';
  entry.innerHTML = `<form><input type="text" maxlength="120" autocomplete="off" autocapitalize="none"
      autocorrect="off" spellcheck="false" enterkeyhint="done">
      <button type="button" class="boggle-back"></button><button type="submit" class="boggle-add"></button></form>
    <p class="boggle-count" aria-live="polite"></p><ul class="boggle-words"></ul>`;
  document.querySelector('.tile-rack').append(entry);
  view.entry = entry;
  view.field = entry.querySelector('input');
  const turnAll = document.createElement('button');
  turnAll.type = 'button';
  turnAll.className = 'boggle-turn';
  turnAll.addEventListener('click', () => turnBoggleDice(view, view.dice.keys()));
  $('rotateTile').after(turnAll);
  view.actions = [turnAll];
  if (!guessing) {
    view.endButton = document.createElement('button');
    view.endButton.type = 'button';
    view.endButton.className = 'boggle-end';
    view.endButton.addEventListener('click', () => toggleBoggleEnd(view));
    turnAll.after(view.endButton);
    view.actions.push(view.endButton);
  }
  view.setTexts = () => setBoggleEntryTexts(view);

  view.field.addEventListener('input', () => readBoggleField(view));
  view.field.addEventListener('keydown', event => handleBoggleFieldKey(view, event));
  entry.querySelector('.boggle-back').addEventListener('click', () => removeBoggleLetter(view));
  entry.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    addBoggleWord(view);
  });
  entry.querySelector('.boggle-words').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button) removeBoggleWord(view, button.dataset.word);
  });
  bindBoggleDice(view);
  // On a touch screen this would open the keyboard on top of the dice.
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches && document.activeElement !== $('chatInput'))
    view.field.focus({preventScroll: true});
  if (!guessing) syncBoggleWords(view); // Gets the words that were found before a reload.
}

// The end moves forward when all players want to end the set.
function setBoggleDeadline(view, deadline) {
  if (view.closed || view.deadline === deadline) return;
  view.deadline = deadline;
  clearTimeout(view.timers.end);
  const remaining = new Date(deadline).getTime() - Date.now();
  view.timers.end = setTimeout(() => closeBoggleEntry(view), Math.max(0, remaining));
}

function wantsBoggleEnd() {return Boolean(session?.state.boggleEndIds?.includes(session.participantId));}

async function toggleBoggleEnd(view) {
  const {endButton, run, gameId, leg} = view;
  if (view.closed || endButton.disabled) return;
  endButton.disabled = true;
  try {
    const body = JSON.stringify({gameId, leg, wantsEnd: !wantsBoggleEnd()});
    const state = await call(`/api/rooms/${view.session.roomCode}/boggle-end`, {method: 'POST', body}, view.session);
    await applyRoomState(state, run);
  } catch (error) {
    // The set may have ended at the same moment. Then the evaluation follows anyway.
    if (boggleView === view && error.message !== 'leg_finished') fail(error, run, {moveMessage: errorText(error)});
  } finally {
    if (!view.closed) endButton.disabled = false;
  }
}

function setBoggleEndText({endButton}) {
  const isWaiting = wantsBoggleEnd();
  endButton.textContent = isWaiting
    ? uiText('Doch weiterspielen', 'Keep playing')
    : uiText('Runde beenden', 'End round');
  endButton.title = isWaiting
    ? uiText('Nimmt deinen Wunsch zurück, die Runde zu beenden.', 'Takes back your wish to end the round.')
    : uiText(
      'Die Runde endet vorzeitig, sobald alle Spieler das wollen. Bis dahin kannst du weitersuchen.',
      'The round ends early as soon as all players want it. Until then you can go on looking for words.'
    );
}

function setBoggleEntryTexts(view) {
  const {entry, field} = view;
  field.placeholder = uiText('Wort tippen oder anklicken', 'Type a word or click dice');
  field.setAttribute('aria-label', uiText('Wort', 'Word'));
  const back = entry.querySelector('.boggle-back');
  back.textContent = '⌫';
  back.title = uiText('Letzten Buchstaben löschen', 'Delete the last letter');
  back.setAttribute('aria-label', back.title);
  entry.querySelector('.boggle-add').textContent = uiText('Wort hinzufügen', 'Add word');
  view.actions[0].title = uiText(
    'Dreht alle Würfel, die nicht im aktuellen Wort sind.\n'
      + 'Einen einzelnen drehst du mit langem Drücken oder dem Mausrad.',
    'Turns all dice that are not in the current word.\n'
      + 'Turn a single one with a long press or the mouse wheel.'
  );
  if (view.endButton) setBoggleEndText(view);
  labelBoggleDice(view);
  renderBoggleWords(view);
}

function bindBoggleDice(view) {
  const {grid} = view;
  const dieAt = event => {
    const die = event.target.closest('.dice-die');
    return die && !die.disabled ? [...grid.querySelectorAll('.dice-die')].indexOf(die) : -1;
  };
  let press = null;
  let ignoreClick = false;
  const endPress = () => {
    clearTimeout(press?.timer);
    press = null;
  };
  // The focus stays in the text field, so that clicking and typing can be mixed.
  grid.addEventListener('mousedown', event => event.preventDefault());
  grid.addEventListener('click', event => {
    const die = dieAt(event);
    // Clicks by keyboard have detail 0.
    if (die >= 0 && !(ignoreClick && event.detail !== 0)) useBoggleDie(view, die);
    ignoreClick = false;
  });
  grid.addEventListener('pointerdown', event => {
    endPress();
    ignoreClick = false;
    const die = dieAt(event);
    if (die < 0 || !event.isPrimary || event.button !== 0) return;
    press = {x: event.clientX, y: event.clientY};
    press.timer = setTimeout(() => {
      ignoreClick = true;
      turnBoggleDie(view, die);
    }, BOGGLE_TURN_DELAY_MS);
  });
  grid.addEventListener('pointermove', event => {
    if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) >= DRAG_START_DISTANCE) endPress();
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) grid.addEventListener(type, endPress);
  // A long press must not open the menu of the browser.
  grid.addEventListener('contextmenu', event => event.preventDefault());
  grid.addEventListener('wheel', event => {
    const die = dieAt(event);
    if (die < 0 || event.ctrlKey) return;
    event.preventDefault();
    if (startsWheelMotion(event)) turnBoggleDie(view, die);
  }, {passive: false});
  grid.addEventListener('keydown', event => {
    if (event.key.toLowerCase() !== 'r' || event.ctrlKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    event.stopPropagation(); // Otherwise it would be typed into the text field.
    turnBoggleDie(view, dieAt(event));
  });
}

// Turns a single die, or says why it stays as it is.
function turnBoggleDie(view, die) {
  if (view.closed) return;
  const isInWord = view.path?.some(step => step.die === die);
  setMoveMessage(isInWord
    ? uiText(
      'Dieser Würfel gehört zum aktuellen Wort und lässt sich gerade nicht drehen.',
      'This die is part of the current word and cannot be turned right now.'
    )
    : '');
  turnBoggleDice(view, [die]);
}

// Dice of the current word keep their side, and those with a Trefoil have only one letter.
function turnBoggleDice(view, dice) {
  if (view.closed) return;
  for (const die of dice) {
    if (!view.dice[die]?.vowel || view.path?.some(step => step.die === die)) continue;
    view.turned[die] = view.turned[die] === boggleSides.vowel ? boggleSides.consonant : boggleSides.vowel;
  }
  labelBoggleDice(view);
}

// A second click on the last die takes its letter back.
function useBoggleDie(view, die) {
  if (view.closed) return;
  if (view.path?.at(-1)?.die === die) {
    removeBoggleLetter(view);
    return;
  }
  setMoveMessage('');
  const {dice, field, rules} = view;
  const step = {die, side: boggleTopSide(view, die)};
  const text = field.value + boggleLetterOn(dice[die], step.side);
  // First exactly the clicked dice. Other dice with the same letters may work where these do not.
  const clicked = view.path && [...view.path, step];
  const letters = splitKlingonLetters(text);
  const path = clicked && isBogglePathAllowed(clicked, rules)
    ? clicked
    : letters && findBogglePath(letters, dice, rules);
  if (!path) {
    setMoveMessage(boggleRefusal(view, die));
    return;
  }
  field.value = text;
  view.path = path;
  labelBoggleDice(view);
}

function boggleRefusal({path, rules}, die) {
  if (path && rules.once && path.some(step => step.die === die))
    return uiText('Jeder Würfel zählt nur einmal pro Wort.', 'Each die counts only once per word.');
  if (path?.length && rules.adjacent && !boggleDiceTouch(path.at(-1).die, die))
    return uiText('Dieser Würfel liegt nicht neben dem letzten.', 'This die is not next to the last one.');
  return uiText('Das geht mit diesen Würfeln nicht.', 'This is not possible with these dice.');
}

// path is null while the text cannot be formed, for example after the first letter of "ch".
function readBoggleField(view) {
  const {field, dice, rules} = view;
  // Phones write typographic apostrophes.
  const text = field.value.replace(/[’‘`´]/g, "'").replace(/\s/g, '');
  if (text !== field.value) field.value = text;
  setMoveMessage('');
  const letters = splitKlingonLetters(text);
  view.path = letters && letters.length <= maxBoggleLetters ? findBogglePath(letters, dice, rules) : null;
  labelBoggleDice(view);
}

function setBoggleText(view, text) {
  view.field.value = text;
  readBoggleField(view);
}

// A letter such as tlh goes as a whole.
function removeBoggleLetter(view) {
  const {field, path} = view;
  const text = field.value;
  const letters = splitKlingonLetters(text);
  if (!letters) {
    setBoggleText(view, text.slice(0, -1));
    return;
  }
  const clicked = path?.slice(0, -1);
  setBoggleText(view, letters.slice(0, -1).join(''));
  if (clicked) view.path = clicked; // Keeps the chosen dice instead of searching again.
  labelBoggleDice(view);
}

function handleBoggleFieldKey(view, event) {
  const {field} = view;
  const atEnd = field.selectionStart === field.selectionEnd && field.selectionEnd === field.value.length;
  const withModifier = event.ctrlKey || event.altKey || event.metaKey;
  if (event.key === 'Escape') setBoggleText(view, '');
  else if (event.key === 'Backspace' && atEnd && !withModifier) removeBoggleLetter(view);
  else return;
  event.preventDefault();
}

function addBoggleWord(view) {
  const word = view.field.value;
  if (view.closed || !word) return;
  const letters = splitKlingonLetters(word);
  let refusal = '';
  if (!letters) refusal = uiText(
    `„${word}“ ist nicht klingonisch geschrieben. Achte auf Groß- und Kleinbuchstaben.`,
    `“${word}” is not Klingon spelling. Mind upper and lower case.`
  );
  else if (letters.length < 2) refusal = uiText(
    'Ein Wort hat mindestens zwei Buchstaben.',
    'A word has at least two letters.'
  );
  else if (!view.path) refusal = uiText(
    `„${word}“ geht mit diesen Würfeln nicht.`,
    `“${word}” is not possible with these dice.`
  );
  else if (view.words.includes(word)) refusal = uiText(`„${word}“ hast du schon.`, `You already have “${word}”.`);
  else if (!hasRoomForBoggleWord(view, word)) refusal = errorText(new Error('too_many_words'));
  if (refusal) {
    setMoveMessage(refusal);
    view.field.select();
    return;
  }
  view.words = [...view.words, word];
  setBoggleText(view, '');
  boggleWordsChanged(view);
}

function hasRoomForBoggleWord(view, word) {
  return view.words.length < maxBoggleWords
    && new Blob([boggleWordsRequest(view, [...view.words, word])]).size <= maxBoggleRequestLength;
}

function removeBoggleWord(view, word) {
  if (view.closed) return;
  view.words = view.words.filter(item => item !== word);
  boggleWordsChanged(view);
}

function boggleWordsChanged(view) {
  renderBoggleWords(view);
  if (view.guessing) {
    boggleGuesses = {gameId: view.gameId, leg: view.leg, words: view.words};
    return;
  }
  view.changed = true;
  clearTimeout(view.timers.send);
  view.timers.send = setTimeout(() => syncBoggleWords(view), BOGGLE_SEND_DELAY_MS);
}

// The newest word comes first.
function renderBoggleWords({entry, words, closed, guessing}) {
  const hint = uiText('streichen', 'remove');
  const markup = words.toReversed().map(word => {
    const text = escapeHtml(word);
    return `<li><button type="button" data-word="${text}" title="${hint}" aria-label="${text}, ${hint}"`
      + `${closed ? ' disabled' : ''}>${klingonMarkup(word)}</button></li>`;
  }).join('');
  const count = guessing
    ? uiText(
      `Mitraten ohne Wertung, deine Worte: ${words.length}`,
      `Guess along without scoring, your words: ${words.length}`
    )
    : uiText(`Deine Worte: ${words.length}`, `Your words: ${words.length}`);
  const counter = entry.querySelector('.boggle-count');
  if (counter.textContent !== count) counter.textContent = count;
  const list = entry.querySelector('.boggle-words');
  // Unchanged content stays, so that a chat message does not take the focus away.
  if (list.dataset.markup === markup) return;
  list.dataset.markup = markup;
  list.innerHTML = markup;
  requestAnimationFrame(syncFeedHeight);
}

function boggleWordsRequest({gameId, leg}, words) {return JSON.stringify({gameId, leg, words});}

// Gets the stored words once and then sends the whole list after every change, one request at a time.
async function syncBoggleWords(view) {
  clearTimeout(view.timers.send);
  if (view.syncing || tutorialRunning()) return; // The practice room exists only in the browser.
  view.syncing = true;
  const {run} = view;
  const isCurrent = () => boggleView === view && run === sessionRun;
  const path = `/api/rooms/${view.session.roomCode}/boggle-words`;
  try {
    if (!view.loaded) {
      const stored = await call(path, {}, view.session);
      if (!isCurrent()) return;
      view.words = [...new Set([...stored.words, ...view.words])];
      view.loaded = true;
      renderBoggleWords(view);
    }
    while (view.changed) {
      view.changed = false;
      await call(path, {method: 'POST', body: boggleWordsRequest(view, view.words)}, view.session);
      if (!isCurrent()) return;
    }
  } catch (error) {
    if (!isCurrent()) return;
    view.changed = true;
    if (error.unreachable || error.status === 429)
      view.timers.send = setTimeout(() => syncBoggleWords(view), BOGGLE_RETRY_DELAY_MS);
    else fail(error, run, {moveMessage: errorText(error)});
  } finally {
    view.syncing = false;
  }
}

// The time is up or everyone wants to end the set: nothing more can be added, and the last words are sent at once.
function closeBoggleEntry(view) {
  if (boggleView !== view) return;
  view.closed = true;
  for (const control of [
    ...view.entry.querySelectorAll('input, button'),
    ...view.grid.querySelectorAll('button'),
    ...view.actions
  ]) control.disabled = true;
  setBoggleText(view, '');
  setMoveMessage(uiText('Durchgang zu Ende, Auswertung läuft …', 'The set is over, evaluating …'));
  if (!view.guessing) syncBoggleWords(view);
}

// Typing works wherever the focus is, except in other fields and in dialogs.
document.addEventListener('keydown', event => {
  const view = boggleView;
  if (!view?.field || view.closed || $('room').hidden || event.ctrlKey || event.altKey || event.metaKey) return;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName) || document.querySelector('dialog[open]')) return;
  if (event.key === 'Enter' && event.target === document.body) {
    addBoggleWord(view);
    return;
  }
  if (event.key !== 'Backspace' && (event.key.length !== 1 || event.key === ' ')) return;
  view.field.focus({preventScroll: true});
  view.field.setSelectionRange(view.field.value.length, view.field.value.length);
});

// ----- Evaluation -----

function renderBoggleResult(view, data) {
  view.result = data;
  const names = data.scores.map(score => score.displayName);
  const own = data.scores.findIndex(score => score.participantId === session?.participantId);
  const scores = data.scores.toSorted((a, b) => b.points - a.points).map(({displayName, points, words}) => {
    const count = words === 1 ? uiText('1 Wort', '1 word') : uiText(`${words} Worte`, `${words} words`);
    return `<li><strong>${escapeHtml(displayName)}</strong> ${pointsText(points)} <small>(${count})</small></li>`;
  }).join('');
  const found = data.words.map(item => boggleResultRow(item, {
    finders: item.players.map(position => names[position]).join(', '),
    isOwn: item.players.includes(own) || view.guesses.includes(item.word)
  })).join('');
  const missedTitle = uiText(
    `Nicht gefunden, die besten ${data.missed.length} (möglich waren ${data.possible} Worte)`,
    `Not found, the best ${data.missed.length} (${data.possible} words were possible)`
  );
  const missed = data.missed
    .map(item => boggleResultRow({...item, valid: true}, {isOwn: view.guesses.includes(item.word)}))
    .join('');
  const markup = `<div class="boggle-summary">${createBoggleGrid(data.dice, false).outerHTML}<ul>${scores}</ul></div>`
    + boggleGuessesMarkup(view.guesses, data)
    + (found
      ? boggleResultTable(uiText('Gefundene Worte', 'Found words'), found, true)
      : `<p>${uiText('Niemand hat ein Wort gefunden.', 'Nobody has found a word.')}</p>`)
    + (missed ? boggleResultTable(missedTitle, missed, false) : '');
  if (view.markup !== markup) {
    view.markup = markup;
    view.results.innerHTML = markup;
    markBoggleResultWord(view, view.markedWord);
    requestAnimationFrame(syncFeedHeight);
  }
  loadBoggleMeanings(view, data);
}

// Pointing at a word marks its dice. On a touch screen the mark stays until another word is tapped.
function bindBoggleResults(view) {
  const markRow = event => {
    const row = event.target.closest('tr[data-word]');
    if (row) markBoggleResultWord(view, row.dataset.word);
    else if (event.pointerType === 'mouse') markBoggleResultWord(view, null);
  };
  view.results.addEventListener('pointerover', markRow);
  view.results.addEventListener('focusin', markRow);
  view.results.addEventListener('focusout', () => markBoggleResultWord(view, null));
  view.results.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse') markBoggleResultWord(view, null);
  });
}

// Turns the dice so that the letters of the word are on top. The others lie with the consonant on top.
// If a word can be formed in several ways, this shows one of them.
function markBoggleResultWord(view, word) {
  view.markedWord = word;
  const path = word ? findBogglePath(splitKlingonLetters(word), view.dice, boggleRules()) ?? [] : [];
  view.results.querySelector('.boggle-grid').classList.toggle('boggle-marking', path.length > 0);
  view.results.querySelectorAll('.dice-die').forEach((element, index) => {
    const side = path.find(step => step.die === index)?.side;
    element.classList.toggle('boggle-used', side !== undefined);
    element.classList.toggle('dice-flipped', side === boggleSides.vowel);
  });
  view.results.querySelectorAll('tr[data-word]').forEach(row =>
    row.classList.toggle('boggle-marked', path.length > 0 && row.dataset.word === word));
}

// The words of a spectator, rated with the same rules as BoggleResult in the API.
// Null until the dictionary has answered for all words that are not part of the evaluation.
function rateBoggleGuesses(guesses, data) {
  const payload = currentRulePayload();
  const allowsDerived = ruleValue(payload, 'derivedWords') === 1;
  const sharedScoreNothing = ruleValue(payload, 'sharedWords') === 1;
  const found = new Map(data.words.map(item => [item.word, item.valid]));
  const missed = new Set(data.missed.map(item => item.word));
  if (guesses.some(word => !found.has(word) && !missed.has(word) && !boggleMeanings.has(word))) return null;
  return guesses.map(word => {
    const entry = boggleMeanings.get(word);
    const exists = missed.has(word) || entry?.known || (allowsDerived && entry?.analyses?.length > 0);
    const valid = found.get(word) ?? Boolean(exists);
    if (!valid) return {word, valid, points: 0 - ruleValue(payload, 'wrongWords')};
    if (sharedScoreNothing && found.has(word)) return {word, valid, points: 0};
    const letters = splitKlingonLetters(word).filter(letter => !tileVowels.includes(letter));
    return {word, valid, points: letters.reduce((sum, consonant) => sum + tilePoints({consonant}), 0)};
  }).sort((a, b) => b.valid - a.valid || b.points - a.points || (a.word < b.word ? -1 : 1));
}

function boggleGuessesMarkup(guesses, data) {
  if (!guesses.length) return '';
  const rated = rateBoggleGuesses(guesses, data);
  if (!rated) return `<p>${uiText('Deine Worte werden geprüft …', 'Checking your words …')}</p>`;
  const total = rated.reduce((sum, item) => sum + item.points, 0);
  const rank = 1 + data.scores.filter(({points}) => points > total).length;
  const summary = uiText(
    `Du hättest ${pointsText(total)}, das wäre Platz ${rank}.`,
    `You would have ${pointsText(total)}, that would be place ${rank}.`
  );
  const rows = rated.map(item => boggleResultRow(item, {})).join('');
  return `<p class="boggle-guess-result">${summary}</p>`
    + boggleResultTable(uiText('Deine Worte (ohne Wertung)', 'Your words (without scoring)'), rows, false);
}

function boggleResultTable(title, rows, withFinders) {
  const finders = withFinders ? `<th scope="col">${uiText('Gefunden von', 'Found by')}</th>` : '';
  return `<table class="boggle-table"><caption>${escapeHtml(title)}</caption><thead><tr>`
    + `<th scope="col">${uiText('Wort', 'Word')}</th><th scope="col">${uiText('Übersetzung', 'Translation')}</th>`
    + `<th scope="col">${uiText('Punkte', 'Points')}</th>${finders}</tr></thead><tbody>${rows}</tbody></table>`;
}

function boggleResultRow({word, points, valid}, {finders, isOwn}) {
  const dictionary = boggleMeanings.get(word);
  const url = uiText(dictionary?.wikiUrlDe, dictionary?.wikiUrlEn);
  const name = url
    ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(word)}</a>`
    : escapeHtml(word);
  const meaning = valid
    ? wordMeaningMarkup(word, dictionary, false)
    : uiText('Dieses Wort gibt es nicht.', 'This word does not exist.');
  const classes = [!valid && 'boggle-wrong', isOwn && 'boggle-own'].filter(Boolean).join(' ');
  return `<tr class="${classes}" data-word="${escapeHtml(word)}">`
    + `<th scope="row" lang="tlh">${name}</th><td>${meaning}</td>`
    + `<td>${numberText(points)}</td>${finders === undefined ? '' : `<td>${escapeHtml(finders)}</td>`}</tr>`;
}

// The room only has the words. Their translations come from the dictionary, in several requests if there are many.
async function loadBoggleMeanings(view, data) {
  const wrong = new Set(data.words.filter(item => !item.valid).map(item => item.word));
  const words = [...view.guesses, ...[...data.words, ...data.missed].map(item => item.word)];
  const missing = [...new Set(words)]
    .filter(word => !wrong.has(word) && !boggleMeanings.has(word))
    .slice(0, meaningsPerRequest);
  if (!missing.length || boggleMeaningsPending) return;
  boggleMeaningsPending = true;
  try {
    const query = missing.map(encodeURIComponent).join(',');
    const meanings = await call(`/api/dictionary/meanings?words=${query}`, {}, null);
    for (const word of missing) boggleMeanings.set(word, meanings[word] ?? null);
  } catch (error) {
    // The table is complete without them. The next change in the room tries it again.
    console.warn('[Boggle] Übersetzungen nicht verfügbar', error);
    return;
  } finally {
    boggleMeaningsPending = false;
  }
  // In a replay, another evaluation may be shown by now. It had to wait for this request.
  if (boggleView?.result) renderBoggleResult(boggleView, boggleView.result);
}

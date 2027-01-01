// Word help: shows the player on turn words that fit their hand. The search is the one of the NPCs.
// The rules decide whether the help is allowed, which letters it shows and whether it costs points.

const WORD_HINT_COUNT = 5;
// The words found last. Asking again shows the same ones, with the letters revealed so far.
let wordHints = {key: null, hints: []};
let wordHintTurn = null; // The turn in which the help was used last.

// One of wordHintKinds.
function wordHintRule() {return ruleValue(currentRulePayload(), 'wordHint');}

// Every turn ends with a new entry in the history.
function currentTurnKey(state) {
  return [state.gameId, state.diceTurn, state.history?.at(-1)?.sequence ?? 0].join(':');
}

async function showWordHints() {
  if (!session || $('wordHint').disabled) return;
  const current = session;
  const run = sessionRun;
  const turn = currentTurnKey(current.state);
  // Rerolled dice allow other words.
  const key = [turn, ...current.hand.tiles.map(tile => tile.id)].join(':');
  if (wordHints.key === key) {
    openWordHintDialog(turn);
    return;
  }
  const halfPoints = ruleValue(currentRulePayload(), 'hintHalfPoints') === 1;
  if (halfPoints && wordHintTurn !== turn && !window.confirm(uiText(
    'Worthilfe verwenden? Werden Worte gefunden, zählt dieser Zug nur die halben Punkte.',
    'Use the word help? If words are found, this turn only counts half of the points.'
  ))) return;
  const onTurn = () => run === sessionRun && session?.state.gameStatus === 'active'
    && currentTurnKey(session.state) === turn;
  const request = turnRequest = {run};
  updateTurnButton();
  setMoveMessage(uiText('Worte werden gesucht …', 'Searching for words …'));
  try {
    const hints = await findWordHints(current);
    if (!onTurn()) return;
    if (!hints.length) {
      setMoveMessage(uiText('Kein passendes Wort gefunden', 'No fitting word found'));
      return;
    }
    // The words are only shown after the server knows about it.
    const {gameId, diceTurn} = current.state;
    const state = await call(`/api/rooms/${current.roomCode}/actions`, {
      method: 'POST', body: JSON.stringify({gameId, diceTurn, type: 'use_hint', payload: {}})
    }, current);
    wordHintTurn = turn;
    wordHints = {key, hints};
    await applyRoomState(state, run);
    if (!onTurn()) return;
    setMoveMessage('');
    openWordHintDialog(turn);
  } catch (error) {
    if (onTurn()) setMoveMessage('');
    fail(error, run);
  } finally {
    if (turnRequest === request) turnRequest = null;
    updateTurnButton();
  }
}

// Asks the server about the words, because only it knows the points and the translation for sure.
async function findWordHints(current) {
  const {state, participantId, hand} = current;
  const dictionary = await ensureNpcWordCache();
  const moves = await findNpcMoves(dictionary, {
    ...moveSearch(state, participantId, hand.tiles),
    hintCount: WORD_HINT_COUNT
  });
  for (let start = 0; start < moves.length; start += WORD_HINT_COUNT) {
    const batch = moves.slice(start, start + WORD_HINT_COUNT);
    const checked = await Promise.all(batch.map(move => checkWordHint(current, move)));
    const hints = checked.filter(Boolean);
    if (hints.length) return hints.sort((a, b) => b.result.points - a.result.points);
  }
  return [];
}

// Null if the server rejects the move.
async function checkWordHint(current, {tiles}) {
  const {gameId, diceTurn} = current.state;
  try {
    const result = await call(`/api/rooms/${current.roomCode}/actions`, {
      method: 'POST', body: JSON.stringify({gameId, diceTurn, type: 'validate_turn', payload: {tiles, hint: true}})
    }, current);
    return {tiles, result, revealed: new Set()};
  } catch (error) {
    if (error.status !== 400) throw error;
    return null;
  }
}

// Letters on the board are always shown. Crossing words share a tile, so revealed letters are stored by position.
function isHintLetterHidden({tiles, revealed}, tile) {
  const position = boardPosition(tile);
  if (revealed.has(position) || !tiles.some(own => boardPosition(own) === position)) return false;
  const isVowel = tileVowels.includes(tile.face);
  switch (wordHintRule()) {
    case wordHintKinds.consonants: return isVowel;
    case wordHintKinds.vowels: return !isVowel;
    case wordHintKinds.translation: return true;
    default: return false;
  }
}

function firstHiddenHintLetter(hint) {
  return hint.result.words.flatMap(({tiles}) => tiles).find(tile => isHintLetterHidden(hint, tile));
}

function wordHintMarkup(hint) {
  const {result} = hint;
  const words = result.words.map(({word, tiles}, index) => {
    const complete = !tiles.some(tile => isHintLetterHidden(hint, tile));
    return {
      text: complete ? word : tiles.map(tile => isHintLetterHidden(hint, tile) ? '_' : tile.face).join(' '),
      meaning: wordMeaningMarkup(word, result.dictionaries[index], complete)
    };
  });
  const meanings = words.map(({meaning}) => meaning).filter(Boolean).join('\n');
  return `<strong lang="tlh">${escapeHtml(words.map(({text}) => text).join(' · '))}</strong>`
    + `<span>${escapeHtml(pointsText(result.points, result))}</span><small>${meanings}</small>`;
}

function wordHintInstruction() {
  if (wordHintRule() === wordHintKinds.fullWord) return uiText(
    'Wähle ein Wort, um es aufs Brett zu legen. Den Zug beendest du selbst.',
    'Choose a word to place it on the board. You end the turn yourself.'
  );
  return uiText(
    'Welches Wort ist es? Jeder Klick deckt einen Buchstaben auf.\n'
      + 'Ein vollständiges Wort legt der nächste Klick aufs Brett.',
    'Which word is it? Each click reveals a letter.\n'
      + 'Once a word is complete, the next click places it on the board.'
  );
}

function openWordHintDialog(turn) {
  const dialog = document.createElement('dialog');
  dialog.className = 'npc-picker-dialog';
  dialog.setAttribute('aria-labelledby', 'wordHintTitle');
  const choices = wordHints.hints
    .map((hint, index) =>
      `<button type="button" class="word-hint" data-hint="${index}">${wordHintMarkup(hint)}</button>`)
    .join('');
  dialog.innerHTML = `<header><h2 id="wordHintTitle">${uiText('Worthilfe', 'Word help')}</h2>`
    + `<button type="button" class="word-hint-close">${uiText('Schließen', 'Close')}</button></header>`
    + `<div class="hint paragraphs">${paragraphsMarkup(wordHintInstruction())}</div>`
    + `<div class="npc-picker-list">${choices}</div>`;
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const hint = wordHints.hints[button.dataset.hint];
    const hidden = hint && firstHiddenHintLetter(hint);
    if (hidden) {
      hint.revealed.add(boardPosition(hidden));
      button.innerHTML = wordHintMarkup(hint);
      return;
    }
    dialog.close();
    if (!hint || !session || currentTurnKey(session.state) !== turn || $('wordHint').disabled) return;
    placeMove(hint.tiles);
    setMoveMessage(pointsText(hint.result.points, hint.result), moveMeaningMarkup(hint.result));
  });
  document.body.append(dialog);
  dialog.showModal();
}

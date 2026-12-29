// Word help: shows the player on turn words that fit their hand. The search is the one of the NPCs.
// The rules decide whether the help is allowed and whether it costs points.

const WORD_HINT_COUNT = 5;
let wordHints = {key: null, hints: []}; // The words found last. Asking again shows the same ones.
let wordHintTurn = null; // The turn in which the help was used last.

// 0: not allowed, 1: allowed for half of the points, 2: allowed.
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
  if (wordHintRule() === 1 && wordHintTurn !== turn && !window.confirm(uiText(
    'Worthilfe verwenden? Werden Wörter gefunden, zählt dieser Zug nur die halben Punkte.',
    'Use the word help? If words are found, this turn only counts half of the points.'
  ))) return;
  const onTurn = () => run === sessionRun && session?.state.gameStatus === 'active'
    && currentTurnKey(session.state) === turn;
  const request = turnRequest = {run};
  updateTurnButton();
  setMoveMessage(uiText('Wörter werden gesucht …', 'Searching for words …'));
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
    return {tiles, result};
  } catch (error) {
    if (error.status !== 400) throw error;
    return null;
  }
}

function openWordHintDialog(turn) {
  const dialog = document.createElement('dialog');
  dialog.className = 'npc-picker-dialog';
  dialog.setAttribute('aria-labelledby', 'wordHintTitle');
  const choices = wordHints.hints.map(({result}, index) => {
    const words = result.words.map(({word}) => word).join(' · ');
    return `<button type="button" class="word-hint" data-hint="${index}">`
      + `<strong>${escapeHtml(words)}</strong><span>${escapeHtml(pointsText(result.points, result))}</span>`
      + `<small>${escapeHtml(moveMeaningText(result))}</small></button>`;
  }).join('');
  dialog.innerHTML = `<header><h2 id="wordHintTitle">${uiText('Worthilfe', 'Word help')}</h2>`
    + `<button type="button" class="word-hint-close">${uiText('Schließen', 'Close')}</button></header>`
    + `<p class="hint">${uiText(
      'Wähle ein Wort, um es aufs Brett zu legen. Den Zug beendest du selbst.',
      'Choose a word to place it on the board. You end the turn yourself.'
    )}</p><div class="npc-picker-list">${choices}</div>`;
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    dialog.close();
    const hint = wordHints.hints[button.dataset.hint];
    if (!hint || !session || currentTurnKey(session.state) !== turn || $('wordHint').disabled) return;
    placeMove(hint.tiles);
    setMoveMessage(pointsText(hint.result.points, hint.result), moveMeaningText(hint.result));
  });
  document.body.append(dialog);
  dialog.showModal();
}

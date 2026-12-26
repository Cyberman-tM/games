// Computer players.

let npcWordListPromise = null;
let npcWordListCheckedRun = null;
let npcWorker = null;
let npcWorkerVersion = null;
let npcWorkerRequest = 0;
let npcTurnInFlight = null;
let npcTurnHandled = null;

function readNpcWordCache() {
  try {
    const stored = JSON.parse(localStorage.getItem(NPC_WORDS_KEY) || 'null');
    return stored && typeof stored.version === 'string' && Array.isArray(stored.words) ? stored : null;
  } catch {
    localStorage.removeItem(NPC_WORDS_KEY);
    return null;
  }
}

async function ensureNpcWordCache() {
  if (npcWordListCheckedRun === sessionRun) return readNpcWordCache();
  if (npcWordListPromise) return npcWordListPromise;
  const requestRun = sessionRun;
  npcWordListPromise = (async () => {
    const cached = readNpcWordCache();
    const headers = cached ? {'if-none-match': `"${cached.version}"`} : {};
    try {
      const response = await fetch(`${base}/api/dictionary/words`, {headers});
      if (response.status === 304 && cached) return cached;
      if (!response.ok) throw new Error(`dictionary_http_${response.status}`);
      const data = await response.json();
      if (typeof data.version !== 'string'
        || !Array.isArray(data.words)
        || data.words.some(word => typeof word !== 'string') ||
        !Array.isArray(data.nounStems) || data.nounStems.some(word => typeof word !== 'string') ||
        !Array.isArray(data.verbStems) || data.verbStems.some(word => typeof word !== 'string'))
        throw new Error('dictionary_response_invalid');
      localStorage.setItem(NPC_WORDS_KEY, JSON.stringify(data));
      return data;
    } catch (error) {
      if (cached) return cached;
      throw error;
    }
  })().finally(() => {
    npcWordListPromise = null;
    if (sessionRun === requestRun) npcWordListCheckedRun = requestRun;
  });
  return npcWordListPromise;
}

function findNpcMoves(dictionary, state, hand, difficulty, preferences = null) {
  npcWorker ??= new Worker(new URL('npc/word-npc-worker.mjs', location.href), {type: 'module'});
  const requestId = ++npcWorkerRequest;
  return new Promise((resolve, reject) => {
    const onMessage = event => {
      if (event.data?.requestId !== requestId) return;
      npcWorker.removeEventListener('message', onMessage);
      clearTimeout(timeout);
      resolve(event.data.moves ?? []);
    };
    npcWorker.addEventListener('message', onMessage);
    npcWorker.postMessage({
      requestId, version: dictionary.version, words: npcWorkerVersion === dictionary.version ? null : dictionary.words,
      nounStems: npcWorkerVersion === dictionary.version
        ? null
        : dictionary.nounStems, verbStems: npcWorkerVersion === dictionary.version
          ? null
          : dictionary.verbStems, boardTiles: state.boardTiles ?? [], hand, difficulty, preferences
    });
    npcWorkerVersion = dictionary.version;
    const timeout = setTimeout(() => {
      npcWorker.removeEventListener('message', onMessage);
      reject(new Error('npc_search_timeout'));
    }, 30000);
  });
}

async function maybeRunNpcTurn(state, isLeader) {
  const npc = state.participants?.find(player => player.id === state.currentTurnParticipantId && player.isNpc);
  if (!isLeader || !npc || state.gameKey !== 'scrabble' || state.gameStatus !== 'active') return;
  const lastSequence = state.history?.at(-1)?.sequence ?? 0;
  const turnKey = `${state.gameId}:${npc.id}:${lastSequence}`;
  if (npcTurnInFlight === turnKey || npcTurnHandled === turnKey) return;
  npcTurnInFlight = turnKey;
  npcTurnHandled = turnKey;
  const current = session;
  const run = sessionRun;
  try {
    const [dictionary, privateHand] = await Promise.all([
      ensureNpcWordCache(),
      call(`/api/rooms/${current.roomCode}/npcs/${encodeURIComponent(npc.id)}/hand`, {}, current)
    ]);
    if (!session || run !== sessionRun || session.state.currentTurnParticipantId !== npc.id) return;
    const difficulty = npc.npcDifficulty ?? 'easy';
    const passChance = difficulty === 'strong' ? 0.03 : difficulty === 'medium' ? 0.10 : 0.22;
    if (Math.random() < passChance) {
      const result = await call(
        `/api/rooms/${current.roomCode}/npcs/${encodeURIComponent(npc.id)}/actions`,
        {
          method: 'POST',
          body: JSON.stringify({gameId: session.state.gameId, type: 'end_turn', payload: {emptyTurn: true}})
        },
        current
      );
      await applyRoomState(result, run);
      return;
    }
    const moves = await findNpcMoves(
      dictionary,
      session.state,
      privateHand.tiles ?? [],
      npc.npcDifficulty ?? 'easy',
      npc.npcPreferences
    );
    let committed = false;
    for (const move of moves) {
      const baseAction = {gameId: session.state.gameId, type: 'validate_turn', payload: {tiles: move.tiles}};
      try {
        const validation = await call(
          `/api/rooms/${current.roomCode}/npcs/${encodeURIComponent(npc.id)}/actions`,
          {method: 'POST', body: JSON.stringify(baseAction)},
          current
        );
        if (!Array.isArray(validation.words)
          || !Array.isArray(validation.dictionaries)
          || validation.words.length !== validation.dictionaries.length)
          continue;
        const unknownWords = validation.words.filter((word, index) => validation.dictionaries[index]?.known !== true);
        if (unknownWords.some(word => !move.derived || word.word !== move.word)) continue;
        const result = await call(
          `/api/rooms/${current.roomCode}/npcs/${encodeURIComponent(npc.id)}/actions`,
          {method: 'POST', body: JSON.stringify({...baseAction, type: 'end_turn'})},
          current
        );
        committed = true;
        await applyRoomState(result, run);
        break;
      } catch (error) {
        if (error.message === 'not_your_turn'
          || error.message === 'game_not_active'
          || error.message === 'version_conflict')
          break;
      }
    }
    if (!committed && session && run === sessionRun && session.state.currentTurnParticipantId === npc.id) {
      const result = await call(`/api/rooms/${current.roomCode}/npcs/${encodeURIComponent(npc.id)}/actions`, {
        method: 'POST', body: JSON.stringify({
          gameId: session.state.gameId,
          type: 'end_turn',
          payload: {emptyTurn: true}
        })
      }, current);
      await applyRoomState(result, run);
    }
  } catch (error) {
    if (npcTurnHandled === turnKey) npcTurnHandled = null;
    console.warn('[NPC] Zug konnte nicht ausgeführt werden', error);
  } finally {
    if (npcTurnInFlight === turnKey) npcTurnInFlight = null;
  }
}

async function addNpc() {
  const current = session;
  const run = sessionRun;
  if (!current || !canConfigureGame(current.state) || current.state.gameKey !== 'scrabble') return;
  try {
    const catalog = await call('/api/npc-catalog', {}, current);
    const existing = new Set(current.state.participants
      .filter(player => player.isNpc)
      .map(player => player.npcCatalogId));
    const dialog = document.createElement('dialog');
    dialog.className = 'npc-picker-dialog';
    const cards = catalog.profiles.map(profile => {
      const pref = profile.preferences || {};
      const ability = profile.abilities?.[current.state.gameKey];
      const scope = pref.wordScope === 'stems'
        ? uiText('Nur Wortstämme', 'Word stems only')
        : pref.partsOfSpeech?.includes('noun')
          ? uiText('Nur Nomen', 'Nouns only')
          : uiText('Alle Wörterbuchwörter', 'All dictionary words');
      const preference = pref.preferredPartsOfSpeech?.includes('noun')
        ? uiText(' · bevorzugt Nomen', ' · prefers nouns')
        : '';
      const summary = scope + preference;
      const abilityLabel = {
        easy: uiText('Anfänger', 'Beginner'),
        medium: uiText('Fortschrittlich', 'Advanced'),
        strong: uiText('Experte', 'Expert')
      }[ability]
        || uiText('Für dieses Spiel nicht verfügbar', 'Unavailable for this game');
      const disabled = existing.has(profile.id) || !ability;
      return `<article class="npc-picker-card">`
        + `<div class="npc-picker-avatar">${avatarMarkup({avatar: profile.avatar})}</div>`
        + `<div class="npc-picker-info">`
        + `<strong>${escapeHtml(uiText(profile.name, profile.nameEn || profile.name))}</strong>`
        + `<span>${abilityLabel}</span>`
        + `<small>${summary}${pref.allowNounSuffixes ? uiText(' · Nominal-Suffixe', ' · noun suffixes') : ''}</small></div>`
        + `<button type="button" data-catalog-id="${escapeHtml(profile.id)}" ${disabled ? 'disabled' : ''}>`
        + `${existing.has(profile.id) ? uiText('Hinzugefügt', 'Added') : uiText('Hinzufügen', 'Add')}</button></article>`;
    }).join('');
    dialog.innerHTML = `<header><h2>${uiText('NPC auswählen', 'Choose an NPC')}</h2>`
      + `<button type="button" class="npc-picker-close">${uiText('Schließen', 'Close')}</button></header>`
      + `<div class="npc-picker-list">${cards || `<p>${uiText(
      'Aktuell sind keine NPCs freigegeben.',
      'No NPCs are currently available.'
    )}</p>`}</div>`;
    document.body.append(dialog);
    dialog.querySelector('.npc-picker-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => dialog.remove());
    dialog.querySelectorAll('[data-catalog-id]').forEach(button => button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        const state = await call(
          `/api/rooms/${current.roomCode}/npcs`,
          {method: 'POST', body: JSON.stringify({catalogId: button.dataset.catalogId})},
          current
        );
        await applyRoomState(state, run);
        dialog.close();
      }
      catch (error) {
        button.disabled = false;
        fail(error, run);
      }
    }));
    dialog.showModal();
  } catch (error) {fail(error, run);}
}

async function removeNpc(id) {
  const current = session;
  const run = sessionRun;
  if (!current || !id) return;
  try {
    const state = await call(
      `/api/rooms/${current.roomCode}/npcs/${encodeURIComponent(id)}`,
      {method: 'DELETE'},
      current
    );
    await applyRoomState(state, run);
  } catch (error) {fail(error, run);}
}

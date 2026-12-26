// Computer players.

const NPC_RETRY_MS = 3000;
const NPC_MAX_ATTEMPTS = 5;
let npcDictionary = null;
let npcWordListPromise = null;
let npcWordListCheckedRun = null;
let npcWorker = null;
let npcWorkerVersion = null;
let npcWorkerRequest = 0;
let npcTurnInFlight = null;
let npcTurnHandled = null;
let npcFailedTurn = {key: null, attempts: 0};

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
  if (npcDictionary && npcWordListCheckedRun === sessionRun) return npcDictionary;
  if (npcWordListPromise) return npcWordListPromise;
  const requestRun = sessionRun;
  npcWordListPromise = (async () => {
    const cached = npcDictionary ?? readNpcWordCache();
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
      try {
        localStorage.setItem(NPC_WORDS_KEY, JSON.stringify(data));
      } catch (error) {
        console.warn('[NPC] Wortliste konnte nicht im Browser gespeichert werden', error);
      }
      return data;
    } catch (error) {
      if (cached) return cached;
      throw error;
    }
  })().then(dictionary => {
    npcDictionary = dictionary;
    if (sessionRun === requestRun) npcWordListCheckedRun = requestRun;
    return dictionary;
  }).finally(() => {npcWordListPromise = null;});
  return npcWordListPromise;
}

function findNpcMoves(dictionary, boardTiles, hand, difficulty, preferences = null) {
  npcWorker ??= new Worker(new URL('npc/word-npc-worker.mjs', location.href), {type: 'module'});
  const worker = npcWorker;
  const requestId = ++npcWorkerRequest;
  const known = npcWorkerVersion === dictionary.version;
  return new Promise((resolve, reject) => {
    const finish = () => {
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      clearTimeout(timeout);
    };
    // A broken worker is replaced on the next attempt.
    const fail = message => {
      finish();
      worker.terminate();
      if (npcWorker === worker) {
        npcWorker = null;
        npcWorkerVersion = null;
      }
      reject(new Error(message));
    };
    const onMessage = event => {
      if (event.data?.requestId !== requestId) return;
      finish();
      resolve(event.data.moves ?? []);
    };
    const onError = () => fail('npc_search_failed');
    const timeout = setTimeout(() => fail('npc_search_timeout'), 30000);
    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    worker.postMessage({
      requestId,
      version: dictionary.version,
      words: known ? null : dictionary.words,
      nounStems: known ? null : dictionary.nounStems,
      verbStems: known ? null : dictionary.verbStems,
      boardTiles,
      hand,
      difficulty,
      preferences
    });
    npcWorkerVersion = dictionary.version;
  });
}

// Adds the points each board tile gives this player. The rule for that is the scoring scope in the rules code.
function npcBoardTiles(state, playerId) {
  const scope = Number((BigInt(currentRulePayload()) >> 9n) & 7n);
  const owners = new Map((state.history ?? []).map(event => [event.sequence, event.actorId]));
  return (state.boardTiles ?? []).map(tile => {
    const scopes = tile.isStarter ? [1, 2, 4, 5] : owners.get(tile.sequence) === playerId ? [3, 4, 5] : [2, 5];
    return {...tile, points: scopes.includes(scope) ? tilePointValues[tile.face] ?? 0 : 0};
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
  const run = sessionRun;
  try {
    const attempts = npcFailedTurn.key === turnKey ? npcFailedTurn.attempts : 0;
    await playNpcTurn(npc, run, attempts >= NPC_MAX_ATTEMPTS);
  } catch (error) {
    if (npcTurnHandled === turnKey) npcTurnHandled = null;
    npcFailedTurn = {key: turnKey, attempts: npcFailedTurn.key === turnKey ? npcFailedTurn.attempts + 1 : 1};
    console.warn('[NPC] Zug konnte nicht ausgeführt werden, neuer Versuch folgt', error);
    setTimeout(() => retryNpcTurn(run), NPC_RETRY_MS);
  } finally {
    if (npcTurnInFlight === turnKey) npcTurnInFlight = null;
  }
}

function retryNpcTurn(run) {
  if (!session || run !== sessionRun) return;
  const isLeader = session.state.participants.some(player => player.id === session.participantId && player.isLeader);
  maybeRunNpcTurn(session.state, isLeader);
}

// giveUp: earlier attempts failed, so the NPC passes to keep the game going.
async function playNpcTurn(npc, run, giveUp) {
  const current = session;
  const npcPath = `/api/rooms/${current.roomCode}/npcs/${encodeURIComponent(npc.id)}`;
  const stillOnTurn = () => session && run === sessionRun && session.state.currentTurnParticipantId === npc.id;
  const endTurn = payload => call(
    `${npcPath}/actions`,
    {method: 'POST', body: JSON.stringify({gameId: session.state.gameId, type: 'end_turn', payload})},
    current
  );
  const pass = async () => applyRoomState(await endTurn({emptyTurn: true}), run);

  if (giveUp || Math.random() < (npc.npcPreferences?.passChance ?? 0)) return pass();
  const [dictionary, privateHand] = await Promise.all([ensureNpcWordCache(), call(`${npcPath}/hand`, {}, current)]);
  if (!stillOnTurn()) return;
  const moves = await findNpcMoves(
    dictionary,
    npcBoardTiles(session.state, npc.id),
    privateHand.tiles ?? [],
    npc.npcDifficulty ?? 'easy',
    npc.npcPreferences
  );
  for (const move of moves) {
    if (!stillOnTurn()) return;
    try {
      return await applyRoomState(await endTurn({tiles: move.tiles}), run);
    } catch (error) {
      // 400 rejects only this move, so the next one is tried. Any other error leads to a new attempt at the turn.
      if (error.status !== 400) throw error;
    }
  }
  if (stillOnTurn()) await pass();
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

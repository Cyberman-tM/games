// Computer players.

const NPC_RETRY_MS = 3000;
const NPC_MAX_ATTEMPTS = 5;
const NPC_THINK_SECONDS = 2; // Unless the profile sets thinkSeconds.
let npcDictionary = null;
let npcWordListPromise = null;
let npcWordListCheckedRun = null;
let npcWorker = null;
let npcWorkerVersion = null;
let npcWorkerRequest = 0;
let npcTurnInFlight = null;
let npcTurnHandled = null;
let npcFailedTurn = {key: null, attempts: 0};
const NPC_BOGGLE_INTERVAL_MS = 5000;
let npcBoggleLeg = null; // The running set in which this browser looks for the words of the NPCs.
let npcLanguage = null; // The last choice for new NPCs. Until then, the preferred language of the leader.

// words maps every word to its kinds, for example {"legh": "t"}, and tags every topic to its words, for example
// {"food": ["qagh"]}. See BACKEND_CONTRACT.md.
function isNpcWordList(data) {
  const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  return typeof data?.version === 'string'
    && isObject(data.words)
    && Object.values(data.words).every(kinds => typeof kinds === 'string')
    && isObject(data.tags)
    && Object.values(data.tags).every(Array.isArray);
}

function readNpcWordCache() {
  try {
    const stored = JSON.parse(localStorage.getItem(NPC_WORDS_KEY) || 'null');
    return isNpcWordList(stored) ? stored : null;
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
      if (!isNpcWordList(data)) throw new Error('dictionary_response_invalid');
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

// search: game, board, hand, rules and the skill of the NPC. The worker picks the search for the game.
function findNpcMoves(dictionary, search) {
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
      tags: known ? null : dictionary.tags,
      ...search
    });
    npcWorkerVersion = dictionary.version;
  });
}

// Adds the points each board tile gives this player. The rule for that is the scoring scope in the rules code.
function npcBoardTiles(state, playerId) {
  const scope = ruleValue(currentRulePayload(), 'scoringScope');
  const owners = new Map((state.history ?? []).map(event => [event.sequence, event.actorId]));
  return (state.boardTiles ?? []).map(tile => {
    const scopes = tile.isStarter ? [1, 2, 4, 5] : owners.get(tile.sequence) === playerId ? [3, 4, 5] : [2, 5];
    const counts = tile.dieId !== '00' && scopes.includes(scope);
    return {...tile, points: counts ? tilePointValues[tile.face] ?? 0 : 0};
  });
}

// The rules that decide which moves of Scrabble Dice are allowed and what they cost.
function npcDiceRules() {
  const payload = currentRulePayload();
  return {
    minimumTwoDice: ruleValue(payload, 'minimumTwoDice') === 1,
    firstWordAllDice: ruleValue(payload, 'firstWordAllDice') === 1,
    enclosedVowelPenalty: [0, 2, 4, null][ruleValue(payload, 'enclosedVowel')]
  };
}

// Scrabble: what placing the whole hand adds. Only a full hand earns the bonus.
function npcFullHandBonus(hand) {
  return hand.length === configuredHandSize() ? ruleValue(currentRulePayload(), 'fullHandBonus') * hand.length : 0;
}

// What the search needs to know about the game, for an NPC or for a player who asks for help.
function moveSearch(state, playerId, hand) {
  return {
    gameKey: state.gameKey,
    boardTiles: npcBoardTiles(state, playerId),
    hand,
    ...(state.gameKey === 'dice' ? {rules: npcDiceRules()} : {fullHandBonus: npcFullHandBonus(hand)})
  };
}

async function maybeRunNpcTurn(state, isLeader) {
  const npc = state.participants?.find(player => player.id === state.currentTurnParticipantId && player.isNpc);
  if (!isLeader || !npc || !gameOf(state).supportsNpcs || state.gameStatus !== 'active') return;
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
  const {gameId, diceTurn} = current.state;
  const act = (type, payload) => call(
    `${npcPath}/actions`,
    {method: 'POST', body: JSON.stringify({gameId, diceTurn, type, payload})},
    current
  );
  const endTurn = payload => act('end_turn', payload);
  const pass = async () => applyRoomState(await endTurn({emptyTurn: true}), run);

  if (giveUp) return pass();
  // The time to think runs during the search and only delays the turn if the search is faster.
  const thinkSeconds = npc.npcPreferences?.thinkSeconds ?? NPC_THINK_SECONDS;
  const thinking = new Promise(resolve => setTimeout(resolve, thinkSeconds * 1000));
  if (Math.random() < (npc.npcPreferences?.passChance ?? 0)) {
    await thinking;
    return stillOnTurn() ? pass() : undefined;
  }
  const [dictionary, privateHand] = await Promise.all([ensureNpcWordCache(), call(`${npcPath}/hand`, {}, current)]);
  if (!stillOnTurn()) return;
  const dice = current.state.gameKey === 'dice';
  const search = hand => findNpcMoves(dictionary, {
    ...moveSearch(session.state, npc.id, hand),
    difficulty: npc.npcDifficulty ?? 'easy',
    preferences: npc.npcPreferences,
    npcId: npc.npcCatalogId
  });
  let hand = privateHand.tiles ?? [];
  let moves = await search(hand);
  // Dice showing the trefoil may be rolled again, as often as they show it.
  while (dice && !moves.length) {
    const trefoil = hand.find(die => die.dieId !== '00' && !die.vowel);
    if (!trefoil) break;
    hand = (await act('reroll_die', {id: trefoil.id})).tiles;
    if (!stillOnTurn()) return;
    moves = await search(hand);
  }
  await thinking;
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

// ----- Boggle: all NPCs look for words at the same time, there are no turns -----

// Called with every new state. Starts with a new set and stops when it is over or somebody else leads the room.
function runBoggleNpcs(state, isLeader) {
  const npcs = state.participants.filter(player => player.isNpc && player.role === 'player');
  const isRunning = state.gameKey === 'boggle' && state.gameStatus === 'active' && !state.diceLegFinished;
  const key = isLeader && isRunning && npcs.length && !tutorialRunning()
    ? JSON.stringify([sessionRun, state.gameId, state.diceLeg])
    : null;
  const deadline = new Date(state.turnDeadline).getTime();
  if (key && npcBoggleLeg?.key === key) {
    npcBoggleLeg.deadline = deadline; // Moves forward when all players want to end the set.
    return;
  }
  clearInterval(npcBoggleLeg?.timer);
  npcBoggleLeg = null;
  if (!key) return;
  const {adjacent, once} = boggleRules();
  const leg = {
    key,
    run: sessionRun,
    session,
    gameId: state.gameId,
    leg: state.diceLeg,
    dice: state.boggleDice,
    rules: {adjacent, once, derived: ruleValue(currentRulePayload(), 'derivedWords') === 1},
    duration: state.turnTimeLimitSeconds * 1000,
    startsAt: deadline - state.turnTimeLimitSeconds * 1000,
    deadline,
    npcs: npcs.map(npc => ({npc, plan: null, sent: 0, busy: false}))
  };
  npcBoggleLeg = leg;
  leg.timer = setInterval(() => sendBoggleNpcWords(leg), NPC_BOGGLE_INTERVAL_MS);
  sendBoggleNpcWords(leg);
}

function sendBoggleNpcWords(leg) {
  if (leg.run !== sessionRun || Date.now() > leg.deadline + 1000) {
    clearInterval(leg.timer);
    return;
  }
  for (const player of leg.npcs) playBoggleNpc(leg, player);
}

// Sends the words the NPC has found up to now. The list is always complete, so a failed attempt needs no repair.
async function playBoggleNpc(leg, player) {
  if (player.busy) return;
  player.busy = true;
  try {
    player.plan ??= await planBoggleNpcWords(leg, player.npc);
    const now = Math.min(Date.now(), leg.deadline);
    const words = player.plan.filter(({at}) => leg.startsAt + at * leg.duration <= now).map(({word}) => word);
    if (npcBoggleLeg !== leg || leg.run !== sessionRun || words.length <= player.sent) return;
    await call(
      `/api/rooms/${leg.session.roomCode}/npcs/${encodeURIComponent(player.npc.id)}/boggle-words`,
      {method: 'POST', body: JSON.stringify({gameId: leg.gameId, leg: leg.leg, words})},
      leg.session
    );
    player.sent = words.length;
  } catch (error) {
    console.warn('[NPC] Boggle-Worte konnten nicht gesendet werden, neuer Versuch folgt', error);
  } finally {
    player.busy = false;
  }
}

async function planBoggleNpcWords(leg, npc) {
  return findNpcMoves(await ensureNpcWordCache(), {
    gameKey: 'boggle',
    dice: leg.dice,
    rules: leg.rules,
    points: tilePointValues,
    minutes: leg.duration / 60000,
    difficulty: npc.npcDifficulty ?? 'easy',
    preferences: npc.npcPreferences,
    npcId: npc.npcCatalogId,
    seed: `${leg.gameId}:${leg.leg}:${npc.id}`
  });
}

// The languages in which NPCs write to the chat.
function npcLanguages() {
  return {
    tlh: 'tlhIngan Hol',
    de: 'Deutsch',
    en: 'English',
    none: uiText('Keine (NPC schweigt)', 'None (NPC stays silent)')
  };
}

function npcLanguageMarkup() {
  const chosen = npcLanguage ?? ownParticipant(session)?.profile?.language ?? 'de';
  const options = Object.entries(npcLanguages())
    .map(([value, label]) => {
      const lang = value === 'tlh' ? ' lang="tlh"' : '';
      const selected = value === chosen ? ' selected' : '';
      return `<option value="${value}"${lang}${selected}>${label}</option>`;
    })
    .join('');
  return `<label class="npc-picker-language">${uiText('Chat-Sprache neuer NPCs', 'Chat language of new NPCs')}`
    + ` <select>${options}</select></label>`;
}

async function addNpc() {
  const current = session;
  const run = sessionRun;
  if (!current || !canConfigureGame(current.state) || !gameOf(current.state).supportsNpcs) return;
  try {
    const catalog = await call('/api/npc-catalog', {}, current);
    if (!session || run !== sessionRun) return;
    const dialog = document.createElement('dialog');
    dialog.className = 'npc-picker-dialog';
    dialog.setAttribute('aria-labelledby', 'npcPickerTitle');
    dialog.innerHTML = `<header><h2 id="npcPickerTitle">${uiText('NPC auswählen', 'Choose an NPC')}</h2>`
      + `<button type="button" class="npc-picker-close">${uiText('Schließen', 'Close')}</button></header>`
      + npcLanguageMarkup()
      + `<div class="npc-picker-list"></div>`;
    const list = dialog.querySelector('.npc-picker-list');
    const language = dialog.querySelector('.npc-picker-language select');
    language.addEventListener('change', () => {npcLanguage = language.value;});
    const renderCards = () => {
      list.innerHTML = catalog.profiles.map(profile => npcCardMarkup(profile, session.state)).join('')
        || `<p>${uiText('Aktuell sind keine NPCs freigegeben.', 'No NPCs are currently available.')}</p>`;
    };
    renderCards();
    document.body.append(dialog);
    dialog.querySelector('.npc-picker-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => dialog.remove());
    // Stays open, so that several NPCs can be added one after another.
    list.addEventListener('click', async event => {
      const button = event.target.closest('button');
      if (!button) return;
      const {profileId} = button.closest('[data-profile-id]').dataset;
      list.querySelectorAll('button').forEach(item => {item.disabled = true;});
      if (button.dataset.npcId) await removeNpc(button.dataset.npcId);
      else await addNpcFromCatalog(profileId, language.value, run);
      if (!session || run !== sessionRun || !canConfigureGame(session.state)) {
        dialog.close();
        return;
      }
      renderCards();
      list.querySelector(`[data-profile-id="${CSS.escape(profileId)}"] button:enabled`)?.focus();
    });
    dialog.showModal();
  } catch (error) {fail(error, run);}
}

// Without a skill for the current game, the NPC cannot play it.
function npcSkillName(skill) {
  return {
    easy: uiText('Anfänger', 'Beginner'),
    medium: uiText('Fortgeschritten', 'Advanced'),
    strong: uiText('Experte', 'Expert')
  }[skill];
}

function npcCardMarkup(profile, state) {
  const players = state.participants.filter(player => player.role === 'player');
  const npc = players.find(player => player.npcCatalogId === profile.id);
  const npcId = npc?.id;
  const full = players.length >= maxPlayers;
  const pref = profile.preferences || {};
  const ability = profile.abilities?.[state.gameKey];
  const scope = {
    stems: uiText('Nomen und Verben', 'Nouns and verbs'),
    nouns: uiText('Nur Nomen', 'Nouns only'),
    verbs: uiText('Nur Verben', 'Verbs only')
  }[pref.words] ?? uiText('Alle Wortarten', 'All kinds of words');
  const coverage = pref.vocabularyCoverage ?? 1;
  const vocabulary = coverage >= 1 ? uiText('ganzes Wörterbuch', 'whole dictionary')
    : coverage >= 0.4 ? uiText('großer Wortschatz', 'large vocabulary')
    : coverage >= 0.15 ? uiText('mittlerer Wortschatz', 'medium vocabulary')
    : uiText('kleiner Wortschatz', 'small vocabulary');
  const topics = {
    klcp1: uiText('Grundwortschatz', 'basic words'),
    anim: uiText('Tiere', 'animals'),
    food: uiText('Essen', 'food'),
    weap: uiText('Waffen', 'weapons'),
    body: uiText('Körperteile', 'parts of the body'),
    being: uiText('Wesen', 'beings'),
    place: uiText('Orte', 'places'),
    terran: uiText('Irdisches', 'things from Earth'),
    slang: uiText('Umgangssprache', 'slang'),
    archaic: uiText('alte Worte', 'archaic words'),
    reg: uiText('Dialekt', 'regional words')
  };
  const favorites = pref.favoriteChance > 0
    ? (pref.favoriteTags ?? []).map(tag => topics[tag]).filter(Boolean).join(', ')
    : '';
  const preferred = {
    noun: uiText('bevorzugt Nomen', 'prefers nouns'),
    verb: uiText('bevorzugt Verben', 'prefers verbs'),
    transitiveVerb: uiText('bevorzugt transitive Verben', 'prefers transitive verbs')
  };
  const affixes = (level, nameDe, nameEn) => {
    const text = {
      simple: uiText(`einfache ${nameDe}`, `simple ${nameEn}`),
      moderate: uiText(`gängige ${nameDe}`, `common ${nameEn}`),
      all: uiText(`alle ${nameDe}`, `all ${nameEn}`)
    };
    return text[level];
  };
  const summary = [
    scope,
    vocabulary,
    favorites && uiText(`mag ${favorites}`, `likes ${favorites}`),
    ...(pref.preferredPartsOfSpeech ?? []).map(part => preferred[part]),
    affixes(pref.verbPrefixes, 'Verbpräfixe', 'verb prefixes'),
    affixes(pref.verbSuffixes, 'Verbsuffixe', 'verb suffixes'),
    affixes(pref.nounSuffixes, 'Nomensuffixe', 'noun suffixes')
  ].filter(Boolean).join(' · ');
  const abilityLabel = npcSkillName(ability) ?? uiText('Für dieses Spiel nicht verfügbar', 'Unavailable for this game');
  const languageName = npcLanguages()[npc?.npcLanguage];
  const language = npc?.npcLanguage === 'tlh' ? klingonMarkup(languageName) : languageName;
  const name = escapeHtml(uiText(profile.name, profile.nameEn || profile.name));
  const action = npcId ? uiText('Entfernen', 'Remove') : uiText('Hinzufügen', 'Add');
  const attributes = npcId ? `data-npc-id="${escapeHtml(npcId)}"` : !ability || full ? 'disabled' : '';
  const button = `<button type="button" aria-label="${action}: ${name}" ${attributes}>${action}</button>`;
  return `<article class="npc-picker-card" data-profile-id="${escapeHtml(profile.id)}">`
    + `<div class="npc-picker-avatar">${avatarMarkup({avatar: profile.avatar})}</div>`
    + `<div class="npc-picker-info">`
    + `<strong>${name}</strong>`
    + `<span>${abilityLabel}</span>`
    + `<small>${summary}</small>`
    + `${language ? `<small>${uiText('Chat-Sprache', 'Chat language')}: ${language}</small>` : ''}</div>`
    + `${button}</article>`;
}

async function addNpcFromCatalog(catalogId, language, run) {
  const current = session;
  try {
    const state = await call(
      `/api/rooms/${current.roomCode}/npcs`,
      {method: 'POST', body: JSON.stringify({catalogId, language})},
      current
    );
    await applyRoomState(state, run);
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

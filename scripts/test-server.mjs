import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {createReplay} from './replay.mjs';

// Local stand-in for the Azure API, for browser tests and recordings only. See ../docs/test-server.md.
// Always serves the current files of this repo and never contacts Azure.
// Usage: node scripts/test-server.mjs [port] [seconds per Boggle leg]
const repo = fileURLToPath(new URL('../', import.meta.url));
const root = path.join(repo, 'frontend');
const port = Number(process.argv[2]) || 7072;
// Optional: the length of a Boggle leg in seconds, so that a test does not have to wait for minutes.
const boggleSeconds = Number(process.argv[3]) || null;
const readData = file => fs.readFile(path.join(repo, 'api/data', file), 'utf8');
const diceSet = JSON.parse(await readData('scrabble-dice.json'));
const wordExceptions = new Set(JSON.parse(await readData('word-exceptions.json')));
const npcCatalogSource = await readData('npc-catalog.json');
const npcCatalog = JSON.parse(npcCatalogSource);
const npcCatalogEtag = `"${crypto.createHash('sha256').update(npcCatalogSource).digest('hex')}"`;
const dictionaryPath = path.join(repo, 'api/data/qawHaq.db');
const dictionaryDb = await (async () => {
  try {
    return new DatabaseSync(dictionaryPath, {readOnly:true});
  } catch {
    return null;
  }
})();
const dictionaryLookup = word => {
  if (!dictionaryDb)
    return {known:false, partOfSpeech:null, english:null, german:null, wikiUrlEn:null, wikiUrlDe:null};
  const row = dictionaryDb
    .prepare('SELECT part_of_speech, definition, definition_de FROM mem WHERE entry_name = ? LIMIT 1')
    .get(word);
  if (!row)
    return {known:false, partOfSpeech:null, english:null, german:null, wikiUrlEn:null, wikiUrlDe:null};
  const pageName = word
    .replaceAll('q', 'k')
    .replaceAll('Q', 'q')
    .replaceAll("'", '-')
    .replaceAll(' ', '_')
    .replace(/^[^A-Za-z]*([A-Za-z])/, (_, letter) => letter.toUpperCase());
  const encoded = encodeURIComponent(pageName);
  return {
    known:true,
    analyses:[[{
      text:word,
      meanings:[{partOfSpeech:row.part_of_speech, english:row.definition, german:row.definition_de}]
    }]],
    partOfSpeech:row.part_of_speech ?? null,
    english:row.definition ?? null,
    german:row.definition_de ?? null,
    wikiUrlEn:`https://klingon.wiki/Word/${encoded}`,
    wikiUrlDe:`https://klingon.wiki/Wort/${encoded}`
  };
};
const dictionaryWords = dictionaryDb
  ?.prepare("SELECT DISTINCT entry_name FROM mem WHERE entry_name IS NOT NULL AND entry_name <> '' "
    + 'ORDER BY entry_name COLLATE BINARY')
  .all()
  .map(row => row.entry_name) ?? [];
const dictionaryNounStems = dictionaryDb
  ?.prepare("SELECT DISTINCT entry_name FROM mem WHERE entry_name IS NOT NULL AND entry_name <> '' "
    + "AND (part_of_speech = 'n' OR part_of_speech LIKE 'n:%' OR part_of_speech LIKE 'n,%') "
    + 'ORDER BY entry_name COLLATE BINARY')
  .all()
  .map(row => row.entry_name) ?? [];
const allowedNounSuffixes = ["'a'",'Hom','qoq','Hey',"na'",'vam','vetlh','Daq',"mo'",'vaD',"vo'","'e'"];
const knownNounWithAllowedSuffix = word => dictionaryNounStems.some(stem =>
  word.startsWith(stem) && allowedNounSuffixes.includes(word.slice(stem.length)));
const isAffix = flags => flags.includes('pref') || flags.includes('suff');
const kindsOf = flags => {
  if (isAffix(flags)) return '';
  if (flags[0] === 'n') return 'n';
  if (flags[0] !== 'v') return '';
  return flags.includes('ambi') ? 'ti' : flags.includes('t') || flags.includes('t_c') ? 't' : 'i';
};
const wordTags = ['klcp1', 'anim', 'food', 'weap', 'body', 'being', 'place', 'terran', 'slang', 'archaic', 'reg'];
const dictionaryKinds = {};
const taggedWords = new Map(wordTags.map(tag => [tag, new Set()]));
for (const row of dictionaryDb
  ?.prepare("SELECT entry_name, part_of_speech FROM mem WHERE entry_name IS NOT NULL AND entry_name <> '' "
    + 'ORDER BY entry_name COLLATE BINARY')
  .all() ?? []) {
  const flags = String(row.part_of_speech ?? '').split(/[:,]/);
  const letters = (dictionaryKinds[row.entry_name] ?? '') + kindsOf(flags);
  dictionaryKinds[row.entry_name] = [...'nti'].filter(letter => letters.includes(letter)).join('');
  if (isAffix(flags)) continue;
  for (const tag of wordTags) if (flags.includes(tag)) taggedWords.get(tag).add(row.entry_name);
}
const dictionaryTags = Object.fromEntries([...taggedWords].map(([tag, words]) => [tag, [...words]]));
const dictionaryVersion = crypto.createHash('sha256')
  .update([
    ...Object.entries(dictionaryKinds).map(([word, kinds]) => `${word}\t${kinds}`),
    ...Object.entries(dictionaryTags).map(([tag, words]) => `${tag}\t${words.join('\t')}`)
  ].join('\n'))
  .digest('hex');
const rooms = new Map();
const maxDisplayNameLength = 20;
const systemParticipant = {
  id:'system-beq', displayName:'beq', role:'spectator', online:true, isLeader:false, isSystem:true,
  profile:{name:'beq',language:'',avatar:{type:'system',url:'assets/avatar-beq.png'}},
  totalPoints:0, lastWordPoints:0
};
const isSystemName = name => name.trim().toLowerCase() === systemParticipant.displayName;
const ruleCodeAlphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789~_';
const ruleCodeChecksum = (gameId, schemaVersion, payload) => {
  let value = BigInt(schemaVersion * 0xA7);
  for (let shift = 0n; shift < 60n; shift += 8n) value ^= payload >> shift;
  return Number(value & 0xFFn);
};
const encodeRuleCode = (gameId, schemaVersion, payload) => {
  const checksum = BigInt(ruleCodeChecksum(gameId, schemaVersion, payload));
  let body = (BigInt(schemaVersion) << 68n) | (payload << 8n) | checksum;
  let code = '';
  for (let shift = 66n; shift >= 0n; shift -= 6n) code += ruleCodeAlphabet[Number((body >> shift) & 63n)];
  return code;
};
const plainRuleCode = value => {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text.length === 14 && /[- ]/.test(text[4]) && /[- ]/.test(text[9]))
    return text.slice(0, 4) + text.slice(5, 9) + text.slice(10);
  return text;
};
const ruleCodeDefault = encodeRuleCode(0, 2, (1n << 18n) | (1n << 19n));
const diceRuleCode = encodeRuleCode(1, 2, 1n | (2n << 13n) | (2n << 16n) | (1n << 19n) | (1n << 35n));
const boggleRuleCode = encodeRuleCode(2, 2, 2n | (2n << 4n) | (3n << 13n) | (1n << 32n));
const decodeRuleCode = value => {
  const codeValue = plainRuleCode(value) || ruleCodeDefault;
  if (codeValue.length !== 12) return null;
  let body = 0n;
  for (const character of codeValue) {
    const digit = ruleCodeAlphabet.indexOf(character);
    if (digit < 0) return null;
    body = (body << 6n) | BigInt(digit);
  }
  const schemaVersion = Number(body >> 68n);
  const payload = (body >> 8n) & ((1n << 60n) - 1n);
  const gameId = Number(payload & 15n);
  if (schemaVersion !== 2 || gameId === 15) return null;
  if (Number(body & 255n) !== ruleCodeChecksum(gameId, schemaVersion, payload)) return null;
  return {gameId, schemaVersion, payload};
};
const gameKeyForRules = rulesCode => {
  const rules = decodeRuleCode(rulesCode);
  return ['scrabble', 'dice', 'boggle'][rules?.gameId] ?? null;
};
const ruleOptions = value => {
  const decoded = decodeRuleCode(value) ?? decodeRuleCode(ruleCodeDefault);
  const payload = decoded.payload;
  const wordHint = Number((payload >> 19n) & 7n);
  const hintHalfPoints = wordHint > 0 && Boolean(payload & (1n << 22n));
  const additionalTiles = Number((payload >> 32n) & 15n);
  if (decoded.gameId === 2) return {
    boggle:true,
    turnTimeProfile:Number((payload >> 4n) & 7n),
    totalTimeProfile:0,
    scoreTargetProfile:Number((payload >> 10n) & 7n),
    roundCountProfile:Number((payload >> 13n) & 7n),
    adjacent:Boolean(payload & (1n << 32n)),
    once:Boolean(payload & (1n << 33n)),
    derived:Boolean(payload & (1n << 34n)),
    sharedNothing:Boolean(payload & (1n << 35n)),
    wrongWords:Number((payload >> 36n) & 3n)
  };
  if (decoded.gameId === 1) return {
    wordHint,
    hintHalfPoints,
    dice:true,
    allowMultipleWords:false,
    scoringScope:0,
    refillHand:Boolean(payload & (1n << 18n)),
    turnTimeProfile:Number((payload >> 4n) & 7n),
    totalTimeProfile:Number((payload >> 7n) & 7n),
    scoreTargetProfile:Number((payload >> 10n) & 7n),
    roundCountProfile:Number((payload >> 13n) & 7n),
    allPass:Number((payload >> 16n) & 3n),
    vowel:Number((payload >> 32n) & 3n),
    two:Boolean(payload & (1n << 34n)),
    firstAll:Boolean(payload & (1n << 35n))
  };
  return {
    wordHint,
    hintHalfPoints,
    handSizeOverride:additionalTiles === 0 ? 0 : additionalTiles + 1,
    allowMultipleWords:Boolean(payload & (1n << 36n)),
    scoringScope:Number((payload >> 37n) & 7n),
    refillHand:Boolean(payload & (1n << 18n)),
    turnTimeProfile:Number((payload >> 4n) & 7n),
    fullHandBonus:Number((payload >> 43n) & 7n),
    leftover:Number((payload >> 46n) & 3n),
    boardMultiplierSet:Number((payload >> 40n) & 7n),
    totalTimeProfile:Number((payload >> 7n) & 7n),
    scoreTargetProfile:Number((payload >> 10n) & 7n),
    roundCountProfile:Number((payload >> 13n) & 7n),
    allPassEndsGame:((payload >> 16n) & 3n) === 1n
  };
};
const now = () => Date.now();
const turnTimeProfiles = [0, 1, 2, 5, 10, 15, 30];
const scoreTargetProfiles = [null, 50, 100, 150, 250, 500];
const scoreTargetPoints = room => {
  const {scoreTargetProfile, dice} = ruleOptions(room.rulesCode);
  if (dice && scoreTargetProfile < 6) return [null,25,50,75,100,150][scoreTargetProfile];
  return scoreTargetProfile === 6 ? room.customScoreTargetPoints ?? null : scoreTargetProfiles[scoreTargetProfile] ?? null;
};
const turnTimeSecondsForRules = (rulesCode, customMinutes) => {
  const {turnTimeProfile:profile, boggle} = ruleOptions(rulesCode);
  if (boggle && boggleSeconds) return boggleSeconds;
  if (boggle) return ({1:2, 2:3, 3:5}[profile] ?? Math.max(1, customMinutes)) * 60;
  return (turnTimeProfiles[profile] ?? Math.max(1, customMinutes)) * 60;
};
const turnTimeLimitSeconds = room => turnTimeSecondsForRules(room.rulesCode, (room.turnTimeLimitSeconds || 0) / 60);
const totalTimeProfiles = [null, 15, 30, 60, 90, 120, 180];
const roundProfiles = [null, 5, 10, 15, 20, 30];
const totalTimeLimitSeconds = room => {
  const {totalTimeProfile, dice} = ruleOptions(room.rulesCode);
  if (dice && totalTimeProfile < 7) return totalTimeProfile ? [5,10,15,20,30,45][totalTimeProfile-1]*60 : null;
  const minutes = totalTimeProfile === 7 ? room.customTotalTimeLimitMinutes : totalTimeProfiles[totalTimeProfile];
  return minutes == null ? null : minutes * 60;
};
const roundLimit = room => {
  const {roundCountProfile, dice, boggle} = ruleOptions(room.rulesCode);
  if ((dice || boggle) &&roundCountProfile < 6) return roundCountProfile || null;
  return (roundCountProfile === 6 ? room.customRoundLimit : roundProfiles[roundCountProfile]) ?? null;
};
const reportEvent = (room, event) => room.comments.push({
  sequence:room.comments.length + 1,
  displayName:'beq',
  color:null,
  text:'',
  createdAt:event.createdAt,
  event
});
const hintTurn = (room, player) => `${room.gameId}:${room.history.length}:${player.id}`;
const hintUsedAtOf = (room, player) => room.hintTurn === hintTurn(room, player) ? room.hintUsedAt : null;
const setTurnDeadline = room => {
  const limit = turnTimeLimitSeconds(room);
  room.turnDeadline = limit > 0 && room.currentTurnParticipantId ? now() + limit * 1000 : null;
};
// The hand is stored with the turn, but only the export of a finished game shows it.
const handOf = (room, player) => [...(room.gameKey === 'dice' ? room.diceHands?.get(player.id) : player.hand) ?? []];
const withoutHand = ({hand, ...entry}) => entry;
// What the room state shows of an event.
const withoutExportData = ({hand, reactionTimes, hintUsedAt, ...entry}) => entry;
function appendSystemHistory(room, type, data, turn = {}) {
  const sequence = room.history.length + 1;
  room.history.push({
    sequence, type, gameKey:room.gameKey || 'scrabble', gameId:room.gameId || 'temporary',
    actorId:systemParticipant.id, displayName:systemParticipant.displayName, createdAt:new Date().toISOString(), data, ...turn
  });
  if (['leg_end','game_end'].includes(type)) reportEvent(room, room.history.at(-1));
  return sequence;
}
const appendNpcMessage = (room, npc, eventName) => {
  if (!npc?.isNpc) return false;
  const profile = npcCatalog.profiles.find(entry => entry.id === npc.npcCatalogId);
  const choices = (profile?.messages?.[npc.npcLanguage]?.[eventName] ?? [])
    .filter(text => typeof text === 'string' && text.trim() && text.trim().length <= 500);
  if (!choices.length) return false;
  room.npcMessageKeys ??= new Set();
  const key = `${room.gameId}:${npc.id}:${eventName}`;
  if (room.npcMessageKeys.has(key)) return false;
  room.npcMessageKeys.add(key);
  const text = choices[Math.floor(Math.random() * choices.length)].trim();
  room.comments.push({
    sequence:room.comments.length + 1,
    displayName:npc.profile.name,
    color:npc.profile.color || null,
    text,
    createdAt:new Date().toISOString()
  });
  return true;
};
const finishGame = (room, reason) => {
  const scores = wordScores(room.history.slice(room.gameHistoryStart));
  const standings = playersInJoinOrder(room)
    .map(player => ({
      displayName:player.profile.name,
      totalPoints:scores.get(player.id)?.totalPoints ?? 0,
      participantId:player.id,
      departed:false
    }));
  for (const [id,displayName] of room.departedPlayers)
    standings.push({displayName,totalPoints:scores.get(id)?.totalPoints ?? 0,participantId:id,departed:true});
  const leftover = ruleOptions(room.rulesCode).leftover;
  if (leftover) {
    const last = room.history.at(-1);
    let sum = 0;
    for (const s of standings) {
      s.leftoverPoints = -(room.participants.get(s.participantId)?.hand ?? [])
        .reduce((t, tile) => t + tilePoints[tile.consonant], 0) || 0;
      sum -= s.leftoverPoints;
    }
    const winner = leftover === 2 && last?.type === 'word' && standings.find(s => s.participantId === last.actorId);
    if (winner && !room.participants.get(winner.participantId).hand.length) winner.leftoverPoints = sum;
    for (const s of standings) s.totalPoints += s.leftoverPoints;
  }
  standings.sort((a,b) => b.totalPoints-a.totalPoints);
  room.finalStandings = standings;
  room.gameStatus = 'ended';
  room.currentTurnParticipantId = null;
  room.turnDeadline = null;
  const winningScore = standings[0]?.totalPoints;
  appendSystemHistory(room, 'game_end', {reason, standings});
  const winners = standings.filter(player => !player.departed && player.totalPoints === winningScore);
  for (const winner of winners)
    appendNpcMessage(room, room.participants.get(winner.participantId),
      standings.filter(p => p.totalPoints === winningScore).length > 1 ? 'gameTied' : 'gameWon');
  // Only one of the NPCs who lost says something.
  const losers = standings.filter(player => !player.departed && player.totalPoints < winningScore);
  losers.sort(() => Math.random() - .5);
  losers.some(player => appendNpcMessage(room, room.participants.get(player.participantId), 'gameLost'));
};
function advanceScrabbleTurn(room, nextPlayerId, completedRound) {
  if (completedRound) {
    const limit = roundLimit(room);
    if (limit !== null && room.scrabbleRound >= limit) {
      finishGame(room, 'round_limit_reached');
      return;
    }
    room.scrabbleRound++;
  }
  room.currentTurnParticipantId = nextPlayerId;
  setTurnDeadline(room);
}
function depart(room, p) {
  const wasLeader = p.id === room.leaderParticipantId, wasTurn = p.id === room.currentTurnParticipantId;
  const order = wasTurn ? playersInTurnOrder(room).filter(x => x === p || isOnline(x)) : [];
  if (p.role === 'player' && (room.gameStatus === 'active' ||
      (room.gameStatus === 'ended' && room.finalStandings?.some(player => player.participantId === p.id)))) {
    room.departedPlayers.set(p.id, p.profile.name);
    room.departures ??= new Map();
    room.departures.set(p.id, {at:new Date().toISOString(), profile:p.profile});
  }
  if (p.role === 'player' && room.gameStatus === 'active') room.scrabblePassedIds?.clear();
  room.participants.delete(p.id);
  room.diceHands?.delete(p.id);
  const players = playersInJoinOrder(room);
  if (wasLeader) room.leaderParticipantId = players.find(player => !player.isNpc && isOnline(player))?.id ?? null;
  if (room.gameStatus === 'active' && players.every(x => x.isNpc)) finishGame(room, 'no_players');
  else if (room.gameKey === 'dice' && room.gameStatus === 'active') {
    if (p.id === room.starterDieParticipantId) room.diceUsedIds.add('00');
    if (wasTurn) advanceDiceTurn(room, p.id, players.filter(isOnline));
  } else if (wasTurn && room.gameStatus === 'active') {
    const index = order.indexOf(p);
    advanceScrabbleTurn(room, order[(index+1) % order.length].id, index === order.length - 1);
  }
  if (!hasOnlineHuman(room)) closeRoom(room);
  room.version++;
}
const expireTurn = room => {
  if (room.replay) return false; // Only the file decides what happens there.
  if (hasOnlineHuman(room))
    for (const p of playersInJoinOrder(room)) if (!p.isNpc && now() - p.lastSeen >= 60000) depart(room, p);
  if (room.gameStatus !== 'active') return false;
  const total = totalTimeLimitSeconds(room);
  if (room.gameKey === 'scrabble' && total !== null && room.startedAt != null && now() >= room.startedAt + total * 1000) {
    finishGame(room, 'total_time_expired');
    room.version++;
    return true;
  }
  const deadline = Number(room.turnDeadline || 0);
  if (room.gameKey === 'boggle') {
    if (room.diceLegFinished) return false;
    if (now() < deadline + 3000) {
      if (room.boggleEndedEarly || !room.boggleEndIds.size || !endBoggleLegIfAgreed(room)) return false;
      room.version++;
      return true;
    }
    evaluateBoggleLeg(room);
    finishLeg(room, playersInTurnOrder(room), room.boggleEndedEarly ? 'all_agreed' : 'time_expired');
    room.version++;
    return true;
  }
  const onTurn = room.participants.get(room.currentTurnParticipantId);
  if (!onTurn || !playersInJoinOrder(room).some(p => !p.isNpc && isOnline(p))) return false;
  const offline = !isOnline(onTurn);
  if (!offline && (!deadline || deadline > now() || !turnTimeLimitSeconds(room))) return false;
  const players = playersInTurnOrder(room).filter(p => p === onTurn || isOnline(p));
  const currentIndex = players.findIndex(player => player.id === room.currentTurnParticipantId);
  if (currentIndex < 0 || !players.length) return false;
  const current = players[currentIndex];
  if (!offline) room.scrabblePassedIds?.clear();
  const leg = room.diceLeg, round = room.diceRound ?? room.scrabbleRound;
  appendSystemHistory(room, 'timeout', {
    leg,
    round,
    reason:offline ? 'player_offline' : 'time_expired',
    skippedParticipantId:current.id,
    skippedDisplayName:current.profile.name,
    timeLimitSeconds:turnTimeLimitSeconds(room)
  }, {hand:handOf(room, current), hintUsedAt:hintUsedAtOf(room, current)});
  if (room.gameKey === 'dice') {
    if (!offline) room.dicePassedIds.add(current.id);
    advanceDiceTurn(room, current.id, players.filter(isOnline));
  } else advanceScrabbleTurn(room, players[(currentIndex + 1) % players.length].id, currentIndex === players.length - 1);
  room.version++;
  return true;
};
// The same characters as in the API, without 0, 1, I and O.
const roomCodeCharacters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const code = () => Array.from({length: 6}, () => roomCodeCharacters[crypto.randomInt(32)]).join('');
const token = () => crypto.randomBytes(32).toString('base64url');
const json = (res, status, value) => {
  res.writeHead(status, {'content-type':'application/json', 'access-control-allow-origin':'*'});
  res.end(JSON.stringify(value));
};
const error = (res, status, code) => json(res, status, {error:code});
// Like RateLimiter in the API: counts per person in fixed windows of time.
const rateLimiter = (maxRequests, windowSeconds) => {
  const counts = new Map();
  let currentWindow = 0;
  return id => {
    const window = Math.floor(now() / 1000 / windowSeconds);
    if (window !== currentWindow) { counts.clear(); currentWindow = window; }
    counts.set(id, (counts.get(id) ?? 0) + 1);
    return counts.get(id) <= maxRequests;
  };
};
const maxSpectators = room => room.maxSpectators ?? 20;
const allowComment = rateLimiter(5, 10);
const allowReaction = rateLimiter(10, 5);
// Same limits as in api/RequestBody.cs.
const body = async req => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const content = Buffer.concat(chunks);
  if (!content.length) return {};
  if (content.length > (/^\/api\/manage\/(avatars|motifs)/.test(req.url) ? 450 : 4) * 1024)
    throw new Error('request_too_large');
  const input = JSON.parse(content);
  if (content.length < 12 || !input || typeof input !== 'object' || Array.isArray(input))
    throw new Error('invalid_request');
  const {image, ...rest} = input;
  const texts = textsOf(/^\/api\/manage\/(avatars|motifs)/.test(req.url) ? rest : input);
  if (!texts.every(isText)) throw new Error('invalid_request');
  if (texts.some(text => /<[a-z\/!?]/i.test(text))) throw new Error('html_not_allowed');
  return input;
};
const isText = text => text.length <= 500 && text.isWellFormed()
  && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(text);
const textsOf = value => typeof value === 'string' ? [value]
  : !value || typeof value !== 'object' ? []
  : Object.entries(value).flatMap(([name, item]) => [name, ...textsOf(item)]);
const profile = b => b.profile ?? {name:b.displayName ?? '', language:'de'};
const validHex = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const validCountry = value => typeof value === 'string' && /^[a-z]{2}$/i.test(value);
const valid = p => {
  const a = p.avatar;
  if ((p.color && !validHex(p.color)) || (p.country && !validCountry(p.country))) return false;
  if (!a)
    return typeof p.name === 'string'
      && p.name.trim().length > 0
      && p.name.trim().length <= maxDisplayNameLength
      && typeof p.language === 'string'
      && p.language.length >= 2
      && p.language.length <= 8;
  const types = ['none','initials','motif','gravatar','managed'];
  const fonts = ['normal','lexend','piqad'];
  const motifs = ['trefoil','bop','fist','book','dice','batleth'];
  const backgrounds = ['steel','crimson','gold','void','military'];
  return typeof p.name === 'string'
    && p.name.trim().length > 0
    && p.name.trim().length <= maxDisplayNameLength
    && typeof p.language === 'string'
    && p.language.length >= 2
    && p.language.length <= 8
    && types.includes(a.type)
    && fonts.includes(a.font)
    && (backgrounds.includes(a.background) || validHex(a.background))
    && validHex(a.initialsColor)
    && (a.type !== 'initials' || (typeof a.initials === 'string' && a.initials.length <= 12))
    && (a.type !== 'motif' || motifs.includes(a.motif) || /^[0-9a-f]{32}$/.test(a.motif))
    && (a.type !== 'gravatar' || /^[a-f0-9]{64}$/i.test(a.gravatarHash ?? ''));
};
const tileSets = {
  standardScrabble:{
    id:'standard-scrabble',
    handSize:7,
    counts:[
      ['n',6], ['H',6], ["'",6],
      ['r',5], ['q',5], ['m',5], ['p',5],
      ['j',4], ['S',4], ['D',4], ['l',4], ['gh',4],
      ['b',3], ['tlh',3], ['ch',3], ['Q',3], ['v',3], ['ng',3], ['y',3], ['w',3], ['t',3]
    ]
  }
};
const resolveTileSet = rulesCode => {
  if (decodeRuleCode(rulesCode)?.gameId !== 0) return null;
  const options = ruleOptions(rulesCode);
  return {
    ...tileSets.standardScrabble,
    handSize:options.handSizeOverride || tileSets.standardScrabble.handSize
  };
};
const tilePoints = {n:1,H:1,"'":1,r:2,q:2,m:2,p:2,j:2,S:2,D:2,l:2,gh:2,b:3,tlh:3,ch:3,Q:3,v:3,ng:3,y:3,w:3,t:3};
const tilePosition = ({row, column}) => `${row}:${column}`;
const boardDirections = [[0, 1], [1, 0]];
const boardVowels = ['a','e','I','o','u'];
const boardHalfWidths = [9, 10, 10, 10, 10, 10, 9, 8, 8, 7, 7, 4];
const isPlayableBoardField = ({row, column}, dice) => dice ? row < 7 && column <= 13 : row === 0
  ? column <= 9 || column >= 13
  : Math.abs(column - 11) <= boardHalfWidths[row];
const validPlacement = (tile, dice) => tile && Number.isInteger(tile.row) && tile.row >= 0 && tile.row <= 11 &&
  Number.isInteger(tile.column) && tile.column >= 1 && tile.column <= 21 &&
  isPlayableBoardField(tile, dice) && Object.hasOwn(tilePoints, tile.consonant) &&
  typeof tile.face === 'string' && (dice || tile.face === tile.consonant || boardVowels.includes(tile.face));

// Map iteration preserves the order in which participants joined the room.
const playersInJoinOrder = room => [...room.participants.values()].filter(player => player.role === 'player');
const isOnline = player => player.isNpc || now()-player.lastSeen<15000;
const hasOnlineHuman = room => [...room.participants.values()].some(p =>
  !p.isNpc && ['player','spectator'].includes(p.role) && isOnline(p));
const abandonedRoomMs = 60*1000;
const closeRoom = room => {
  room.lifecycle = 'expired';
  room.gameStatus = 'ended';
  room.leaderParticipantId = null;
  room.currentTurnParticipantId = null;
  room.participants.clear();
  room.diceHands?.clear();
};
const closeIfAbandoned = room => {
  if (room.lifecycle !== 'open' || room.replay) return;
  const lastHumanSeen = Math.max(0, ...[...room.participants.values()].filter(p => !p.isNpc).map(p => p.lastSeen));
  if (now()-lastHumanSeen < abandonedRoomMs) return;
  closeRoom(room);
  room.version++;
};
function playersInTurnOrder(room) {
  const positions = new Map((room.playerOrder ?? []).map((id,index) => [id,index]));
  const last = Number.MAX_SAFE_INTEGER;
  return playersInJoinOrder(room).sort((a,b) => (positions.get(a.id) ?? last)-(positions.get(b.id) ?? last));
}

function placementConnectsToBoard(board, tiles) {
  const neighbors = ({row, column}) => boardDirections.flatMap(([dr, dc]) => [
    {row:row-dr, column:column-dc}, {row:row+dr, column:column+dc}
  ]);
  const remaining = new Set(tiles.map(tilePosition));
  const connected = tiles.filter(tile => neighbors(tile).some(neighbor => board.has(tilePosition(neighbor))));
  for (const tile of connected) {
    if (!remaining.delete(tilePosition(tile))) continue;
    for (const neighbor of neighbors(tile)) {
      if (remaining.has(tilePosition(neighbor))) connected.push(neighbor);
    }
  }
  return remaining.size === 0;
}

function formedWords(board, tiles) {
  const seen = new Set();
  const words = [];
  for (const tile of tiles) {
    for (const [dr, dc] of boardDirections) {
      let {row, column} = tile;
      while (board.has(tilePosition({row:row-dr, column:column-dc}))) {
        row -= dr;
        column -= dc;
      }
      const key = `${row}:${column}:${dr}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const word = [];
      while (board.has(tilePosition({row, column}))) {
        word.push(tilePosition({row, column}));
        row += dr;
        column += dc;
      }
      if (word.length >= 2) words.push(word);
    }
  }
  return words;
}

function scoresExistingTile(entry, playerId, scope) {
  if (entry.type === 'starter') return [1, 2, 4, 5].includes(scope);
  return entry.actorId === playerId ? [3, 4, 5].includes(scope) : [2, 5].includes(scope);
}
const toXifanHol = word => {
  let converted = word
    .replaceAll('tlh', 'x')
    .replaceAll('ch', 'c')
    .replaceAll(/ng(?!h)/g, 'f')
    .replaceAll('gh', 'g');
  const singles = {q:'k', Q:'q', D:'d', H:'h', I:'i', S:'s', "'":'z'};
  return [...converted].map(character => singles[character] ?? character).join('');
};
function klingonWordFormError(word) {
  if (!word) return 'invalid_word_form';
  const xifanHol = toXifanHol(word);
  if (xifanHol.length < 2) return 'invalid_word_form';
  if (wordExceptions.has(word)) return null;
  if (dictionaryLookup(word).known || knownNounWithAllowedSuffix(word)) return null;
  if (xifanHol.length === 2) return dictionaryLookup(word).known ? null : 'invalid_word_form';
  const consonants = 'bcdfghjklmnpqrstvwxyz';
  const vowels = 'aeiou';

  function matchesSyllables(allowRestrictedCoda) {
    const memo = new Map();
    function parse(position) {
      if (position === xifanHol.length) return true;
      if (memo.has(position)) return memo.get(position);
      if (position + 1 >= xifanHol.length ||
          !consonants.includes(xifanHol[position]) || !vowels.includes(xifanHol[position+1])) {
        memo.set(position,false);
        return false;
      }
      const vowel = xifanHol[position+1];
      const cursor = position + 2;
      const endings = ['rg','wz','yz'].filter(ending => xifanHol.startsWith(ending,cursor));
      const next = xifanHol[cursor];
      if (next && consonants.includes(next)) endings.push(next);
      const valid = parse(cursor) || endings.some(ending =>
        (allowRestrictedCoda || ending[0] !== 'w' || !'ou'.includes(vowel)) && parse(cursor+ending.length));
      memo.set(position,valid);
      return valid;
    }
    return parse(0);
  }

  if (matchesSyllables(false)) return null;
  return /[ou]w/.test(xifanHol) && matchesSyllables(true) ? 'invalid_w_coda' : 'invalid_word_form';
}
const starterTiles = word => {
  const consonants = [
      'tlh','ng','gh','ch','b','D','H','j','l','m','n','p','q','Q','r','S','t','v','w','y',"'"
    ],
    vowels = ['a','e','I','o','u'];
  const faces = [];
  for (let position = 0; position < word.length;) {
    // "ngh" is n and gh, because there is no letter h.
    const consonant = word.startsWith('ngh', position) ? 'n' : consonants.find(value => word.startsWith(value, position));
    if (consonant) {
      faces.push({consonant, face:consonant});
      position += consonant.length;
      continue;
    }
    const vowel = vowels.find(value => word.startsWith(value, position));
    if (!vowel) return null;
    faces.push({consonant:'n', face:vowel});
    position += vowel.length;
  }
  const start = 1 + Math.floor((11 - faces.length) / 2);
  return faces.map((tile, index) => ({
    row:start + index,
    column:11,
    consonant:tile.consonant,
    face:tile.face,
    points:tile.face && vowels.includes(tile.face) ? 0 : (tilePoints[tile.consonant] ?? 0)
  }));
};
const createBag = tileSet => tileSet.counts.flatMap(([consonant,count])=>Array.from({length:count},()=>consonant));
function getInitialHandShortage(tileSet, playerCount) {
  const requiredTiles = playerCount * tileSet.handSize;
  const availableTiles = tileSet.counts.reduce((sum, [, count]) => sum + count, 0);
  return requiredTiles > availableTiles ? {requiredTiles, availableTiles} : null;
}
const drawHand = (bag, count) => {
  const hand = [];
  while (hand.length < count && bag.length) {
    const index = Math.floor(Math.random() * bag.length);
    const consonant = bag.splice(index, 1)[0];
    hand.push({id:crypto.randomUUID(), consonant, points:tilePoints[consonant]});
  }
  return hand;
};
function diceTile(consonant, dieId, vowel = null, alternateConsonant = null) {
  return {id:crypto.randomUUID(), consonant, points:tilePoints[consonant], dieId, vowel, alternateConsonant};
}
function rollNormalDie(dieId) {
  if (process.env.SOS) return diceTile('S', dieId, 'o');
  const side = Math.floor(Math.random() * diceSet.vowels.length);
  return diceTile(diceSet.dice[dieId][side], dieId, diceSet.vowels[side]);
}
const diceExhausted = room => room.diceUsedIds.has('00') && Object.keys(diceSet.dice).every(id => room.diceUsedIds.has(id));
function unavailableDice(room, hands) {
  const unavailable = new Set(room.diceUsedIds);
  for (const hand of hands) for (const die of hand) unavailable.add(die.dieId);
  return unavailable;
}
function dealDiceRound(room, playerIds) {
  const hands = new Map(playerIds.map(id => [id,room.dicePassedIds.has(id) ? room.diceHands.get(id) ?? [] : []]));
  const unavailable = unavailableDice(room, hands.values());
  const recipients = playerIds.filter(id => !room.dicePassedIds.has(id));
  const diceIds = Object.keys(diceSet.dice).filter(id => !unavailable.has(id));
  for (let count = 0; count < recipients.length * 2 && diceIds.length; count++) {
    const [dieId] = diceIds.splice(Math.floor(Math.random() * diceIds.length), 1);
    hands.get(recipients[count % recipients.length]).push(rollNormalDie(dieId));
  }
  const starterId = room.starterDieParticipantId;
  if (room.diceRound == null && playerIds.length) {
    const [primary, alternate] = process.env.SOS
      ? ['S','ch']
      : diceSet.starter[Math.floor(Math.random() * diceSet.starter.length)];
    room.starterDieParticipantId = playerIds[0];
    hands.get(playerIds[0]).push(diceTile(primary, '00', null, alternate));
  } else if (!unavailable.has('00') && hands.has(starterId)) {
    const starter = room.diceHands?.get(starterId)?.find(die => die.dieId === '00');
    if (starter) hands.get(starterId).push(starter);
  }
  room.diceHands = hands;
  room.dicePassedIds.clear();
  room.diceOrder = playerIds;
  room.diceRound = (room.diceRound ?? 0) + 1;
  room.currentTurnParticipantId = playerIds[0] ?? null;
}

function advanceDiceTurn(room, currentId, players) {
  const present = new Set(players.map(player => player.id).filter(id => room.diceHands.has(id)));
  const next = room.diceOrder.slice(room.diceOrder.indexOf(currentId) + 1).find(id => present.has(id));
  const receiver = next ?? room.diceOrder.find(id => present.has(id));
  const from = room.diceHands.get(currentId), at = from?.findIndex(die => die.dieId === '00') ?? -1;
  if (receiver && receiver !== currentId && !room.diceUsedIds.size && at >= 0) {
    room.diceHands.get(receiver).push(...from.splice(at, 1));
    room.starterDieParticipantId = receiver;
  }
  if (next) {
    room.diceTurn++;
    room.currentTurnParticipantId = next;
    setTurnDeadline(room);
    return;
  }
  const o = ruleOptions(room.rulesCode);
  const all = [...present].every(id => room.dicePassedIds.has(id));
  if (all) {
    room.allPassCount = (room.allPassCount ?? 0) + 1;
    if (o.allPass === 1 || (o.allPass && room.allPassCount >= 2)) return finishLeg(room, players, 'all_passed');
  } else if (!o.refillHand) return finishLeg(room, players, 'round_played');
  room.diceTurn++;
  if (all) {
    room.dicePassedIds.clear();
    room.diceHands = new Map();
    room.starterFor = room.starterDieParticipantId;
  }
  const keepStarter = all && !room.diceUsedIds.has('00');
  dealDiceRound(room, room.diceOrder.filter(id => present.has(id)));
  if (keepStarter) room.diceHands.get(room.starterDieParticipantId)?.push(diceTile('S', '00', null, 'ch'));
  setTurnDeadline(room);
  if (all) room.redealSequence = appendSystemHistory(room, 'redeal', {reason:'all_passed'});
}
function startLeg(room, ids) {
  Object.assign(room, {
    diceHands:null,
    diceUsedIds:new Set(),
    dicePassedIds:new Set(),
    diceRound:null,
    allPassCount:0,
    diceLeg:(room.diceLeg ?? 0) + 1,
    diceTurn:(room.diceTurn ?? 0) + 1
  });
  dealDiceRound(room, ids.filter(id => isOnline(room.participants.get(id))));
  room.diceOrder = ids;
  room.legOpener = room.starterDieParticipantId;
  setTurnDeadline(room);
}
function finishLeg(room, players, reason) {
  const total = totalTimeLimitSeconds(room), limit = roundLimit(room);
  const end = room.targetReached ? 'score_target_reached'
    : total && now() >= room.startedAt + total * 1000 ? 'total_time_expired'
    : limit && room.diceLeg >= limit * (room.gameKey === 'boggle' ? 1 : players.length) ? 'leg_limit_reached'
    : null;
  if (end) {
    room.diceTurn++;
    return finishGame(room, end);
  }
  room.legFinishedAt = now();
  room.diceLegFinished = true;
  room.diceTurn++;
  room.currentTurnParticipantId = null;
  room.turnDeadline = null;
  appendSystemHistory(room, 'leg_end', {reason, leg:room.diceLeg, round:room.diceRound});
}
function nextLeg(room, players) {
  room.diceLegFinished = false;
  room.startedAt += now() - room.legFinishedAt;
  if (room.gameKey === 'boggle') {
    startBoggleLeg(room);
    appendSystemHistory(room, 'leg_start', {leg:room.diceLeg});
    return;
  }
  const o = room.diceOrder, at = o.indexOf(room.legOpener) + 1, r = [...o.slice(at), ...o.slice(0, at)];
  const ids = r.filter(id => players.some(p => p.id === id));
  startLeg(room, ids);
  appendSystemHistory(room, 'leg_start', {
    leg:room.diceLeg,
    round:1,
    starter:room.participants.get(room.currentTurnParticipantId).profile.name
  });
}
// Boggle, see api/GameFunctions.Boggle.cs.
function startBoggleLeg(room) {
  const diceIds = Object.keys(diceSet.dice).sort(() => Math.random() - .5).slice(0, 9);
  room.boggleDice = diceIds.map(rollNormalDie);
  room.boggleWords = new Map();
  room.boggleEndIds = new Set();
  room.boggleEndedEarly = false;
  room.diceLeg = (room.diceLeg ?? 0) + 1;
  room.diceLegFinished = false;
  room.currentTurnParticipantId = null;
  room.turnDeadline = now() + turnTimeLimitSeconds(room) * 1000;
}
function endBoggleLegIfAgreed(room) {
  const players = playersInJoinOrder(room);
  const humans = players.filter(player => !player.isNpc);
  const online = humans.filter(isOnline);
  const active = online.length ? online : humans;
  if (!active.length || !active.every(({id}) => room.boggleEndIds.has(id))) return false;
  room.boggleEndedEarly = true;
  room.turnDeadline = Math.min(room.turnDeadline, now() + 2000);
  return true;
}
const boggleLetters = word => starterTiles(word)?.map(tile => tile.face) ?? null;
function fitsBoggleDice(word, dice, {adjacent, once}) {
  const letters = boggleLetters(word);
  if (!letters || letters.length < 2 || letters.length > 40) return false;
  const touch = (a, b) => a !== b
    && Math.abs(Math.floor(a / 3) - Math.floor(b / 3)) <= 1 && Math.abs(a % 3 - b % 3) <= 1;
  const tried = new Set();
  const place = (index, previous, shown) => {
    if (index === letters.length) return true;
    const key = `${index}:${previous}:${shown}`;
    if (tried.has(key)) return false;
    tried.add(key);
    return dice.some((die, position) => {
      if (position === previous) return false;
      const side = die.consonant === letters[index] ? 1 : die.vowel === letters[index] ? 2 : 0;
      const shownSide = (shown >> (position * 2)) & 3;
      if (!side || (shownSide && (once || shownSide !== side))) return false;
      if (adjacent && previous >= 0 && !touch(previous, position)) return false;
      return place(index + 1, position, shown | (side << (position * 2)));
    });
  };
  return place(0, -1, 0);
}
function evaluateBoggleLeg(room) {
  const rules = ruleOptions(room.rulesCode);
  const pointsOf = word => boggleLetters(word).reduce((sum, letter) => sum + (tilePoints[letter] ?? 0), 0);
  const isWord = word => rules.derived ? klingonWordFormError(word) === null : dictionaryLookup(word).known;
  const players = playersInTurnOrder(room);
  const finders = new Map();
  players.forEach((player, position) => {
    for (const word of room.boggleWords.get(player.id) ?? [])
      finders.set(word, [...finders.get(word) ?? [], position]);
  });
  const words = [...finders].map(([word, found]) => {
    if (!isWord(word)) return {word, points:-rules.wrongWords, valid:false, players:found};
    return {word, points:rules.sharedNothing && found.length > 1 ? 0 : pointsOf(word), valid:true, players:found};
  }).sort((a, b) => b.valid - a.valid || b.points - a.points || (a.word < b.word ? -1 : 1));
  const scores = players.map((player, position) => {
    const own = words.filter(word => word.players.includes(position));
    return {
      participantId:player.id,
      displayName:player.profile.name,
      points:own.reduce((sum, word) => sum + word.points, 0),
      words:own.filter(word => word.valid).length
    };
  });
  const possible = dictionaryWords.filter(word => fitsBoggleDice(word, room.boggleDice, rules));
  const missed = possible
    .filter(word => !finders.has(word))
    .map(word => ({word, points:pointsOf(word)}))
    .sort((a, b) => b.points - a.points || (a.word < b.word ? -1 : 1))
    .slice(0, 10);
  const before = wordScores(room.history.slice(room.gameHistoryStart));
  const target = scoreTargetPoints(room);
  if (target !== null
    && scores.some(({participantId, points}) => (before.get(participantId)?.totalPoints ?? 0) + points >= target))
    room.targetReached = true;
  appendSystemHistory(room, 'leg_result', {
    leg:room.diceLeg, dice:room.boggleDice, scores, words, missed, possible:possible.length
  });
}
const penaltyFor = (board, placed) => [...board].some(([key, {tile}]) => {
  const [r, c] = key.split(':').map(Number);
  return boardVowels.includes(tile.face) && boardDirections.some(([dr, dc]) =>
    placed.has(tilePosition({row:r-dr,column:c-dc})) && placed.has(tilePosition({row:r+dr,column:c+dc})));
});

function buildBoard(history) {
  const board = new Map();
  for (const entry of history) {
    if (entry.type === 'leg_start') board.clear();
    if (entry.type !== 'word' && entry.type !== 'starter') continue;
    for (const tile of entry.data?.tiles ?? []) {
      board.set(tilePosition(tile), {tile, type:entry.type, actorId:entry.actorId, sequence:entry.sequence});
    }
  }
  return board;
}

function resetGame(room) {
  Object.assign(room, {
    gameId:crypto.randomUUID(), gameHistoryStart:room.history.length, turnDeadline:null, startedAt:null,
    currentTurnParticipantId:null, lastRoll:null, lastRoller:null, starter:null, starterDieParticipantId:null,
    bag:null, initialHandShortage:null, diceRound:null, diceTurn:null, diceOrder:null, diceHands:null, diceUsedIds:null,
    finalStandings:null, dicePassedIds:null, scrabblePassedIds:null, redealSequence:null,
    scrabbleRound:null, nextRules:null, diceLeg:null, targetReached:false, allPassCount:0,
    boggleDice:null, boggleWords:null, diceLegFinished:false, gameBeganAt:null, departures:null,
    hintTurn:null, hintUsedAt:null
  });
  for (const player of playersInJoinOrder(room)) {
    player.hand = [];
    player.handGranted = false;
  }
  room.departedPlayers.clear();
}

function wordScores(history) {
  const scores = new Map();
  for (const entry of history) {
    if (entry.type === 'game_end') {
      for (const s of entry.data.standings ?? []) {
        if (s.leftoverPoints) {
          scores.set(s.participantId, {
            totalPoints:(scores.get(s.participantId)?.totalPoints ?? 0) + s.leftoverPoints,
            lastWordPoints:scores.get(s.participantId)?.lastWordPoints ?? 0
          });
        }
      }
    }
    if (entry.type === 'leg_result')
      for (const {participantId, points} of entry.data.scores)
        scores.set(participantId, {
          totalPoints:(scores.get(participantId)?.totalPoints ?? 0) + points,
          lastWordPoints:points
        });
    if (entry.type !== 'word' || !entry.actorId) continue;
    const points = Number.isInteger(entry.data?.points) ? entry.data.points : 0;
    scores.set(entry.actorId, {
      totalPoints:(scores.get(entry.actorId)?.totalPoints ?? 0) + points,
      lastWordPoints:points
    });
  }
  return scores;
}

function state(room) {
  const history = room.history.slice(room.gameHistoryStart);
  const players = playersInJoinOrder(room);
  let remainingTiles = Array.isArray(room.bag) ? room.bag.length : null;
  if (room.gameKey === 'dice' && room.diceRound != null) {
    const unavailable = unavailableDice(room, players.map(player => room.diceHands.get(player.id) ?? []));
    remainingTiles = Object.keys(diceSet.dice).filter(id => !unavailable.has(id)).length;
  }
  const starterDieParticipantId = room.gameStatus === 'waiting' ? null : room.starterDieParticipantId;
  const boardTiles = [...buildBoard(history).values()].map(({tile, type, sequence}) => ({
    row:tile.row, column:tile.column, consonant:tile.consonant, face:tile.face,
    sequence, isStarter:type === 'starter', vowel:tile.vowel ?? null, dieId:tile.dieId ?? null,
    alternateConsonant:tile.alternateConsonant ?? null
  }));
  const scores = wordScores(history);
  const participants = [...room.participants.values()].map(p => ({
    id:p.id, displayName:p.profile.name, role:p.role, isLeader:p.id === room.leaderParticipantId,
    online:isOnline(p), isSystem:false, isNpc:Boolean(p.isNpc),
    npcDifficulty:p.npcAbilities?.[room.gameKey] ?? null,
    npcCatalogId:p.npcCatalogId ?? null,
    npcPreferences:p.npcPreferences ?? null,
    npcLanguage:p.npcLanguage ?? null,
    profile:p.profile,
    ...(scores.get(p.id) ?? {totalPoints:0,lastWordPoints:0})
  }));
  participants.push(systemParticipant);
  const departedPlayers = [...room.departedPlayers].map(([id,displayName]) => ({
    id,displayName,...(scores.get(id) ?? {totalPoints:0,lastWordPoints:0})
  }));
  return {
    roomCode:room.code, roomName:room.name, isPrivate:room.isPrivate, version:room.version,
    lastRoll:room.lastRoll ?? null, lastRoller:room.lastRoller ?? null, participants, departedPlayers,
    playerOrder:playersInTurnOrder(room).map(player => player.id),
    roomLifecycle:room.lifecycle, gameStatus:room.gameStatus, gameId:room.gameId, gameKey:room.gameKey,
    rulesCode:room.rulesCode ?? ruleCodeDefault, currentTurnParticipantId:room.currentTurnParticipantId ?? null,
    scoreTargetPoints:scoreTargetPoints(room),
    totalTimeLimitSeconds:totalTimeLimitSeconds(room), roundLimit:roundLimit(room),
    scrabbleRound:room.scrabbleRound ?? null,
    nextRules:room.nextRules ? {
      rulesCode:room.nextRules.rulesCode, turnTimeLimitSeconds:turnTimeLimitSeconds(room.nextRules),
      scoreTargetPoints:scoreTargetPoints(room.nextRules), totalTimeLimitSeconds:totalTimeLimitSeconds(room.nextRules),
      roundLimit:roundLimit(room.nextRules)
    } : null,
    turnTimeLimitSeconds:turnTimeLimitSeconds(room),
    turnDeadline:room.turnDeadline ? new Date(room.turnDeadline).toISOString() : null,
    startedAt:room.startedAt ? new Date(room.startedAt).toISOString() : null,
    remainingTiles, starter:room.starter ?? null,
    diceLegFinished:Boolean(room.diceLegFinished), boardTiles, boggleDice:room.boggleDice ?? null,
    boggleEndIds:room.gameKey === 'boggle' && room.gameStatus === 'active' && !room.diceLegFinished
      ? [...room.boggleEndIds]
      : null,
    comments:room.comments.slice(-100),
    history:history.slice(-200).map(withoutExportData),
    finalStandings:room.finalStandings ?? null,
    starterDieParticipantId:room.gameKey === 'dice' && room.participants.has(starterDieParticipantId)
      ? starterDieParticipantId
      : null,
    diceRound:room.diceRound ?? null, diceTurn:room.diceTurn ?? null,
    redealSequence:room.redealSequence ?? null, diceLeg:room.diceLeg ?? null,
    initialHandShortage:room.gameStatus === 'waiting' && room.gameKey === 'scrabble'
      ? getInitialHandShortage(resolveTileSet(room.rulesCode), players.length)
      : room.initialHandShortage ?? null,
    ...room.limits // Only in a replay: the limits from the file.
  };
}
const exportProfile = ({color, avatar, language}) => ({
  color:color ?? null,
  avatar:avatar ? {...avatar, proof:null, gravatarHash:null} : null,
  language:language ?? null
});
function exportGame(room) {
  const {turnTimeLimitSeconds, totalTimeLimitSeconds, scoreTargetPoints, roundLimit, ...current} = state(room);
  const ended = room.gameStatus === 'ended';
  const history = room.history.slice(room.gameHistoryStart);
  const people = current.participants.filter(person => !person.isSystem);
  const participants = people.map(({id, displayName, role, isNpc, npcCatalogId, npcDifficulty, profile}) => {
    const entry = npcCatalog.profiles.find(item => item.id === npcCatalogId);
    const npc = isNpc
      ? {catalogId:npcCatalogId, difficulty:npcDifficulty, species:entry.species, gender:entry.gender, notes:entry.notes}
      : null;
    const departed = room.departedPlayers.has(id);
    return {
      id, displayName, role, departed, ...exportProfile(profile), npc,
      departedAt:departed ? room.departures.get(id).at : null
    };
  });
  for (const [id, displayName] of room.departedPlayers) {
    if (people.some(person => person.id === id)) continue;
    const {at, profile} = room.departures.get(id);
    participants.push({id, displayName, role:'player', departed:true, ...exportProfile(profile), npc:null, departedAt:at});
  }
  return {
    formatVersion:2, exportedAt:new Date().toISOString(),
    roomName:room.name.includes(room.code) ? null : room.name, gameKey:room.gameKey, gameId:room.gameId,
    gameStatus:room.gameStatus, startedAt:room.gameBeganAt ? new Date(room.gameBeganAt).toISOString() : null,
    rules:{
      rulesCode:current.rulesCode, options:ruleOptions(current.rulesCode),
      turnTimeLimitSeconds, totalTimeLimitSeconds, scoreTargetPoints, roundLimit
    },
    tilePoints, participants, playerOrder:current.playerOrder,
    events:ended ? history : history.map(withoutHand),
    finalStandings:current.finalStandings,
    remainingHands:ended
      ? Object.fromEntries(playersInJoinOrder(room).map(player => [player.id, handOf(room, player)]))
      : null
  };
}
const hand = p => ({tiles:p.hand ?? [],granted:Boolean(p.handGranted)});
const session = (room, p) => ({
  roomCode:room.code,
  participantId:p.id,
  sessionToken:p.token,
  state:state(room),
  apiVersion:'1.0',
  backendVersion:'2026.12.15-dev'
});
const auth = (req, room) => {
  const header = req.headers.authorization || '';
  if (!header.toLowerCase().startsWith('bearer ')) return null;
  const value = header.slice(7).trim();
  return [...room.participants.values()].find(p => p.token === value) || null;
};
const heartbeat = (room) => ({
  roomVersion:room.version,
  roomLifecycle:room.lifecycle,
  gameStatus:room.gameStatus,
  gameId:room.gameId,
  gameKey:room.gameKey,
  commentSequence:room.comments.length,
  historySequence:room.history.length,
  apiVersion:'1.0',
  backendVersion:'2026.12.15-dev'
});
const roomList = (name = '') => [...rooms.values()]
  .filter(r => r.lifecycle === 'open' && !r.isPrivate && hasOnlineHuman(r)
    && (!name || r.name.trim().toLowerCase() === name.trim().toLowerCase()))
  .map(r => ({
    room:r,
    players:[...r.participants.values()].filter(p => p.role === 'player' && isOnline(p)).length,
    spectators:[...r.participants.values()].filter(p => p.role === 'spectator' && isOnline(p)).length
  }))
  .slice(0, name ? undefined : 10)
  .map(x => ({
    roomCode:x.room.code,
    roomName:x.room.name,
    players:x.players,
    playerSlots:x.room.playerSlots,
    spectators:x.spectators,
    roomLifecycle:x.room.lifecycle,
    gameStatus:x.room.gameStatus
  }));
const nameInUse = name => [...rooms.values()].some(room => !room.replay && [...room.participants.values()].some(p =>
  isOnline(p) && p.profile.name.trim().toLowerCase() === name.trim().toLowerCase()));

// Admin page without login: "Boss" is always logged in until he logs out. "nobody" does not exist on GitHub.
const admin = {me: {id: '1', login: 'Boss'}, loggedIn: true, list: []};
// Managed avatars and motifs. The pictures only exist in memory and are served from /images/.
const avatars = [];
const motifs = [];
const images = new Map();
const imagesOrigin = `http://localhost:${port}`;
const builtInMotifs = ['trefoil', 'bop', 'fist', 'book', 'dice', 'batleth'];
function saveImage(base64) {
  const id = crypto.randomUUID();
  images.set(id, Buffer.from(base64, 'base64'));
  return `${imagesOrigin}/images/${id}.png`;
}
const managedAvatarOf = p => p.avatar?.type === 'managed' ? avatars.find(avatar => avatar.id === p.avatar.managedId) : null;
// Error code, or null after completing the address of an uploaded motif as Azure does.
function avatarProblem(p) {
  if (p.avatar?.type === 'managed') {
    const managed = managedAvatarOf(p);
    return !managed || managed.disabled ? 'managed_avatar_disabled' : null;
  }
  if (avatars.some(avatar => avatar.name.toLowerCase() === p.name.trim().toLowerCase())) return 'name_blocked';
  if (p.avatar?.type !== 'motif' || builtInMotifs.includes(p.avatar.motif)) return null;
  const motif = motifs.find(entry => entry.id === p.avatar.motif);
  if (!motif) return 'motif_not_found';
  Object.assign(p.avatar, {url: motif.url, tinted: motif.tinted});
  return null;
}
async function handleAdminImages(req, res, [, , area, id, action]) {
  const list = area === 'avatars' ? avatars : motifs;
  const input = await body(req);
  const entry = list.find(item => item.id === id);
  if (id && !entry) return error(res, 404, area === 'avatars' ? 'managed_avatar_not_found' : 'motif_not_found');
  let newClaim = null;
  if (action === 'status') Object.assign(entry, input);
  else if (req.method === 'DELETE') list.splice(list.indexOf(entry), 1);
  else if (area === 'motifs')
    motifs.push({
      ...input,
      image: undefined,
      id: crypto.randomUUID().replaceAll('-', ''),
      url: saveImage(input.image),
      hidden: false
    });
  else {
    const avatar = entry ?? {id: crypto.randomUUID().replaceAll('-', ''), disabled: false, addedBy: admin.me.login};
    if (action !== 'link') {
      if (avatars.some(other => other !== entry && other.name.toLowerCase() === input.name.toLowerCase()))
        return error(res, 400, 'name_blocked');
      Object.assign(avatar, {name: input.name, language: input.language});
      if (input.image) avatar.url = saveImage(input.image);
    }
    if (!entry) avatars.push(avatar);
    if (!entry || action === 'link') {
      avatar.claimCode = crypto.randomBytes(24).toString('hex');
      const link = `${imagesOrigin}/frontend/#managed=${avatar.id}&claim=${avatar.claimCode}`;
      newClaim = {id: avatar.id, link, complete: true};
    }
  }
  return json(res, 200, {...adminOverview(), newClaim});
}
const minutesAgo = minutes => new Date(now() - minutes * 60000).toISOString();
const adminOverview = () => ({
  me: admin.me,
  mainAdminId: '1',
  admins: admin.list,
  inactiveRoomMinutes: 120,
  avatars: avatars.map(({claimCode, ...avatar}) => avatar),
  motifs,
  rooms: [...rooms.values()].filter(room => room.lifecycle === 'open' && !room.replay).map(room => ({
    roomCode: room.code,
    roomName: room.name,
    isPrivate: room.isPrivate,
    maxSpectators: maxSpectators(room),
    gameKey: room.gameKey,
    gameStatus: room.gameStatus,
    createdAt: minutesAgo(190),
    lastActivityAt: minutesAgo(65),
    participants: [...room.participants.values()].map(p => ({
      displayName: p.profile.name,
      role: p.role,
      isNpc: Boolean(p.isNpc),
      isLeader: p.id === room.leaderParticipantId,
      online: isOnline(p),
      lastSeen: p.isNpc ? null : new Date(p.lastSeen).toISOString()
    }))
  }))
});
async function handleAdmin(req, res, parts) {
  const [, , area, id, action] = parts;
  if (req.method === 'GET' && (!area || area === 'assets')) {
    const file = area ? path.basename(id) : 'admin.html';
    const isFont = path.extname(file) === '.woff2';
    const type = isFont
      ? 'font/woff2'
      : `${{'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html'}[path.extname(file)]}; charset=utf-8`;
    // The build of the API copies the fonts from the frontend.
    const content = await fs.readFile(path.join(repo, isFont ? 'frontend/assets/fonts' : 'api/admin', file));
    res.writeHead(200, {
      'content-type': type,
      'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; "
        + "img-src 'self' blob:; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    });
    return res.end(content);
  }
  if (area === 'login') {
    admin.loggedIn = true;
    res.writeHead(302, {location: '/api/manage'});
    return res.end();
  }
  if (area === 'logout') {
    admin.loggedIn = false;
    return json(res, 200, {ok: true});
  }
  if (!admin.loggedIn) return error(res, 401, 'admin_login_required');
  if (area === 'avatars' || area === 'motifs') return handleAdminImages(req, res, parts);
  if (area === 'rooms' && action === 'close') {
    const room = rooms.get(id);
    if (room?.lifecycle === 'open') {
      closeRoom(room);
      room.closedReason = 'room_closed_by_admin';
      room.version++;
    }
  } else if (area === 'rooms' && action === 'visibility') {
    const room = rooms.get(id);
    const {isPrivate} = await body(req);
    if (typeof isPrivate !== 'boolean') return error(res, 400, 'invalid_request');
    if (room?.lifecycle !== 'open') return error(res, 404, 'room_not_found');
    if (room.isPrivate !== isPrivate) room.version++;
    room.isPrivate = isPrivate;
  } else if (area === 'rooms' && action === 'spectators') {
    const room = rooms.get(id);
    const {maxSpectators: limit} = await body(req);
    if (!Number.isInteger(limit) || limit < 0 || limit > 100) return error(res, 400, 'spectator_limit_invalid');
    if (room?.lifecycle !== 'open') return error(res, 404, 'room_not_found');
    room.maxSpectators = limit;
  } else if (area === 'rooms' && action === 'message') {
    const room = rooms.get(id);
    const text = String((await body(req)).text ?? '').trim();
    if (!text || text.length > 500) return error(res, 400, 'comment_invalid');
    if (room?.lifecycle !== 'open') return error(res, 404, 'room_not_found');
    room.comments.push({
      sequence: room.comments.length + 1,
      displayName: 'Administrator',
      color: null,
      text,
      createdAt: new Date().toISOString(),
      isAdmin: true
    });
    room.version++;
    return json(res, 200, {ok: true});
  } else if (area === 'admins' && req.method === 'POST') {
    const {login} = await body(req);
    if (login === 'nobody') return error(res, 404, 'github_user_not_found');
    admin.list.push({id: String(admin.list.length + 2), login, addedBy: admin.me.login});
  } else if (area === 'admins' && req.method === 'DELETE') {
    admin.list = admin.list.filter(entry => entry.id !== id);
  }
  return json(res, 200, adminOverview());
}

const handleReplay = createReplay({
  rooms, code, token, session, gameKeyForRules, ruleOptions, resolveTileSet,
  pageUrl:`http://localhost:${port}/frontend/`
});

const server = http.createServer(async (req,res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin':'*',
      'access-control-allow-methods':'GET,POST,DELETE',
      'access-control-allow-headers':'content-type,authorization,if-none-match'
    });
    return res.end();
  }
  const u = new URL(req.url, 'http://localhost');
  const parts = u.pathname.split('/').filter(Boolean);
  try {
    if (parts[0] === 'api' && parts[1] === 'manage') return await handleAdmin(req, res, parts);
    if (parts[0] === 'api' && parts[1] === 'replay' && parts.length === 3) {
      const {status, value} = await handleReplay(req, parts[2]);
      return json(res, status, value);
    }
    // As in Azure, the room list deletes the signals of closed rooms.
    if (req.method === 'GET' && u.pathname === '/api/rooms')
      for (const room of rooms.values()) if (room.closedReason) room.signalDeleted = true;
    if (parts[0] === 'signals' && rooms.get(parts[1]?.replace(/\.json$/, '').toUpperCase())?.signalDeleted)
      return error(res, 404, 'signal_deleted');
    if (req.method === 'GET' && u.pathname === '/api/npc-catalog') {
      const headers = {
        'content-type':'application/json',
        'access-control-allow-origin':'*',
        'cache-control':'public, max-age=0, must-revalidate',
        'etag':npcCatalogEtag
      };
      if (req.headers['if-none-match'] === npcCatalogEtag) {
        res.writeHead(304, headers);
        return res.end();
      }
      res.writeHead(200,headers);
      return res.end(JSON.stringify({profiles:npcCatalog.profiles.filter(profile=>profile.isPublic===true)}));
    }
    if (req.method === 'GET' && u.pathname === '/api/dictionary/words') {
      if (!dictionaryDb || dictionaryWords.length === 0) return error(res,503,'dictionary_unavailable');
      const etag = `"${dictionaryVersion}"`;
      res.setHeader('access-control-allow-origin','*');
      res.setHeader('cache-control','public, max-age=0, must-revalidate');
      res.setHeader('etag',etag);
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304);
        return res.end();
      }
      return json(res,200,{version:dictionaryVersion,words:dictionaryKinds,tags:dictionaryTags});
    }
    if (req.method === 'GET' && u.pathname === '/api/dictionary/meanings') {
      const words = (u.searchParams.get('words') ?? '').split(',').filter(Boolean).slice(0, 50);
      return json(res, 200, Object.fromEntries(words.map(word => [word, dictionaryLookup(word)])));
    }
    if (req.method === 'GET' && parts[0] === 'signals' && parts.length === 2) {
      const room = rooms.get(parts[1].replace(/\.json$/, '').toUpperCase());
      if (!room) return error(res, 404, 'room_not_found');
      await room.replay?.nextVersion();
      res.writeHead(200, {
        'content-type':'text/plain; charset=utf-8',
        'cache-control':'no-store',
        'access-control-allow-origin':'*'
      });
      return res.end(String(room.version));
    }
    if (req.method === 'GET' && (u.pathname === '/' || u.pathname.startsWith('/frontend/'))) {
      const file = (u.pathname === '/' || u.pathname === '/frontend/')
        ? 'index.html'
        : u.pathname.slice('/frontend/'.length);
      if (file === 'config.js') {
        res.writeHead(200, {'content-type':'text/javascript'});
        return res.end('window.API_BASE_URL="";window.SIGNAL_BASE_URL="/signals";window.APP_REVISION="test";');
      }
      let content = await fs.readFile(path.join(root,file)).catch(error => {
        if (file === 'changelog.json' && error.code === 'ENOENT') return '[]';
        throw error;
      });
      // The game only accepts pictures over HTTPS, which this server does not offer.
      if (file === 'js/avatar.js') content = String(content).replace("/^https:", "/^https?:");
      const type = file.endsWith('.json') ? 'application/json'
        : file.endsWith('.css') ? 'text/css'
        : (file.endsWith('.js') || file.endsWith('.mjs')) ? 'text/javascript'
        : file.endsWith('.svg') ? 'image/svg+xml'
        : file.endsWith('.png') ? 'image/png'
        : 'text/html';
      res.writeHead(200,{'content-type':type});
      return res.end(content);
    }
    if (req.method === 'GET' && parts[0] === 'api' && parts[1] === 'rooms' && parts.length === 2)
      return json(res,200,roomList(u.searchParams.get('name')||''));
    if (req.method === 'GET' && parts[0] === 'images') {
      res.writeHead(200, {'content-type': 'image/png', 'access-control-allow-origin': '*'});
      return res.end(images.get(parts[1].replace('.png', '')));
    }
    if (req.method === 'GET' && u.pathname === '/api/avatar-motifs') return json(res, 200, {motifs});
    if (req.method === 'POST' && parts[0] === 'api' && parts[1] === 'managed' && parts[3] === 'claim') {
      const {claimCode} = await body(req);
      const avatar = avatars.find(entry =>
        entry.id === parts[2] && !entry.disabled && entry.claimCode === claimCode);
      if (!avatar) return error(res, 404, 'managed_claim_invalid');
      return json(res, 200, {profile: {
        name: avatar.name,
        language: avatar.language,
        avatar: {
          type: 'managed',
          managedId: avatar.id,
          url: avatar.url,
          font: 'normal',
          background: 'steel',
          initialsColor: '#ffffff'
        }
      }});
    }
    if (req.method === 'POST' && parts[0] === 'api' && parts[1] === 'rooms' && parts.length === 2) {
      const input = await body(req);
      const rulesCode = typeof input.rulesCode === 'string' && input.rulesCode.trim()
        ? plainRuleCode(input.rulesCode)
        : ruleCodeDefault;
      const gameKey = gameKeyForRules(rulesCode);
      if (!gameKey) return error(res,400,'invalid_rules_code');
      if (input.role === 'spectator') return error(res,400,'spectator_requires_existing_room');
      const owner = {id:crypto.randomUUID(), token:token(), profile:profile(input), role:'player', lastSeen:now()};
      if (!owner.profile.name?.trim()) return error(res,400,'display_name_required');
      if (owner.profile.name.trim().length > maxDisplayNameLength) return error(res,400,'display_name_too_long');
      if (!valid(owner.profile) || (input.role && input.role !== 'player')) return error(res,400,'invalid_request');
      if (avatarProblem(owner.profile)) return error(res,409,avatarProblem(owner.profile));
      if (isSystemName(owner.profile.name)) return error(res,409,'name_blocked');
      if (nameInUse(owner.profile.name)) return error(res,409,'name_taken');
      const roomCode = code();
      const roomName = typeof input.roomName === 'string' && input.roomName.trim()
        ? input.roomName.trim()
        : `Raum ${roomCode}`;
      if (roomName.length > 60) return error(res,400,'invalid_request');
      const room = {
        code:roomCode, name:roomName, isPrivate:input.isPrivate === true, playerSlots:6,
        version:1, lifecycle:'open', gameStatus:'waiting',
        gameId:crypto.randomUUID(), gameKey, gameHistoryStart:0, rulesCode,
        turnTimeLimitSeconds:turnTimeSecondsForRules(rulesCode, 0), turnDeadline:null, startedAt:null,
        lastRoll:null, lastRoller:null, leaderParticipantId:owner.id, participants:new Map([[owner.id,owner]]),
        comments:[], history:[], departedPlayers:new Map()
      };
      rooms.set(roomCode,room);
      return json(res,200,session(room,owner));
    }
    if (parts[0] === 'api' && parts[1] === 'rooms' && parts[2]) {
      const room = rooms.get(parts[2].toUpperCase());
      if (!room) return error(res,404,'room_not_found');
      if (room.closedReason && ['participants', 'state', 'heartbeat'].includes(parts[3]))
        return error(res,410,room.closedReason);
      if (room.replay && !['GET state', 'GET hand', 'POST heartbeat'].includes(`${req.method} ${parts[3]}`))
        return error(res,409,'replay_read_only');
      if (req.method === 'POST' && parts[3] === 'participants' && parts.length === 4) {
        const b = await body(req);
        const requestedRole = b.role ?? 'player';
        const participantProfile = profile(b);
        if (!participantProfile.name?.trim()) return error(res,400,'display_name_required');
        if (participantProfile.name.trim().length > maxDisplayNameLength) return error(res,400,'display_name_too_long');
        if (!valid(participantProfile) || !['player','spectator'].includes(requestedRole))
          return error(res,400,'invalid_request');
        if (avatarProblem(participantProfile)) return error(res,409,avatarProblem(participantProfile));
        if (isSystemName(participantProfile.name)) return error(res,409,'name_blocked');
        const role = room.roundStarted && room.gameStatus !== 'ended' ? 'spectator' : requestedRole;
        const spectatorCount = [...room.participants.values()]
          .filter(item => item.role === 'spectator' && isOnline(item)).length;
        if (role === 'spectator' && spectatorCount >= maxSpectators(room)) return error(res,409,'spectator_slots_full');
        if (nameInUse(participantProfile.name)) return error(res,409,'name_taken');
        const activePlayers = playersInJoinOrder(room).filter(isOnline);
        if (role === 'player' && activePlayers.length >= room.playerSlots) return error(res,409,'player_slots_full');
        const p = {id:crypto.randomUUID(),token:token(),profile:participantProfile,role,lastSeen:now()};
        room.participants.set(p.id,p);
        room.version++;
        return json(res,200,session(room,p));
      }
      const p = auth(req, room);
      if (!p)
        return error(res, 401, room.removed?.has((req.headers.authorization || '').slice(7).trim())
          ? 'removed_by_leader'
          : 'invalid_session');
      if (parts[3] === 'participants' && parts.length >= 5) {
        if (p.id !== room.leaderParticipantId || parts[4] === p.id) return error(res,403,'forbidden');
        const target = room.participants.get(parts[4]);
        if (!target || target.isNpc) return error(res,404,'participant_not_found');
        if (req.method === 'DELETE') {
          (room.removed ??= new Set()).add(target.token);
          depart(room, target);
          return json(res,200,state(room));
        }
        const {role} = await body(req);
        if (role === 'spectator' && target.role === 'player') {
          depart(room, target);
          target.role = role;
          room.participants.set(target.id, target);
        } else if (role === 'player' && target.role === 'spectator') {
          if (room.roundStarted && room.gameStatus !== 'ended') return error(res,409,'role_change_locked');
          if (playersInJoinOrder(room).length >= room.playerSlots) return error(res,409,'player_slots_full');
          room.participants.delete(target.id);
          target.role = role;
          room.participants.set(target.id, target);
          room.departedPlayers.delete(target.id);
          room.version++;
        }
        return json(res,200,state(room));
      }
      if (req.method === 'POST' && parts[3] === 'npcs' && parts.length === 4) {
        if (p.id !== room.leaderParticipantId) return error(res,403,'forbidden');
        if (!['waiting','ended'].includes(room.gameStatus) || (room.gameStatus === 'waiting' && room.roundStarted))
          return error(res,409,'npc_configuration_locked');
        const input = await body(req);
        const npcProfile = npcCatalog.profiles.find(profile => profile.id === input.catalogId);
        if (!npcProfile || npcProfile.isPublic !== true) return error(res,400,'invalid_request');
        const npcLanguage = input.language ?? 'en';
        if (!['tlh','de','en','none'].includes(npcLanguage)) return error(res,400,'invalid_request');
        const npcAbility = npcProfile.abilities?.[room.gameKey];
        if (!['easy','medium','strong'].includes(npcAbility)) return error(res,400,'npc_game_unsupported');
        const players = playersInJoinOrder(room);
        if (players.length >= room.playerSlots) return error(res,409,'player_slots_full');
        if (players.some(player => player.npcCatalogId === npcProfile.id)) return error(res,409,'npc_already_added');
        const npc = {
          id:`npc-${crypto.randomUUID()}`,
          profile:{
            name:npcProfile.name,
            language:npcLanguage === 'none' ? '' : npcLanguage,
            avatar:npcProfile.avatar
          },
          role:'player',
          lastSeen:now(),
          isNpc:true,
          npcAbilities:npcProfile.abilities,
          npcCatalogId:npcProfile.id,
          npcPreferences:npcProfile.preferences,
          npcLanguage,
          hand:[],
          handGranted:false
        };
        room.participants.set(npc.id,npc);
        room.version++;
        return json(res,200,state(room));
      }
      if (parts[3] === 'npcs' && parts.length === 5 && req.method === 'DELETE') {
        if (p.id !== room.leaderParticipantId) return error(res,403,'forbidden');
        if (!['waiting','ended'].includes(room.gameStatus) || (room.gameStatus === 'waiting' && room.roundStarted))
          return error(res,409,'npc_configuration_locked');
        const npc = room.participants.get(parts[4]);
        if (!npc?.isNpc) return error(res,404,'npc_not_found');
        room.participants.delete(npc.id);
        room.version++;
        return json(res,200,state(room));
      }
      if (parts[3] === 'npcs' && parts.length === 6 && req.method === 'GET' && parts[5] === 'hand') {
        if (p.id !== room.leaderParticipantId) return error(res,403,'forbidden');
        const npc = room.participants.get(parts[4]);
        if (!npc?.isNpc) return error(res,404,'npc_not_found');
        return json(res, 200, room.gameStatus === 'waiting' ? {tiles:[], granted:false}
          : room.gameKey === 'dice' ? {tiles:room.diceHands?.get(npc.id) ?? [], granted:true}
          : hand(npc));
      }
      if (req.method === 'POST' && parts[3] === 'next-leg') {
        if (p.id !== room.leaderParticipantId) return error(res,403,'forbidden');
        if (!room.diceLegFinished) return error(res,409,'leg_not_finished');
        nextLeg(room, playersInTurnOrder(room));
        room.version++;
        return json(res,200,state(room));
      }
      if (req.method === 'POST' && parts[3] === 'player-order') {
        const input = await body(req);
        if (room.participants.get(p.id) !== p) return error(res,401,'invalid_session');
        if (p.id !== room.leaderParticipantId) return error(res,403,'forbidden');
        if (!['waiting','ended'].includes(room.gameStatus) || (room.gameStatus === 'waiting' && room.roundStarted))
          return error(res,409,'player_order_locked');
        if (input?.gameId !== room.gameId) return error(res,409,'version_conflict');
        const order = input.playerIds;
        if (!Array.isArray(order) || order.some(id => typeof id !== 'string' || !id)) return error(res,400,'invalid_request');
        const players = playersInJoinOrder(room);
        if (order.length !== players.length || new Set(order).size !== players.length
          || players.some(player => !order.includes(player.id)))
          return error(res,409,'player_order_changed');
        room.playerOrder = order;
        room.version++;
        return json(res,200,state(room));
      }
      if (req.method === 'POST' && parts[3] === 'visibility') {
        if (p.id !== room.leaderParticipantId) return error(res,403,'forbidden');
        const {isPrivate} = await body(req);
        if (typeof isPrivate !== 'boolean') return error(res,400,'invalid_request');
        if (room.isPrivate !== isPrivate) room.version++;
        room.isPrivate = isPrivate;
        return json(res,200,state(room));
      }
      if (req.method === 'POST' && parts[3] === 'game') {
        const {gameKey} = await body(req);
        if (p.id !== room.leaderParticipantId) return error(res,403,'forbidden');
        const defaultCodes = {scrabble:ruleCodeDefault, dice:diceRuleCode, boggle:boggleRuleCode};
        if (!Object.hasOwn(defaultCodes, gameKey)) return error(res,400,'invalid_request');
        if (gameKey === room.gameKey) return json(res,200,state(room));
        if (room.gameStatus === 'active' || (room.roundStarted && room.gameStatus === 'waiting'))
          return error(res,409,'game_switch_unavailable');
        resetGame(room);
        room.gameKey = gameKey;
        room.gameStatus = 'waiting';
        room.roundStarted = false;
        room.rulesCode = defaultCodes[gameKey];
        room.turnTimeLimitSeconds = turnTimeSecondsForRules(room.rulesCode, 0);
        room.customScoreTargetPoints = null;
        room.customTotalTimeLimitMinutes = null;
        room.customRoundLimit = null;
        room.version++;
        return json(res,200,state(room));
      }
      if (req.method === 'POST' && parts[3] === 'rules') {
        const b = await body(req);
        if (p.id !== room.leaderParticipantId) return error(res,403,'forbidden');
        if (!['waiting','ended'].includes(room.gameStatus) || (room.gameStatus === 'waiting' && room.roundStarted))
          return error(res,409,'round_already_started');
        const rulesCode = typeof b.rulesCode === 'string' ? plainRuleCode(b.rulesCode) : '';
        const requestedLimit = Number(b.turnTimeLimitMinutes ?? 0);
        if (!Number.isInteger(requestedLimit) || requestedLimit < 0 || requestedLimit > 60)
          return error(res,400,'invalid_request');
        const target = b.scoreTargetPoints ?? null;
        if (target !== null && (!Number.isInteger(target) || target <= 0 || target > 2147483647))
          return error(res,400,'invalid_request');
        const totalMinutes = b.totalTimeLimitMinutes ?? null;
        const rounds = b.roundLimit ?? null;
        if (totalMinutes !== null && (!Number.isInteger(totalMinutes) || totalMinutes < 1 || totalMinutes > 1440))
          return error(res,400,'invalid_request');
        if (rounds !== null && (!Number.isInteger(rounds) || rounds < 1 || rounds > 2147483647))
          return error(res,400,'invalid_request');
        if (!rulesCode || gameKeyForRules(rulesCode) !== room.gameKey) return error(res,400,'invalid_rules_code');
        const options = ruleOptions(rulesCode);
        const customTarget = options.scoreTargetProfile === 6;
        if ((options.totalTimeProfile === 7 && totalMinutes === null) || (options.roundCountProfile === 6 && rounds === null))
          return error(res,400,'game_limit_required');
        if (customTarget && target === null) return error(res,400,'score_target_required');
        const settings = {
          rulesCode, turnTimeLimitSeconds:turnTimeSecondsForRules(rulesCode, requestedLimit),
          customScoreTargetPoints:customTarget ? target : null,
          customTotalTimeLimitMinutes:options.totalTimeProfile === 7 ? totalMinutes : null,
          customRoundLimit:options.roundCountProfile === 6 ? rounds : null
        };
        if (room.gameStatus === 'ended') room.nextRules = settings;
        else Object.assign(room,settings);
        room.version++;
        return json(res,200,state(room));
      }
      if (req.method === 'POST' && parts[3] === 'comments') {
        if (!allowComment(p.id)) return error(res,429,'too_many_comments');
        const b = await body(req), text = typeof b.text === 'string' ? b.text.trim() : '';
        if (!text || text.length > 500) return error(res,400,'comment_invalid');
        const comment = {
          sequence:room.comments.length + 1,
          displayName:p.profile.name,
          color:p.profile.color || null,
          text,
          createdAt:new Date().toISOString()
        };
        room.comments.push(comment);
        room.version++;
        return json(res,200,comment);
      }
      if (req.method === 'POST' && parts[3] === 'leader') {
        if (p.id !== room.leaderParticipantId) return error(res,403,'forbidden');
        const b = await body(req);
        const target = room.participants.get(b.participantId);
        if (!target || target.role !== 'player' || target.isNpc) return error(res,400,'leader_must_be_player');
        room.leaderParticipantId = target.id;
        room.version++;
        return json(res,200,state(room));
      }
      if (req.method === 'POST' && ['start','rematch'].includes(parts[3])) {
        const rematch = parts[3] === 'rematch';
        const input = rematch ? await body(req) : null;
        if (room.participants.get(p.id) !== p) return error(res,401,'invalid_session');
        if (p.id !== room.leaderParticipantId) return error(res,403,'forbidden');
        if (rematch) {
          if (room.gameStatus !== 'ended') return error(res,409,'game_not_ended');
          if (input?.gameId !== room.gameId) return error(res,409,'version_conflict');
        } else if (room.roundStarted) return error(res,409,'round_already_started');
        const dice = room.gameKey === 'dice';
        const settings = rematch && room.nextRules ? room.nextRules : room;
        const tileSet = resolveTileSet(settings.rulesCode);
        const boggle = room.gameKey === 'boggle';
        if (!dice && !boggle && !tileSet) return error(res,400,'invalid_rules_code');
        if (!dice && ruleOptions(settings.rulesCode).scoreTargetProfile === 6 && scoreTargetPoints(settings) === null)
          return error(res,400,'score_target_required');
        const options = ruleOptions(settings.rulesCode);
        if (!dice && ((options.totalTimeProfile === 7 && totalTimeLimitSeconds(settings) === null) ||
            (options.roundCountProfile === 6 && roundLimit(settings) === null)))
          return error(res,400,'game_limit_required');
        const players = playersInTurnOrder(room);
        if (players.some(player => player.isNpc && !player.npcAbilities?.[room.gameKey]))
          return error(res,409,'npc_game_unsupported');
        if (dice && players.length * 2 > Object.keys(diceSet.dice).length) return error(res,409,'dice_too_many_players');
        if (rematch) {
          const nextStarter = room.starter;
          resetGame(room);
          if (nextStarter) room.starter = nextStarter;
          if (settings !== room) Object.assign(room,settings);
        }
        room.currentTurnParticipantId = players[0]?.id ?? null;
        if (dice) {
          startLeg(room, players.map(player => player.id));
        } else if (boggle) {
          startBoggleLeg(room);
        } else {
          room.scrabbleRound = 1;
          room.initialHandShortage = getInitialHandShortage(tileSet, players.length);
          room.scrabblePassedIds = new Set();
          const bag = createBag(tileSet);
          for (const player of players) {
            player.hand = drawHand(bag, tileSet.handSize);
            player.handGranted = true;
          }
          room.bag = bag;
        }
        room.startedAt = now();
        room.gameBeganAt = room.startedAt; // Unlike startedAt, it does not move with the pauses between two legs.
        room.roundStarted = true;
        if (!boggle) setTurnDeadline(room);
        room.gameStatus = 'active';
        reportEvent(room, {
          sequence:0,
          type:'game_start',
          gameKey:room.gameKey,
          gameId:room.gameId,
          actorId:'system-beq',
          displayName:'beq',
          createdAt:new Date().toISOString(),
          data:{}
        });
        if (!dice && room.starter) {
          appendSystemHistory(room, 'starter', {
            word:room.starter.word,
            points:0,
            tiles:room.starter.tiles,
            dictionary:room.starter.dictionary
          });
          room.starter = null;
        }
        room.version++;
        return json(res,200,state(room));
      }
      if (req.method === 'POST' && parts[3] === 'end') {
        if (p.id !== room.leaderParticipantId) return error(res,403,'forbidden');
        if (room.gameStatus !== 'active') return error(res,409,'game_not_active');
        expireTurn(room);
        if (room.gameStatus === 'ended') return json(res,200,state(room));
        if (room.gameKey === 'boggle' && !room.diceLegFinished) evaluateBoggleLeg(room);
        finishGame(room, 'manual');
        room.version++;
        return json(res,200,state(room));
      }
      if (req.method === 'POST' && parts[3] === 'starter') {
        const input = await body(req);
        if (p.id !== room.leaderParticipantId) return error(res,403,'forbidden');
        if (room.gameKey === 'dice') return error(res,409,'game_not_ready');
        if (room.gameStatus === 'active' || (room.gameStatus === 'waiting' && room.roundStarted))
          return error(res,409,'starter_already_set');
        const word = typeof input.word === 'string' ? input.word.trim() : '';
        if (!word || word.length > 200) return error(res,400,'invalid_request');
        const wordError = klingonWordFormError(word);
        if (wordError) return error(res,400,wordError);
        const tiles = starterTiles(word);
        if (!tiles || tiles.length > 11) return error(res,400,'starter_word_too_long');
        room.starter = {word,tiles};
        room.version++;
        return json(res,200,state(room));
      }
      if (req.method === 'GET' && parts[3] === 'export') return json(res,200,exportGame(room));
      if (req.method === 'GET' && parts[3] === 'hand') {
        const diceHand = room.gameStatus === 'waiting' ? null : room.diceHands?.get(p.id);
        return json(res,200,room.gameKey === 'dice' ? {tiles:diceHand ?? [],granted:Boolean(diceHand)} : hand(p));
      }
      if (req.method === 'POST' && parts[3] === 'boggle-end') {
        if (p.role !== 'player') return error(res,403,'forbidden');
        const {gameId, leg, wantsEnd = true} = await body(req);
        if (room.gameKey !== 'boggle') return error(res,409,'game_not_ready');
        if (room.gameStatus !== 'active') return error(res,409,'game_not_active');
        if (gameId !== room.gameId || leg !== room.diceLeg) return error(res,409,'version_conflict');
        if (room.diceLegFinished || room.boggleEndedEarly || room.turnDeadline <= now())
          return error(res,409,'leg_finished');
        if (wantsEnd !== room.boggleEndIds.has(p.id)) {
          if (wantsEnd) room.boggleEndIds.add(p.id);
          else room.boggleEndIds.delete(p.id);
          endBoggleLegIfAgreed(room);
          room.version++;
        }
        return json(res,200,state(room));
      }
      const npcWords = req.method === 'POST' && parts[3] === 'npcs' && parts[5] === 'boggle-words';
      if (parts[3] === 'boggle-words' || npcWords) {
        if (npcWords && p.id !== room.leaderParticipantId) return error(res,403,'forbidden');
        const finder = npcWords ? room.participants.get(parts[4]) : p;
        if (npcWords && !finder?.isNpc) return error(res,404,'npc_not_found');
        if (finder.role !== 'player') return error(res,403,'forbidden');
        if (room.gameKey !== 'boggle' || room.diceLeg == null) return error(res,409,'game_not_ready');
        const {gameId, diceLeg:leg} = room;
        if (req.method === 'GET') return json(res,200,{gameId, leg, words:room.boggleWords.get(p.id) ?? []});
        const input = await body(req);
        if (!Array.isArray(input.words)) return error(res,400,'invalid_request');
        if (room.gameStatus !== 'active') return error(res,409,'game_not_active');
        if (input.gameId !== gameId || input.leg !== leg) return error(res,409,'version_conflict');
        if (room.diceLegFinished || now() > room.turnDeadline + 2000) return error(res,409,'leg_finished');
        const words = [...new Set(input.words)];
        if (words.length > 300) return error(res,400,'too_many_words');
        const rules = ruleOptions(room.rulesCode);
        if (!words.every(word => typeof word === 'string' && fitsBoggleDice(word, room.boggleDice, rules)))
          return error(res,400,'word_not_on_dice');
        room.boggleWords.set(finder.id, words);
        return json(res,200,{gameId, leg, words});
      }
      if (req.method === 'POST' && room.gameKey === 'boggle' && parts[3] === 'actions')
        return error(res,400,'invalid_request');
      if (req.method === 'POST' && ((parts[3] === 'actions' && parts.length === 4)
          || (parts[3] === 'npcs' && parts[5] === 'actions' && parts.length === 6))) {
        const b = await body(req);
        let actor = p;
        if (parts[3] === 'npcs') {
          if (p.id !== room.leaderParticipantId) return error(res,403,'forbidden');
          actor = room.participants.get(parts[4]);
          if (!actor?.isNpc) return error(res,404,'npc_not_found');
        }
        const payload = b?.payload;
        if (room.participants.get(actor.id) !== actor) return error(res,401,'invalid_session');
        if (actor.role !== 'player') return error(res,403,'forbidden');
        const dice = room.gameKey === 'dice';
        if (dice && room.diceRound == null) return error(res,409,'game_not_ready');
        if (room.gameStatus !== 'active') return error(res,409,'game_not_active');
        if (b?.gameId && b.gameId !== room.gameId) return error(res,409,'version_conflict');
        if (dice && b?.diceTurn !== room.diceTurn) return error(res,409,'version_conflict');
        if (dice && b?.type === 'reroll_die') {
          if (room.currentTurnParticipantId !== actor.id) return error(res,409,'not_your_turn');
          if (typeof payload?.id !== 'string' || !payload.id) return error(res,400,'invalid_request');
          const hand = room.diceHands.get(actor.id);
          const index = hand?.findIndex(tile => tile.id === payload.id) ?? -1;
          if (index < 0) return error(res,400,'tile_not_in_hand');
          const die = hand[index];
          if (die.vowel != null || !Object.hasOwn(diceSet.dice,die.dieId)) return error(res,400,'die_cannot_reroll');
          hand[index] = rollNormalDie(die.dieId);
          actor.lastSeen = now();
          room.version++;
          return json(res,200,{tiles:hand,granted:true});
        }
        const usesHint = b?.type === "use_hint" && actor === p;
        if ((!usesHint && !["end_turn","validate_turn"].includes(b?.type))
          || !payload || typeof payload !== 'object' || Array.isArray(payload))
          return error(res,400,'invalid_request');
        expireTurn(room);
        if (room.gameStatus !== 'active') return error(res,409,'game_not_active');
        const players = playersInTurnOrder(room).filter(isOnline);
        let currentIndex = players.findIndex(player => player.id === room.currentTurnParticipantId);
        if (currentIndex < 0 && players.length === 1) currentIndex = 0;
        if (players[currentIndex]?.id !== actor.id) return error(res,409,'not_your_turn');
        const nextPlayerId = players[(currentIndex + 1) % players.length].id;
        if (usesHint) {
          const {wordHint, hintHalfPoints} = ruleOptions(room.rulesCode);
          if (!wordHint) return error(res,409,"hint_not_allowed");
          if (room.hintTurn !== hintTurn(room, actor)) {
            room.hintTurn = hintTurn(room, actor);
            room.hintUsedAt = new Date().toISOString();
            reportEvent(room, {
              sequence:0,
              type:'hint_used',
              gameKey:room.gameKey,
              gameId:room.gameId,
              actorId:'system-beq',
              displayName:'beq',
              createdAt:room.hintUsedAt,
              data:{player:actor.profile.name, halfPoints:hintHalfPoints}
            });
            room.version++;
          }
          return json(res,200,state(room));
        }
        const round = room.diceRound ?? room.scrabbleRound ?? null, leg = room.diceLeg ?? null;
        const emptyTurn = b.type === 'end_turn' && payload.emptyTurn === true;
        if (emptyTurn) {
          appendNpcMessage(room, actor, 'pass');
          room.history.push({
            sequence:room.history.length + 1,
            type:'empty_turn',
            gameKey:room.gameKey || 'scrabble',
            gameId:room.gameId || 'temporary',
            actorId:actor.id,
            displayName:actor.profile.name,
            createdAt:new Date().toISOString(),
            data:{reason:'empty_turn', points:0, tiles:[], round, leg},
            hand:handOf(room, actor),
            hintUsedAt:hintUsedAtOf(room, actor)
          });
          if (dice) {
            room.dicePassedIds.add(actor.id);
            advanceDiceTurn(room, actor.id, players);
          } else {
            advanceScrabbleTurn(room, nextPlayerId, currentIndex === players.length - 1);
            room.scrabblePassedIds.add(actor.id);
            if (room.gameStatus === 'ended') room.scrabblePassedIds.clear();
            else if (players.every(player => room.scrabblePassedIds.has(player.id))) {
              room.scrabblePassedIds.clear();
              if (ruleOptions(room.rulesCode).allPassEndsGame) {
                finishGame(room, 'all_passed');
              } else {
                const {handSize} = resolveTileSet(room.rulesCode);
                for (const player of players) room.bag.push(...player.hand.map(tile => tile.consonant));
                for (const player of players) player.hand = drawHand(room.bag, handSize);
                room.redealSequence = appendSystemHistory(room, 'redeal', {reason:'all_passed'});
              }
            }
          }
          room.version++;
          return json(res,200,state(room));
        }
        if (!Array.isArray(payload.tiles) || !payload.tiles.length
          || !payload.tiles.every(tile => validPlacement(tile, dice)))
          return error(res,400,'invalid_request');
        let tiles = payload.tiles;
        const placedPositions = new Set(tiles.map(tilePosition));
        if (placedPositions.size !== tiles.length) return error(res,400,'invalid_request');
        const playedIds = new Set(tiles.map(tile => tile.id));
        const availableHand = dice ? room.diceHands.get(actor.id) : actor.hand;
        const handById = new Map((availableHand ?? []).map(tile => [tile.id, tile]));
        if (playedIds.size !== tiles.length || tiles.some(tile => handById.get(tile.id)?.consonant !== tile.consonant))
          return error(res,400,'tile_not_in_hand');

        if (dice) {
          if (tiles.some(tile => {
            const {vowel,alternateConsonant} = handById.get(tile.id);
            return tile.face !== tile.consonant && tile.face !== vowel && tile.face !== alternateConsonant;
          })) return error(res,400,'invalid_request');
          tiles = tiles.map(({id,row,column,consonant,face}) => {
            const {vowel,dieId,alternateConsonant} = handById.get(id);
            return {id,row,column,consonant,face,vowel,dieId,alternateConsonant};
          });
        }
        const gameHistory = room.history.slice(room.gameHistoryStart);
        const board = buildBoard(gameHistory);
        if (tiles.some(tile => board.has(tilePosition(tile)))) return error(res,400,'invalid_request');
        if (board.size && !placementConnectsToBoard(board, tiles)) return error(res,400,'word_must_connect');
        const rules = ruleOptions(room.rulesCode);
        if (dice && rules.firstAll && !board.size && tiles.length < availableHand.length)
          return error(res,400,'all_dice_required');
        if (rules.two && tiles.length < 2 && availableHand.length >= 2) return error(res,400,'two_dice_required');
        const encloses = dice && penaltyFor(board, placedPositions);
        if (encloses && rules.vowel === 3) return error(res,400,'vowel_enclosed');
        for (const tile of tiles) board.set(tilePosition(tile), {tile});
        const lines = formedWords(board, tiles);
        const coveredPositions = new Set(lines.flat());
        if (tiles.some(tile => !coveredPositions.has(tilePosition(tile)))) return error(res,400,'tile_must_form_word');

        const options = ruleOptions(room.rulesCode);
        if (!options.allowMultipleWords && !lines.some(line => tiles.every(tile => line.includes(tilePosition(tile)))))
          return error(res,400,'multiple_words_not_allowed');
        const submittedWords = lines.map(line => {
          const wordTiles = line.map(position => board.get(position).tile);
          return {word:wordTiles.map(tile => tile.face).join(''), tiles:wordTiles};
        });
        if (submittedWords.some(item => item.word.length > 200)) return error(res,400,'payload_too_large');
        for (const {word} of submittedWords) {
          const wordError = klingonWordFormError(word);
          if (wordError) return error(res,400,wordError);
        }
        const wordPoints = lines.flat().reduce((total, position) => {
          const entry = board.get(position);
          if (!placedPositions.has(position) && !scoresExistingTile(entry, actor.id, options.scoringScope)) return total;
          const face = entry.tile.face;
          return total + (entry.tile.dieId === '00' ? 0 : Object.hasOwn(tilePoints, face) ? tilePoints[face] : 0);
        }, 0);
        const penalty = encloses ? Math.min(wordPoints, [0,2,4,0][rules.vowel]) : 0;
        const bonus = !dice && tiles.length === availableHand.length
          && tiles.length === resolveTileSet(room.rulesCode).handSize
          ? options.fullHandBonus * tiles.length
          : 0;
        const fullPoints = wordPoints - penalty + bonus;
        const withHint = room.hintTurn === hintTurn(room, actor)
          || (b.type === "validate_turn" && payload.hint === true);
        const hintPenalty = withHint && options.hintHalfPoints ? Math.floor(fullPoints / 2) : 0;
        const points = fullPoints - hintPenalty;
        const dictionaries = submittedWords.map(item => dictionaryLookup(item.word));
        if (b.type === 'validate_turn') return json(res, 200, {
          valid:true,
          word:submittedWords.map(item => item.word).join(' '),
          words:submittedWords,
          points,
          penalty,
          bonus,
          hintPenalty,
          dictionaries
        });
        room.history.push({
          sequence:room.history.length + 1,
          type:'word',
          gameKey:room.gameKey || 'scrabble',
          gameId:room.gameId || 'temporary',
          actorId:actor.id,
          displayName:actor.profile.name,
          createdAt:new Date().toISOString(),
          data:{
            word:submittedWords.map(item => item.word).join(' '),
            words:submittedWords,
            points,
            penalty,
            bonus,
            hintPenalty,
            tiles,
            dictionary:dictionaries.length === 1 ? dictionaries[0] : null,
            dictionaries,
            round,
            leg
          },
          hand:handOf(room, actor),
          hintUsedAt:hintUsedAtOf(room, actor)
        });
        if (dice) {
          availableHand.filter(tile => playedIds.has(tile.id)).forEach(tile => room.diceUsedIds.add(tile.dieId));
          room.diceHands.set(actor.id, availableHand.filter(tile => !playedIds.has(tile.id)));
          const goal = scoreTargetPoints(room);
          if (goal !== null && (wordScores(gameHistory).get(actor.id)?.totalPoints ?? 0) + points >= goal)
            room.targetReached = true;
          if (diceExhausted(room)) finishLeg(room, players, 'dice_exhausted');
          else advanceDiceTurn(room, actor.id, players);
          room.version++;
          return json(res,200,state(room));
        }
        room.scrabblePassedIds.clear();
        actor.hand = actor.hand.filter(tile => !playedIds.has(tile.id));
        if (options.refillHand) {
          const {handSize} = resolveTileSet(room.rulesCode);
          actor.hand.push(...drawHand(room.bag, handSize - actor.hand.length));
        }
        const target = scoreTargetPoints(room);
        if (target !== null && (wordScores(gameHistory).get(actor.id)?.totalPoints ?? 0) + points >= target) {
          finishGame(room, 'score_target_reached');
        } else if (actor.hand.length === 0) {
          finishGame(room, 'hand_emptied');
        } else {
          advanceScrabbleTurn(room, nextPlayerId, currentIndex === players.length - 1);
        }
        room.version++;
        return json(res,200,state(room));
      }
      if (req.method === 'POST' && parts[3] === 'history' && parts[5] === 'reaction') {
        if (!allowReaction(p.id)) return error(res,429,'too_many_reactions');
        const b = await body(req);
        if (b.reaction
          && !['like','clap','laugh','wow','think','klingon','qapla','batleth'].includes(b.reaction))
          return error(res,400,'invalid_request');
        if (b.gameId !== room.gameId) return error(res,409,'version_conflict');
        const entry = room.history.find(item => item.sequence === Number(parts[4]));
        if (!entry) return error(res,404,'event_not_found');
        for (const [field, value] of [['reactions', b.reaction], ['reactionTimes', new Date().toISOString()]]) {
          entry[field] = {...entry[field]};
          if (b.reaction) entry[field][p.id] = value;
          else delete entry[field][p.id];
          if (!Object.keys(entry[field]).length) delete entry[field];
        }
        room.version++;
        return json(res,200,state(room));
      }
      if (req.method === 'POST' && parts[3] === 'heartbeat') {
        p.lastSeen = now();
        expireTurn(room);
        const countsWords = p.role === 'spectator' && room.gameKey === 'boggle' && !room.replay
          && room.gameStatus === 'active' && !room.diceLegFinished;
        const boggleWordCounts = countsWords
          ? Object.fromEntries(playersInJoinOrder(room).map(({id}) => [id, room.boggleWords.get(id)?.length ?? 0]))
          : null;
        return json(res,200,{...heartbeat(room), boggleWordCounts});
      }
      if (req.method === 'POST' && parts[3] === 'leave') {
        expireTurn(room);
        depart(room, p);
        return json(res,200,{ok:true});
      }
      if (req.method === 'GET' && parts[3] === 'state') {
        p.lastSeen = now();
        expireTurn(room);
        room.replay?.seen();
        return json(res,200,state(room));
      }
      if (req.method === 'POST' && parts[3] === 'roll') {
        if (p.role !== 'player') return error(res,403,'forbidden');
        if (room.gameKey === 'dice') return error(res,409,'game_not_ready');
        if (room.lifecycle !== 'open' || room.gameStatus === 'ended') return error(res,410,'room_expired');
        p.lastSeen = now();
        const roll = Math.floor(Math.random() * 6) + 1;
        room.version++;
        room.lastRoll = roll;
        room.lastRoller = p.profile.name;
        room.history.push({
          sequence:room.history.length + 1,
          type:'roll',
          gameKey:room.gameKey || 'temporary',
          gameId:room.gameId || 'temporary',
          actorId:p.id,
          displayName:p.profile.name,
          createdAt:new Date().toISOString(),
          data:{move:room.history.length + 1, value:roll}
        });
        return json(res,200,state(room));
      }
    }
    return error(res,404,'not_found');
  } catch (e) {
    const tooLarge = e.message === 'request_too_large';
    return error(res, tooLarge ? 413 : 400,
      ['request_too_large', 'html_not_allowed'].includes(e.message) ? e.message : 'invalid_request');
  }
});
setInterval(() => {
  for (const room of rooms.values()) {
    expireTurn(room);
    closeIfAbandoned(room);
  }
}, 1000);
// Only reachable from this computer.
server.listen(port, 'localhost', () => console.log(`Testserver: http://localhost:${port}/frontend/`));

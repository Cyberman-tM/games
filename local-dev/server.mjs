import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';

const root = path.resolve(fileURLToPath(new URL('../frontend', import.meta.url)));
const diceSet = JSON.parse(await fs.readFile(new URL('../api/data/scrabble-dice.json', import.meta.url),'utf8'));
const wordExceptions = new Set(JSON.parse(await fs.readFile(new URL('../api/data/word-exceptions.json', import.meta.url),'utf8')));
const npcCatalogSource = await fs.readFile(new URL('../api/data/npc-catalog.json', import.meta.url),'utf8');
const npcCatalog = JSON.parse(npcCatalogSource);
const npcCatalogEtag = `"${crypto.createHash('sha256').update(npcCatalogSource).digest('hex')}"`;
const dictionaryPath = path.resolve(fileURLToPath(new URL('../api/data/qawHaq.db', import.meta.url)));
const dictionaryDb = await (async () => { try { return new DatabaseSync(dictionaryPath, {readOnly:true}); } catch { return null; } })();
const dictionaryLookup = word => { if (!dictionaryDb) return {known:false,partOfSpeech:null,english:null,german:null,wikiUrlEn:null,wikiUrlDe:null}; const row=dictionaryDb.prepare('SELECT part_of_speech, definition, definition_de FROM mem WHERE entry_name = ? LIMIT 1').get(word); if(!row)return {known:false,partOfSpeech:null,english:null,german:null,wikiUrlEn:null,wikiUrlDe:null}; const pageName=word.replaceAll('q','k').replaceAll('Q','q').replaceAll("'",'-').replaceAll(' ','_').replace(/^[^A-Za-z]*([A-Za-z])/,(_,letter)=>letter.toUpperCase()); const encoded=encodeURIComponent(pageName); return {known:true,partOfSpeech:row.part_of_speech??null,english:row.definition??null,german:row.definition_de??null,wikiUrlEn:`https://klingon.wiki/Word/${encoded}`,wikiUrlDe:`https://klingon.wiki/Wort/${encoded}`}; };
const dictionaryWords = dictionaryDb?.prepare("SELECT DISTINCT entry_name FROM mem WHERE entry_name IS NOT NULL AND entry_name <> '' ORDER BY entry_name COLLATE BINARY").all().map(row => row.entry_name) ?? [];
const dictionaryNounStems = dictionaryDb?.prepare("SELECT DISTINCT entry_name FROM mem WHERE entry_name IS NOT NULL AND entry_name <> '' AND (part_of_speech = 'n' OR part_of_speech LIKE 'n:%' OR part_of_speech LIKE 'n,%') ORDER BY entry_name COLLATE BINARY").all().map(row => row.entry_name) ?? [];
const dictionaryVerbStems = dictionaryDb?.prepare("SELECT DISTINCT entry_name FROM mem WHERE entry_name IS NOT NULL AND entry_name <> '' AND (part_of_speech = 'v' OR part_of_speech LIKE 'v:%' OR part_of_speech LIKE 'v,%') ORDER BY entry_name COLLATE BINARY").all().map(row => row.entry_name) ?? [];
const allowedNounSuffixes = ["'a'",'Hom','qoq','Hey',"na'",'vam','vetlh','Daq',"mo'",'vaD',"vo'","'e'"];
const knownNounWithAllowedSuffix = word => dictionaryNounStems.some(stem => word.startsWith(stem) && allowedNounSuffixes.includes(word.slice(stem.length)));
const dictionaryVersion = crypto.createHash('sha256').update(`${dictionaryWords.join('\n')}\n--NOUN-STEMS--\n${dictionaryNounStems.join('\n')}\n--VERB-STEMS--\n${dictionaryVerbStems.join('\n')}`).digest('hex');
const rooms = new Map();
const maxDisplayNameLength = 20;
const systemParticipant = {
  id:'system-beq', displayName:'beq', role:'spectator', online:true, isLeader:false, isSystem:true,
  profile:{name:'beq',language:'',avatar:{type:'system',url:'assets/avatar-beq.png'}},
  totalPoints:0, lastWordPoints:0
};
const isSystemName = name => name.trim().toLowerCase() === systemParticipant.displayName;
const ruleCodeAlphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const ruleCodeChecksum = (gameId, schemaVersion, payload) => Number((payload ^ (payload >> 8n) ^ (payload >> 16n) ^ (payload >> 24n) ^ (payload >> 32n) ^ BigInt(gameId * 0x5D) ^ BigInt(schemaVersion * 0xA7)) & 0xFFn);
const encodeRuleCode = (gameId, schemaVersion, payload) => {
  const checksum = BigInt(ruleCodeChecksum(gameId, schemaVersion, payload));
  let body = (BigInt(schemaVersion) << 50n) | (payload << 8n) | checksum;
  let code = '';
  for (let shift = 48n; shift >= 0n; shift -= 6n) code += ruleCodeAlphabet[Number((body >> shift) & 63n)];
  return code;
};
const ruleCodeDefault = encodeRuleCode(0, 0, 1n << 12n);
const diceRuleCode = encodeRuleCode(1, 0, 1n);
const decodeRuleCode = value => {
  const codeValue = typeof value === 'string' && value.trim() ? value.trim() : ruleCodeDefault;
  if (!/^[A-Za-z0-9_-]{9}$/.test(codeValue)) return null;
  let body = 0n;
  for (const character of codeValue) { const digit = ruleCodeAlphabet.indexOf(character); if (digit < 0) return null; body = (body << 6n) | BigInt(digit); }
  const schemaVersion = Number((body >> 50n) & 15n);
  const payload = (body >> 8n) & ((1n << 42n) - 1n);
  const gameId = Number(payload & 15n);
  if (schemaVersion !== 0 || gameId === 15) return null;
  if (Number(body & 255n) !== ruleCodeChecksum(gameId, schemaVersion, payload)) return null;
  return {gameId, schemaVersion, payload};
};
const gameKeyForRules = rulesCode => {
  const rules = decodeRuleCode(rulesCode);
  if (rules?.gameId === 0) return 'scrabble';
  return rules?.gameId === 1 && rules.payload === 1n ? 'dice' : null;
};
const ruleOptions = value => {
  const decoded = decodeRuleCode(value) ?? decodeRuleCode(ruleCodeDefault);
  const payload = decoded.payload;
  const additionalTiles=Number((payload >> 4n) & 15n);
  return {handSizeOverride:additionalTiles===0?0:additionalTiles+1,allowMultipleWords:Boolean(payload & (1n << 8n)),scoringScope:Number((payload >> 9n) & 7n),refillHand:Boolean(payload & (1n << 12n)),turnTimeProfile:Number((payload >> 13n) & 7n),boardMultiplierSet:Number((payload >> 16n) & 7n),totalTimeProfile:Number((payload >> 19n) & 7n),scoreTargetProfile:Number((payload >> 22n) & 7n),roundCountProfile:Number((payload >> 25n) & 7n),allPassEndsGame:Boolean(payload & (1n << 28n))};
};
const now = () => Date.now();
const turnTimeProfiles = [0, 1, 2, 5, 10, 15, 30];
const scoreTargetProfiles = [null, 50, 100, 150, 250, 500];
const scoreTargetPoints = room => {
  const {scoreTargetProfile} = ruleOptions(room.rulesCode);
  return scoreTargetProfile === 6 ? room.customScoreTargetPoints ?? null : scoreTargetProfiles[scoreTargetProfile] ?? null;
};
const turnTimeSecondsForRules = (rulesCode, customMinutes) => {
  const profile = ruleOptions(rulesCode).turnTimeProfile;
  return (turnTimeProfiles[profile] ?? Math.max(1, customMinutes)) * 60;
};
const turnTimeLimitSeconds = room => turnTimeSecondsForRules(room.rulesCode, (room.turnTimeLimitSeconds || 0) / 60);
const totalTimeProfiles = [null, 15, 30, 60, 90, 120, 180];
const roundProfiles = [null, 5, 10, 15, 20, 30];
const totalTimeLimitSeconds = room => {
  const {totalTimeProfile} = ruleOptions(room.rulesCode);
  const minutes = totalTimeProfile === 7 ? room.customTotalTimeLimitMinutes : totalTimeProfiles[totalTimeProfile];
  return minutes == null ? null : minutes * 60;
};
const roundLimit = room => {
  const {roundCountProfile} = ruleOptions(room.rulesCode);
  return (roundCountProfile === 6 ? room.customRoundLimit : roundProfiles[roundCountProfile]) ?? null;
};
const setTurnDeadline = room => { const limit = turnTimeLimitSeconds(room); room.turnDeadline = limit > 0 && room.currentTurnParticipantId ? now() + limit * 1000 : null; };
function appendSystemHistory(room, type, data) {
  const sequence = room.history.length + 1;
  room.history.push({
    sequence, type, gameKey:room.gameKey || 'scrabble', gameId:room.gameId || 'temporary',
    actorId:systemParticipant.id, displayName:systemParticipant.displayName, createdAt:new Date().toISOString(), data
  });
  return sequence;
}
const appendNpcMessage = (room, npc, eventName) => {
  if (!npc?.isNpc) return;
  const configured = npc.npcMessages?.[eventName];
  const choices = (Array.isArray(configured) ? configured : [configured]).filter(text => typeof text === 'string' && text.trim() && text.trim().length <= 500);
  if (!choices.length) return;
  room.npcMessageKeys ??= new Set();
  const key = `${room.gameId}:${npc.id}:${eventName}`;
  if (room.npcMessageKeys.has(key)) return;
  room.npcMessageKeys.add(key);
  const text = choices[Math.floor(Math.random() * choices.length)].trim();
  room.comments.push({sequence:room.comments.length+1,displayName:npc.profile.name,color:npc.profile.color||null,text,createdAt:new Date().toISOString()});
};
const finishGame = (room, reason) => {
  const scores = wordScores(room.history.slice(room.gameHistoryStart));
  const standings = playersInJoinOrder(room)
    .map(player => ({displayName:player.profile.name,totalPoints:scores.get(player.id)?.totalPoints ?? 0,participantId:player.id,departed:false}));
  for (const [id,displayName] of room.departedPlayers)
    standings.push({displayName,totalPoints:scores.get(id)?.totalPoints ?? 0,participantId:id,departed:true});
  standings.sort((a,b) => b.totalPoints-a.totalPoints);
  room.finalStandings = standings;
  room.gameStatus = 'ended';
  room.currentTurnParticipantId = null;
  room.turnDeadline = null;
  const winningScore = standings[0]?.totalPoints;
  for (const winner of standings.filter(player => !player.departed && player.totalPoints === winningScore))
    appendNpcMessage(room, room.participants.get(winner.participantId), 'gameWon');
  appendSystemHistory(room, 'game_end', {reason, standings});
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
const expireTurn = room => {
  if (room.gameStatus !== 'active') return false;
  const total = totalTimeLimitSeconds(room);
  if (room.gameKey === 'scrabble' && total !== null && room.startedAt != null && now() >= room.startedAt + total * 1000) {
    finishGame(room, 'total_time_expired');
    room.version++;
    return true;
  }
  const deadline = Number(room.turnDeadline || 0);
  if (!deadline || deadline > now() || !room.currentTurnParticipantId || !turnTimeLimitSeconds(room)) return false;
  const players = playersInTurnOrder(room);
  const currentIndex = players.findIndex(player => player.id === room.currentTurnParticipantId);
  if (currentIndex < 0 || !players.length) return false;
  const current = players[currentIndex];
  room.scrabblePassedIds?.clear();
  appendSystemHistory(room, 'timeout', {
    reason:'time_expired', skippedParticipantId:current.id, skippedDisplayName:current.profile.name,
    timeLimitSeconds:turnTimeLimitSeconds(room)
  });
  advanceScrabbleTurn(room, players[(currentIndex + 1) % players.length].id, currentIndex === players.length - 1);
  room.version++;
  return true;
};
const code = () => crypto.randomBytes(4).toString('base64url').slice(0, 6).toUpperCase();
const token = () => crypto.randomBytes(32).toString('base64url');
const json = (res, status, value) => { res.writeHead(status, {'content-type':'application/json', 'access-control-allow-origin':'*'}); res.end(JSON.stringify(value)); };
const error = (res, status, code) => json(res, status, {error:code});
const body = req => new Promise((resolve, reject) => { let s=''; req.on('data', c=>s+=c); req.on('end',()=>{try{resolve(s?JSON.parse(s):{});}catch(e){reject(e);}}); });
const profile = b => b.profile ?? {name:b.displayName ?? '', language:'de'};
const validHex = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const valid = p => { const a=p.avatar; if(!a)return typeof p.name === 'string' && p.name.trim().length > 0 && p.name.trim().length <= maxDisplayNameLength && typeof p.language === 'string' && p.language.length >= 2 && p.language.length <= 8; const types=['none','initials','motif','gravatar','managed']; const fonts=['normal','lexend','piqad']; const motifs=['trefoil','bop','fist','book','dice','batleth']; const backgrounds=['steel','crimson','gold','void']; return typeof p.name === 'string' && p.name.trim().length > 0 && p.name.trim().length <= maxDisplayNameLength && typeof p.language === 'string' && p.language.length >= 2 && p.language.length <= 8 && types.includes(a.type) && fonts.includes(a.font) && (backgrounds.includes(a.background) || validHex(a.background)) && validHex(a.initialsColor) && (a.type !== 'initials' || (typeof a.initials === 'string' && a.initials.length <= 12)) && (a.type !== 'motif' || motifs.includes(a.motif)) && (a.type !== 'gravatar' || /^[a-f0-9]{64}$/i.test(a.gravatarHash ?? '')); };
const tileSets = {standardScrabble:{id:'standard-scrabble',handSize:7,counts:[['n',6],['H',6],["'",6],['r',5],['q',5],['m',5],['p',5],['j',4],['S',4],['D',4],['l',4],['gh',4],['b',3],['tlh',3],['ch',3],['Q',3],['v',3],['ng',3],['y',3],['w',3],['t',3]]}};
const resolveTileSet = rulesCode => { if(decodeRuleCode(rulesCode)?.gameId!==0)return null;const options=ruleOptions(rulesCode);return {...tileSets.standardScrabble,handSize:options.handSizeOverride||tileSets.standardScrabble.handSize}; };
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
const hasOnlineHuman = room => [...room.participants.values()].some(p => !p.isNpc && ['player','spectator'].includes(p.role) && isOnline(p));
const abandonedRoomMs = 30*60*1000;
const closeRoom = room => {
  room.lifecycle = 'expired';
  room.gameStatus = 'ended';
  room.leaderParticipantId = null;
  room.currentTurnParticipantId = null;
  room.participants.clear();
  room.diceHands?.clear();
};
const closeIfAbandoned = room => {
  if (room.lifecycle !== 'open') return;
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
const toXifanHol = word => { let converted=word.replaceAll('tlh','x').replaceAll('ch','c').replaceAll('gh','g').replaceAll('ng','f'); const singles={q:'k',Q:'q',D:'d',H:'h',I:'i',S:'s',"'":'z'}; return [...converted].map(character=>singles[character]??character).join(''); };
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
      const endings = ['rgh','wz','yz'].filter(ending => xifanHol.startsWith(ending,cursor));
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
const starterTiles = word => { const consonants=['tlh','ng','gh','ch','b','D','H','j','l','m','n','p','q','Q','r','S','t','v','w','y',"'"], vowels=['a','e','I','o','u']; const faces=[]; for(let position=0;position<word.length;){const consonant=consonants.find(value=>word.startsWith(value,position));if(consonant){faces.push({consonant,face:consonant});position+=consonant.length;continue;}const vowel=vowels.find(value=>word.startsWith(value,position));if(!vowel)return null;faces.push({consonant:'n',face:vowel});position+=vowel.length;} const start=1 + Math.floor((11-faces.length)/2); return faces.map((tile,index)=>({row:start+index,column:11,consonant:tile.consonant,face:tile.face,points:tile.face&&vowels.includes(tile.face)?0:(tilePoints[tile.consonant]??0)})); };
const createBag = tileSet => tileSet.counts.flatMap(([consonant,count])=>Array.from({length:count},()=>consonant));
function getInitialHandShortage(tileSet, playerCount) {
  const requiredTiles = playerCount * tileSet.handSize;
  const availableTiles = tileSet.counts.reduce((sum, [, count]) => sum + count, 0);
  return requiredTiles > availableTiles ? {requiredTiles, availableTiles} : null;
}
const drawHand = (bag, count) => { const hand=[]; while(hand.length<count&&bag.length){const index=Math.floor(Math.random()*bag.length);const consonant=bag.splice(index,1)[0];hand.push({id:crypto.randomUUID(),consonant,points:tilePoints[consonant]});} return hand; };
function diceTile(consonant, dieId, vowel = null, alternateConsonant = null) {
  return {id:crypto.randomUUID(), consonant, points:tilePoints[consonant], dieId, vowel, alternateConsonant};
}
function rollNormalDie(dieId) {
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
    const [primary, alternate] = diceSet.starter[Math.floor(Math.random() * diceSet.starter.length)];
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
  const present = new Set(players.map(player => player.id));
  const next = room.diceOrder.slice(room.diceOrder.indexOf(currentId) + 1).find(id => present.has(id));
  room.diceTurn++;
  if (next) room.currentTurnParticipantId = next;
  else dealDiceRound(room, room.diceOrder.filter(id => present.has(id)));
}

function buildBoard(history) {
  const board = new Map();
  for (const entry of history) {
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
    finalStandings:null, dicePassedIds:null, scrabblePassedIds:null, scrabbleRedealSequence:null, scrabbleRound:null, nextRules:null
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
    if (entry.type !== 'word' || !entry.actorId) continue;
    const points = Number.isInteger(entry.data?.points) ? entry.data.points : 0;
    scores.set(entry.actorId, {totalPoints:(scores.get(entry.actorId)?.totalPoints ?? 0) + points, lastWordPoints:points});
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
    online:isOnline(p), isSystem:false, isNpc:Boolean(p.isNpc), npcDifficulty:p.npcDifficulty ?? null, npcCatalogId:p.npcCatalogId ?? null, npcPreferences:p.npcPreferences ?? null, profile:p.profile,
    ...(scores.get(p.id) ?? {totalPoints:0,lastWordPoints:0})
  }));
  participants.push(systemParticipant);
  const departedPlayers = [...room.departedPlayers].map(([id,displayName]) => ({
    id,displayName,...(scores.get(id) ?? {totalPoints:0,lastWordPoints:0})
  }));
  return {
    roomCode:room.code, roomName:room.name, version:room.version,
    lastRoll:room.lastRoll ?? null, lastRoller:room.lastRoller ?? null, participants, departedPlayers,
    playerOrder:playersInTurnOrder(room).map(player => player.id),
    roomLifecycle:room.lifecycle, gameStatus:room.gameStatus, gameId:room.gameId, gameKey:room.gameKey,
    rulesCode:room.rulesCode ?? ruleCodeDefault, currentTurnParticipantId:room.currentTurnParticipantId ?? null,
    scoreTargetPoints:scoreTargetPoints(room),
    totalTimeLimitSeconds:totalTimeLimitSeconds(room), roundLimit:roundLimit(room), scrabbleRound:room.scrabbleRound ?? null,
    nextRules:room.nextRules ? {
      rulesCode:room.nextRules.rulesCode, turnTimeLimitSeconds:turnTimeLimitSeconds(room.nextRules),
      scoreTargetPoints:scoreTargetPoints(room.nextRules), totalTimeLimitSeconds:totalTimeLimitSeconds(room.nextRules),
      roundLimit:roundLimit(room.nextRules)
    } : null,
    turnTimeLimitSeconds:turnTimeLimitSeconds(room), turnDeadline:room.turnDeadline ? new Date(room.turnDeadline).toISOString() : null,
    startedAt:room.startedAt ? new Date(room.startedAt).toISOString() : null,
    remainingTiles, starter:room.starter ?? null,
    boardTiles, comments:room.comments.slice(-100), history:history.slice(-200), finalStandings:room.finalStandings ?? null,
    starterDieParticipantId:room.gameKey === 'dice' && room.participants.has(starterDieParticipantId) ? starterDieParticipantId : null,
    diceRound:room.diceRound ?? null, diceTurn:room.diceTurn ?? null,
    scrabbleRedealSequence:room.scrabbleRedealSequence ?? null,
    initialHandShortage:room.gameStatus === 'waiting' && room.gameKey === 'scrabble'
      ? getInitialHandShortage(resolveTileSet(room.rulesCode), players.length)
      : room.initialHandShortage ?? null
  };
}
const hand = p => ({tiles:p.hand ?? [],granted:Boolean(p.handGranted)});
const session = (room, p) => ({roomCode:room.code,participantId:p.id,sessionToken:p.token,state:state(room),apiVersion:'1.0',backendVersion:'2026.12.15-dev'});
const auth = (req, room) => { const header=req.headers.authorization||''; if(!header.toLowerCase().startsWith('bearer '))return null; const value=header.slice(7).trim(); return [...room.participants.values()].find(p=>p.token===value)||null; };
const heartbeat = (room) => ({roomVersion:room.version,roomLifecycle:room.lifecycle,gameStatus:room.gameStatus,gameId:room.gameId,gameKey:room.gameKey,commentSequence:room.comments.length,historySequence:room.history.length,apiVersion:'1.0',backendVersion:'2026.12.15-dev'});
const roomList = (name = '') => [...rooms.values()].filter(r=>r.lifecycle==='open'&&hasOnlineHuman(r)&&(!name||r.name.trim().toLowerCase()===name.trim().toLowerCase())).map(r=>({room:r,players:[...r.participants.values()].filter(p=>p.role==='player'&&isOnline(p)).length,spectators:[...r.participants.values()].filter(p=>p.role==='spectator'&&isOnline(p)).length})).slice(0,name?undefined:10).map(x=>({roomCode:x.room.code,roomName:x.room.name,players:x.players,playerSlots:x.room.playerSlots,spectators:x.spectators,roomLifecycle:x.room.lifecycle,gameStatus:x.room.gameStatus}));
const nameInUse = name => [...rooms.values()].some(room => [...room.participants.values()].some(p => isOnline(p) && p.profile.name.trim().toLowerCase() === name.trim().toLowerCase()));
const roomNameInUse = name => [...rooms.values()].some(room => room.lifecycle==='open' && room.name.trim().toLowerCase() === name.trim().toLowerCase() && hasOnlineHuman(room));

const server = http.createServer(async (req,res) => {
  if(req.method==='OPTIONS'){res.writeHead(204,{'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,DELETE','access-control-allow-headers':'content-type,authorization,if-none-match'});return res.end();}
  const u=new URL(req.url,'http://localhost'); const parts=u.pathname.split('/').filter(Boolean);
  try {
    if (req.method === 'GET' && u.pathname === '/api/npc-catalog') {
      const headers = {'content-type':'application/json','access-control-allow-origin':'*','cache-control':'public, max-age=0, must-revalidate','etag':npcCatalogEtag};
      if (req.headers['if-none-match'] === npcCatalogEtag) { res.writeHead(304,headers); return res.end(); }
      res.writeHead(200,headers);
      return res.end(JSON.stringify({profiles:npcCatalog.profiles.filter(profile=>profile.isPublic===true)}));
    }
    if (req.method === 'GET' && u.pathname === '/api/dictionary/words') {
      if (!dictionaryDb || dictionaryWords.length === 0) return error(res,503,'dictionary_unavailable');
      const etag = `"${dictionaryVersion}"`;
      res.setHeader('access-control-allow-origin','*');
      res.setHeader('cache-control','public, max-age=0, must-revalidate');
      res.setHeader('etag',etag);
      if (req.headers['if-none-match'] === etag) { res.writeHead(304); return res.end(); }
      return json(res,200,{version:dictionaryVersion,words:dictionaryWords,nounStems:dictionaryNounStems,verbStems:dictionaryVerbStems});
    }
    if(req.method==='GET' && parts[0]==='signals' && parts.length===2){const room=rooms.get(parts[1].replace(/\.json$/,'').toUpperCase());if(!room)return error(res,404,'room_not_found');res.writeHead(200,{'content-type':'text/plain; charset=utf-8','cache-control':'no-store','access-control-allow-origin':'*'});return res.end(String(room.version));}
    if (req.method === 'GET' && (u.pathname === '/' || u.pathname.startsWith('/frontend/'))) {
      const file = (u.pathname === '/' || u.pathname === '/frontend/') ? 'index.html' : u.pathname.slice('/frontend/'.length);
      const content = await fs.readFile(path.join(root,file)).catch(error => {
        if (file === 'changelog.json' && error.code === 'ENOENT') return '[]';
        throw error;
      });
      const type = file.endsWith('.json') ? 'application/json' : file.endsWith('.css') ? 'text/css' :
        (file.endsWith('.js') || file.endsWith('.mjs')) ? 'text/javascript' : file.endsWith('.svg') ? 'image/svg+xml' :
        file.endsWith('.png') ? 'image/png' : 'text/html';
      res.writeHead(200,{'content-type':type});
      return res.end(content);
    }
    if(req.method==='GET' && parts[0]==='api' && parts[1]==='rooms' && parts.length===2)return json(res,200,roomList(u.searchParams.get('name')||''));
    if(req.method==='POST' && parts[0]==='api' && parts[1]==='managed' && parts[3]==='claim')return error(res,404,'managed_claim_invalid');
      if (req.method === 'POST' && parts[0] === 'api' && parts[1] === 'rooms' && parts.length === 2) {
        const input = await body(req);
        const rulesCode = typeof input.rulesCode === 'string' && input.rulesCode.trim() ? input.rulesCode.trim() : ruleCodeDefault;
        const gameKey = gameKeyForRules(rulesCode);
        if (!gameKey) return error(res,400,'invalid_rules_code');
        if (input.role === 'spectator') return error(res,400,'spectator_requires_existing_room');
        const owner = {id:crypto.randomUUID(), token:token(), profile:profile(input), role:'player', lastSeen:now()};
        if (!owner.profile.name?.trim()) return error(res,400,'display_name_required');
        if (owner.profile.name.trim().length > maxDisplayNameLength) return error(res,400,'display_name_too_long');
        if (!valid(owner.profile) || (input.role && input.role !== 'player')) return error(res,400,'invalid_request');
        if (isSystemName(owner.profile.name)) return error(res,409,'name_blocked');
        if (nameInUse(owner.profile.name)) return error(res,409,'name_taken');
        const roomCode = code();
        const roomName = typeof input.roomName === 'string' && input.roomName.trim() ? input.roomName.trim() : `Raum ${roomCode}`;
        if (roomName.length > 60) return error(res,400,'invalid_request');
        if (roomNameInUse(roomName)) return error(res,409,'room_name_taken');
        const room = {
          code:roomCode, name:roomName, playerSlots:6, version:1, lifecycle:'open', gameStatus:'waiting',
          gameId:crypto.randomUUID(), gameKey, gameHistoryStart:0, rulesCode,
          turnTimeLimitSeconds:turnTimeSecondsForRules(rulesCode, 0), turnDeadline:null, startedAt:null,
          lastRoll:null, lastRoller:null, leaderParticipantId:owner.id, participants:new Map([[owner.id,owner]]),
          comments:[], history:[], departedPlayers:new Map()
        };
        rooms.set(roomCode,room);
        return json(res,200,session(room,owner));
      }
    if(parts[0]==='api'&&parts[1]==='rooms'&&parts[2]){
      const room=rooms.get(parts[2].toUpperCase()); if(!room)return error(res,404,'room_not_found');
      if (req.method === 'POST' && parts[3] === 'participants') {
        const b = await body(req);
        const requestedRole = b.role ?? 'player';
        const participantProfile = profile(b);
        if (!participantProfile.name?.trim()) return error(res,400,'display_name_required');
        if (participantProfile.name.trim().length > maxDisplayNameLength) return error(res,400,'display_name_too_long');
        if (!valid(participantProfile) || !['player','spectator'].includes(requestedRole))
          return error(res,400,'invalid_request');
        if (isSystemName(participantProfile.name)) return error(res,409,'name_blocked');
        if (nameInUse(participantProfile.name)) return error(res,409,'name_taken');
        const role = room.roundStarted && room.gameStatus !== 'ended' ? 'spectator' : requestedRole;
        const activePlayers = playersInJoinOrder(room).filter(player => now()-player.lastSeen < 15000);
        if (role === 'player' && activePlayers.length >= room.playerSlots) return error(res,409,'player_slots_full');
        const p = {id:crypto.randomUUID(),token:token(),profile:participantProfile,role,lastSeen:now()};
        room.participants.set(p.id,p);
        room.version++;
        return json(res,200,session(room,p));
      }
      const p=auth(req,room); if(!p)return error(res,401,'invalid_session');
      if (req.method === 'POST' && parts[3] === 'npcs' && parts.length === 4) {
        if (p.id !== room.leaderParticipantId) return error(res,403,'forbidden');
        if (!['waiting','ended'].includes(room.gameStatus) || (room.gameStatus === 'waiting' && room.roundStarted)) return error(res,409,'npc_configuration_locked');
        const input = await body(req);
        const npcProfile = npcCatalog.profiles.find(profile => profile.id === input.catalogId);
        if (!npcProfile || npcProfile.isPublic !== true) return error(res,400,'invalid_request');
        if (room.gameKey !== 'scrabble') return error(res,409,'npc_game_unsupported');
        const npcAbility = npcProfile.abilities?.[room.gameKey];
        if (!['easy','medium','strong'].includes(npcAbility)) return error(res,400,'npc_game_unsupported');
        const players = playersInJoinOrder(room);
        if (players.length >= room.playerSlots) return error(res,409,'player_slots_full');
        if (players.some(player => player.npcCatalogId === npcProfile.id)) return error(res,409,'npc_already_added');
        const npc = {id:`npc-${crypto.randomUUID()}`,profile:{name:npcProfile.name,language:'de',avatar:npcProfile.avatar},role:'player',lastSeen:now(),isNpc:true,npcDifficulty:npcAbility,npcCatalogId:npcProfile.id,npcPreferences:npcProfile.preferences,npcMessages:npcProfile.messages??{},hand:[],handGranted:false};
        room.participants.set(npc.id,npc);
        room.version++;
        return json(res,200,state(room));
      }
      if (parts[3] === 'npcs' && parts.length === 5 && req.method === 'DELETE') {
        if (p.id !== room.leaderParticipantId) return error(res,403,'forbidden');
        if (!['waiting','ended'].includes(room.gameStatus) || (room.gameStatus === 'waiting' && room.roundStarted)) return error(res,409,'npc_configuration_locked');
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
        return json(res,200,room.gameStatus === 'waiting' ? {tiles:[],granted:false} : hand(npc));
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
        if (order.length !== players.length || new Set(order).size !== players.length || players.some(player => !order.includes(player.id)))
          return error(res,409,'player_order_changed');
        room.playerOrder = order;
        room.version++;
        return json(res,200,state(room));
      }
      if (req.method === 'POST' && parts[3] === 'game') {
        const {gameKey} = await body(req);
        if (p.id !== room.leaderParticipantId) return error(res,403,'forbidden');
        if (!['scrabble','dice'].includes(gameKey)) return error(res,400,'invalid_request');
        if (gameKey === room.gameKey) return json(res,200,state(room));
        if (room.gameStatus === 'active' || (room.roundStarted && room.gameStatus === 'waiting'))
          return error(res,409,'game_switch_unavailable');
        resetGame(room);
        room.gameKey = gameKey;
        room.gameStatus = 'waiting';
        room.roundStarted = false;
        room.rulesCode = gameKey === 'dice' ? diceRuleCode : ruleCodeDefault;
        room.turnTimeLimitSeconds = 0;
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
        const rulesCode = typeof b.rulesCode === 'string' ? b.rulesCode.trim() : '';
        const requestedLimit = Number(b.turnTimeLimitMinutes ?? 0);
        if (!Number.isInteger(requestedLimit) || requestedLimit < 0 || requestedLimit > 60) return error(res,400,'invalid_request');
        const target = b.scoreTargetPoints ?? null;
        if (target !== null && (!Number.isInteger(target) || target <= 0 || target > 2147483647)) return error(res,400,'invalid_request');
        const totalMinutes = b.totalTimeLimitMinutes ?? null;
        const rounds = b.roundLimit ?? null;
        if (totalMinutes !== null && (!Number.isInteger(totalMinutes) || totalMinutes < 1 || totalMinutes > 1440)) return error(res,400,'invalid_request');
        if (rounds !== null && (!Number.isInteger(rounds) || rounds < 1 || rounds > 2147483647)) return error(res,400,'invalid_request');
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
      if(req.method==='POST'&&parts[3]==='comments'){const b=await body(req),text=typeof b.text==='string'?b.text.trim():'';if(!text||text.length>500)return error(res,400,'comment_invalid');const comment={sequence:room.comments.length+1,displayName:p.profile.name,color:p.profile.color||null,text,createdAt:new Date().toISOString()};room.comments.push(comment);room.version++;return json(res,200,comment);}
      if(req.method==='POST'&&parts[3]==='leader'){if(p.id!==room.leaderParticipantId)return error(res,403,'forbidden');const b=await body(req);const target=room.participants.get(b.participantId);if(!target||target.role!=='player'||target.isNpc)return error(res,400,'leader_must_be_player');room.leaderParticipantId=target.id;room.version++;return json(res,200,state(room));}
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
        if (dice ? settings.rulesCode !== diceRuleCode : !tileSet) return error(res,400,'invalid_rules_code');
        if (!dice && ruleOptions(settings.rulesCode).scoreTargetProfile === 6 && scoreTargetPoints(settings) === null)
          return error(res,400,'score_target_required');
        const options = ruleOptions(settings.rulesCode);
        if (!dice && ((options.totalTimeProfile === 7 && totalTimeLimitSeconds(settings) === null) ||
            (options.roundCountProfile === 6 && roundLimit(settings) === null)))
          return error(res,400,'game_limit_required');
        const players = playersInTurnOrder(room);
        if (dice && players.some(player => player.isNpc)) return error(res,409,'npc_game_unsupported');
        if (dice && players.length * 2 > Object.keys(diceSet.dice).length) return error(res,409,'dice_too_many_players');
        if (rematch) {
          const nextStarter = room.starter;
          resetGame(room);
          if (nextStarter) room.starter = nextStarter;
          if (settings !== room) Object.assign(room,settings);
        }
        room.currentTurnParticipantId = players[0]?.id ?? null;
        if (dice) {
          room.diceUsedIds = new Set();
          room.dicePassedIds = new Set();
          dealDiceRound(room, players.map(player => player.id));
          room.diceTurn = 1;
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
        room.roundStarted = true;
        setTurnDeadline(room);
        room.gameStatus = 'active';
        if (!dice && room.starter) {
          appendSystemHistory(room, 'starter', {word:room.starter.word,points:0,tiles:room.starter.tiles,dictionary:room.starter.dictionary});
          room.starter = null;
        }
        room.version++;
        return json(res,200,state(room));
      }
      if (req.method === 'POST' && parts[3] === 'end') {
        if (p.id !== room.leaderParticipantId) return error(res,403,'forbidden');
        if (room.gameStatus !== 'active') return error(res,409,'game_not_active');
        if (room.gameKey === 'dice') return error(res,409,'dice_must_be_used');
        expireTurn(room);
        if (room.gameStatus === 'ended') return json(res,200,state(room));
        finishGame(room, 'manual');
        room.version++;
        return json(res,200,state(room));
      }
      if (req.method === 'POST' && parts[3] === 'starter') {
        const input = await body(req);
        if (p.id !== room.leaderParticipantId) return error(res,403,'forbidden');
        if (room.gameKey === 'dice') return error(res,409,'game_not_ready');
        if (room.gameStatus === 'active' || (room.gameStatus === 'waiting' && room.roundStarted)) return error(res,409,'starter_already_set');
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
      if (req.method === 'GET' && parts[3] === 'hand') {
        const diceHand = room.gameStatus === 'waiting' ? null : room.diceHands?.get(p.id);
        return json(res,200,room.gameKey === 'dice' ? {tiles:diceHand ?? [],granted:Boolean(diceHand)} : hand(p));
      }
      if (req.method === 'POST' && ((parts[3] === 'actions' && parts.length === 4) || (parts[3] === 'npcs' && parts[5] === 'actions' && parts.length === 6))) {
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
        if (!['end_turn','validate_turn'].includes(b?.type) || !payload || typeof payload !== 'object' || Array.isArray(payload))
          return error(res,400,'invalid_request');
        expireTurn(room);
        if (room.gameStatus !== 'active') return error(res,409,'game_not_active');
        const players = playersInTurnOrder(room);
        let currentIndex = players.findIndex(player => player.id === room.currentTurnParticipantId);
        if (currentIndex < 0 && players.length === 1) currentIndex = 0;
        if (players[currentIndex]?.id !== actor.id) return error(res,409,'not_your_turn');
        const nextPlayerId = players[(currentIndex + 1) % players.length].id;
        const round = room.diceRound ?? null;
        const emptyTurn=b.type==='end_turn'&&payload.emptyTurn===true;
        if(emptyTurn){
          appendNpcMessage(room, actor, 'pass');
          room.history.push({sequence:room.history.length+1,type:'empty_turn',gameKey:room.gameKey||'scrabble',gameId:room.gameId||'temporary',actorId:actor.id,displayName:actor.profile.name,createdAt:new Date().toISOString(),data:{reason:'empty_turn',points:0,tiles:[],round}});
          if (dice) {
            room.dicePassedIds.add(actor.id);
            advanceDiceTurn(room, actor.id, players);
            setTurnDeadline(room);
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
                room.scrabbleRedealSequence = appendSystemHistory(room, 'scrabble_redeal', {reason:'all_passed'});
              }
            }
          }
          room.version++;
          return json(res,200,state(room));
        }
        if (!Array.isArray(payload.tiles) || !payload.tiles.length || !payload.tiles.every(tile => validPlacement(tile, dice)))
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
        const points = lines.flat().reduce((total, position) => {
          const entry = board.get(position);
          if (!placedPositions.has(position) && !scoresExistingTile(entry, actor.id, options.scoringScope)) return total;
          const face = entry.tile.face;
          return total + (Object.hasOwn(tilePoints, face) ? tilePoints[face] : 0);
        }, 0);
        const dictionaries=submittedWords.map(item=>dictionaryLookup(item.word));
        if(b.type==='validate_turn')return json(res,200,{valid:true,word:submittedWords.map(item=>item.word).join(' '),words:submittedWords,points,dictionaries});
        room.history.push({sequence:room.history.length+1,type:'word',gameKey:room.gameKey||'scrabble',gameId:room.gameId||'temporary',actorId:actor.id,displayName:actor.profile.name,createdAt:new Date().toISOString(),data:{word:submittedWords.map(item=>item.word).join(' '),words:submittedWords,points,tiles,dictionary:dictionaries.length===1?dictionaries[0]:null,dictionaries,round}});
        if (dice) {
          availableHand.filter(tile => playedIds.has(tile.id)).forEach(tile => room.diceUsedIds.add(tile.dieId));
          room.diceHands.set(actor.id, availableHand.filter(tile => !playedIds.has(tile.id)));
          if (diceExhausted(room)) {
            room.diceTurn++;
            finishGame(room, 'dice_exhausted');
          } else advanceDiceTurn(room, actor.id, players);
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
      if(req.method==='POST'&&parts[3]==='heartbeat'){p.lastSeen=now();expireTurn(room);return json(res,200,heartbeat(room));}
      if (req.method === 'POST' && parts[3] === 'leave') {
        expireTurn(room);
        const wasLeader = p.id === room.leaderParticipantId;
        const wasTurn = p.id === room.currentTurnParticipantId;
        const order = wasTurn ? playersInTurnOrder(room) : [];
        if (p.role === 'player' && (room.gameStatus === 'active' ||
            (room.gameStatus === 'ended' && room.finalStandings?.some(player => player.participantId === p.id))))
          room.departedPlayers.set(p.id,p.profile.name);
        if (p.role === 'player' && room.gameStatus === 'active') room.scrabblePassedIds?.clear();
        room.participants.delete(p.id);
        room.diceHands?.delete(p.id);
        const players = playersInJoinOrder(room);
        if (wasLeader) room.leaderParticipantId = players.find(player => !player.isNpc && isOnline(player))?.id ?? null;
        if (room.gameKey === 'dice' && room.gameStatus === 'active') {
          if (p.id === room.starterDieParticipantId) room.diceUsedIds.add('00');
          if (diceExhausted(room)) {
            room.diceTurn++;
            finishGame(room, 'dice_exhausted');
          } else if (wasTurn) advanceDiceTurn(room, p.id, players);
        } else if (wasTurn && room.gameStatus === 'active') {
          const index = order.indexOf(p);
          const next = order.length > 1 ? order[(index+1) % order.length].id : null;
          advanceScrabbleTurn(room, next, next !== null && index === order.length - 1);
        }
        if (!hasOnlineHuman(room)) closeRoom(room);
        room.version++;
        return json(res,200,{ok:true});
      }
      if(req.method==='GET'&&parts[3]==='state'){p.lastSeen=now();expireTurn(room);return json(res,200,state(room));}
      if(req.method==='POST'&&parts[3]==='roll'){if(p.role!=='player')return error(res,403,'forbidden');if(room.gameKey==='dice')return error(res,409,'game_not_ready');if(room.lifecycle!=='open'||room.gameStatus==='ended')return error(res,410,'room_expired');p.lastSeen=now();const roll=Math.floor(Math.random()*6)+1;room.version++;room.lastRoll=roll;room.lastRoller=p.profile.name;room.history.push({sequence:room.history.length+1,type:'roll',gameKey:room.gameKey||'temporary',gameId:room.gameId||'temporary',actorId:p.id,displayName:p.profile.name,createdAt:new Date().toISOString(),data:{move:room.history.length+1,value:roll}});return json(res,200,state(room));}
    }
    return error(res,404,'not_found');
  } catch(e){return error(res,400,'invalid_request');}
});
setInterval(() => { for (const room of rooms.values()) { expireTurn(room); closeIfAbandoned(room); } }, 1000);
server.listen(7071,()=>console.log('PoC server: http://localhost:7071/frontend/'));

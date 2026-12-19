import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';

const root = path.resolve(fileURLToPath(new URL('../frontend', import.meta.url)));
const dictionaryPath = path.resolve(fileURLToPath(new URL('../api/data/qawHaq.db', import.meta.url)));
const dictionaryDb = await (async () => { try { return new DatabaseSync(dictionaryPath, {readOnly:true}); } catch { return null; } })();
const dictionaryLookup = word => { if (!dictionaryDb) return {known:false,partOfSpeech:null,english:null,german:null,wikiUrlEn:null,wikiUrlDe:null}; const row=dictionaryDb.prepare('SELECT part_of_speech, definition, definition_de FROM mem WHERE entry_name = ? LIMIT 1').get(word); if(!row)return {known:false,partOfSpeech:null,english:null,german:null,wikiUrlEn:null,wikiUrlDe:null}; const pageName=word.replaceAll('q','k').replaceAll('Q','q').replaceAll("'",'-').replaceAll(' ','_').replace(/^[^A-Za-z]*([A-Za-z])/,(_,letter)=>letter.toUpperCase()); const encoded=encodeURIComponent(pageName); return {known:true,partOfSpeech:row.part_of_speech??null,english:row.definition??null,german:row.definition_de??null,wikiUrlEn:`https://klingon.wiki/Word/${encoded}`,wikiUrlDe:`https://klingon.wiki/Wort/${encoded}`}; };
const rooms = new Map();
const ruleCodeAlphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const ruleCodeDefault = '0ACAE';
const ruleCodeChecksum = (gameId, schemaVersion, payload) => (payload ^ (payload >> 7) ^ (payload >> 13) ^ (gameId * 5) ^ (schemaVersion * 11)) & 15;
const validRuleCode = value => {
  const codeValue = typeof value === 'string' && value.trim() ? value.trim() : ruleCodeDefault;
  if (!/^[0-9A-Ea-e][A-Za-z0-9_-]{4}$/.test(codeValue) || codeValue[0].toUpperCase() === 'F') return false;
  const gameId = Number.parseInt(codeValue[0], 16);
  if (Number.isNaN(gameId) || gameId !== 0) return false;
  let body = 0;
  for (const character of codeValue.slice(1)) { const digit = ruleCodeAlphabet.indexOf(character); if (digit < 0) return false; body = body * 64 + digit; }
  const schemaVersion = (body >> 22) & 3;
  const payload = (body >> 4) & ((1 << 18) - 1);
  return (body & 15) === ruleCodeChecksum(gameId, schemaVersion, payload);
};
const ruleOptions = value => {
  const codeValue = typeof value === 'string' && value.trim() ? value.trim() : ruleCodeDefault;
  let body = 0;
  for (const character of codeValue.slice(1)) body = body * 64 + ruleCodeAlphabet.indexOf(character);
  const additionalTiles=(body >> 4) & 15;
  return {handSizeOverride:additionalTiles===0?0:additionalTiles+1,allowMultipleWords:Boolean(body & 16),wordValidationScope:(body >> 5) & 7,refillHand:Boolean(body & (1 << 9)),turnTimeLimitEnabled:Boolean(body & (1 << 10)),boardMultiplierSet:(body >> 11) & 7};
};
const now = () => Date.now();
const turnTimeLimitSeconds = room => { const stored=Math.max(0, Number(room.turnTimeLimitSeconds) || 0); return stored || (ruleOptions(room.rulesCode).turnTimeLimitEnabled ? 60 : 0); };
const setTurnDeadline = room => { const limit = turnTimeLimitSeconds(room); room.turnDeadline = limit > 0 && room.currentTurnParticipantId ? now() + limit * 1000 : null; };
const expireTurn = room => {
  const deadline = Number(room.turnDeadline || 0);
  if (!deadline || deadline > now() || !room.currentTurnParticipantId || !turnTimeLimitSeconds(room)) return false;
  const players = [...room.participants.values()].filter(player => player.role === 'player').sort((a,b) => a.joinedAt - b.joinedAt);
  const currentIndex = players.findIndex(player => player.id === room.currentTurnParticipantId);
  if (currentIndex < 0 || !players.length) return false;
  const current = players[currentIndex];
  room.currentTurnParticipantId = players[(currentIndex + 1) % players.length]?.id || '';
  setTurnDeadline(room);
  room.history.push({sequence:room.history.length+1,type:'timeout',gameKey:room.gameKey||'scrabble',gameId:room.gameId||'temporary',actorId:current.id,displayName:current.profile.name,createdAt:new Date().toISOString(),data:{reason:'time_expired',skippedParticipantId:current.id,timeLimitSeconds:turnTimeLimitSeconds(room)}});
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
const valid = p => { const a=p.avatar; if(!a)return typeof p.name === 'string' && p.name.trim().length > 0 && p.name.trim().length <= 30 && typeof p.language === 'string' && p.language.length >= 2 && p.language.length <= 8; const types=['none','initials','motif','gravatar','managed']; const fonts=['normal','lexend','piqad']; const motifs=['trefoil','bop','fist','book','dice','batleth']; const backgrounds=['steel','crimson','gold','void']; return typeof p.name === 'string' && p.name.trim().length > 0 && p.name.trim().length <= 30 && typeof p.language === 'string' && p.language.length >= 2 && p.language.length <= 8 && types.includes(a.type) && fonts.includes(a.font) && (backgrounds.includes(a.background) || validHex(a.background)) && validHex(a.initialsColor) && (a.type !== 'initials' || (typeof a.initials === 'string' && a.initials.length <= 12)) && (a.type !== 'motif' || motifs.includes(a.motif)) && (a.type !== 'gravatar' || /^[a-f0-9]{64}$/i.test(a.gravatarHash ?? '')); };
const tileSets = {standardScrabble:{id:'standard-scrabble',handSize:7,counts:[['n',6],['H',6],["'",6],['r',5],['q',5],['m',5],['p',5],['j',4],['S',4],['D',4],['l',4],['gh',4],['b',3],['tlh',3],['ch',3],['Q',3],['v',3],['ng',3],['y',3],['w',3],['t',3]]}};
const resolveTileSet = rulesCode => { if(rulesCode?.[0]?.toUpperCase()!=='0')return null;const options=ruleOptions(rulesCode);return {...tileSets.standardScrabble,handSize:options.handSizeOverride||tileSets.standardScrabble.handSize}; };
const tilePoints = {n:1,H:1,"'":1,r:2,q:2,m:2,p:2,j:2,S:2,D:2,l:2,gh:2,b:3,tlh:3,ch:3,Q:3,v:3,ng:3,y:3,w:3,t:3};
const calculateMovePoints = (tiles, rules = {countExistingTiles:false, boardMultipliers:{}}) => (Array.isArray(tiles) ? tiles : []).reduce((total, tile) => { if(['a','e','I','o','u'].includes(tile.face)) return total; const value=tilePoints[tile.consonant] ?? 0; const multiplier=Number(rules.boardMultipliers?.[`${tile.row}:${tile.column}`] ?? 1); return total + value * (Number.isFinite(multiplier) ? multiplier : 1); }, 0);
const validKlingonWordForm = word => { if(!word)return false;if(word.length===2)return dictionaryLookup(word).known;if(['qIrq','pIqarD'].includes(word))return true;if(word.length<3||/[ou]w/.test(word))return false;const consonants=['tlh','ng','gh','ch','b','D','H','j','l','m','n','p','q','Q','r','S','t','v','w','y',"'"],vowels=['a','e','I','o','u'],memo=new Map(),parse=position=>{if(position===word.length)return true;if(memo.has(position))return memo.get(position);const consonant=consonants.find(value=>word.startsWith(value,position));if(!consonant){memo.set(position,false);return false;}let cursor=position+consonant.length;const vowel=vowels.find(value=>word.startsWith(value,cursor));if(!vowel){memo.set(position,false);return false;}cursor+=vowel.length;const endings=['rgh',"w'","y'"].filter(value=>word.startsWith(value,cursor)).map(value=>cursor+value.length);const next=consonants.find(value=>word.startsWith(value,cursor));if(next)endings.push(cursor+next.length);endings.push(cursor);const valid=endings.some(parse);memo.set(position,valid);return valid;};return parse(0);};
const starterTiles = word => { const consonants=['tlh','ng','gh','ch','b','D','H','j','l','m','n','p','q','Q','r','S','t','v','w','y',"'"], vowels=['a','e','I','o','u']; const faces=[]; for(let position=0;position<word.length;){const consonant=consonants.find(value=>word.startsWith(value,position));if(consonant){faces.push({consonant,face:consonant});position+=consonant.length;continue;}const vowel=vowels.find(value=>word.startsWith(value,position));if(!vowel)return null;faces.push({consonant:'n',face:vowel});position+=vowel.length;} const start=Math.floor((12-faces.length)/2); return faces.map((tile,index)=>({row:start+index,column:11,consonant:tile.consonant,face:tile.face,points:tile.face&&vowels.includes(tile.face)?0:(tilePoints[tile.consonant]??0)})); };
const moveConnectsToBoard = (tiles, history, starter) => { const existing=new Set((history||[]).flatMap(entry=>Array.isArray(entry.data?.tiles)?entry.data.tiles:[]).map(tile=>`${tile.row}:${tile.column}`)); for(const tile of (starter?.tiles||[])) existing.add(`${tile.row}:${tile.column}`); if(!existing.size)return true; return (Array.isArray(tiles)?tiles:[]).some(tile=>[[Number(tile.row)-1,Number(tile.column)],[Number(tile.row)+1,Number(tile.column)],[Number(tile.row),Number(tile.column)-1],[Number(tile.row),Number(tile.column)+1]].some(([row,column])=>existing.has(`${row}:${column}`))); };
const createBag = tileSet => tileSet.counts.flatMap(([consonant,count])=>Array.from({length:count},()=>consonant));
const drawHand = (bag, count) => { const hand=[]; while(hand.length<count&&bag.length){const index=Math.floor(Math.random()*bag.length);const consonant=bag.splice(index,1)[0];hand.push({id:crypto.randomUUID(),consonant,points:tilePoints[consonant]});} return hand; };
const state = room => ({roomCode:room.code,roomName:room.name,version:room.version,lastRoll:room.lastRoll ?? null,lastRoller:room.lastRoller ?? null,participants:[...room.participants.values()].map(p=>({id:p.id,displayName:p.profile.name,role:p.role,isLeader:p.id===room.leaderParticipantId,online:now()-p.lastSeen<15000,profile:p.profile})),roomLifecycle:room.lifecycle,gameStatus:room.gameStatus,gameId:room.gameId,gameKey:room.gameKey,rulesCode:room.rulesCode ?? ruleCodeDefault,currentTurnParticipantId:room.currentTurnParticipantId ?? null,turnTimeLimitSeconds:turnTimeLimitSeconds(room),turnDeadline:room.turnDeadline ? new Date(room.turnDeadline).toISOString() : null,startedAt:room.startedAt ? new Date(room.startedAt).toISOString() : null,remainingTiles:Array.isArray(room.bag)?room.bag.length:null,starter:room.starter ?? null,comments:room.comments.slice(-100),history:room.history.slice(-200)});
const hand = p => ({tiles:p.hand ?? [],granted:Boolean(p.handGranted)});
const session = (room, p) => ({roomCode:room.code,participantId:p.id,sessionToken:p.token,state:state(room),apiVersion:'1.0',backendVersion:'2026.12.15-dev'});
const auth = (req, room) => { const header=req.headers.authorization||''; if(!header.toLowerCase().startsWith('bearer '))return null; const value=header.slice(7).trim(); return [...room.participants.values()].find(p=>p.token===value)||null; };
const heartbeat = (room) => ({roomVersion:room.version,roomLifecycle:room.lifecycle,gameStatus:room.gameStatus,gameId:room.gameId,gameKey:room.gameKey,commentSequence:room.comments.length,historySequence:room.history.length,apiVersion:'1.0',backendVersion:'2026.12.15-dev'});
const roomList = (name = '') => [...rooms.values()].filter(r=>r.lifecycle==='open'&&(!name||r.name.trim().toLowerCase()===name.trim().toLowerCase())).map(r=>({room:r,players:[...r.participants.values()].filter(p=>p.role==='player'&&now()-p.lastSeen<15000).length,spectators:[...r.participants.values()].filter(p=>p.role==='spectator'&&now()-p.lastSeen<15000).length})).filter(x=>x.players+x.spectators>0).slice(0,name?undefined:10).map(x=>({roomCode:x.room.code,roomName:x.room.name,players:x.players,playerSlots:x.room.playerSlots,spectators:x.spectators,roomLifecycle:x.room.lifecycle,gameStatus:x.room.gameStatus}));
const nameInUse = name => [...rooms.values()].some(room => [...room.participants.values()].some(p => now()-p.lastSeen < 15000 && p.profile.name.trim().toLowerCase() === name.trim().toLowerCase()));
const roomNameInUse = name => [...rooms.values()].some(room => room.lifecycle==='open' && room.name.trim().toLowerCase() === name.trim().toLowerCase() && [...room.participants.values()].some(p => now()-p.lastSeen < 15000));

const server = http.createServer(async (req,res) => {
  if(req.method==='OPTIONS'){res.writeHead(204,{'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST','access-control-allow-headers':'content-type,authorization'});return res.end();}
  const u=new URL(req.url,'http://localhost'); const parts=u.pathname.split('/').filter(Boolean);
  try {
    if(req.method==='GET' && parts[0]==='signals' && parts.length===2){const room=rooms.get(parts[1].replace(/\.json$/,'').toUpperCase());if(!room)return error(res,404,'room_not_found');res.writeHead(200,{'content-type':'text/plain; charset=utf-8','cache-control':'no-store','access-control-allow-origin':'*'});return res.end(String(room.version));}
    if(req.method==='GET' && (u.pathname==='/' || u.pathname.startsWith('/frontend/'))){const file=(u.pathname==='/'||u.pathname==='/frontend/')?'index.html':u.pathname.slice('/frontend/'.length);const content=await fs.readFile(path.join(root,file));const type=file.endsWith('.css')?'text/css':file.endsWith('.js')?'text/javascript':file.endsWith('.svg')?'image/svg+xml':'text/html';res.writeHead(200,{'content-type':type});return res.end(content);}
    if(req.method==='GET' && parts[0]==='api' && parts[1]==='rooms' && parts.length===2)return json(res,200,roomList(u.searchParams.get('name')||''));
    if(req.method==='POST' && parts[0]==='api' && parts[1]==='managed' && parts[3]==='claim')return error(res,404,'managed_claim_invalid');
      if(req.method==='POST' && parts[0]==='api' && parts[1]==='rooms' && parts.length===2){const b=await body(req), requestedTurnTimeLimitMinutes=Number.isInteger(Number(b.turnTimeLimitMinutes))?Number(b.turnTimeLimitMinutes):0;if(requestedTurnTimeLimitMinutes<0||requestedTurnTimeLimitMinutes>60)return error(res,400,'invalid_request');const p={id:crypto.randomUUID(),token:token(),profile:profile(b),role:'player',lastSeen:now()},rulesCode=typeof b.rulesCode==='string'&&b.rulesCode.trim()?b.rulesCode.trim():ruleCodeDefault;if(!validRuleCode(rulesCode))return error(res,400,'invalid_rules_code');if(b.role==='spectator')return error(res,400,'spectator_requires_existing_room');if(!p.profile.name?.trim())return error(res,400,'display_name_required');if(p.profile.name.trim().length>30)return error(res,400,'display_name_too_long');if(!valid(p.profile)||b.role&&b.role!=='player')return error(res,400,'invalid_request');if(nameInUse(p.profile.name))return error(res,409,'name_taken');const c=code(),room={code:c,name:typeof b.roomName==='string'&&b.roomName.trim()?b.roomName.trim():`Raum ${c}`,playerSlots:6,version:1,lifecycle:'open',gameStatus:'waiting',gameId:null,gameKey:null,rulesCode,turnTimeLimitSeconds:requestedTurnTimeLimitMinutes*60,turnDeadline:null,startedAt:null,lastRoll:null,lastRoller:null,leaderParticipantId:p.id,participants:new Map([[p.id,p]]),comments:[],history:[]};if(room.name.length>60)return error(res,400,'invalid_request');if(roomNameInUse(room.name))return error(res,409,'room_name_taken');rooms.set(c,room);return json(res,200,session(room,p));}
    if(parts[0]==='api'&&parts[1]==='rooms'&&parts[2]){
      const room=rooms.get(parts[2].toUpperCase()); if(!room)return error(res,404,'room_not_found');
      if(req.method==='POST'&&parts[3]==='participants'){const b=await body(req),p={id:crypto.randomUUID(),token:token(),profile:profile(b),role:b.role||'player',lastSeen:now()};if(!p.profile.name?.trim())return error(res,400,'display_name_required');if(p.profile.name.trim().length>30)return error(res,400,'display_name_too_long');if(!valid(p.profile)||!['player','spectator'].includes(p.role))return error(res,400,'invalid_request');if(nameInUse(p.profile.name))return error(res,409,'name_taken');if(p.role==='player'&&[...room.participants.values()].filter(x=>x.role==='player'&&now()-x.lastSeen<15000).length>=room.playerSlots)return error(res,409,'player_slots_full');room.participants.set(p.id,p);room.version++;return json(res,200,session(room,p));}
      const p=auth(req,room); if(!p)return error(res,401,'invalid_session');
      if(req.method==='POST'&&parts[3]==='rules'){if(p.id!==room.leaderParticipantId)return error(res,403,'forbidden');if(room.roundStarted)return error(res,409,'round_already_started');const b=await body(req),rulesCode=typeof b.rulesCode==='string'?b.rulesCode.trim():'';const requestedLimit=Number(b.turnTimeLimitMinutes??0);if(!Number.isInteger(requestedLimit)||requestedLimit<0||requestedLimit>60)return error(res,400,'invalid_request');if(!validRuleCode(rulesCode))return error(res,400,'invalid_rules_code');const payload=ruleOptions(rulesCode);room.rulesCode=rulesCode;room.turnTimeLimitSeconds=payload.turnTimeLimitEnabled?requestedLimit*60:0;room.version++;return json(res,200,state(room));}
      if(req.method==='POST'&&parts[3]==='comments'){const b=await body(req),text=typeof b.text==='string'?b.text.trim():'';if(!text||text.length>500)return error(res,400,'comment_invalid');const comment={sequence:room.comments.length+1,displayName:p.profile.name,color:p.profile.color||null,text,createdAt:new Date().toISOString()};room.comments.push(comment);room.version++;return json(res,200,comment);}
      if(req.method==='POST'&&parts[3]==='leader'){if(p.id!==room.leaderParticipantId)return error(res,403,'forbidden');const b=await body(req);const target=room.participants.get(b.participantId);if(!target||target.role!=='player')return error(res,400,'leader_must_be_player');room.leaderParticipantId=target.id;room.version++;return json(res,200,state(room));}
      if(req.method==='POST'&&parts[3]==='start'){if(p.id!==room.leaderParticipantId)return error(res,403,'forbidden');if(room.roundStarted)return error(res,409,'round_already_started');const tileSet=resolveTileSet(room.rulesCode);if(!tileSet)return error(res,400,'invalid_rules_code');const bag=createBag(tileSet);const players=[...room.participants.values()].filter(player=>player.role==='player');for(const player of players){player.hand=drawHand(bag,tileSet.handSize);player.handGranted=true;}room.bag=bag;room.currentTurnParticipantId=players[0]?.id||null;room.startedAt=now();room.roundStarted=true;setTurnDeadline(room);room.gameStatus='active';if(room.starter){room.history.push({sequence:room.history.length+1,type:'starter',gameKey:room.gameKey||'scrabble',gameId:room.gameId||'temporary',actorId:p.id,displayName:p.profile.name,createdAt:new Date().toISOString(),data:{word:room.starter.word,points:0,tiles:room.starter.tiles,dictionary:room.starter.dictionary}});room.starter=null;}room.version++;return json(res,200,state(room));}
      if(req.method==='POST'&&parts[3]==='starter'){if(p.id!==room.leaderParticipantId)return error(res,403,'forbidden');if(room.gameKey==='dice'||room.roundStarted)return error(res,409,'starter_already_set');const b=await body(req),word=typeof b.word==='string'?b.word.trim():'';if(!word||word.length>200)return error(res,400,'invalid_request');if(!validKlingonWordForm(word))return error(res,400,'invalid_word_form');const tiles=starterTiles(word);if(!tiles||tiles.length>12)return error(res,400,'starter_word_too_long');room.starter={word,tiles};room.version++;return json(res,200,state(room));}
      if(req.method==='GET'&&parts[3]==='hand')return json(res,200,hand(p));
      if(req.method==='POST'&&parts[3]==='actions'){expireTurn(room);
        const b=await body(req),payload=b.payload||{};
        if(!['end_turn','validate_turn'].includes(b.type))return error(res,400,'invalid_request');
        const emptyTurn=b.type==='end_turn'&&payload.emptyTurn===true;
        if(emptyTurn){
          const players=[...room.participants.values()].filter(player=>player.role==='player');
          let currentTurnParticipantId=room.currentTurnParticipantId;
          if((!currentTurnParticipantId||!players.some(player=>player.id===currentTurnParticipantId))&&players.length===1)currentTurnParticipantId=players[0].id;
          if(currentTurnParticipantId!==p.id)return error(res,409,'not_your_turn');
          room.currentTurnParticipantId=players.length?players[(players.findIndex(player=>player.id===p.id)+1+players.length)%players.length].id:null;
          setTurnDeadline(room);
          room.version++;
          room.history.push({sequence:room.history.length+1,type:'empty_turn',gameKey:room.gameKey||'scrabble',gameId:room.gameId||'temporary',actorId:p.id,displayName:p.profile.name,createdAt:new Date().toISOString(),data:{reason:'empty_turn',points:0,tiles:[]}});
          return json(res,200,state(room));
        }
        const submittedWords=Array.isArray(payload.words)?payload.words.map(item=>({word:typeof item.word==='string'?item.word.trim():'',tiles:Array.isArray(item.tiles)?item.tiles:null})):[];
        if(!submittedWords.length||submittedWords.some(item=>!item.word||item.word.length>200||!item.tiles))return error(res,400,'invalid_request');
        if(submittedWords.some(item=>!validKlingonWordForm(item.word)))return error(res,400,'invalid_word_form');
        if(!Array.isArray(payload.tiles))return error(res,400,'invalid_request');
        const tiles=payload.tiles;
        const options=ruleOptions(room.rulesCode);
        if(submittedWords.length>1&&!options.allowMultipleWords)return error(res,400,'multiple_words_not_allowed');
        if(!moveConnectsToBoard(tiles,room.history,room.starter))return error(res,400,'word_must_connect');
        const players=[...room.participants.values()].filter(player=>player.role==='player');let currentTurnParticipantId=room.currentTurnParticipantId;
        if((!currentTurnParticipantId||!players.some(player=>player.id===currentTurnParticipantId))&&players.length===1)currentTurnParticipantId=players[0].id;
        if(currentTurnParticipantId!==p.id)return error(res,409,'not_your_turn');
        const points=Number.isFinite(Number(payload.points))?Number(payload.points):calculateMovePoints(tiles);
        const dictionaries=submittedWords.map(item=>dictionaryLookup(item.word));
        if(b.type==='validate_turn')return json(res,200,{valid:true,word:submittedWords.map(item=>item.word).join(' '),words:submittedWords,points,dictionaries});
        const placedConsonants=tiles.map(tile=>tile?.consonant).filter(Boolean);for(const consonant of placedConsonants){const index=p.hand?.findIndex(tile=>tile.consonant===consonant)??-1;if(index>=0)p.hand.splice(index,1);}if(options.refillHand){const tileSet=resolveTileSet(room.rulesCode);if(tileSet){p.hand.push(...drawHand(room.bag||[],tileSet.handSize-p.hand.length));}}room.currentTurnParticipantId=players.length?players[(players.findIndex(player=>player.id===p.id)+1+players.length)%players.length].id:null;setTurnDeadline(room);room.version++;
        room.history.push({sequence:room.history.length+1,type:'word',gameKey:room.gameKey||'scrabble',gameId:room.gameId||'temporary',actorId:p.id,displayName:p.profile.name,createdAt:new Date().toISOString(),data:{word:submittedWords.map(item=>item.word).join(' '),words:submittedWords,points,tiles,dictionary:dictionaries.length===1?dictionaries[0]:null,dictionaries}});
        return json(res,200,state(room));
      }
      if(req.method==='POST'&&parts[3]==='heartbeat'){p.lastSeen=now();expireTurn(room);return json(res,200,heartbeat(room));}
      if(req.method==='POST'&&parts[3]==='leave'){const wasLeader=p.id===room.leaderParticipantId;const wasTurn=room.currentTurnParticipantId===p.id;room.participants.delete(p.id);if(wasLeader){const next=[...room.participants.values()].find(candidate=>candidate.role==='player'&&now()-candidate.lastSeen<15000);room.leaderParticipantId=next?.id||null;}if(wasTurn){const nextTurn=[...room.participants.values()].filter(candidate=>candidate.role==='player').sort((a,b)=>a.joinedAt-b.joinedAt)[0];room.currentTurnParticipantId=nextTurn?.id||'';setTurnDeadline(room);}room.version++;return json(res,200,{ok:true});}
      if(req.method==='GET'&&parts[3]==='state'){p.lastSeen=now();expireTurn(room);return json(res,200,state(room));}
      if(req.method==='POST'&&parts[3]==='roll'){if(p.role!=='player')return error(res,403,'forbidden');if(room.lifecycle!=='open'||room.gameStatus==='ended')return error(res,410,'room_expired');p.lastSeen=now();const roll=Math.floor(Math.random()*6)+1;room.version++;room.lastRoll=roll;room.lastRoller=p.profile.name;room.history.push({sequence:room.history.length+1,type:'roll',gameKey:room.gameKey||'temporary',gameId:room.gameId||'temporary',actorId:p.id,displayName:p.profile.name,createdAt:new Date().toISOString(),data:{move:room.history.length+1,value:roll}});return json(res,200,state(room));}
    }
    return error(res,404,'not_found');
  } catch(e){return error(res,400,'invalid_request');}
});
setInterval(() => { for (const room of rooms.values()) expireTurn(room); }, 1000);
server.listen(7071,()=>console.log('PoC server: http://localhost:7071/frontend/'));

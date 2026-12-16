import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';

const root = path.resolve(fileURLToPath(new URL('../frontend', import.meta.url)));
const rooms = new Map();
const now = () => Date.now();
const code = () => crypto.randomBytes(4).toString('base64url').slice(0, 6).toUpperCase();
const token = () => crypto.randomBytes(32).toString('base64url');
const json = (res, status, value) => { res.writeHead(status, {'content-type':'application/json', 'access-control-allow-origin':'*'}); res.end(JSON.stringify(value)); };
const error = (res, status, code) => json(res, status, {error:code});
const body = req => new Promise((resolve, reject) => { let s=''; req.on('data', c=>s+=c); req.on('end',()=>{try{resolve(s?JSON.parse(s):{});}catch(e){reject(e);}}); });
const profile = b => b.profile ?? {name:b.displayName ?? '', language:'de'};
const validHex = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const valid = p => { const a=p.avatar; if(!a)return typeof p.name === 'string' && p.name.trim().length > 0 && p.name.trim().length <= 30 && typeof p.language === 'string' && p.language.length >= 2 && p.language.length <= 8; const types=['none','initials','motif','gravatar','managed']; const fonts=['normal','lexend','piqad']; const motifs=['trefoil','bop','fist','book','dice','batleth']; const backgrounds=['steel','crimson','gold','void']; return typeof p.name === 'string' && p.name.trim().length > 0 && p.name.trim().length <= 30 && typeof p.language === 'string' && p.language.length >= 2 && p.language.length <= 8 && types.includes(a.type) && fonts.includes(a.font) && (backgrounds.includes(a.background) || validHex(a.background)) && validHex(a.initialsColor) && (a.type !== 'initials' || (typeof a.initials === 'string' && a.initials.length <= 12)) && (a.type !== 'motif' || motifs.includes(a.motif)) && (a.type !== 'gravatar' || /^[a-f0-9]{64}$/i.test(a.gravatarHash ?? '')); };
const state = room => ({roomCode:room.code,roomName:room.name,version:room.version,lastRoll:room.lastRoll ?? null,lastRoller:room.lastRoller ?? null,participants:[...room.participants.values()].map(p=>({id:p.id,displayName:p.profile.name,role:p.role,isLeader:p.id===room.leaderParticipantId,online:now()-p.lastSeen<15000,profile:p.profile})),roomLifecycle:room.lifecycle,gameStatus:room.gameStatus,gameId:room.gameId,gameKey:room.gameKey,comments:room.comments.slice(-100),history:room.history.slice(-200)});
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
    if(req.method==='POST' && parts[0]==='api' && parts[1]==='rooms' && parts.length===2){const b=await body(req), p={id:crypto.randomUUID(),token:token(),profile:profile(b),role:'player',lastSeen:now()};if(b.role==='spectator')return error(res,400,'spectator_requires_existing_room');if(!p.profile.name?.trim())return error(res,400,'display_name_required');if(p.profile.name.trim().length>30)return error(res,400,'display_name_too_long');if(!valid(p.profile)||b.role&&b.role!=='player')return error(res,400,'invalid_request');if(nameInUse(p.profile.name))return error(res,409,'name_taken');const c=code(),room={code:c,name:typeof b.roomName==='string'&&b.roomName.trim()?b.roomName.trim():`Raum ${c}`,playerSlots:6,version:1,lifecycle:'open',gameStatus:'waiting',gameId:null,gameKey:null,lastRoll:null,lastRoller:null,leaderParticipantId:p.id,participants:new Map([[p.id,p]]),comments:[],history:[]};if(room.name.length>60)return error(res,400,'invalid_request');if(roomNameInUse(room.name))return error(res,409,'room_name_taken');rooms.set(c,room);return json(res,200,session(room,p));}
    if(parts[0]==='api'&&parts[1]==='rooms'&&parts[2]){
      const room=rooms.get(parts[2].toUpperCase()); if(!room)return error(res,404,'room_not_found');
      if(req.method==='POST'&&parts[3]==='participants'){const b=await body(req),p={id:crypto.randomUUID(),token:token(),profile:profile(b),role:b.role||'player',lastSeen:now()};if(!p.profile.name?.trim())return error(res,400,'display_name_required');if(p.profile.name.trim().length>30)return error(res,400,'display_name_too_long');if(!valid(p.profile)||!['player','spectator'].includes(p.role))return error(res,400,'invalid_request');if(nameInUse(p.profile.name))return error(res,409,'name_taken');if(p.role==='player'&&[...room.participants.values()].filter(x=>x.role==='player'&&now()-x.lastSeen<15000).length>=room.playerSlots)return error(res,409,'player_slots_full');room.participants.set(p.id,p);room.version++;return json(res,200,session(room,p));}
      const p=auth(req,room); if(!p)return error(res,401,'invalid_session');
      if(req.method==='POST'&&parts[3]==='comments'){const b=await body(req),text=typeof b.text==='string'?b.text.trim():'';if(!text||text.length>500)return error(res,400,'comment_invalid');const comment={sequence:room.comments.length+1,displayName:p.profile.name,color:p.profile.color||null,text,createdAt:new Date().toISOString()};room.comments.push(comment);room.version++;return json(res,200,comment);}
      if(req.method==='POST'&&parts[3]==='leader'){if(p.id!==room.leaderParticipantId)return error(res,403,'forbidden');const b=await body(req);const target=room.participants.get(b.participantId);if(!target||target.role!=='player')return error(res,400,'leader_must_be_player');room.leaderParticipantId=target.id;room.version++;return json(res,200,state(room));}
      if(req.method==='POST'&&parts[3]==='heartbeat'){p.lastSeen=now();return json(res,200,heartbeat(room));}
      if(req.method==='POST'&&parts[3]==='leave'){const wasLeader=p.id===room.leaderParticipantId;room.participants.delete(p.id);if(wasLeader){const next=[...room.participants.values()].find(candidate=>candidate.role==='player'&&now()-candidate.lastSeen<15000);room.leaderParticipantId=next?.id||null;}room.version++;return json(res,200,{ok:true});}
      if(req.method==='GET'&&parts[3]==='state'){p.lastSeen=now();return json(res,200,state(room));}
      if(req.method==='POST'&&parts[3]==='roll'){if(p.role!=='player')return error(res,403,'forbidden');if(room.lifecycle!=='open'||room.gameStatus==='ended')return error(res,410,'room_expired');p.lastSeen=now();room.version++;room.lastRoll=Math.floor(Math.random()*6)+1;room.lastRoller=p.profile.name;return json(res,200,state(room));}
    }
    return error(res,404,'not_found');
  } catch(e){return error(res,400,'invalid_request');}
});
server.listen(7071,()=>console.log('PoC server: http://localhost:7071/frontend/'));

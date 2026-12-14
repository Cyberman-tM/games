import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const root = path.resolve(fileURLToPath(new URL('../frontend', import.meta.url)));
const rooms = new Map();
const code = () => crypto.randomBytes(4).toString('base64url').slice(0, 6).toUpperCase();
const json = (res, status, value) => { res.writeHead(status, {'content-type':'application/json','access-control-allow-origin':'*'}); res.end(JSON.stringify(value)); };
const body = req => new Promise(resolve => { let s=''; req.on('data', c=>s+=c); req.on('end',()=>resolve(s?JSON.parse(s):{})); });
const state = room => ({roomCode:room.code, version:room.version, lastRoll:room.lastRoll ?? null, lastRoller:room.lastRoller ?? null, participants:[...room.participants.values()].map(p=>({...p,online:Date.now()-p.lastSeen<10000}))});
const server = http.createServer(async (req,res) => {
  if(req.method==='OPTIONS'){res.writeHead(204,{'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST','access-control-allow-headers':'content-type'});return res.end();}
  const u=new URL(req.url,'http://localhost'); const parts=u.pathname.split('/').filter(Boolean);
  try {
    if(req.method==='GET' && (u.pathname==='/' || u.pathname.startsWith('/frontend/'))){const file=(u.pathname==='/' || u.pathname==='/frontend/')?'index.html':u.pathname.slice('/frontend/'.length);const content=await fs.readFile(path.join(root,file));const type=file.endsWith('.css')?'text/css':file.endsWith('.js')?'text/javascript':'text/html';res.writeHead(200,{'content-type':type});return res.end(content);}
    if(req.method==='POST' && parts[0]==='api' && parts[1]==='rooms' && parts.length===2){const b=await body(req), c=code(), room={code:c,version:0,participants:new Map()};rooms.set(c,room);const p={id:crypto.randomUUID(),displayName:b.displayName,role:b.role||'player',lastSeen:Date.now()};room.participants.set(p.id,p);return json(res,200,{roomCode:c,participantId:p.id,state:state(room)});}
    if(parts[0]==='api'&&parts[1]==='rooms'&&parts[2]){const room=rooms.get(parts[2].toUpperCase());if(!room)return json(res,404,{error:'Raum nicht gefunden'});if(req.method==='POST'&&parts[3]==='participants'){const b=await body(req),p={id:crypto.randomUUID(),displayName:b.displayName,role:b.role||'player',lastSeen:Date.now()};room.participants.set(p.id,p);return json(res,200,{roomCode:room.code,participantId:p.id,state:state(room)});}const id=u.searchParams.get('participantId'),p=room.participants.get(id);if(p)p.lastSeen=Date.now();if(req.method==='GET')return json(res,200,state(room));if(req.method==='POST'&&parts[3]==='roll'){if(!p||p.role!=='player')return json(res,403,{error:'Zuschauer dürfen nicht würfeln.'});room.version++;room.lastRoll=Math.floor(Math.random()*6)+1;room.lastRoller=p.displayName;return json(res,200,state(room));}}
    json(res,404,{error:'Nicht gefunden'});
  } catch(e){json(res,400,{error:e.message});}
});
server.listen(7071,()=>console.log('PoC server: http://localhost:7071/frontend/'));

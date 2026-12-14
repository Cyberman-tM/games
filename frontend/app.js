const base = (window.API_BASE_URL || '').replace(/\/$/, '');
const POLL_INTERVAL_MS = 1000;
let session = JSON.parse(localStorage.getItem('klingon-session') || 'null');
const $ = id => document.getElementById(id);
async function call(path, options = {}) { const response = await fetch(base + path, {headers:{'content-type':'application/json'}, ...options}); const data = await response.json(); if (!response.ok) throw new Error(data.error || data); return data; }
function show(state) { $('code').textContent = state.roomCode; $('version').textContent = state.version; $('result').textContent = state.lastRoll ? `${state.lastRoll} – ${state.lastRoller}` : 'Noch kein Wurf'; $('participants').innerHTML = state.participants.map(p => `<li class="${p.online?'active':'inactive'}">${escapeHtml(p.displayName)} (${p.role === 'player' ? 'Spieler' : 'Zuschauer'}) – ${p.online ? 'online' : 'offline'}</li>`).join(''); }
function escapeHtml(value) { return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function fail(error) { $('error').textContent = error.message; $('connection').textContent = 'Fehler'; }
async function enter(path) { try { session = await call(path, {method:'POST', body:JSON.stringify({displayName:$('name').value.trim(), role:$('role').value})}); localStorage.setItem('klingon-session', JSON.stringify(session)); $('setup').hidden = true; $('room').hidden = false; $('roll').disabled = $('role').value !== 'player'; show(session.state); poll(); } catch(e) { fail(e); } }
async function poll() { if (!session) return; try { const state = await call(`/api/rooms/${session.roomCode}/state?participantId=${session.participantId}`); show(state); $('connection').textContent = 'verbunden'; } catch(e) { fail(e); } setTimeout(poll, POLL_INTERVAL_MS); }
$('create').onclick = () => enter('/api/rooms'); $('join').onclick = () => enter(`/api/rooms/${$('roomCode').value.trim().toUpperCase()}/participants`); $('roll').onclick = async () => { try { show(await call(`/api/rooms/${session.roomCode}/roll?participantId=${session.participantId}`, {method:'POST'})); } catch(e) { fail(e); } };
if (session?.state) { $('setup').hidden=true; $('room').hidden=false; $('roll').disabled=session.state.participants?.find(p=>p.id===session.participantId)?.role!=='player'; show(session.state); poll(); }

const base = (window.API_BASE_URL || '').replace(/\/$/, '');
const signalBase = (window.SIGNAL_BASE_URL || '/signals').replace(/\/$/, '');
const SIGNAL_INTERVAL_MS = 1000;
const HEARTBEAT_INTERVAL_MS = 5000;
let session = JSON.parse(localStorage.getItem('klingon-session') || 'null');
const $ = id => document.getElementById(id);
if ($('appRevision')) $('appRevision').textContent = window.APP_REVISION || 'unbekannt';
function authHeaders() { return session?.sessionToken ? {authorization:`Bearer ${session.sessionToken}`} : {}; }
async function call(path, options = {}) {
  const response = await fetch(base + path, {headers:{'content-type':'application/json', ...authHeaders(), ...(options.headers||{})}, ...options});
  const data = await response.json().catch(() => ({}));
  if (!response.ok) { const error = new Error(data.error || 'request_failed'); error.status = response.status; throw error; }
  return data;
}
function show(state) {
  $('code').textContent = state.roomCode;
  $('version').textContent = state.version;
  $('result').textContent = state.lastRoll ? `${state.lastRoll} – ${state.lastRoller}` : 'Noch kein Wurf';
  $('participants').innerHTML = state.participants.map(p => `<li class="${p.online?'active':'inactive'}">${escapeHtml(p.displayName)} (${p.role === 'player' ? 'Spieler' : 'Zuschauer'}) – ${p.online ? 'online' : 'offline'}</li>`).join('');
}
function escapeHtml(value) { return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function fail(error) { if (error.status === 401 || error.status === 410) { localStorage.removeItem('klingon-session'); session = null; $('setup').hidden = false; $('room').hidden = true; } $('error').textContent = error.message; $('connection').textContent = 'Fehler'; }
function profile() { return {name:$('name').value.trim(),language:'de'}; }
async function enter(path) { try { session = await call(path, {method:'POST', body:JSON.stringify({profile:profile(), role:$('role').value})}); localStorage.setItem('klingon-session', JSON.stringify(session)); $('setup').hidden = true; $('room').hidden = false; $('roll').disabled = $('role').value !== 'player'; show(session.state); heartbeat(); pollSignal(); } catch(e) { fail(e); } }
async function heartbeat() {
  if (!session) return;
  try {
    const info = await call(`/api/rooms/${session.roomCode}/heartbeat`, {method:'POST', body:JSON.stringify({roomVersion:session.state?.version ?? 0,clientVersion:'frontend-dev'})});
    if (info.roomVersion > (session.state?.version ?? 0)) { session.state = await call(`/api/rooms/${session.roomCode}/state`); localStorage.setItem('klingon-session', JSON.stringify(session)); show(session.state); }
    $('connection').textContent = 'verbunden';
  } catch(e) { fail(e); }
  if (session) setTimeout(heartbeat, HEARTBEAT_INTERVAL_MS);
}
async function pollSignal() {
  if (!session) return;
  try {
    const response = await fetch(`${signalBase}/${encodeURIComponent(session.roomCode)}.json`, {cache:'no-store'});
    if (response.status === 404) { const error = new Error('room_not_found'); error.status = 410; throw error; }
    if (!response.ok) throw new Error('signal_unavailable');
    const version = Number((await response.text()).trim());
    if (version > (session.state?.version ?? 0)) { session.state = await call(`/api/rooms/${session.roomCode}/state`); localStorage.setItem('klingon-session', JSON.stringify(session)); show(session.state); }
  } catch(e) { fail(e); }
  if (session) setTimeout(pollSignal, SIGNAL_INTERVAL_MS);
}
$('create').onclick = () => enter('/api/rooms');
$('join').onclick = () => enter(`/api/rooms/${$('roomCode').value.trim().toUpperCase()}/participants`);
$('roll').onclick = async () => { try { session.state = await call(`/api/rooms/${session.roomCode}/roll`, {method:'POST'}); localStorage.setItem('klingon-session', JSON.stringify(session)); show(session.state); } catch(e) { fail(e); } };
$('leave').onclick = async () => { try { await call(`/api/rooms/${session.roomCode}/leave`, {method:'POST'}); } catch(e) { if (e.status !== 401 && e.status !== 410) { fail(e); return; } } finally { localStorage.removeItem('klingon-session'); session = null; $('setup').hidden = false; $('room').hidden = true; $('connection').textContent = ''; $('error').textContent = ''; } };
$('clearLocalData').onclick = () => { if (!window.confirm('Lokale Daten dieser Anwendung löschen? Der Raum auf dem Server bleibt bestehen.')) return; for (const key of Object.keys(localStorage)) if (key.startsWith('klingon-')) localStorage.removeItem(key); session = null; $('setup').hidden = false; $('room').hidden = true; $('connection').textContent = ''; $('error').textContent = ''; };
if (session?.state) { $('setup').hidden=true; $('room').hidden=false; $('roll').disabled=session.state.participants?.find(p=>p.id===session.participantId)?.role!=='player'; show(session.state); heartbeat(); pollSignal(); }

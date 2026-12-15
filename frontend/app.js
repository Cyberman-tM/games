const base = (window.API_BASE_URL || '').replace(/\/$/, '');
const signalBase = (window.SIGNAL_BASE_URL || '/signals').replace(/\/$/, '');
const SIGNAL_INTERVAL_MS = 1000;
const HEARTBEAT_INTERVAL_MS = 5000;
let session = JSON.parse(localStorage.getItem('klingon-session') || 'null');
let sessionRun = 0;
const $ = id => document.getElementById(id);
if ($('appRevision')) $('appRevision').textContent = window.APP_REVISION || 'unbekannt';
function authHeaders(authSession) { return authSession?.sessionToken ? {authorization:`Bearer ${authSession.sessionToken}`} : {}; }
async function call(path, options = {}, authSession = session) {
  const response = await fetch(base + path, {headers:{'content-type':'application/json', ...authHeaders(authSession), ...(options.headers||{})}, ...options});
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
function stopPolling() { sessionRun++; }
function fail(error, run = sessionRun) {
  if (run !== sessionRun) return;
  if (error.status === 401 || error.status === 410) { stopPolling(); localStorage.removeItem('klingon-session'); session = null; $('setup').hidden = false; $('room').hidden = true; }
  $('error').textContent = error.message;
  $('connection').textContent = 'Fehler';
}
function profile() { return {name:$('name').value.trim(),language:'de'}; }
function startPolling() { const run = ++sessionRun; heartbeat(run); pollSignal(run); }
async function enter(path) {
  stopPolling();
  try {
    const nextSession = await call(path, {method:'POST', body:JSON.stringify({profile:profile(), role:$('role').value})}, null);
    session = nextSession;
    localStorage.setItem('klingon-session', JSON.stringify(session));
    $('setup').hidden = true;
    $('room').hidden = false;
    $('roll').disabled = $('role').value !== 'player';
    show(session.state);
    startPolling();
  } catch(e) { fail(e); }
}
async function heartbeat(run) {
  const current = session;
  if (!current || run !== sessionRun) return;
  try {
    const info = await call(`/api/rooms/${current.roomCode}/heartbeat`, {method:'POST', body:JSON.stringify({roomVersion:current.state?.version ?? 0,clientVersion:'frontend-dev'})}, current);
    if (run !== sessionRun) return;
    if (info.roomVersion > (current.state?.version ?? 0)) { const state = await call(`/api/rooms/${current.roomCode}/state`, {}, current); if (run !== sessionRun) return; session = {...current,state}; localStorage.setItem('klingon-session', JSON.stringify(session)); show(state); }
    $('connection').textContent = 'verbunden';
  } catch(e) { fail(e, run); }
  if (run === sessionRun && session) setTimeout(() => heartbeat(run), HEARTBEAT_INTERVAL_MS);
}
async function pollSignal(run) {
  const current = session;
  if (!current || run !== sessionRun) return;
  try {
    const response = await fetch(`${signalBase}/${encodeURIComponent(current.roomCode)}.json`, {cache:'no-store'});
    if (response.status === 404) { const error = new Error('room_not_found'); error.status = 410; throw error; }
    if (!response.ok) throw new Error('signal_unavailable');
    const version = Number((await response.text()).trim());
    if (run !== sessionRun) return;
    if (version > (current.state?.version ?? 0)) { const state = await call(`/api/rooms/${current.roomCode}/state`, {}, current); if (run !== sessionRun) return; session = {...current,state}; localStorage.setItem('klingon-session', JSON.stringify(session)); show(state); }
  } catch(e) { fail(e, run); }
  if (run === sessionRun && session) setTimeout(() => pollSignal(run), SIGNAL_INTERVAL_MS);
}
$('create').onclick = () => enter('/api/rooms');
$('join').onclick = () => enter(`/api/rooms/${$('roomCode').value.trim().toUpperCase()}/participants`);
$('roll').onclick = async () => { const current = session; try { session = {...current,state:await call(`/api/rooms/${current.roomCode}/roll`, {method:'POST'}, current)}; localStorage.setItem('klingon-session', JSON.stringify(session)); show(session.state); } catch(e) { fail(e); } };
$('leave').onclick = async () => { const current = session; stopPolling(); try { await call(`/api/rooms/${current.roomCode}/leave`, {method:'POST'}, current); } catch(e) { if (e.status !== 401 && e.status !== 410) { fail(e); return; } } finally { localStorage.removeItem('klingon-session'); session = null; $('setup').hidden = false; $('room').hidden = true; $('connection').textContent = ''; $('error').textContent = ''; } };
$('clearLocalData').onclick = () => { if (!window.confirm('Lokale Daten dieser Anwendung löschen? Der Raum auf dem Server bleibt bestehen.')) return; stopPolling(); for (const key of Object.keys(localStorage)) if (key.startsWith('klingon-')) localStorage.removeItem(key); session = null; $('setup').hidden = false; $('room').hidden = true; $('connection').textContent = ''; $('error').textContent = ''; };
if (session?.state) { $('setup').hidden=true; $('room').hidden=false; $('roll').disabled=session.state.participants?.find(p=>p.id===session.participantId)?.role!=='player'; show(session.state); startPolling(); }

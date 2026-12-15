const base = (window.API_BASE_URL || '').replace(/\/$/, '');
const signalBase = (window.SIGNAL_BASE_URL || '/signals').replace(/\/$/, '');
const SIGNAL_INTERVAL_MS = 1000;
const HEARTBEAT_INTERVAL_MS = 5000;
const ROOM_LIST_INTERVAL_MS = 10000;
const PROFILE_KEY = 'klingon-profile';
const PIQAD_KEY = 'klingon-piqad-decoration';
localStorage.removeItem('klingon-session');
let session = null;
let sessionRun = 0;
let roomListTimer = null;
const $ = id => document.getElementById(id);

function escapeHtml(value) { return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
const errorTexts = {invalid_request:'Bitte prüfe deine Eingaben.',display_name_required:'Bitte gib einen Namen ein.',display_name_too_long:'Der Name ist zu lang.',room_not_found:'Dieser Raumcode wurde nicht gefunden.',player_slots_full:'In diesem Raum sind bereits sechs Spieler.',invalid_session:'Die Session ist nicht mehr gültig.',forbidden:'Diese Aktion ist nicht erlaubt.',signal_unavailable:'Der Raumstatus ist momentan nicht erreichbar.'};
function errorText(error) { return errorTexts[error.message] || error.message || 'Die Anfrage konnte nicht verarbeitet werden.'; }
function markInvalid(id) { const field=$(id); field.classList.add('invalid'); field.setAttribute('aria-invalid','true'); field.focus(); }
function clearInvalid(id) { const field=$(id); field.classList.remove('invalid'); field.removeAttribute('aria-invalid'); }
function klingonToPiqad(text) {
  let converted = text;
  for (const [source, replacement] of [['tlh','x'],['ch','c'],['gh','g'],['ng','f']]) converted = converted.split(source).join(replacement);
  const singles = {q:'k',u:'u',j:'j',a:'a',"'":'z',Q:'q',m:'m',I:'i',o:'o',e:'e',H:'h',D:'d',v:'v',l:'l',t:'t',b:'b',S:'s',p:'p',y:'y',r:'r',w:'w',n:'n'};
  return [...converted].map(character => singles[character] ?? character).join('');
}
function renderPiqadDecoration() { const enabled=$('piqadDecoration').checked; const title=$('pageTitle'); const motto=$('klingonMotto'); title.textContent=enabled?klingonToPiqad('tlhIngan Quj'):'tlhIngan Quj'; motto.textContent=enabled?klingonToPiqad("Qapla'"):"Qapla'"; title.classList.toggle('piqad',enabled); motto.classList.toggle('piqad',enabled); }
function readStoredProfile() { try { return JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null'); } catch { localStorage.removeItem(PROFILE_KEY); return null; } }
function authHeaders(authSession) { return authSession?.sessionToken ? {authorization:`Bearer ${authSession.sessionToken}`} : {}; }
async function call(path, options = {}, authSession = session) {
  const response = await fetch(base + path, {headers:{'content-type':'application/json', ...authHeaders(authSession), ...(options.headers||{})}, ...options});
  const data = await response.json().catch(() => ({}));
  if (!response.ok) { const error = new Error(data.error || 'request_failed'); error.status = response.status; throw error; }
  return data;
}
function setError(message, room = false) { $(room ? 'error' : 'landingError').textContent = message || ''; }
function fillProfile(profile) {
  if (!profile) return;
  $('name').value = profile.name || '';
  $('avatar').value = profile.avatar || '';
  $('discord').value = profile.discord || '';
  $('color').value = profile.color || '';
  $('language').value = profile.language || 'de';
  $('country').value = profile.country || '';
}
function profile() { return {name:$('name').value.trim(),avatar:$('avatar').value.trim()||null,discord:$('discord').value.trim()||null,color:$('color').value||null,language:$('language').value,country:$('country').value.trim()||null}; }
function selectedRole() { return document.querySelector('input[name="role"]:checked')?.value || 'player'; }
function saveProfile() { if ($('rememberProfile').checked) localStorage.setItem(PROFILE_KEY, JSON.stringify(profile())); else localStorage.removeItem(PROFILE_KEY); }
function show(state) {
  $('roomNameDisplay').textContent = state.roomName || state.roomCode;
  $('code').textContent = state.roomCode;
  $('version').textContent = state.version;
  $('result').textContent = state.lastRoll ? `${state.lastRoll} – ${state.lastRoller}` : 'Noch kein Wurf';
  $('participants').innerHTML = state.participants.map(p => `<li class="${p.online?'active':'inactive'}">${escapeHtml(p.displayName)} (${p.role === 'player' ? 'Spieler' : 'Zuschauer'}) – ${p.online ? 'online' : 'offline'}</li>`).join('');
}
function stopPolling() { sessionRun++; }
function showLanding() { $('setup').hidden=false; $('room').hidden=true; setError('', true); loadRooms(); }
function fail(error, run = sessionRun) {
  if (run !== sessionRun) return;
  if (error.status === 401 || error.status === 410) { stopPolling(); session=null; showLanding(); }
  setError(errorText(error), !$('room').hidden);
  if (!$('room').hidden) $('connection').textContent = 'Fehler';
}
function startPolling() { const run = ++sessionRun; heartbeat(run); pollSignal(run); }
async function enter(path, role = selectedRole(), roomName = '') {
  stopPolling();
  saveProfile();
  clearInvalid('name');
  if (!$('name').value.trim()) { markInvalid('name'); setError(errorTexts.display_name_required); return; }
  try {
    const nextSession = await call(path, {method:'POST', body:JSON.stringify({profile:profile(), role, roomName})}, null);
    session = nextSession;
    $('setup').hidden=true; $('room').hidden=false; $('roll').disabled = role !== 'player';
    setError(''); show(session.state); startPolling();
  } catch(e) { fail(e); }
}
async function heartbeat(run) {
  const current=session; if (!current || run!==sessionRun) return;
  try {
    const info=await call(`/api/rooms/${current.roomCode}/heartbeat`,{method:'POST',body:JSON.stringify({roomVersion:current.state?.version??0,clientVersion:window.APP_REVISION||'unknown'})},current);
    if(run!==sessionRun)return;
    if(info.roomVersion>(current.state?.version??0)){const state=await call(`/api/rooms/${current.roomCode}/state`,{},current);if(run!==sessionRun)return;session={...current,state};show(state);}
    $('connection').textContent='verbunden';
  } catch(e){fail(e,run);}
  if(run===sessionRun&&session)setTimeout(()=>heartbeat(run),HEARTBEAT_INTERVAL_MS);
}
async function pollSignal(run) {
  const current=session;if(!current||run!==sessionRun)return;
  try {
    const response=await fetch(`${signalBase}/${encodeURIComponent(current.roomCode)}.json`,{cache:'no-store'});
    if(response.status===404){const error=new Error('room_not_found');error.status=410;throw error;}
    if(!response.ok)throw new Error('signal_unavailable');
    const version=Number((await response.text()).trim());if(run!==sessionRun)return;
    if(version>(current.state?.version??0)){const state=await call(`/api/rooms/${current.roomCode}/state`,{},current);if(run!==sessionRun)return;session={...current,state};show(state);}
  }catch(e){fail(e,run);}
  if(run===sessionRun&&session)setTimeout(()=>pollSignal(run),SIGNAL_INTERVAL_MS);
}
async function loadRooms() {
  try { const rooms=await call('/api/rooms',{},null); $('roomCount').textContent=`${rooms.length} von 10 Räumen`; $('roomList').innerHTML=rooms.length?rooms.map(room=>`<li><div><strong>${escapeHtml(room.roomName)}</strong><small>${escapeHtml(room.roomCode)} · ${room.players}/${room.playerSlots} Spieler · ${room.spectators} Zuschauer</small></div><span><button data-join="${escapeHtml(room.roomCode)}" data-role="spectator">Zuschauen</button><button data-join="${escapeHtml(room.roomCode)}" data-role="player" ${room.players>=room.playerSlots?'disabled':''}>Als Spieler</button></span></li>`).join(''):'<li class="empty">Keine Räume verfügbar</li>'; }
  catch(e) { $('roomList').innerHTML='<li class="empty">Räume konnten nicht geladen werden</li>'; }
}
function startRoomListPolling(){loadRooms();if(roomListTimer)clearInterval(roomListTimer);roomListTimer=setInterval(()=>{if(!session)loadRooms();},ROOM_LIST_INTERVAL_MS);}
$('create').onclick=()=>enter('/api/rooms',$('role').value,$('roomName').value.trim());
$('joinByCode').onclick=()=>{clearInvalid('roomCode');const code=$('roomCode').value.trim().toUpperCase();if(!/^[A-Z0-9]{6}$/.test(code)){markInvalid('roomCode');setError('Bitte gib einen sechsstelligen Raumcode ein.');return;}enter(`/api/rooms/${encodeURIComponent(code)}/participants`,selectedRole());};
$('refreshRooms').onclick=loadRooms;
$('roomList').onclick=event=>{const button=event.target.closest('[data-join]');if(button)enter(`/api/rooms/${encodeURIComponent(button.dataset.join)}/participants`,button.dataset.role);};
$('roll').onclick=async()=>{const current=session;try{session={...current,state:await call(`/api/rooms/${current.roomCode}/roll`,{method:'POST'},current)};show(session.state);}catch(e){fail(e);}};
$('leave').onclick=async()=>{const current=session;stopPolling();try{await call(`/api/rooms/${current.roomCode}/leave`,{method:'POST'},current);}catch(e){if(e.status!==401&&e.status!==410){fail(e);return;}}finally{session=null;showLanding();}};
$('clearLocalData').onclick=()=>{if(!window.confirm('Lokale Daten dieser Anwendung löschen? Der Raum auf dem Server bleibt bestehen.'))return;stopPolling();for(const key of Object.keys(localStorage))if(key.startsWith('klingon-'))localStorage.removeItem(key);session=null;fillProfile({});$('rememberProfile').checked=false;$('piqadDecoration').checked=false;renderPiqadDecoration();showLanding();};
$('rememberProfile').onchange=saveProfile;
$('piqadDecoration').onchange=event=>{localStorage.setItem(PIQAD_KEY,event.target.checked?'1':'0');renderPiqadDecoration();};
const storedProfile=readStoredProfile();if(storedProfile){fillProfile(storedProfile);$('rememberProfile').checked=true;$('extraProfile').open=false;}
const storedPiqad=localStorage.getItem(PIQAD_KEY)==='1';$('piqadDecoration').checked=storedPiqad;renderPiqadDecoration();
if($('appRevision'))$('appRevision').textContent=window.APP_REVISION||'unbekannt';
startRoomListPolling();

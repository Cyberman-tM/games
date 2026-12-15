const base = (window.API_BASE_URL || '').replace(/\/$/, '');
const signalBase = (window.SIGNAL_BASE_URL || '/signals').replace(/\/$/, '');
const SIGNAL_INTERVAL_MS = 1000;
const HEARTBEAT_INTERVAL_MS = 5000;
const ROOM_LIST_INTERVAL_MS = 10000;
const PROFILE_KEY = 'klingon-profile';
const PIQAD_KEY = 'klingon-piqad-decoration';
const UI_LANGUAGE_KEY = 'klingon-ui-language';
localStorage.removeItem('klingon-session');
let session = null;
let sessionRun = 0;
let roomListTimer = null;
let savedGravatarHash = null;
let managedAvatar = null;
let managedName = null;
const $ = id => document.getElementById(id);

function escapeHtml(value) { return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
const errorTexts = {invalid_request:'Bitte prüfe deine Eingaben.',display_name_required:'Bitte gib einen Namen ein.',display_name_too_long:'Der Name ist zu lang.',room_required:'Bitte gib einen Raumnamen oder Code ein.',room_name_taken:'Dieser Raumname ist bereits vergeben.',name_taken:'Dieser Name ist bereits aktiv.',name_blocked:'Dieser Name ist nicht verfügbar.',room_not_found:'Dieser Raumcode wurde nicht gefunden.',player_slots_full:'In diesem Raum sind bereits sechs Spieler.',invalid_session:'Die Session ist nicht mehr gültig.',forbidden:'Diese Aktion ist nicht erlaubt.',signal_unavailable:'Der Raumstatus ist momentan nicht erreichbar.',managed_claim_invalid:'Der Managed-Avatar-Link ist ungültig.',managed_profile_invalid:'Das Managed-Profil ist momentan nicht verfügbar.'};
const errorTextsEn = {invalid_request:'Please check your input.',display_name_required:'Please enter a player name.',display_name_too_long:'The name is too long.',room_required:'Please enter a room name or code.',room_name_taken:'This room name is already in use.',name_taken:'This player name is already active.',name_blocked:'This name is not available.',room_not_found:'This room code was not found.',player_slots_full:'This room already has six players.',invalid_session:'This session is no longer valid.',forbidden:'This action is not allowed.',signal_unavailable:'The room status is currently unavailable.',managed_claim_invalid:'The managed-avatar link is invalid.',managed_profile_invalid:'The managed profile is currently unavailable.'};
function errorText(error) { const texts=$('uiLanguage')?.value==='en'?errorTextsEn:errorTexts; return texts[error.message] || error.message || (texts===errorTextsEn?'The request could not be processed.':'Die Anfrage konnte nicht verarbeitet werden.'); }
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
  const avatar=profile.avatar||{};
  savedGravatarHash = avatar.gravatarHash || null;
  managedAvatar = avatar.type === 'managed' ? avatar : null;
  managedName = managedAvatar ? profile.name || null : null;
  $('name').value = profile.name || '';
  $('avatarType').value = avatar.type || 'none';
  $('avatarMotif').value = avatar.motif || 'batleth';
  $('initials').value = avatar.initials || '';
  $('initialsFont').value = avatar.font || 'normal';
  if ($('initialsColor')) $('initialsColor').value = avatar.initialsColor || '#ffffff';
  $('avatarBackground').value = avatar.background || 'steel';
  $('avatarDecoration').value = avatar.decoration || 'none';
  $('avatarDecorationPosition').value = avatar.decorationPosition || 'top-right';
  $('gravatarEmail').value = '';
  $('discord').value = profile.discord || '';
  $('color').value = profile.color || '';
  $('playerLanguage').value = profile.language || 'de';
  $('country').value = profile.country || '';
  $('name').disabled = avatar.type === 'managed';
}
async function gravatarHash(email) { const data=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(email.trim().toLowerCase())); return [...new Uint8Array(data)].map(byte=>byte.toString(16).padStart(2,'0')).join(''); }
async function profile() { const type=$('avatarType').value; const email=$('gravatarEmail').value.trim(); const hash=type==='gravatar'?(email?await gravatarHash(email):savedGravatarHash):null; const avatar=type==='managed'&&managedAvatar?managedAvatar:{type,gravatarHash:hash||null,initials:type==='initials'?$('initials').value.trim().slice(0,3):null,motif:type==='motif'?$('avatarMotif').value:null,font:$('initialsFont')?.value||'normal',initialsColor:$('initialsColor')?.value||'#ffffff',background:$('avatarBackground').value,decoration:$('avatarDecoration').value,decorationPosition:$('avatarDecorationPosition').value,decorationSize:'large'}; return {name:type==='managed'&&managedName?managedName:$('name').value.trim(),avatar,discord:$('discord').value.trim()||null,color:$('color').value||null,language:$('playerLanguage').value,country:$('country').value.trim()||null}; }
function selectedRole() { return document.querySelector('input[name="role"]:checked')?.value || 'player'; }
function saveProfile(profileValue) { if ($('rememberProfile').checked) localStorage.setItem(PROFILE_KEY, JSON.stringify(profileValue)); else localStorage.removeItem(PROFILE_KEY); }
function setLabelText(id, text) { const field=$(id); const label=field?.closest('label'); const node=[...(label?.childNodes||[])].find(child=>child.nodeType===Node.TEXT_NODE&&child.textContent.trim()); if(node)node.textContent=`${text} `; }
function setCheckText(id, text) { const input=$(id); const label=input?.closest('label'); const node=[...(label?.childNodes||[])].find(child=>child.nodeType===Node.TEXT_NODE&&child.textContent.trim()); if(node)node.textContent=` ${text} `; }
function ensureAvatarControls() { const font=$('initialsFont'); if(font&&!$('initialsColor')){const label=document.createElement('label');label.append(document.createTextNode('Schriftfarbe '));const input=document.createElement('input');input.id='initialsColor';input.type='color';input.value='#ffffff';input.title='Farbe der Initialen';label.append(input);font.closest('label')?.after(label);} const grid=$('avatarBackground')?.closest('.grid');const motif=$('avatarMotif')?.closest('label');const background=$('avatarBackground')?.closest('label');if(grid&&motif&&background){grid.classList.add('avatar-settings-grid');grid.insertBefore(background,motif);} }
function applyStaticLanguage() { const en=$('uiLanguage').value==='en'; const subtitle=document.querySelector('.subtitle'); if(subtitle)subtitle.firstChild.textContent=en?'Play together. ':'Gemeinsam spielen. '; const revision=document.querySelector('.revision'); if(revision)revision.firstChild.textContent=en?'Revision: ':'Revision: '; const local=document.querySelector('main>details'); if(local){local.querySelector('summary').textContent=en?'Local data':'Lokale Daten';local.querySelector('p').textContent=en?'Only this application’s local data is deleted. Rooms on the server remain.':'Nur lokale Daten dieser Anwendung werden gelöscht. Räume auf dem Server bleiben bestehen.';local.querySelector('button').textContent=en?'Delete local data':'Lokale Daten löschen';} const privacy=document.querySelector('footer a');if(privacy)privacy.textContent=en?'Privacy and stored data':'Datenschutz und gespeicherte Daten';$('roomName').placeholder=en?'Name or six-character code':'Name oder sechsstelliger Code';document.title=en?'tlhIngan Quj':'tlhIngan Quj';}
function applyUiLanguage() { const en=$('uiLanguage').value==='en'; document.documentElement.lang=en?'en':'de'; applyStaticLanguage(); const headings=[...document.querySelectorAll('#setup h2,#room h2')]; ['Raum betreten oder erstellen', 'Offene Räume', 'Teilnehmer'].forEach((text,index)=>{if(headings[index])headings[index].textContent=en?['Enter or create room','Open rooms','Participants'][index]:text;}); setLabelText('name',en?'Player name':'Spielername'); setLabelText('uiLanguage',en?'UI language':'UI-Sprache'); setLabelText('playerLanguage',en?'Communication language':'Kommunikationssprache'); setLabelText('roomName',en?'Room name or code':'Raumname oder Code'); $('enterRoom').textContent=en?'Enter or create room':'Raum betreten oder erstellen'; $('refreshRooms').textContent=en?'Refresh':'Aktualisieren'; $('roll').textContent=en?'Roll':'Würfeln'; $('leave').textContent=en?'Leave room':'Raum verlassen'; const extraSummary=$('extraProfile')?.querySelector('summary'); if(extraSummary)extraSummary.textContent=en?'Additional profile data':'Weitere Profildaten'; const legend=document.querySelector('.role-options legend'); if(legend)legend.textContent=en?'Role':'Rolle'; const roles=document.querySelectorAll('.role-options label'); if(roles[0])roles[0].lastChild.textContent=en?' Player':' Spieler'; if(roles[1])roles[1].lastChild.textContent=en?' Spectator':' Zuschauer'; }
function applyAvatarLanguage() { const en=$('uiLanguage').value==='en'; const summary=$('avatarCustomize')?.querySelector('summary'); if(summary)summary.textContent=en?'Customize avatar':'Avatar anpassen'; setLabelText('avatarType',en?'Avatar':'Avatar'); setLabelText('initials',en?'Initials':'Initialen'); setLabelText('initialsFont',en?'Font':'Schrift'); setLabelText('initialsColor',en?'Text color':'Schriftfarbe'); setLabelText('avatarMotif',en?'Motif':'Motiv'); setLabelText('avatarBackground',en?'Background color':'Hintergrundfarbe'); setLabelText('avatarDecoration',en?'Decoration':'Dekoration'); setLabelText('avatarDecorationPosition',en?'Decoration position':'Deko-Position'); setLabelText('gravatarEmail',en?'Gravatar email':'Gravatar-E-Mail'); setLabelText('discord',en?'Discord link':'Discord-Link'); setLabelText('color',en?'Comment color':'Kommentarfarbe'); setLabelText('country',en?'Country':'Land'); setCheckText('rememberProfile',en?'Remember profile data in this browser':'Profildaten in diesem Browser merken'); setCheckText('piqadDecoration',en?'Use decorative pIqaD font':'Dekorative pIqaD-Schrift verwenden'); const hint=$('extraProfile')?.querySelector('p.hint'); if(hint)hint.textContent=en?'Gravatar email is converted to an image ID only in this browser. Initials and decoration use controlled components. Managed avatars are imported through a private claim link.':'Gravatar-E-Mail wird nur im Browser in eine Bild-ID umgewandelt. Initialen und Dekoration werden aus kontrollierten Bausteinen zusammengesetzt. Managed Avatare werden über einen privaten Claim-Link übernommen.'; }
function applyAvatarOptions() { const en=$('uiLanguage').value==='en'; const options={avatarType:en?['No avatar','Initials','Motif','Gravatar','Managed avatar']:['Kein Avatar','Initialen','Motiv','Gravatar','Managed Avatar'],initialsFont:['Normal','Lexend','pIqaD'],avatarMotif:en?['Bat’leth','Crest','Star','Targ']:['Bat’leth','Wappen','Stern','Targ'],avatarBackground:en?['Steel','Crimson','Gold','Dark']:['Stahl','Karmesin','Gold','Dunkel'],avatarDecoration:en?['None','Blade','Star','Crest']:['Keine','Klinge','Stern','Wappen'],avatarDecorationPosition:en?['Top left','Top right','Bottom left','Bottom right']:['Oben links','Oben rechts','Unten links','Unten rechts']}; for(const [id,texts] of Object.entries(options)){const select=$(id);if(select)[...select.options].forEach((option,index)=>{option.textContent=texts[index]||option.textContent;});} }
function applyProfileHints() { const en=$('uiLanguage').value==='en'; const hint=$('rememberProfile')?.closest('label')?.querySelector('.hint'); if(hint)hint.textContent=en?'(Session is not stored permanently)':'(Session wird nicht dauerhaft gespeichert)'; }
function avatarMarkup(profile) { const avatar=profile?.avatar||{}; if((avatar.type==='gravatar'&&/^[a-f0-9]{64}$/.test(avatar.gravatarHash||''))||(avatar.type==='managed'&&/^https:\/\//.test(avatar.url||'')))return `<img class="avatar" src="${escapeHtml(avatar.type==='managed'?avatar.url:`https://0.gravatar.com/avatar/${avatar.gravatarHash}?s=96&d=mp`)}" alt="">`; if(!['initials','motif'].includes(avatar.type))return ''; const backgrounds=['steel','crimson','gold','void'];const positions=['top-left','top-right','bottom-left','bottom-right'];const fonts=['normal','lexend','piqad'];const motifs={batleth:'⚔',crest:'◈',star:'✦',targ:'🐗'};const background=backgrounds.includes(avatar.background)?avatar.background:'steel';const position=positions.includes(avatar.decorationPosition)?avatar.decorationPosition:'top-right';const font=fonts.includes(avatar.font)?avatar.font:'normal';const color=/^#[0-9a-f]{6}$/i.test(avatar.initialsColor||'')?avatar.initialsColor:'#ffffff';const decoration={blade:'⚔',star:'✦',crest:'◈'}[avatar.decoration]||'';const content=avatar.type==='motif'?(motifs[avatar.motif]||'◈'):(font==='piqad'?klingonToPiqad(avatar.initials||''):avatar.initials||'');return `<span class="avatar-badge avatar-bg-${background} ${avatar.type==='motif'?'avatar-motif':''} avatar-font-${font}" style="color:${color}">${escapeHtml(content)}${decoration?`<span class="avatar-decoration avatar-pos-${position}">${decoration}</span>`:''}</span>`; }
function updateAvatarPreview() { const target=$('avatarPreview'); if(!target)return; const type=$('avatarType').value; const avatar=type==='managed'&&managedAvatar?managedAvatar:{type,initials:$('initials').value.trim().slice(0,3),motif:type==='motif'?$('avatarMotif').value:null,font:$('initialsFont')?.value||'normal',initialsColor:$('initialsColor')?.value||'#ffffff',background:$('avatarBackground').value,decoration:$('avatarDecoration').value,decorationPosition:$('avatarDecorationPosition').value,decorationSize:'large',gravatarHash:savedGravatarHash}; target.innerHTML=avatarMarkup({avatar})||'<span class="avatar-preview-placeholder" aria-hidden="true"></span>'; }
const languageFlagCodes = {de:'de',en:'gb'};
const klingonFlag = 'https://commons.wikimedia.org/wiki/Special:FilePath/Klingon%20Empire%20Flag.svg';
function flag(code, language = false) { const raw=String(code||'').trim().toLowerCase(); const value=raw.toUpperCase(); const flagCode=language?(raw==='tlh'?null:languageFlagCodes[raw]):(/^[a-z]{2}$/.test(raw)?raw:null); const url=raw==='tlh'&&language?klingonFlag:(flagCode?`https://flagcdn.com/w40/${flagCode}.png`:null); if(!url)return ''; const label=escapeHtml(language?`Sprache ${code}`:`Land ${value}`); return `<span class="participant-flag" role="img" aria-label="${label}" title="${label}"><img class="language-flag" src="${url}" alt="${label}"></span>`; }
function participantMarkup(p) { const profile=p.profile||{}; const avatar=avatarMarkup(profile)||'<span class="participant-placeholder" aria-hidden="true"></span>'; const languageCode=profile.language==='tlh'?'tlh':String(profile.language||'').toUpperCase(); const countryCode=String(profile.country||'').toUpperCase(); const country=flag(profile.country); const language=profile.language?`<span class="participant-meta" role="img" aria-label="Sprache: ${escapeHtml(languageCode)}" title="Sprache: ${escapeHtml(languageCode)}"><span class="language-speech" aria-hidden="true"></span>${flag(profile.language,true)} <span>${escapeHtml(languageCode)}</span></span>`:''; return `<li class="${p.online?'active':'inactive'}"><span class="participant-label">${avatar}<span class="participant-name">${escapeHtml(p.displayName)}</span></span>${language}<span class="participant-status">– ${p.online?'online':'offline'} ${country?`(${country} <span>${escapeHtml(countryCode)}</span>)`:''}</span></li>`; }
function show(state) {
  $('roomNameDisplay').textContent = state.roomName || state.roomCode;
  $('version').textContent = state.version;
  $('result').textContent = state.lastRoll ? `${state.lastRoll} – ${state.lastRoller}` : ($('uiLanguage').value==='en'?'No roll yet':'Noch kein Wurf');
  const players=state.participants.filter(p=>p.role==='player'); const spectators=state.participants.filter(p=>p.role!=='player');
  const en=$('uiLanguage').value==='en'; $('participants').innerHTML = `<li class="participant-heading">${en?'Players':'Spieler'}</li>${players.map(participantMarkup).join('')}${spectators.length?`<li class="participant-heading">${en?'Spectators':'Zuschauer'}</li>${spectators.map(participantMarkup).join('')}`:''}`;
}
function stopPolling() { sessionRun++; }
function showLanding() { $('setup').hidden=false; $('room').hidden=true; setError('', true); loadRooms(); }
function fail(error, run = sessionRun) {
  if (run !== sessionRun) return;
  if (error.status === 401 || error.status === 410) { stopPolling(); session=null; showLanding(); }
  setError(errorText(error), !$('room').hidden);
  if (!$('room').hidden) $('connection').textContent = $('uiLanguage').value==='en'?'Error':'Fehler';
}
function startPolling() { const run = ++sessionRun; heartbeat(run); pollSignal(run); }
async function enter(path, role = selectedRole(), roomName = '') {
  stopPolling();
  clearInvalid('name');
  if (!$('name').value.trim()) { markInvalid('name'); setError(errorText(new Error('display_name_required'))); return; }
  try {
    const currentProfile=await profile(); saveProfile(currentProfile);
    const nextSession = await call(path, {method:'POST', body:JSON.stringify({profile:currentProfile, role, roomName})}, null);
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
    $('connection').textContent=$('uiLanguage').value==='en'?'connected':'verbunden';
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
  try { const rooms=await call('/api/rooms',{},null); const en=$('uiLanguage').value==='en'; $('roomCount').textContent=en?`${rooms.length} of 10 rooms`:`${rooms.length} von 10 Räumen`; $('roomList').innerHTML=rooms.length?rooms.map(room=>`<li><div><strong>${escapeHtml(room.roomName)}</strong><small>${escapeHtml(room.roomCode)} · ${room.players}/${room.playerSlots} ${en?'players':'Spieler'} · ${room.spectators} ${en?'spectators':'Zuschauer'}</small></div><span><button data-join="${escapeHtml(room.roomCode)}" data-role="spectator">${en?'Watch':'Zuschauen'}</button><button data-join="${escapeHtml(room.roomCode)}" data-role="player" ${room.players>=room.playerSlots?'disabled':''}>${en?'Join as player':'Als Spieler'}</button></span></li>`).join(''):''; }
  catch(e) { $('roomList').innerHTML='<li class="empty">Räume konnten nicht geladen werden</li>'; }
}
function startRoomListPolling(){loadRooms();if(roomListTimer)clearInterval(roomListTimer);roomListTimer=setInterval(()=>{if(!session)loadRooms();},ROOM_LIST_INTERVAL_MS);}
async function enterByNameOrCode() { clearInvalid('roomName'); const value=$('roomName').value.trim(); if(!value){enter('/api/rooms',selectedRole(),'');return;} try { const matches=await call(`/api/rooms?name=${encodeURIComponent(value)}`,{},null); if(matches.length){enter(`/api/rooms/${encodeURIComponent(matches[0].roomCode)}/participants`,selectedRole());return;} if(/^[A-Z0-9]{6}$/i.test(value)){enter(`/api/rooms/${encodeURIComponent(value.toUpperCase())}/participants`,selectedRole());return;} enter('/api/rooms',selectedRole(),value); } catch(e) { fail(e); } }
$('enterRoom').onclick=enterByNameOrCode;
$('avatarType').onchange=()=>{const managed=$('avatarType').value==='managed';if(!managed){managedAvatar=null;managedName=null;}$('name').disabled=managed;updateAvatarPreview();};
$('refreshRooms').onclick=loadRooms;
$('roomList').onclick=event=>{const button=event.target.closest('[data-join]');if(button)enter(`/api/rooms/${encodeURIComponent(button.dataset.join)}/participants`,button.dataset.role);};
$('roll').onclick=async()=>{const current=session;try{session={...current,state:await call(`/api/rooms/${current.roomCode}/roll`,{method:'POST'},current)};show(session.state);}catch(e){fail(e);}};
$('leave').onclick=async()=>{const current=session;stopPolling();try{await call(`/api/rooms/${current.roomCode}/leave`,{method:'POST'},current);}catch(e){if(e.status!==401&&e.status!==410){fail(e);return;}}finally{session=null;showLanding();}};
$('clearLocalData').onclick=()=>{if(!window.confirm('Lokale Daten dieser Anwendung löschen? Der Raum auf dem Server bleibt bestehen.'))return;stopPolling();for(const key of Object.keys(localStorage))if(key.startsWith('klingon-'))localStorage.removeItem(key);session=null;savedGravatarHash=null;managedAvatar=null;managedName=null;fillProfile({});$('name').disabled=false;$('rememberProfile').checked=false;$('piqadDecoration').checked=false;renderPiqadDecoration();showLanding();};
$('rememberProfile').onchange=async()=>{if(!$('rememberProfile').checked){localStorage.removeItem(PROFILE_KEY);return;}saveProfile(await profile());};
$('uiLanguage').value=localStorage.getItem(UI_LANGUAGE_KEY)==='en'?'en':'de';
$('uiLanguage').onchange=event=>{localStorage.setItem(UI_LANGUAGE_KEY,event.target.value);applyUiLanguage();applyAvatarLanguage();applyAvatarOptions();applyProfileHints();loadRooms();if(session)show(session.state);};
$('piqadDecoration').onchange=event=>{localStorage.setItem(PIQAD_KEY,event.target.checked?'1':'0');renderPiqadDecoration();};
async function claimManagedAvatar() { const params=new URLSearchParams(location.hash.slice(1)); const id=params.get('managed'); const claim=params.get('claim'); if(!id||!claim)return; try { const result=await call(`/api/managed/${encodeURIComponent(id)}/claim`,{method:'POST',body:JSON.stringify({claimCode:claim})},null); fillProfile(result.profile); $('rememberProfile').checked=true; localStorage.setItem(PROFILE_KEY,JSON.stringify(result.profile)); $('extraProfile').open=false; history.replaceState(null,'',location.pathname+location.search); setError('Managed-Avatar wurde übernommen.'); } catch(e) { setError(errorText(e)); } }
ensureAvatarControls();const storedProfile=readStoredProfile();if(storedProfile){fillProfile(storedProfile);$('rememberProfile').checked=true;$('extraProfile').open=false;}['initials','initialsFont','initialsColor','avatarMotif','avatarBackground','avatarDecoration','avatarDecorationPosition'].forEach(id=>$(id)?.addEventListener('input',updateAvatarPreview));['initialsFont','initialsColor','avatarMotif','avatarBackground','avatarDecoration','avatarDecorationPosition'].forEach(id=>$(id)?.addEventListener('change',updateAvatarPreview));$('gravatarEmail')?.addEventListener('input',async event=>{savedGravatarHash=event.target.value.trim()?await gravatarHash(event.target.value):null;updateAvatarPreview();});updateAvatarPreview();
const storedPiqad=localStorage.getItem(PIQAD_KEY)==='1';$('avatarMotif')?.addEventListener('change',updateAvatarPreview);$('piqadDecoration').checked=storedPiqad;renderPiqadDecoration();
if($('appRevision'))$('appRevision').textContent=window.APP_REVISION||'unbekannt';
startRoomListPolling();claimManagedAvatar();
applyUiLanguage();applyAvatarLanguage();applyAvatarOptions();applyProfileHints();

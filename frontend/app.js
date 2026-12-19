// Version: 2026.12.15.10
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
let roomClockTimer = null;
let roomTimerDeadlineRequested = null;
let savedGravatarHash = null;
let managedAvatar = null;
let managedName = null;
let avatarColorTarget = 'background';
let feedTab = 'chat';
let feedRoomCode = null;
let feedUnread = {chat:0,history:0};
let feedCounts = {chat:0,history:0};
const avatarColorPresets = {steel:{background:'#536572',text:'#ffffff'},crimson:{background:'#9f263d',text:'#ffffff'},gold:{background:'#a87918',text:'#101820'},void:{background:'#101820',text:'#f5ead0'},military:{background:'#30452f',text:'#f1ead0'}};
const $ = id => document.getElementById(id);
const bind = (id, event, handler) => $(id)?.addEventListener(event, handler);
function removeLegacyAvatarDecorationControls() { document.querySelectorAll('label').forEach(label => { if (label.querySelector('#avatarDecoration, #avatarDecorationPosition')) label.remove(); }); const initials=$('initials'); if (initials) { initials.maxLength=12; initials.placeholder='z.B. tlhngch'; } const motif=$('avatarMotif'); if (motif) motif.replaceChildren(...[['trefoil','Trefoil'],['bop','Bird of Prey'],['fist','Faust'],['book','Buch'],['dice','Würfel'],['batleth',"Bat'leth"]].map(([value,text]) => new Option(text,value))); }
removeLegacyAvatarDecorationControls();
document.querySelector('main>details')?.remove();

function escapeHtml(value) { return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
const errorTexts = {invalid_request:'Bitte prüfe deine Eingaben.',display_name_required:'Bitte gib einen Namen ein.',display_name_too_long:'Der Name ist zu lang.',room_required:'Bitte gib einen Raumnamen oder Code ein.',room_name_taken:'Dieser Raumname ist bereits vergeben.',name_taken:'Dieser Name ist bereits aktiv.',name_blocked:'Dieser Name ist nicht verfügbar.',room_not_found:'Dieser Raumcode wurde nicht gefunden.',player_slots_full:'In diesem Raum sind bereits sechs Spieler.',invalid_session:'Die Session ist nicht mehr gültig.',forbidden:'Diese Aktion ist nicht erlaubt.',signal_unavailable:'Der Raumstatus ist momentan nicht erreichbar.',managed_claim_invalid:'Der Managed-Avatar-Link ist ungültig.',managed_profile_invalid:'Das Managed-Profil ist momentan nicht verfügbar.',initials_invalid:'pIqaD-Initialen dürfen höchstens drei gültige klingonische Zeichen enthalten.'};
const errorTextsEn = {invalid_request:'Please check your input.',display_name_required:'Please enter a player name.',display_name_too_long:'The name is too long.',room_required:'Please enter a room name or code.',room_name_taken:'This room name is already in use.',name_taken:'This player name is already active.',name_blocked:'This name is not available.',room_not_found:'This room code was not found.',player_slots_full:'This room already has six players.',invalid_session:'This session is no longer valid.',forbidden:'This action is not allowed.',signal_unavailable:'The room status is currently unavailable.',managed_claim_invalid:'The managed-avatar link is invalid.',managed_profile_invalid:'The managed profile is currently unavailable.',initials_invalid:'pIqaD initials must contain up to three valid Klingon letters.'};
Object.assign(errorTexts,{spectator_requires_existing_room:'Als Zuschauer musst du einen bestehenden Raum angeben.',leader_must_be_player:'Der Anführer muss ein Spieler sein.',round_already_started:'Die Runde wurde bereits gestartet.',starter_already_set:'Der Starterstein wurde bereits gesetzt.',starter_word_too_long:'Das Starterwort passt nicht in die mittlere Spalte.',not_your_turn:'Du bist noch nicht an der Reihe.',invalid_word_form:'Das gelegte Wort entspricht keinem gültigen klingonischen Silbenmuster.',word_must_connect:'Der Zug muss an bereits liegende Steine anschließen.',comment_invalid:'Die Nachricht muss zwischen 1 und 500 Zeichen lang sein.',comments_unavailable:'Der Chat ist momentan nicht verfügbar.'});
Object.assign(errorTexts,{diagonal_contact_not_allowed:'Der Zug erzeugt eine nicht erlaubte diagonale Buchstabenfolge.'});
Object.assign(errorTexts,{invalid_rules_code:'Der Regelcode ist ungültig.'});
Object.assign(errorTexts,{multiple_words_not_allowed:'Mehrere Wörter sind in diesem Regelset nicht erlaubt.'});
Object.assign(errorTextsEn,{spectator_requires_existing_room:'Spectators must select an existing room.',leader_must_be_player:'The leader must be a player.',round_already_started:'The round has already started.',starter_already_set:'The starter tile has already been set.',starter_word_too_long:'The starter word does not fit the center column.',not_your_turn:'It is not your turn yet.',invalid_word_form:'The word does not match a valid Klingon syllable pattern.',word_must_connect:'The move must connect to tiles already on the board.',comment_invalid:'The comment must be between 1 and 500 characters.',comments_unavailable:'Chat is currently unavailable.'});
Object.assign(errorTextsEn,{diagonal_contact_not_allowed:'The move creates a diagonal letter sequence, which is not allowed.'});
Object.assign(errorTextsEn,{invalid_rules_code:'The rules code is invalid.'});
Object.assign(errorTextsEn,{multiple_words_not_allowed:'Multiple words are not allowed by this ruleset.'});
function errorText(error) { const texts=$('uiLanguage')?.value==='en'?errorTextsEn:errorTexts; return texts[error.message] || error.message || (texts===errorTextsEn?'The request could not be processed.':'Die Anfrage konnte nicht verarbeitet werden.'); }
function clearRulesCodeError() { const field=$('rulesEditHint'); if(!field)return; field.textContent=''; field.classList.remove('rules-code-error'); }
function setRulesCodeError(error) { const field=$('rulesEditHint'); if(!field)return; field.textContent=errorText(error); field.classList.add('rules-code-error'); }
function encodeRulesCode(gameId, payload) { const checksum=(payload^(payload>>7)^(payload>>13)^(gameId*5))&15; const body=(payload<<4)|checksum; const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'; return `${gameId.toString(16).toUpperCase()}${[18,12,6,0].map(shift=>alphabet[(body>>shift)&63]).join('')}`; }
function defaultHandSizeForGame(gameId) { return 7; }
// Weitere Spiele werden hier ergänzt, sobald Spielfeld, Steine und Zuglogik bereitstehen.
function availableRuleGameTypes(en) { return [{id:0,label:'Scrabble'}]; }
function wordScopeLabels(en) { return en?['newly placed tiles','newly placed tiles + starter','newly placed tiles + starter + foreign tiles','all own tiles','all own tiles + starter','all own tiles + starter + foreign tiles']:['neu gelegte Steine','neu gelegte Steine + Starterstein','neu gelegte Steine + Starterstein + fremde Steine','alle eigenen Steine','alle eigenen Steine + Starterstein','alle eigenen Steine + Starterstein + fremde Steine']; }
function setWordScopeOptionDisplay(expanded) { const scope=$('ruleWordScope');if(!scope)return;const labels=wordScopeLabels($('uiLanguage')?.value==='en');[...scope.options].forEach((option,index)=>{option.textContent=expanded?`${index} – ${labels[index]}`:String(index);}); }
function ensureRuleControls() { const list=$('rulesContent')?.querySelector('.rules-group:nth-child(3) ul'); if(!list||$('ruleTurnTimeLimit'))return; const en=$('uiLanguage')?.value==='en'; const item=document.createElement('li'); item.innerHTML=`<label class="rule-inline-control">${en?'Turn time limit':'Zugzeitlimit'}: <select id="ruleTurnTimeLimit" aria-label="${en?'Turn time limit':'Zugzeitlimit'}"></select></label>`; list.append(item); }
function updateRuleControls(state, editable) { ensureRuleControls(); const en=$('uiLanguage')?.value==='en'; const game=$('ruleGameType'); const hand=$('ruleHandSize'); const scope=$('ruleWordScope'); const time=$('ruleTurnTimeLimit'); if(!game||!hand||!scope)return; const decoded=decodeRulesCode(state.rulesCode||'0AAAA')||{payload:0}; const defaultHandSize=defaultHandSizeForGame(decoded.gameId); game.replaceChildren(...availableRuleGameTypes(en).map(item=>new Option(item.label,String(item.id)))); game.value=String(decoded.gameId); const handLabels=en?[`Game default (${defaultHandSize})`,...Array.from({length:15},(_,index)=>String(index+2))]:[`Spielstandard (${defaultHandSize})`,...Array.from({length:15},(_,index)=>String(index+2))]; hand.replaceChildren(...handLabels.map((label,index)=>new Option(label,index===0?'0':label.match(/\d+/)?.[0]||'0'))); scope.replaceChildren(...wordScopeLabels(en).map((label,index)=>new Option(String(index),String(index)))); const additionalTiles=decoded.payload&15; hand.value=additionalTiles?String(additionalTiles+1):'0'; scope.value=String((decoded.payload>>5)&7); if(time){const labels=en?['Unlimited','1 minute','2 minutes','3 minutes','5 minutes','10 minutes','15 minutes','30 minutes','60 minutes']:['Unbegrenzt','1 Minute','2 Minuten','3 Minuten','5 Minuten','10 Minuten','15 Minuten','30 Minuten','60 Minuten'];time.replaceChildren(...labels.map((label,index)=>new Option(label,String([0,1,2,3,5,10,15,30,60][index]))));time.value=String(Math.round((Number(state.turnTimeLimitSeconds)||0)/60));} setWordScopeOptionDisplay(false); $('ruleMultipleWords').checked=Boolean(decoded.payload&16); $('ruleForbidDiagonal').checked=Boolean(decoded.payload&(1<<8)); $('ruleRefillHand').checked=Boolean(decoded.payload&(1<<9)); document.querySelectorAll('#ruleGameType,#ruleHandSize,#ruleWordScope,#ruleMultipleWords,#ruleForbidDiagonal,#ruleRefillHand,#ruleTurnTimeLimit').forEach(control=>{control.disabled=!editable;}); }
function selectedHandSize() { const select=$('ruleHandSize'); if(!select||select.selectedIndex<=0)return 0; return select.selectedIndex+1; }
function ruleCodeFromControls() { const current=decodeRulesCode(session?.state?.rulesCode||'0AAAA')||{gameId:0}; const gameId=Number($('ruleGameType')?.value??current.gameId); const handSize=selectedHandSize(); const turnTimeLimit=Number($('ruleTurnTimeLimit')?.value||0); let payload=handSize?handSize-1:0; if($('ruleMultipleWords')?.checked)payload|=1<<4; payload|=(Number($('ruleWordScope')?.value||0)&7)<<5; if($('ruleForbidDiagonal')?.checked)payload|=1<<8; if($('ruleRefillHand')?.checked)payload|=1<<9; if(turnTimeLimit>0)payload|=1<<10; return encodeRulesCode(gameId,payload); }
function refreshRuleEditor(state) { const editable=Boolean(state?.participants?.some(participant=>participant.id===session?.participantId&&participant.isLeader)&&state?.gameStatus==='waiting'&&!session?.hand?.granted); updateRuleControls(state,editable); }
function simplifyGlobalRules() { }
function updateRuleScopeLabel() { const row=$('rulesContent')?.querySelector('.rules-group:nth-child(3) li:nth-child(3) .rule-inline-row'); if(!row)return; const node=[...row.childNodes].find(child=>child.nodeType===Node.TEXT_NODE&&child.textContent.trim()); if(node)node.textContent=`${document.documentElement.lang==='en'?'Scoring scope':'Punkteumfang'} `; }
const updateRuleControlsOriginal=updateRuleControls;
updateRuleControls=function(state, editable) { updateRuleControlsOriginal(state, editable); updateRuleScopeLabel(); };
function markInvalid(id) { const field=$(id); field.classList.add('invalid'); field.setAttribute('aria-invalid','true'); field.focus(); }
function clearInvalid(id) { const field=$(id); field.classList.remove('invalid'); field.removeAttribute('aria-invalid'); }
function klingonToPiqad(text) {
  let converted = text;
  for (const [source, replacement] of [['tlh','x'],['ch','c'],['gh','g'],['ng','f']]) converted = converted.split(source).join(replacement);
  const singles = {q:'k',u:'u',j:'j',a:'a',"'":'z',Q:'q',m:'m',I:'i',o:'o',e:'e',H:'h',D:'d',v:'v',l:'l',t:'t',b:'b',S:'s',p:'p',y:'y',r:'r',w:'w',n:'n'};
  return [...converted].map(character => singles[character] ?? character).join('');
}
function validKlingonInitials(value) { const singles=new Set(['q','u','j','a',"'",'Q','m','I','o','e','H','D','v','l','t','b','S','p','y','r','w','n']); const digraphs=['tlh','ch','gh','ng']; let rest=value;let count=0;while(rest){const digraph=digraphs.find(item=>rest.startsWith(item));if(digraph){rest=rest.slice(digraph.length);}else if(singles.has(rest[0])){rest=rest.slice(1);}else{return false;}if(++count>3)return false;}return count>0; }
function renderPiqadDecoration() { const enabled=$('piqadDecoration').checked; const title=$('pageTitle'); const motto=$('klingonMotto'); title.textContent=enabled?klingonToPiqad('tlhIngan Quj'):'tlhIngan Quj'; motto.textContent=enabled?klingonToPiqad("Qapla'"):"Qapla'"; title.classList.toggle('piqad',enabled); motto.classList.toggle('piqad',enabled); }
function readStoredProfile() { try { return JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null'); } catch { localStorage.removeItem(PROFILE_KEY); return null; } }
function authHeaders(authSession) { return authSession?.sessionToken ? {authorization:`Bearer ${authSession.sessionToken}`} : {}; }
async function call(path, options = {}, authSession = session) {
  const request = {method:options.method || 'GET', url:base + path};
  let response;
  try {
    response = await fetch(request.url, {headers:{'content-type':'application/json', ...authHeaders(authSession), ...(options.headers||{})}, ...options});
  } catch (cause) {
    console.error('[API-Fehler] Netzwerkfehler', {...request, error:cause?.message || String(cause), cause});
    throw cause;
  }
  const raw = await response.text();
  let data = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch { data = {}; }
  if (!response.ok) {
    const responseText = data.error || data.message || data.detail || raw || '(leere Antwort)';
    console.error('[API-Fehler]', {...request, status:response.status, statusText:response.statusText, responseText, rawResponse:raw || null});
    const error = new Error(data.error || `http_${response.status}`);
    error.status = response.status;
    throw error;
  }
  return data;
}
function setError(message, room = false) { $(room ? 'error' : 'landingError').textContent = message || ''; }
function ensureCommentColorPicker() { const input=$('color');if(!input||$('colorEnabled'))return;input.type='color';input.removeAttribute('maxlength');input.value='#e5b84b';const label=input.closest('label');const option=document.createElement('label');option.className='check comment-color-toggle';option.innerHTML='<input id="colorEnabled" type="checkbox"> Farbe verwenden';label?.after(option);input.addEventListener('input',()=>{$('colorEnabled').checked=true;}); }
function fillProfile(profile) { ensureCommentColorPicker();
  if (!profile) return;
  const avatar=profile.avatar||{};
  savedGravatarHash = avatar.gravatarHash || null;
  managedAvatar = avatar.type === 'managed' ? avatar : null;
  managedName = managedAvatar ? profile.name || null : null;
  $('name').value = profile.name || '';
  $('avatarType').value = avatar.type || 'none';
  $('avatarMotif').value = avatar.motif || 'trefoil';
  $('initials').value = avatar.initials || '';
  $('initialsFont').value = avatar.font || 'normal';
  if ($('initialsColor')) $('initialsColor').value = avatar.initialsColor || '#ffffff';
  $('avatarBackground').value = avatar.background || 'steel';
  $('gravatarEmail').value = '';
  $('discord').value = profile.discord || '';
  $('color').value = /^#[0-9a-f]{6}$/i.test(profile.color||'') ? profile.color : '#e5b84b';
  if($('colorEnabled')) $('colorEnabled').checked = Boolean(profile.color);
  $('playerLanguage').value = profile.language || 'de';
  $('country').value = profile.country || '';
  $('name').disabled = avatar.type === 'managed';
  updateAvatarConfigurationVisibility();
  updateLandingAvatarPreview();
}
async function gravatarHash(email) { const data=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(email.trim().toLowerCase())); return [...new Uint8Array(data)].map(byte=>byte.toString(16).padStart(2,'0')).join(''); }
async function profile() { const type=$('avatarType').value; const email=$('gravatarEmail').value.trim(); const hash=type==='gravatar'?(email?await gravatarHash(email):savedGravatarHash):null; const avatar=type==='managed'&&managedAvatar?managedAvatar:{type,gravatarHash:hash||null,initials:type==='initials'?$('initials').value.trim().slice(0,12):null,motif:type==='motif'?$('avatarMotif').value:null,font:$('initialsFont')?.value||'normal',initialsColor:$('initialsColor')?.value||'#ffffff',background:$('avatarBackground').value}; return {name:type==='managed'&&managedName?managedName:$('name').value.trim(),avatar,discord:$('discord').value.trim()||null,color:$('colorEnabled')?.checked?$('color').value:null,language:$('playerLanguage').value,country:$('country').value.trim()||null}; }
function selectedRole() { return document.querySelector('input[name="role"]:checked')?.value || 'player'; }
function updateRoleAvailability() { const spectator=document.querySelector('input[name="role"][value="spectator"]'); if(!spectator)return; const available=Boolean($('roomName').value.trim()); spectator.disabled=!available; if(!available&&spectator.checked)document.querySelector('input[name="role"][value="player"]').checked=true; }
function prepareRoomLink() { const linkedRoom=new URLSearchParams(location.search).get('room')?.trim(); if(linkedRoom){$('roomName').value=linkedRoom;updateRoleAvailability();} }
function roomUrl(code) { const url=new URL(location.href);url.searchParams.set('room',code);return url.toString(); }
function iconifyCopyButton(id, label) { const button=$(id); if (!button) return; button.classList.add('icon-button'); button.textContent='⧉'; button.setAttribute('aria-label',label); button.title=label; }
function iconifyCopyButtons() { const en=$('uiLanguage')?.value==='en'; iconifyCopyButton('copyRoomLink',en?'Copy room code':'Raumcode kopieren'); iconifyCopyButton('copyRulesPanel',en?'Copy rules code':'Regelcode kopieren'); iconifyCopyButton('copyRulesCode',en?'Copy rules code':'Regelcode kopieren'); }
function showCopySuccess(id) { const button=$(id); if (!button) return; button.textContent='✓'; setTimeout(iconifyCopyButtons,1600); }
function updateRulesToggleLabel() { const button=$('rulesButton'); if(!button)return; const en=$('uiLanguage')?.value==='en'; button.textContent=$('rulesPanel')?.hidden?(en?'Show rules':'Regeln anzeigen'):(en?'Hide rules':'Regeln ausblenden'); }
document.addEventListener('click', event => { if (event.target.closest('#rulesButton')) setTimeout(()=>{iconifyCopyButtons();simplifyGlobalRules();updateRulesToggleLabel();refreshRuleEditor(session?.state);}, 0); });
document.addEventListener('click', event => { const popup=$('rulesInfoPopup'); if (!popup || popup.hidden || event.target.closest('.rules-info-popup, [data-rule-info]')) return; hideRulesInfo(); });
document.addEventListener('focusin', event => { if (event.target.id === 'ruleWordScope') setWordScopeOptionDisplay(true); });
document.addEventListener('focusout', event => { if (event.target.id === 'ruleWordScope') setWordScopeOptionDisplay(false); });
document.addEventListener('change', event => { if (event.target.id === 'ruleTurnTimeLimit') { $('rulesCodeEditor').value=ruleCodeFromControls(); clearRulesCodeError(); } });
async function copyRoomLink() { if(!session)return; const button=$('copyRoomLink');const en=$('uiLanguage').value==='en';try { const value=session.roomCode;if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(value);else {const field=document.createElement('textarea');field.value=value;field.style.position='fixed';field.style.opacity='0';document.body.append(field);field.select();document.execCommand('copy');field.remove();}showCopySuccess('copyRoomLink');} catch { setError(en?'The room code could not be copied.':'Der Raumcode konnte nicht kopiert werden.',true); } }
function decodeRulesCode(code) { if(typeof code!=='string'||!/^[0-9A-Ea-e][A-Za-z0-9_-]{4}$/.test(code)||code[0].toUpperCase()==='F')return null;let body=0;for(const character of code.slice(1))body=body*64+'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'.indexOf(character);return {gameId:Number.parseInt(code[0],16),payload:(body>>4)&((1<<18)-1)}; }
function ruleDescription(state) { const code=state.rulesCode||'0AAAA';const decoded=decodeRulesCode(code)||{gameId:0,payload:0};const payload=decoded.payload;const en=$('uiLanguage').value==='en';const gameNames=en?['Scrabble','Scrabble Dice','Boggle']:['Scrabble','Scrabble Dice','Boggle'];const scopeNames=en?['new own tiles','new own tiles + starter','new own tiles + starter + foreign tiles','all own tiles','all own tiles + starter','all own tiles + starter + foreign tiles']:['neue eigene Steine','neue eigene Steine + Starterstein','neue eigene Steine + Starterstein + fremde Steine','alle eigenen Steine','alle eigenen Steine + Starterstein','alle eigenen Steine + Starterstein + fremde Steine'];const scopeValue=(payload>>5)&7;const scope=scopeNames[scopeValue]||`${en?'reserved value':'reservierter Wert'} ${scopeValue}`;const additionalTiles=payload&15;const hand=additionalTiles?additionalTiles+1:0;const defaultHandSize=defaultHandSizeForGame(decoded.gameId);return {game:gameNames[decoded.gameId]||`${en?'Game':'Spiel'} ${decoded.gameId}`,hand:hand?`${hand}`:(en?`game default (${defaultHandSize})`:`Spielstandard (${defaultHandSize})`),multiple:Boolean(payload&16),scope,forbidDiagonal:Boolean(payload&(1<<8)),refillHand:Boolean(payload&(1<<9)),en}; }
function ruleInfoButton(key,label) { return `<button type="button" class="rule-info-button" data-rule-info="${key}" aria-label="${escapeHtml(label)}" aria-expanded="false">i</button>`; }
function ruleInfoText(key,en) { const texts={global:{de:'Diese Regeln legen fest, wie Wörter auf dem Spielfeld gebildet und geprüft werden. Horizontale und vertikale Reihen können Wörter bilden; diagonale Reihen gelten nicht als Wörter.',en:'These rules define how words are formed and checked on the board. Horizontal and vertical rows can form words; diagonal rows do not count as words.'},game:{de:'Der Spieltyp bestimmt die grundlegenden Abläufe und den verfügbaren Regelsatz. Weitere Spieltypen können später eigene Optionen erhalten.',en:'The game type determines the basic flow and the available rule set. Additional game types may receive their own options later.'},hand:{de:'Legt fest, wie viele Spielsteine ein Spieler höchstens auf der Hand haben darf. Spielstandard verwendet die für diesen Spieltyp vorgesehene Größe.',en:'Sets the maximum number of tiles a player may hold. Game default uses the hand size defined for this game type.'},multiple:{de:'Wenn diese Option aktiviert ist, darf ein Zug mehrere neu gebildete Wörter enthalten. Andernfalls darf ein Zug nur ein gültiges Wort bilden.',en:'When enabled, a turn may contain several newly formed words. Otherwise, a turn may form only one valid word.'},scope:{de:'Legt fest, welche Steine bei der Wortprüfung berücksichtigt werden. Damit kann zwischen einer Prüfung der neu gelegten Steine und einer umfassenderen Prüfung gewählt werden.',en:'Defines which tiles are considered during word validation. This can range from checking only newly placed tiles to checking a more comprehensive word area.'},diagonal:{de:'Standardmäßig sind diagonale Berührungen erlaubt. Ist diese Option aktiviert, wird ein Zug abgelehnt, wenn dadurch diagonal benachbarte Buchstabenfolgen entstehen.',en:'Diagonal contacts are allowed by default. When enabled, a move is rejected if it creates diagonally adjacent letter sequences.'},refill:{de:'Wenn diese Option aktiviert ist, werden nach einem gültigen Zug automatisch neue Steine aus dem Vorrat gezogen, bis die Handgröße erreicht ist oder der Vorrat leer ist.',en:'When enabled, new tiles are drawn automatically after a valid turn until the hand size is reached or the bag is empty.'}}; return texts[key]?.[en?'en':'de']||''; }
function showRulesInfo(key,source) { const popup=$('rulesInfoPopup');if(!popup)return;const en=$('uiLanguage')?.value==='en';popup.dataset.ruleInfo=key;$('rulesInfoTitle').textContent=en?'Rule information':'Regelhinweis';$('rulesInfoText').textContent=key==='scope'?(en?'Defines which tiles are included when calculating points. It does not change which words are checked.':'Legt fest, welche Steine bei der Punktezählung berücksichtigt werden. Die zu prüfenden Wörter werden dadurch nicht verändert.') : ruleInfoText(key,en);popup.hidden=false;document.querySelectorAll('.rule-info-button').forEach(button=>button.setAttribute('aria-expanded',button===source?'true':'false'));source?.focus(); }
function hideRulesInfo() { const popup=$('rulesInfoPopup');if(!popup)return;popup.hidden=true;document.querySelectorAll('.rule-info-button').forEach(button=>button.setAttribute('aria-expanded','false')); }
function ensureRulesPanel() { if($('rulesPanel'))return;const meta=document.querySelector('.game-room-meta');const button=document.createElement('button');button.id='rulesButton';button.type='button';button.textContent='Regeln anzeigen';meta?.prepend(button);const panel=document.createElement('section');panel.id='rulesPanel';panel.className='rules-panel';panel.hidden=true;panel.setAttribute('aria-label','Regeln');panel.innerHTML='<div class="rules-panel-header"><h2>Regeln</h2></div><div id="rulesContent"></div><div id="rulesInfoPopup" class="rules-info-popup" role="dialog" aria-labelledby="rulesInfoTitle" hidden><button id="closeRulesInfo" type="button" aria-label="Regelhinweis schließen">×</button><h3 id="rulesInfoTitle"></h3><p id="rulesInfoText"></p></div><div class="rules-code-editor"><label for="rulesCodeEditor">Regelcode</label><div><input id="rulesCodeEditor" maxlength="5" pattern="[0-9A-Ea-e][A-Za-z0-9_\\-]{4}" autocapitalize="characters" spellcheck="false"><button id="applyRulesCode" type="button">Übernehmen</button><button id="copyRulesPanel" type="button">Code kopieren</button></div><p id="rulesEditHint"></p></div>';$('roomFeed')?.append(panel);button.addEventListener('click',()=>{panel.hidden=!panel.hidden;if(!panel.hidden)updateRulesPanel(session.state);});$('copyRulesPanel').addEventListener('click',copyRulesPanel);$('applyRulesCode').addEventListener('click',applyRulesCode);$('rulesContent').addEventListener('change',event=>{if(event.target.matches('#ruleGameType,#ruleHandSize,#ruleWordScope,#ruleMultipleWords,#ruleForbidDiagonal,#ruleRefillHand')){$('rulesCodeEditor').value=ruleCodeFromControls();clearRulesCodeError();}});$('rulesContent').addEventListener('click',event=>{const info=event.target.closest('[data-rule-info]');if(info){const popup=$('rulesInfoPopup');if(!popup.hidden&&popup.dataset.ruleInfo===info.dataset.ruleInfo)hideRulesInfo();else showRulesInfo(info.dataset.ruleInfo,info);}});$('closeRulesInfo').addEventListener('click',hideRulesInfo);}
function updateRulesPanel(state) { ensureRulesPanel();const details=ruleDescription(state);const en=details.en;const isLeader=state.participants?.some(participant=>participant.id===session?.participantId&&participant.isLeader);const editable=isLeader&&state.gameStatus==='waiting'&&!session?.hand?.granted;updateRulesToggleLabel();$('rulesContent').innerHTML=`<div class="rules-group"><h3>${en?'Global rules':'Globale Regeln'} ${ruleInfoButton('global',en?'Explain global rules':'Globale Regeln erklären')}</h3><ul><li>${en?'Words run horizontally or vertically.':'Wörter verlaufen horizontal oder vertikal.'}</li><li>${en?'Diagonal sequences are not words.':'Diagonale Buchstabenfolgen sind keine Wörter.'}</li></ul></div><div class="rules-group"><h3>${en?'Game type':'Spieltyp'} ${ruleInfoButton('game',en?'Explain game type':'Spieltyp erklären')}</h3><p><span class="rule-inline-row"><select id="ruleGameType" aria-label="${en?'Game type':'Spieltyp'}"></select></span></p></div><div class="rules-group"><h3>${en?'Variable rules':'Variable Regeln'}</h3><ul><li><span class="rule-inline-row">${en?'Hand size':'Handgröße'} ${ruleInfoButton('hand',en?'Explain hand size':'Handgröße erklären')}: <select id="ruleHandSize" aria-label="${en?'Hand size':'Handgröße'}"></select></span></li><li><label class="inline-rule-control"><input id="ruleMultipleWords" type="checkbox"> ${en?'Allow multiple words per turn':'Mehrere Wörter pro Zug erlauben'} ${ruleInfoButton('multiple',en?'Explain multiple words per turn':'Mehrere Wörter pro Zug erklären')}</label></li><li><span class="rule-inline-row">${en?'Word validation scope':'Wortprüfungsumfang'} ${ruleInfoButton('scope',en?'Explain word validation scope':'Wortprüfungsumfang erklären')}: <select id="ruleWordScope" aria-label="${en?'Word validation scope':'Wortprüfungsumfang'}"></select></span></li><li><label class="inline-rule-control"><input id="ruleForbidDiagonal" type="checkbox"> ${en?'Forbid diagonal contacts':'Diagonale Berührungen verbieten'} ${ruleInfoButton('diagonal',en?'Explain diagonal contacts':'Diagonale Berührungen erklären')}</label></li><li><label class="inline-rule-control"><input id="ruleRefillHand" type="checkbox"> ${en?'Refill hand':'Hand auffüllen'} ${ruleInfoButton('refill',en?'Explain hand refill':'Hand auffüllen erklären')}</label></li></ul></div>`;$('rulesCodeEditor').value=state.rulesCode||'';$('rulesCodeEditor').readOnly=!editable;$('applyRulesCode').disabled=!editable;$('applyRulesCode').textContent=en?'Apply':'Übernehmen';$('copyRulesPanel').textContent=en?'Copy code':'Code kopieren';$('rulesEditHint').textContent=editable?(en?'Only the room leader can change rules before the game starts.':'Nur der Spielführer kann die Regeln vor Spielbeginn ändern.'):(en?'Rules can only be changed by the room leader before the game starts.':'Die Regeln können nur vom Spielführer vor Spielbeginn geändert werden.');}
async function copyRulesPanel() { const input=$('rulesCodeEditor');if(!input?.value)return;try {if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(input.value);else {input.select();document.execCommand('copy');}showCopySuccess('copyRulesPanel');}catch {setError($('uiLanguage').value==='en'?'The rules code could not be copied.':'Der Regelcode konnte nicht kopiert werden.',true);}}
async function applyRulesCode() { if(!session)return;const input=$('rulesCodeEditor');const button=$('applyRulesCode');const rulesCode=input.value.trim();const turnTimeLimitMinutes=Number($('ruleTurnTimeLimit')?.value||0);clearRulesCodeError();button.disabled=true;try {const state=await call(`/api/rooms/${session.roomCode}/rules`,{method:'POST',body:JSON.stringify({rulesCode,turnTimeLimitMinutes})},session);session={...session,state};show(state);}catch(error){setRulesCodeError(error);}finally{if(session?.state?.gameStatus==='waiting')button.disabled=false;}}
function ensureRulesCodeDisplay() { if($('rulesCodeDisplay'))return; const heading=document.querySelector('.room-heading');if(!heading)return;const roomButton=$('copyRoomLink');const row=document.createElement('span');row.className='room-codes';row.innerHTML='<span>Raumcode: <code id="roomCodeDisplay"></code></span><span>Regelcode: <code id="rulesCodeDisplay"></code> <button id="copyRulesCode" type="button">Regelcode kopieren</button></span>';heading.append(row);if(roomButton)row.firstElementChild.append(roomButton);$('copyRulesCode').addEventListener('click',copyRulesCode); }
async function copyRulesCode() { const code=session?.state?.rulesCode;if(!code)return;const en=$('uiLanguage').value==='en';try {if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(code);else {const field=document.createElement('textarea');field.value=code;field.style.position='fixed';field.style.opacity='0';document.body.append(field);field.select();document.execCommand('copy');field.remove();}showCopySuccess('copyRulesCode');}catch {setError(en?'The rules code could not be copied.':'Der Regelcode konnte nicht kopiert werden.',true);}}
function feedTabLabel(id,text) { const button=$(id);if(button?.firstChild)button.firstChild.textContent=`${text} `; }
function updateFeedTabs() { const chatActive=feedTab==='chat';$('chatTab').classList.toggle('active',chatActive);$('historyTab').classList.toggle('active',!chatActive);$('chatTab').setAttribute('aria-selected',chatActive?'true':'false');$('historyTab').setAttribute('aria-selected',chatActive?'false':'true');$('chatPanel').hidden=!chatActive;$('historyPanel').hidden=chatActive;for(const kind of ['chat','history']){const badge=$(kind==='chat'?'chatUnread':'historyUnread');badge.textContent=feedUnread[kind];badge.hidden=feedUnread[kind]===0;}}
function renderFeed(state) { if(feedRoomCode!==state.roomCode){feedRoomCode=state.roomCode;feedUnread={chat:0,history:0};feedCounts={chat:0,history:0};feedTab='chat';}const comments=Array.isArray(state.comments)?state.comments:[];const history=Array.isArray(state.history)?state.history:[];if(comments.length>feedCounts.chat&&feedTab!=='chat')feedUnread.chat+=comments.length-feedCounts.chat;if(history.length>feedCounts.history&&feedTab!=='history')feedUnread.history+=history.length-feedCounts.history;feedCounts={chat:comments.length,history:history.length};const chatBox=$('chatMessages');const historyBox=$('historyEntries');chatBox.innerHTML=comments.length?comments.slice().reverse().map(item=>{const color=/^#[0-9a-f]{6}$/i.test(item.color||'')?item.color:'';return `<p${color?` style="color:${color}"`:''}><strong>${escapeHtml(item.displayName||'')}</strong>: ${escapeHtml(item.text||'')}</p>`;}).join(''):'<p class="empty">Noch keine Chatnachrichten.</p>';historyBox.innerHTML=history.length?history.slice().reverse().map(item=>{const name=escapeHtml(item.displayName||'');const parts=[historyHeading(item),name].filter(Boolean);const label=historyLabelMarkup(item,state);const points=historyPointsMarkup(item,state);return `<p class="history-entry"><span class="history-entry-main">${parts.length?`${parts.join(' · ')}${name?' -> ':' · '}`:''}${label}</span>${points?`<span class="history-entry-points">${points}</span>`:''}</p>`;}).join(''):'<p class="empty">Noch keine Historieneinträge.</p>';$('downloadHistory').disabled=!history.length;updateFeedTabs();}
function historyHeading(item) { const data=item.data&&typeof item.data==='object'?item.data:{}; const move=data.move??item.move; const round=data.round??item.round; if(move!=null)return `<strong>Zug ${escapeHtml(move)}${round!=null?` · Runde ${escapeHtml(round)}`:''}</strong>`; if(round!=null)return `<strong>Runde ${escapeHtml(round)}</strong>`; return ''; }
function historyBoardWord(item, state) { const data=item.data&&typeof item.data==='object'?item.data:{}; const newTiles=Array.isArray(data.tiles)?data.tiles:[]; if(!newTiles.length)return data.word||item.word||''; const board=new Map(); const itemSequence=Number(item.sequence)||Number.MAX_SAFE_INTEGER; for(const entry of (state?.history||[])){if((Number(entry.sequence)||0)>itemSequence)continue;const entryData=entry.data&&typeof entry.data==='object'?entry.data:{};for(const tile of (Array.isArray(entryData.tiles)?entryData.tiles:[])){if(Number.isFinite(Number(tile.row))&&Number.isFinite(Number(tile.column)))board.set(`${tile.row}:${tile.column}`,tile);}} const sameRow=newTiles.every(tile=>Number(tile.row)===Number(newTiles[0].row)); const sameColumn=newTiles.every(tile=>Number(tile.column)===Number(newTiles[0].column)); let direction=sameRow?'horizontal':sameColumn?'vertical':null; if(!direction){const tile=newTiles[0];const horizontal=[-1,1].some(offset=>board.has(`${tile.row}:${Number(tile.column)+offset}`)); direction=horizontal?'horizontal':'vertical';} const row=Number(newTiles[0].row);const column=Number(newTiles[0].column);let start=direction==='horizontal'?column:row;const fixed=direction==='horizontal'?row:column;while(board.has(direction==='horizontal'?`${fixed}:${start-1}`:`${start-1}:${fixed}`))start-=1;const faces=[];const lineKeys=new Set();for(let position=start;;position+=1){const key=direction==='horizontal'?`${fixed}:${position}`:`${position}:${fixed}`;const tile=board.get(key);if(!tile)break;lineKeys.add(key);faces.push(tile.face||'');}return newTiles.every(tile=>lineKeys.has(`${tile.row}:${tile.column}`))?faces.join(''):(data.word||item.word||''); }
const scrabbleScoreRules = Object.freeze({countExistingTiles:true,boardMultipliers:{}});
function calculateMovePoints(item, state, rules = scrabbleScoreRules) { const data=item.data&&typeof item.data==='object'?item.data:{}; const newTiles=Array.isArray(data.tiles)?data.tiles:[]; let tiles=newTiles; if(rules.countExistingTiles&&newTiles.length){const board=new Map();const sequence=Number(item.sequence)||Number.MAX_SAFE_INTEGER;for(const entry of (state?.history||[])){if((Number(entry.sequence)||0)>sequence)continue;const entryData=entry.data&&typeof entry.data==='object'?entry.data:{};for(const tile of (Array.isArray(entryData.tiles)?entryData.tiles:[]))board.set(`${tile.row}:${tile.column}`,tile);}for(const tile of newTiles)board.set(`${tile.row}:${tile.column}`,tile);const sameRow=newTiles.length>1&&newTiles.every(tile=>Number(tile.row)===Number(newTiles[0].row));let direction=sameRow?'horizontal':'vertical';if(newTiles.length===1){const tile=newTiles[0];const horizontal=board.has(`${tile.row}:${Number(tile.column)-1}`)||board.has(`${tile.row}:${Number(tile.column)+1}`);direction=horizontal?'horizontal':'vertical';}const fixed=direction==='horizontal'?Number(newTiles[0].row):Number(newTiles[0].column);let position=direction==='horizontal'?Number(newTiles[0].column):Number(newTiles[0].row);while(board.has(direction==='horizontal'?`${fixed}:${position-1}`:`${position-1}:${fixed}`))position-=1;tiles=[];for(;board.has(direction==='horizontal'?`${fixed}:${position}`:`${position}:${fixed}`);position++)tiles.push(board.get(direction==='horizontal'?`${fixed}:${position}`:`${position}:${fixed}`));}return tiles.reduce((total,tile)=>{const base=tileVowels.includes(tile.face)?0:(tilePointValues[tile.consonant]??0);const multiplier=Number(rules.boardMultipliers?.[`${tile.row}:${tile.column}`]??1);return total+base*(Number.isFinite(multiplier)?multiplier:1);},0); }
function historyBoardLine(item, state) { const data=item.data&&typeof item.data==='object'?item.data:{}; const newTiles=Array.isArray(data.tiles)?data.tiles:[]; if(!newTiles.length)return []; const board=new Map();const entries=[...(state?.history||[])];if(state?.starter&&!entries.some(entry=>entry.type==='starter'))entries.unshift({type:'starter',sequence:0,data:state.starter});const sequence=Number(item.sequence)||Number.MAX_SAFE_INTEGER;for(const entry of entries){if((Number(entry.sequence)||0)>sequence)continue;const entryData=entry.data&&typeof entry.data==='object'?entry.data:{};for(const tile of (Array.isArray(entryData.tiles)?entryData.tiles:[]))board.set(`${tile.row}:${tile.column}`,tile);}const newKeys=new Set(newTiles.map(tile=>`${tile.row}:${tile.column}`));const sameRow=newTiles.every(tile=>Number(tile.row)===Number(newTiles[0].row));const direction=sameRow?'horizontal':'vertical';const fixed=direction==='horizontal'?Number(newTiles[0].row):Number(newTiles[0].column);let position=direction==='horizontal'?Number(newTiles[0].column):Number(newTiles[0].row);while(board.has(direction==='horizontal'?`${fixed}:${position-1}`:`${position-1}:${fixed}`))position-=1;const line=[];for(;board.has(direction==='horizontal'?`${fixed}:${position}`:`${position}:${fixed}`);position++){const tile=board.get(direction==='horizontal'?`${fixed}:${position}`:`${position}:${fixed}`);line.push({...tile,isNew:newKeys.has(`${tile.row}:${tile.column}`)});}return newTiles.every(tile=>line.some(lineTile=>Number(lineTile.row)===Number(tile.row)&&Number(lineTile.column)===Number(tile.column)))?line:newTiles.map(tile=>({...tile,isNew:true})); }
function historyWordMarkup(item, state) { const data=item.data&&typeof item.data==='object'?item.data:{}; const line=historyBoardLine(item,state); const plainWord=line.length?line.map(tile=>tile.face||'').join(''):String(data.word||item.word||historyBoardWord(item,state)); const word=line.length?line.map(tile=>`<span class="history-letter${tile.isNew?'':' history-letter-existing'}">${escapeHtml(tile.face||'')}</span>`).join(''):escapeHtml(plainWord); const dictionary=data.dictionary&&typeof data.dictionary==='object'?data.dictionary:{}; const url=document.documentElement.lang==='en'?dictionary.wikiUrlEn:dictionary.wikiUrlDe; const translation=document.documentElement.lang==='en'?dictionary.english:dictionary.german; const partOfSpeech=typeof dictionary.partOfSpeech==='string'?dictionary.partOfSpeech.split(':')[0]:''; const popupText=`${plainWord}${partOfSpeech?` (${partOfSpeech})`:''}${translation?`: ${translation}`:''}`; const popup=`<span class="history-word-popup" role="tooltip">${escapeHtml(popupText)}</span>`; if(typeof url!=='string'||!/^https:\/\//i.test(url))return word; return `<a class="history-word-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${word}${popup}</a>`; }
function historyLabelMarkup(item, state) { const data=item.data&&typeof item.data==='object'?item.data:{}; if(item.type==='starter'||item.word||data.word)return historyWordMarkup(item,state);return escapeHtml(historyLabel(item,state)); }
function historyPointsMarkup(item, state) { const data=item.data&&typeof item.data==='object'?item.data:{}; const en=document.documentElement.lang==='en'; if(item.type==='starter')return en?'Starter tile':'Starterstein';if(item.word||data.word)return `${calculateMovePoints(item,state)} P`;return ''; }
function historyLabel(item, state) { const data=item.data&&typeof item.data==='object'?item.data:{}; const en=document.documentElement.lang==='en'; if(item.word||data.word){const word=historyBoardWord(item,state);return `${word} · ${calculateMovePoints(item,state)} P`;} if(item.type==='roll')return `${en?'Roll':'Wurf'}: ${data.value??''}`; if(item.type==='timeout')return en?'Time expired':'Zeit abgelaufen'; return item.type|| (en?'Event':'Ereignis'); }
function selectFeedTab(tab) { feedTab=tab;feedUnread[tab]=0;updateFeedTabs(); }
async function submitComment(event) { event.preventDefault(); const input=$('chatInput');const text=input.value.trim();if(!text||!session)return;const button=$('chatForm').querySelector('button');input.disabled=true;button.disabled=true;try { const comment=await call(`/api/rooms/${session.roomCode}/comments`,{method:'POST',body:JSON.stringify({text})},session);session={...session,state:{...session.state,comments:[...(session.state.comments||[]),comment]}};input.value='';show(session.state); } catch(e) { fail(e); } finally { input.disabled=false;button.disabled=false;input.focus(); } }
function downloadHistory() { const history=Array.isArray(session?.state?.history)?session.state.history:[];if(!history.length)return;const rows=[['Sequenz','Spieler','Ereignis'],...history.map(item=>[item.sequence??'',item.displayName??'',historyLabel(item)])];const csv=rows.map(row=>row.map(value=>`"${String(value).replaceAll('"','""')}"`).join(',')).join('\r\n');const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([`\ufeff${csv}`],{type:'text/csv;charset=utf-8'}));link.download=`${session.roomCode}-historie.csv`;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);}
function saveProfile(profileValue) { if ($('rememberProfile').checked) localStorage.setItem(PROFILE_KEY, JSON.stringify(profileValue)); else localStorage.removeItem(PROFILE_KEY); }
function setLabelText(id, text) { const field=$(id); const label=field?.closest('label'); const node=[...(label?.childNodes||[])].find(child=>child.nodeType===Node.TEXT_NODE&&child.textContent.trim()); if(node)node.textContent=`${text} `; }
function setCheckText(id, text) { const input=$(id); const label=input?.closest('label'); const node=[...(label?.childNodes||[])].find(child=>child.nodeType===Node.TEXT_NODE&&child.textContent.trim()); if(node)node.textContent=` ${text} `; }
function updateAvatarColorControls() { const picker=$('avatarColorPicker');if(!picker)return;const value=avatarColorTarget==='background'?$('avatarBackground').value:$('initialsColor').value;picker.value=/^#[0-9a-f]{6}$/i.test(value)?value:(avatarColorPresets[value]?.[avatarColorTarget==='background'?'background':'text']||'#ffffff');$('avatarColorText').textContent=avatarColorTarget==='background'?(document.documentElement.lang==='en'?'Background':'Hintergrund'):(document.documentElement.lang==='en'?'Foreground':'Vordergrund');$('avatarColorBackgroundPreview').style.background=$('avatarBackground').value.startsWith('#')?$('avatarBackground').value:(avatarColorPresets[$('avatarBackground').value]?.background||avatarColorPresets.steel.background);$('avatarColorTextPreview').style.background=$('initialsColor').value.startsWith('#')?$('initialsColor').value:(avatarColorPresets[$('avatarBackground').value]?.text||avatarColorPresets.steel.text); }
function setAvatarColorTarget(target) { avatarColorTarget=target;document.querySelectorAll('[data-avatar-color-target]').forEach(button=>{const selected=button.dataset.avatarColorTarget===target;button.classList.toggle('selected',selected);button.setAttribute('aria-pressed',selected?'true':'false');});updateAvatarColorControls(); }
function setAvatarPreset(name) { const preset=avatarColorPresets[name];if(!preset)return;if(avatarColorTarget==='background'){$('avatarBackground').value=name;}else $('initialsColor').value=preset.background;updateAvatarPreview();updateAvatarColorControls(); }
function ensureAvatarColorControls() { if($('avatarColorPicker'))return;const panel=document.createElement('div');panel.className='avatar-colors';panel.innerHTML='<span class="avatar-color-label">Avatar-Farben</span><div class="avatar-color-presets"><button type="button" data-avatar-preset="steel">Stahl</button><button type="button" data-avatar-preset="crimson">Karmesin</button><button type="button" data-avatar-preset="gold">Gold</button><button type="button" data-avatar-preset="void">Dunkel</button></div><div class="avatar-color-editor"><button type="button" data-avatar-color-target="background">Hintergrund ändern</button><button type="button" data-avatar-color-target="foreground">Vordergrund ändern</button><input id="avatarColorPicker" type="color" value="#536572"><span id="avatarColorText">Hintergrund</span><button type="button" class="avatar-color-preview" id="avatarColorBackgroundPreview" data-avatar-color-target="background" aria-label="Hintergrundfarbe"></button><button type="button" class="avatar-color-preview" id="avatarColorTextPreview" data-avatar-color-target="foreground" aria-label="Vordergrundfarbe"></button></div>';const background=$('avatarBackground')?.closest('label');const text=$('initialsColor')?.closest('label');const grid=$('avatarBackground')?.closest('.grid');const state=document.createElement('div');state.className='avatar-color-state';state.hidden=true;document.body.append(state);if(background)state.append(background);if(text)state.append(text);grid?.after(panel);panel.querySelectorAll('[data-avatar-preset]').forEach(button=>button.addEventListener('click',event=>{event.preventDefault();setAvatarPreset(button.dataset.avatarPreset);}));panel.querySelectorAll('[data-avatar-color-target]').forEach(button=>button.addEventListener('click',event=>{event.preventDefault();setAvatarColorTarget(button.dataset.avatarColorTarget);}));$('avatarColorPicker').addEventListener('input',event=>{const value=event.target.value;if(avatarColorTarget==='background'){$('avatarBackground').value=value;const option=document.createElement('option');option.value=value;option.textContent='Eigene Farbe';option.hidden=true;$('avatarBackground').append(option);$('avatarBackground').value=value;}else $('initialsColor').value=value;updateAvatarPreview();updateAvatarColorControls();});setAvatarColorTarget('background'); }
function updateAvatarConfigurationVisibility() { const type=$('avatarType')?.value;const detail=$('avatarCustomize');if(!detail)return;const ids=['initials','initialsFont','initialsColor','avatarMotif','gravatarEmail'];const labels=Object.fromEntries(ids.map(id=>[id,$(id)?.closest('label')]));const colorPanel=$('avatarColorPicker')?.closest('.avatar-colors');ids.forEach(id=>{if(labels[id])labels[id].hidden=true;});if(colorPanel)colorPanel.hidden=true;detail.hidden=type==='none';detail.open=type!=='none';const visible={initials:['initials','initialsFont','initialsColor'],motif:['avatarMotif'],gravatar:['gravatarEmail']}[type]||[];visible.forEach(id=>{if(labels[id])labels[id].hidden=false;});if(type==='initials'||type==='motif')if(colorPanel)colorPanel.hidden=false;if(type==='managed'){let status=$('managedAvatarStatus');if(!status){status=document.createElement('p');status.id='managedAvatarStatus';status.className='hint';detail.append(status);}status.textContent=managedAvatar?(document.documentElement.lang==='en'?'Managed avatar loaded.':'Managed Avatar geladen.'):(document.documentElement.lang==='en'?'No managed avatar is available.':'Kein Managed Avatar verfügbar.');status.hidden=false;} }
function ensureAvatarControls() { const initials=$('initials');if(initials){initials.maxLength=12;initials.placeholder='z.B. tlhngch';} const font=$('initialsFont'); if(font&&!$('initialsColor')){const label=document.createElement('label');label.append(document.createTextNode('Schriftfarbe '));const input=document.createElement('input');input.id='initialsColor';input.type='color';input.value='#ffffff';input.title='Farbe der Initialen';label.append(input);font.closest('label')?.after(label);} const grid=$('avatarBackground')?.closest('.grid');const motif=$('avatarMotif')?.closest('label');const background=$('avatarBackground')?.closest('label');if(grid&&motif&&background){grid.classList.add('avatar-settings-grid');grid.insertBefore(background,motif);} ensureAvatarColorControls();updateAvatarConfigurationVisibility(); }
function updatePageTitle() { document.title=!$('room')?.hidden?'tlhIngan Quj wIQuj':'tlhIngan Quj'; }
function applyStaticLanguage() { const en=$('uiLanguage').value==='en'; const subtitle=document.querySelector('.subtitle'); if(subtitle)subtitle.firstChild.textContent=en?'Play together. ':'Gemeinsam spielen. '; const revision=document.querySelector('.revision'); if(revision)revision.firstChild.textContent=en?'Revision: ':'Revision: '; const local=document.querySelector('main>details'); if(local){local.querySelector('summary').textContent=en?'Local data':'Lokale Daten';local.querySelector('p').textContent=en?'Only this application’s local data is deleted. Rooms on the server remain.':'Nur lokale Daten dieser Anwendung werden gelöscht. Räume auf dem Server bleiben bestehen.';local.querySelector('button').textContent=en?'Delete local data':'Lokale Daten löschen';} const privacy=document.querySelector('footer a');if(privacy)privacy.textContent=en?'Privacy and stored data':'Datenschutz und gespeicherte Daten';$('roomName').placeholder=en?'Leave empty to generate a room code automatically':'Leer lassen, um automatisch einen Raumcode zu erzeugen'; updatePageTitle();}
function applyUiLanguage() { const en=$('uiLanguage').value==='en'; document.documentElement.lang=en?'en':'de'; applyStaticLanguage(); const headings=[...document.querySelectorAll('#setup h2,#room h2')]; ['Raum betreten oder erstellen', 'Offene Räume', 'Teilnehmer'].forEach((text,index)=>{if(headings[index])headings[index].textContent=en?['Enter or create room','Open rooms','Participants'][index]:text;}); setLabelText('name',en?'Player name':'Spielername'); setLabelText('uiLanguage',en?'UI language':'UI-Sprache'); setLabelText('playerLanguage',en?'Communication language':'Kommunikationssprache'); setLabelText('roomName',en?'Room name or code':'Raumname oder Code'); setLabelText('rulesCode',en?'Rules code':'Regelcode'); $('enterRoom').textContent=en?'Enter or create room':'Raum betreten oder erstellen'; $('refreshRooms').textContent=en?'Refresh':'Aktualisieren'; $('roll').textContent=en?'Roll':'Würfeln'; $('leave').textContent=en?'Leave room':'Raum verlassen'; $('copyRoomLink').textContent=en?'Copy room code':'Raumcode kopieren'; feedTabLabel('chatTab',en?'Chat':'Chat'); feedTabLabel('historyTab',en?'History':'Historie'); $('downloadHistory').textContent=en?'Download history':'Historie herunterladen'; $('chatInput').placeholder=en?'Enter message':'Nachricht eingeben'; const extraSummary=$('extraProfile')?.querySelector('summary'); if(extraSummary)extraSummary.textContent=en?'Additional profile data':'Weitere Profildaten'; const legend=document.querySelector('.role-options legend'); if(legend)legend.textContent=en?'Role':'Rolle'; const roles=document.querySelectorAll('.role-options label'); if(roles[0])roles[0].lastChild.textContent=en?' Player':' Spieler'; if(roles[1])roles[1].lastChild.textContent=en?' Spectator':' Zuschauer'; applyGeneratedLanguage(); }
function applyGeneratedLanguage() { const en=document.documentElement.lang==='en'; const text=(id,de,enText)=>{if($(id))$(id).textContent=en?enText:de;}; text('checkTurn','Zug prüfen','Check move'); text('endTurn','Zug beenden','End turn'); text('startRound','Runde starten','Start round'); text('setStarter',$('setStarter')?.hidden?'Starterstein setzen':'Starterstein ändern',$('setStarter')?.hidden?'Set starter tile':'Change starter tile'); text('rulesButton','Regeln anzeigen','Show rules'); if($('rulesPanel')&&!$('rulesPanel').hidden)text('rulesButton','Regeln ausblenden','Hide rules'); text('downloadHistory','Historie herunterladen','Download history'); const feed=$('roomFeed'); if(feed)feed.setAttribute('aria-label',en?'Chat and history':'Chat und Historie'); const chat=$('chatForm')?.querySelector('button');if(chat)chat.textContent=en?'Send':'Senden'; const rack=$('rackSort'); if(rack){const labels=en?['Original order','By point value','Alphabetically']:['Eigene Reihenfolge','Nach Punktewert','Alphabetisch'];[...rack.options].forEach((option,index)=>option.textContent=labels[index]);} const move=$('moveMessage');if(move)move.placeholder=en?'Move message':'Zugmeldung'; const turn=$('turnTimeLimitMinutes');if(turn)turn.closest('label').firstChild.textContent=`${en?'Turn time limit in minutes':'Zugzeitlimit in Minuten'} `; const gameKicker=document.querySelector('.game-kicker');if(gameKicker)gameKicker.textContent=en?'Game room':'Spielraum'; const tileRack=document.querySelector('.tile-rack');if(tileRack){tileRack.setAttribute('aria-label',en?'Own tiles':'Eigene Spielsteine');tileRack.querySelector('h2').textContent=en?'Own tiles':'Eigene Spielsteine';} const roomListEmpty=$('roomList')?.querySelector('.empty');if(roomListEmpty)roomListEmpty.textContent=en?'Loading rooms …':'Räume werden geladen …'; const rulesPanel=$('rulesPanel');if(rulesPanel){rulesPanel.setAttribute('aria-label',en?'Rules':'Regeln');const heading=rulesPanel.querySelector('.rules-panel-header h2');if(heading)heading.textContent=en?'Rules':'Regeln';const close=$('closeRulesInfo');if(close)close.setAttribute('aria-label',en?'Close rule information':'Regelhinweis schließen');const labels=rulesPanel.querySelectorAll('.rules-code-editor label');if(labels[0])labels[0].textContent=en?'Rules code':'Regelcode';const apply=$('applyRulesCode');if(apply)apply.textContent=en?'Apply':'Übernehmen';} }
function applyAvatarLanguage() { const en=$('uiLanguage').value==='en'; const summary=$('avatarCustomize')?.querySelector('summary'); if(summary)summary.textContent=en?'Customize avatar':'Avatar anpassen'; setLabelText('avatarType',en?'Avatar':'Avatar'); setLabelText('initials',en?'Initials':'Initialen'); setLabelText('initialsFont',en?'Font':'Schrift'); setLabelText('initialsColor',en?'Text color':'Schriftfarbe'); setLabelText('avatarMotif',en?'Motif':'Motiv'); setLabelText('avatarBackground',en?'Background color':'Hintergrundfarbe'); setLabelText('avatarDecoration',en?'Decoration':'Dekoration'); setLabelText('avatarDecorationPosition',en?'Decoration position':'Deko-Position'); setLabelText('gravatarEmail',en?'Gravatar email':'Gravatar-E-Mail'); setLabelText('discord',en?'Discord link':'Discord-Link'); setLabelText('color',en?'Comment color':'Kommentarfarbe'); setLabelText('country',en?'Country':'Land'); setCheckText('rememberProfile',en?'Remember profile data in this browser':'Profildaten in diesem Browser merken'); setCheckText('piqadDecoration',en?'Use decorative pIqaD font':'Dekorative pIqaD-Schrift verwenden'); const hint=$('extraProfile')?.querySelector('p.hint'); if(hint)hint.textContent=en?'Gravatar email is converted to an image ID only in this browser. Initials and decoration use controlled components. Managed avatars are imported through a private claim link.':'Gravatar-E-Mail wird nur im Browser in eine Bild-ID umgewandelt. Initialen und Dekoration werden aus kontrollierten Bausteinen zusammengesetzt. Managed Avatare werden über einen privaten Claim-Link übernommen.'; }
function applyAvatarOptions() { const en=$('uiLanguage').value==='en'; const options={avatarType:en?['No avatar','Initials','Motif','Gravatar','Managed avatar']:['Kein Avatar','Initialen','Motiv','Gravatar','Managed Avatar'],initialsFont:['Normal','Lexend','pIqaD'],avatarMotif:en?['Trefoil','Bird of Prey','Fist','Book','Dice','Bat’leth']:['Trefoil','Bird of Prey','Faust','Buch','Würfel','Bat’leth'],avatarBackground:en?['Steel','Crimson','Gold','Dark']:['Stahl','Karmesin','Gold','Dunkel']}; for(const [id,texts] of Object.entries(options)){const select=$(id);if(!select)continue;const values=id==='avatarMotif'?['trefoil','bop','fist','book','dice','batleth']:null;const current=select.value;select.replaceChildren(...texts.map((text,index)=>{const option=document.createElement('option');option.value=values?values[index]:select.options[index]?.value||'';option.textContent=text;return option;}));if(id==='avatarBackground'&&/^#[0-9a-f]{6}$/i.test(current)){const option=document.createElement('option');option.value=current;option.textContent='Eigene Farbe';option.hidden=true;select.append(option);}if([...select.options].some(option=>option.value===current))select.value=current;} }
function applyProfileHints() { const en=$('uiLanguage').value==='en'; const hint=$('rememberProfile')?.closest('label')?.querySelector('.hint'); if(hint)hint.textContent=en?'(Room access is not saved permanently)':'(Der Raumzugang wird nicht dauerhaft gespeichert)'; }
function applyCommentColorLanguage() { setCheckText('colorEnabled',$('uiLanguage').value==='en'?'Use comment color':'Kommentarfarbe verwenden'); }
function applyAvatarColorLanguage() { const en=$('uiLanguage').value==='en';const panel=$('avatarColorPicker')?.closest('.avatar-colors');if(!panel)return;panel.querySelector('.avatar-color-label').textContent=en?'Avatar colors':'Avatar-Farben';panel.querySelector('[data-avatar-preset="steel"]').textContent=en?'Steel':'Stahl';panel.querySelector('[data-avatar-preset="crimson"]').textContent=en?'Crimson':'Karmesin';panel.querySelector('[data-avatar-preset="gold"]').textContent=en?'Gold':'Gold';panel.querySelector('[data-avatar-preset="void"]').textContent=en?'Dark':'Dunkel';panel.querySelector('[data-avatar-color-target="background"]').textContent=en?'Change background':'Hintergrund ändern';panel.querySelector('[data-avatar-color-target="foreground"]').textContent=en?'Change foreground':'Vordergrund ändern';updateAvatarColorControls(); }
function avatarMarkup(profile) { const avatar=profile?.avatar||{}; if((avatar.type==='gravatar'&&/^[a-f0-9]{64}$/.test(avatar.gravatarHash||''))||(avatar.type==='managed'&&/^https:\/\//.test(avatar.url||'')))return `<img class="avatar" src="${escapeHtml(avatar.type==='managed'?avatar.url:`https://0.gravatar.com/avatar/${avatar.gravatarHash}?s=96&d=mp`)}" alt="">`; if(!['initials','motif'].includes(avatar.type))return ''; const backgrounds=['steel','crimson','gold','void'];const fonts=['normal','lexend','piqad'];const preset=avatarColorPresets[avatar.background];const background=backgrounds.includes(avatar.background)?avatar.background:'custom';const backgroundColor=/^#[0-9a-f]{6}$/i.test(avatar.background||'')?avatar.background:(preset?.background||avatarColorPresets.steel.background);const font=fonts.includes(avatar.font)?avatar.font:'normal';const color=/^#[0-9a-f]{6}$/i.test(avatar.initialsColor||'')?avatar.initialsColor:(preset?.text||avatarColorPresets.steel.text);const motifFiles={fist:'avatar-fist.png',book:'avatar-book.png',dice:'avatar-dice.png'};const svgMotif=['trefoil','bop','batleth'].includes(avatar.motif)?`<span class="avatar-motif-svg avatar-motif-svg-${avatar.motif}" aria-hidden="true"></span>`:'';const motifFile=motifFiles[avatar.motif]||motifFiles.fist;const content=avatar.type==='motif'?(svgMotif||`<img class="avatar-motif-image" src="assets/${motifFile}" alt="">`):(font==='piqad'?klingonToPiqad(avatar.initials||''):avatar.initials||'');return `<span class="avatar-badge ${backgrounds.includes(background)?`avatar-bg-${background}`:''} ${avatar.type==='motif'?'avatar-motif':''} avatar-font-${font}" style="color:${color};background:${backgroundColor}">${content}</span>`; }
function ensureMilitaryPreset() { const panel=$('avatarColorPicker')?.closest('.avatar-colors'); if(!panel)return; let button=panel.querySelector('[data-avatar-preset="military"]'); if(button){button.textContent=document.documentElement.lang==='en'?'Military green':'Militärgrün';return;} button=document.createElement('button');button.type='button';button.dataset.avatarPreset='military';button.textContent=document.documentElement.lang==='en'?'Military green':'Militärgrün';button.addEventListener('click',event=>{event.preventDefault();setAvatarPreset('military');});panel.querySelector('.avatar-color-presets')?.append(button); }
const applyAvatarOptionsOriginal=applyAvatarOptions;
applyAvatarOptions=function(){applyAvatarOptionsOriginal();const select=$('avatarBackground');if(select&&!select.querySelector('option[value="military"]')){const option=new Option(document.documentElement.lang==='en'?'Military green':'Militärgrün','military');select.append(option);}ensureMilitaryPreset();};
function currentAvatarPreview() { const type=$('avatarType')?.value||'none'; return type==='managed'&&managedAvatar?managedAvatar:{type,initials:$('initials')?.value.trim().slice(0,12),motif:type==='motif'?$('avatarMotif')?.value:'trefoil',font:$('initialsFont')?.value||'normal',initialsColor:$('initialsColor')?.value||'#ffffff',background:$('avatarBackground')?.value||'steel',gravatarHash:savedGravatarHash}; }
function ensureLandingAvatarPreview() { const nameLabel=$('name')?.closest('label'); if(!nameLabel||$('landingAvatarPreview'))return; const preview=document.createElement('div'); preview.id='landingAvatarPreview'; preview.className='landing-avatar-preview'; preview.setAttribute('aria-label','Avatar-Vorschau'); nameLabel.after(preview); }
function updateLandingAvatarPreview() { ensureLandingAvatarPreview(); const target=$('landingAvatarPreview'); if(!target)return; const markup=avatarMarkup({avatar:currentAvatarPreview()}); target.hidden=!markup; target.innerHTML=markup; }
function updateAvatarPreview() { const target=$('avatarPreview'); if(!target)return; target.innerHTML=avatarMarkup({avatar:currentAvatarPreview()})||'<span class="avatar-preview-placeholder" aria-hidden="true"></span>'; updateLandingAvatarPreview(); }
const languageFlagCodes = {de:'de',en:'gb'};
const klingonFlag = 'https://commons.wikimedia.org/wiki/Special:FilePath/Klingon%20Empire%20Flag.svg';
function flag(code, language = false) { const raw=String(code||'').trim().toLowerCase(); const value=raw.toUpperCase(); const flagCode=language?(raw==='tlh'?null:languageFlagCodes[raw]):(/^[a-z]{2}$/.test(raw)?raw:null); const url=raw==='tlh'&&language?klingonFlag:(flagCode?`https://flagcdn.com/w40/${flagCode}.png`:null); if(!url)return ''; const label=escapeHtml(language?`Sprache ${code}`:`Land ${value}`); return `<span class="participant-flag" role="img" aria-label="${label}" title="${label}"><img class="language-flag" src="${url}" alt="${label}"></span>`; }
function participantMarkup(p) { const en=document.documentElement.lang==='en'; const profile=p.profile||{}; const avatar=avatarMarkup(profile)||'<span class="participant-placeholder" aria-hidden="true"></span>'; const languageCode=profile.language==='tlh'?'tlh':String(profile.language||'').toUpperCase(); const countryCode=String(profile.country||'').toUpperCase(); const country=flag(profile.country); const language=profile.language?`<span class="participant-meta" role="img" aria-label="${en?'Language':'Sprache'}: ${escapeHtml(languageCode)}" title="${en?'Language':'Sprache'}: ${escapeHtml(languageCode)}"><span class="language-speech" aria-hidden="true"></span>${flag(profile.language,true)} <span>${escapeHtml(languageCode)}</span></span>`:''; const leader=p.isLeader?`<span class="leader-badge" role="img" aria-label="${en?'Room leader':'Anführer'}" title="${en?'Room leader':'Anführer'}">♛</span>`:''; const currentIsLeader=session?.state?.participants?.some(item=>item.id===session.participantId&&item.isLeader); const transfer=currentIsLeader&&p.role==='player'&&!p.isLeader?`<button type="button" class="leader-transfer" data-transfer-leader="${escapeHtml(p.id)}">${en?'Make leader':'Anführer übertragen'}</button>`:''; return `<li class="${p.online?'active':'inactive'}"><span class="participant-label">${avatar}<span class="participant-name">${escapeHtml(p.displayName)}</span>${leader}</span>${language}<span class="participant-status">– ${p.online?(en?'online':'online'):(en?'offline':'offline')} ${country?`(${country} <span>${escapeHtml(countryCode)}</span>)`:''}</span>${transfer}</li>`; }
function participantMarkupCompact(p) { const profile=p.profile||{}; const avatar=avatarMarkup(profile)||'<span class="participant-placeholder" aria-hidden="true"></span>'; const languageCode=profile.language==='tlh'?'tlh':String(profile.language||'').toUpperCase(); const language=profile.language?'<span class="participant-language" title="Kommunikationssprache: '+escapeHtml(languageCode)+'">'+escapeHtml(languageCode)+'</span>':''; const currentPoints=p.points??p.score??'–'; const lastRoundPoints=p.lastRoundPoints??p.roundPoints??'–'; const points=p.role==='player'?'<span class="participant-points"><span>'+escapeHtml(currentPoints)+' P</span><span>'+escapeHtml(lastRoundPoints)+' P letzter Zug</span></span>':''; const leader=p.isLeader?'<span class="leader-badge" role="img" aria-label="Anführer" title="Anführer">♛</span>':''; const country=flag(profile.country)||'<span>–</span>'; const largeAvatar=avatarMarkup(profile)||'<span class="participant-placeholder" aria-hidden="true"></span>'; const popup='<div class="participant-popup"><div class="participant-popup-avatar">'+largeAvatar+'</div><div class="participant-popup-details"><strong>'+escapeHtml(p.displayName)+'</strong><span>Will sprechen: '+escapeHtml(languageCode||'–')+'</span><span>Land: '+country+'</span>'+(p.role==='player'?'<span>Punkte aktuell: '+escapeHtml(currentPoints)+'</span><span>Letzter Zug: '+escapeHtml(lastRoundPoints)+'</span>':'')+'</div></div>'; const currentIsLeader=session?.state?.participants?.some(item=>item.id===session.participantId&&item.isLeader); const transfer=currentIsLeader&&p.role==='player'&&!p.isLeader?'<button type="button" class="leader-transfer" data-transfer-leader="'+escapeHtml(p.id)+'">Anführer übertragen</button>':''; return '<li class="participant-row"><details class="participant-details"><summary><span class="participant-summary-main">'+avatar+'<span class="participant-summary-text"><span class="participant-name">'+escapeHtml(p.displayName)+'</span>'+language+points+'</span>'+leader+'</span></summary>'+popup+'</details>'+transfer+'</li>'; }
function participantMarkupFinal(p) { const html=participantMarkupCompact(p); if(p.role!=='player')return html; const currentPoints=p.points??p.score??'–'; const lastRoundPoints=p.lastRoundPoints??p.roundPoints??'–'; const en=document.documentElement.lang==='en'; const old='<span class="participant-points"><span>'+escapeHtml(currentPoints)+' P</span><span>'+escapeHtml(lastRoundPoints)+' P letzte Runde</span></span>'; const replacement='<span class="participant-points"><span title="'+(en?'Total points':'Punkte insgesamt')+'">'+escapeHtml(currentPoints)+' P</span><span aria-hidden="true">·</span><span title="'+(en?'Points last round':'Punkte letzte Runde')+'">'+escapeHtml(lastRoundPoints)+' P</span></span>'; return html.replace(old,replacement); }
function participantMarkupDisplay(p) { const profile=p.profile||{}; const avatar=avatarMarkup(profile); const languageCode=profile.language==='tlh'?'tlh':String(profile.language||'').toUpperCase(); const language=profile.language?'<span class="participant-language" title="Kommunikationssprache: '+escapeHtml(languageCode)+'">'+escapeHtml(languageCode)+'</span>':''; const currentPoints=p.points??p.score??0; const lastRoundPoints=p.lastRoundPoints??p.roundPoints??0; const en=document.documentElement.lang==='en'; const points=p.role==='player'?'<span class="participant-points"><span title="'+(en?'Total points':'Punkte insgesamt')+'">'+escapeHtml(currentPoints)+'</span><span aria-hidden="true">·</span><span title="'+(en?'Points last round':'Punkte letzte Runde')+'">'+escapeHtml(lastRoundPoints)+'</span></span>':''; const country=flag(profile.country)||'<span>–</span>'; const largeAvatar=avatarMarkup(profile)||'<span class="participant-placeholder" aria-hidden="true"></span>'; const popup='<div class="participant-popup"><div class="participant-popup-avatar">'+largeAvatar+'</div><div class="participant-popup-details"><strong>'+escapeHtml(p.displayName)+'</strong><span>'+(en?'Wants to speak':'Will sprechen')+': '+escapeHtml(languageCode||'–')+'</span><span>'+(en?'Country':'Land')+': '+country+'</span>'+(p.role==='player'?'<span>'+(en?'Current score':'Punkte aktuell')+': '+escapeHtml(currentPoints)+'</span><span>'+(en?'Last round':'Letzte Runde')+': '+escapeHtml(lastRoundPoints)+'</span>':'')+'</div></div>'; const currentIsLeader=session?.state?.participants?.some(item=>item.id===session.participantId&&item.isLeader); const transfer=currentIsLeader&&p.role==='player'&&!p.isLeader?'<button type="button" class="leader-transfer" data-transfer-leader="'+escapeHtml(p.id)+'">'+(en?'Make leader':'Anführer übertragen')+'</button>':''; const avatarSlot=avatar?'<span class="participant-summary-avatar'+(p.isLeader?' leader-avatar-frame':'')+'">'+avatar+'</span>':''; const firstLine='<span class="participant-first-line"><span class="participant-name">'+escapeHtml(p.displayName)+'</span>'+language+'</span>'; return '<li class="participant-row participant-'+escapeHtml(p.role)+'"><details class="participant-details"><summary><span class="participant-summary-content">'+avatarSlot+'<span class="participant-summary-text">'+firstLine+points+'</span></span></summary>'+popup+'</details>'+transfer+'</li>'; }
participantMarkup = participantMarkupDisplay;
const participantMarkupDisplayWithScore = participantMarkupDisplay;
participantMarkupDisplay = function(p) { const entries=(session?.state?.history||[]).filter(item=>item.type==='word'&&item.actorId===p.id); const total=entries.reduce((sum,item)=>sum+calculateMovePoints(item,session.state),0); const last=entries.length?calculateMovePoints(entries.at(-1),session.state):0; return participantMarkupDisplayWithScore({...p,points:p.points??p.score??total,lastRoundPoints:p.lastRoundPoints??p.roundPoints??last}).replaceAll('Last round','Last move').replaceAll('Points last round','Points last move').replaceAll('Letzte Runde','Letzter Zug'); };
participantMarkup = participantMarkupDisplay;
const scrabbleBoardRowWidths = [9, 10.5, 10.5, 10.5, 10.5, 10.5, 9.5, 8.5, 8.5, 7.5, 7.5, 4.5];
function renderScrabbleBoard() {
  const board = $('result');
  if (!board || board.querySelector('.board-grid')) return;
  const grid = document.createElement('div');
  grid.className = 'board-grid';
  scrabbleBoardRowWidths.forEach((logicalSideCount, rowIndex) => {
    const sideCount = Math.floor(logicalSideCount);
    const centerColumns = rowIndex === 0 ? 3 : 1;
    const row = document.createElement('div');
    row.className = 'board-row';
    row.setAttribute('aria-label', `Brettreihe ${rowIndex + 1}`);
    const leftStart = 11 - Math.floor(centerColumns / 2) - sideCount;
    const rightStart = 11 + Math.ceil(centerColumns / 2);
    for (let column = 0; column < sideCount; column += 1) {
      const leftCell = document.createElement('span');
      leftCell.className = 'board-cell';
      leftCell.style.gridRow = '1';
      leftCell.style.gridColumn = `${leftStart + column}`;
      leftCell.dataset.boardRow = rowIndex;
      leftCell.dataset.boardColumn = leftStart + column;
      leftCell.setAttribute('aria-hidden', 'true');
      row.append(leftCell);
      const rightCell = document.createElement('span');
      rightCell.className = 'board-cell';
      rightCell.style.gridRow = '1';
      rightCell.style.gridColumn = `${rightStart + column}`;
      rightCell.dataset.boardRow = rowIndex;
      rightCell.dataset.boardColumn = rightStart + column;
      rightCell.setAttribute('aria-hidden', 'true');
      row.append(rightCell);
    }
    if (centerColumns === 1) {
      const center = document.createElement('span');
      center.className = 'board-cell board-center-cell';
      center.style.gridRow = '1';
      center.style.gridColumn = '11';
      center.dataset.boardRow = rowIndex;
      center.dataset.boardColumn = 11;
      center.setAttribute('aria-hidden', 'true');
      row.append(center);
    }
    grid.append(row);
  });
  board.replaceChildren(grid);
}
function renderHistoryTiles(history) {
  const entries = (Array.isArray(history) ? history : []).filter(item => item.type === 'word' || item.type === 'starter');
  const latestSequence = entries.reduce((latest, item) => Math.max(latest, Number(item.sequence) || 0), 0);
  for (const entry of entries) {
    const data = entry.data && typeof entry.data === 'object' ? entry.data : {};
    for (const tileData of (Array.isArray(data.tiles) ? data.tiles : [])) {
      const cell = [...document.querySelectorAll('.board-cell')].find(item => Number(item.dataset.boardRow) === Number(tileData.row) && Number(item.dataset.boardColumn) === Number(tileData.column));
      if (!cell) continue;
      let tile = cell.querySelector('.rack-tile');
      if (!tile) {
        tile = createRackTile({id:`history-${entry.sequence}-${tileData.row}-${tileData.column}`, consonant:tileData.consonant});
        const faceIndex = [tileData.consonant, ...tileVowels].indexOf(tileData.face);
        tile.dataset.faceIndex = String(faceIndex >= 0 ? faceIndex : 0);
        updateTileFace(tile);
        tile.classList.add('placed-tile', 'committed-tile');
        if (entry.type === 'starter') tile.classList.add('starter-tile');
        tile.draggable = false;
        cell.append(tile);
      }
      tile.dataset.historySequence = String(entry.sequence ?? '');
      tile.classList.toggle('history-tile', Number(entry.sequence) !== latestSequence);
    }
  }
}
const tileVowels = ['a', 'e', 'I', 'o', 'u'];
const tilePointValues = { n: 1, H: 1, "'": 1, r: 2, q: 2, m: 2, p: 2, j: 2, S: 2, D: 2, l: 2, gh: 2, b: 3, tlh: 3, ch: 3, Q: 3, v: 3, ng: 3, y: 3, w: 3, t: 3 };
let rackTiles = [];
let selectedTile = null;
let hoveredTile = null;
let placedTiles = [];
function tilePoints(tile) { return tilePointValues[tile.consonant] ?? 0; }
function setTileVowel(tile, vowel) {
  if (!tile || tile.classList.contains('committed-tile')) return;
  tile.dataset.faceIndex = String(tileVowels.indexOf(vowel) + 1);
  updateTileFace(tile);
}
function updateTileFace(element) {
  const faceIndex = Number(element.dataset.faceIndex) % (tileVowels.length + 1);
  const face = faceIndex === 0 ? element.dataset.consonant : tileVowels[faceIndex - 1];
  const points = faceIndex === 0 ? String(tilePoints({consonant: element.dataset.consonant})) : '';
  element.querySelector('.tile-face').textContent = face;
  element.querySelector('.tile-points').textContent = points;
  element.setAttribute('aria-label', points ? `Spielstein: ${face}, ${points} Punkte` : `Spielstein: ${face}`);
}
function clearTileSelection() {
  selectedTile?.classList.remove('selected');
  selectedTile = null;
  document.querySelectorAll('.board-cell.board-target,.board-cell.board-hover').forEach(cell => cell.classList.remove('board-target', 'board-hover'));
}
function selectTile(tile) {
  if (tile.classList.contains('committed-tile')) return;
  const players = session?.state?.participants?.filter(player => player.role === 'player' && player.online) ?? [];
  const storedTurn = session?.state?.currentTurnParticipantId;
  const currentTurn = storedTurn && players.some(player => player.id === storedTurn) ? storedTurn : (session?.state?.gameStatus === 'active' && players.length === 1 ? players[0].id : null);
  if (currentTurn && currentTurn !== session?.participantId) return;
  if (selectedTile === tile) {
    clearTileSelection();
    return;
  }
  clearTileSelection();
  selectedTile = tile;
  tile.classList.add('selected');
  document.querySelectorAll('.board-cell').forEach(cell => cell.classList.add('board-target'));
}
function placeTile(cell) {
  if (!selectedTile) return;
  const tile = selectedTile;
  if (cell.querySelector('.rack-tile')) return;
  placedTiles = placedTiles.filter(item => item.tile !== tile);
  cell.replaceChildren(tile);
  tile.classList.add('placed-tile');
  placedTiles.push({tile,row:Number(cell.dataset.boardRow),column:Number(cell.dataset.boardColumn)});
  rackTiles = rackTiles.filter(item => item !== tile._tileData);
  clearTileSelection();
  updateTurnButton();
}
function returnTileToRack(tile, targetSlot = null) {
  if (!tile.classList.contains('placed-tile') || tile.classList.contains('committed-tile')) return;
  placedTiles = placedTiles.filter(item => item.tile !== tile);
  tile.classList.remove('placed-tile');
  const tileId = tile._tileData?.id;
  rackTiles = rackTiles.filter(item => item !== tile._tileData && (!tileId || item.id !== tileId));
  const slots = [...document.querySelectorAll('.rack-slot')];
  const targetIndex = targetSlot ? slots.indexOf(targetSlot) : -1;
  rackTiles.splice(targetIndex >= 0 ? Math.min(targetIndex, rackTiles.length) : rackTiles.length, 0, tile._tileData);
  tile.remove();
  clearTileSelection();
  renderRack(rackTiles);
  updateTurnButton();
}
function createRackTile(tileData) {
  const tile = document.createElement('button');
  tile.type = 'button';
  tile.className = 'rack-tile';
  tile.draggable = true;
  tile._tileData = tileData;
  tile.dataset.consonant = tileData.consonant;
  tile.dataset.faceIndex = '0';
  tile.innerHTML = '<span class="tile-face"></span><span class="tile-points"></span>';
  updateTileFace(tile);
  tile.addEventListener('wheel', event => {
    if (tile.classList.contains('committed-tile')) return;
    event.preventDefault();
    tile.dataset.faceIndex = String((Number(tile.dataset.faceIndex) + (event.deltaY > 0 ? 1 : -1) + tileVowels.length + 1) % (tileVowels.length + 1));
    updateTileFace(tile);
  }, {passive: false});
  tile.addEventListener('pointerenter', () => { hoveredTile = tile; });
  tile.addEventListener('pointerleave', () => { if (hoveredTile === tile) hoveredTile = null; });
  tile.addEventListener('click', () => selectTile(tile));
  tile.addEventListener('dragstart', event => {
    if (tile.classList.contains('committed-tile')) {
      event.preventDefault();
      return;
    }
    selectTile(tile);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setDragImage(tile, tile.offsetWidth / 2, -8);
  });
  tile.addEventListener('dragend', () => { if (selectedTile === tile) clearTileSelection(); });
  return tile;
}
function ensureRackControls() {
  if ($('rackSort')) return;
  const rack = document.querySelector('.tile-rack');
  const slots = rack?.querySelector('.rack-slots');
  if (!rack || !slots) return;
  const tools = document.createElement('div');
  tools.className = 'rack-tools';
  const en=document.documentElement.lang==='en';
  tools.innerHTML = `<label for="rackSort">${en?'Sort hand':'Hand sortieren'}</label><select id="rackSort"><option value="manual">${en?'Original order':'Eigene Reihenfolge'}</option><option value="points">${en?'By point value':'Nach Punktewert'}</option><option value="alphabetical">${en?'Alphabetically':'Alphabetisch'}</select><input id="moveMessage" type="text" readonly aria-live="polite" placeholder="${en?'Move message':'Zugmeldung'}">`;
  rack.insertBefore(tools, slots);
  $('rackSort').addEventListener('change', event => sortRack(event.target.value));
}
function setMoveMessage(message) { const field=$('moveMessage'); if(field)field.value=message||''; }
function sortRack(mode) {
  if (mode === 'points') rackTiles.sort((a, b) => tilePoints(b) - tilePoints(a) || a.consonant.localeCompare(b.consonant));
  if (mode === 'alphabetical') rackTiles.sort((a, b) => a.consonant.localeCompare(b.consonant));
  renderRack(rackTiles);
}
function configuredHandSize() { const payload=currentRulePayload(); const additionalTiles=payload&15; return Math.min(16, Math.max(2, additionalTiles ? additionalTiles+1 : 7)); }
function ensureRackSlots(count) { const rack=document.querySelector('.rack-slots'); if(!rack)return; while(rack.children.length<count){const slot=document.createElement('span');slot.className='rack-slot';slot.setAttribute('aria-hidden','true');rack.append(slot);} while(rack.children.length>count)rack.lastElementChild.remove();rack.dataset.handSize=String(count);rack.style.setProperty('--rack-columns',String(count));rack.style.setProperty('--rack-tile-size',`${Math.min(2,Math.max(.72,13/count))}rem`);rack.style.maxWidth=`${count*4}rem`; }
function renderRack(tiles) {
  rackTiles = tiles.map((tile, index) => typeof tile === 'string' ? {id: `tile-${index}`, consonant: tile} : tile).filter(tile => tile?.consonant);
  ensureRackControls();
  ensureRackSlots(configuredHandSize());
  document.querySelectorAll('.rack-slot').forEach((slot, index) => {
    slot.replaceChildren();
    if (rackTiles[index]) slot.append(createRackTile(rackTiles[index]));
  });
}
function bindRackInteraction() {
  const rack = document.querySelector('.rack-slots');
  if (!rack || rack.dataset.interactionBound) return;
  rack.dataset.interactionBound = 'true';
  rack.addEventListener('dragover', event => { if (event.target.closest('.rack-slot') && selectedTile) event.preventDefault(); });
  rack.addEventListener('drop', event => {
    const slot = event.target.closest('.rack-slot');
    if (!slot || !selectedTile) return;
    event.preventDefault();
    if (selectedTile.classList.contains('placed-tile')) {
      returnTileToRack(selectedTile, slot);
      return;
    }
    const source = rackTiles.indexOf(selectedTile._tileData);
    const target = [...rack.querySelectorAll('.rack-slot')].indexOf(slot);
    if (source < 0 || target < 0) return;
    const [tile] = rackTiles.splice(source, 1);
    rackTiles.splice(Math.min(target, rackTiles.length), 0, tile);
    clearTileSelection();
    renderRack(rackTiles);
  });
}
function bindBoardInteraction() {
  const board = $('result');
  if (!board || board.dataset.interactionBound) return;
  board.dataset.interactionBound = 'true';
  board.addEventListener('click', event => {
    const tile = event.target.closest('.rack-tile');
    if (tile?.classList.contains('placed-tile')) returnTileToRack(tile);
    const cell = event.target.closest('.board-cell');
    if (cell && !tile) placeTile(cell);
  });
  board.addEventListener('dragover', event => {
    const cell = event.target.closest('.board-cell');
    if (!cell || !selectedTile) return;
    event.preventDefault();
    document.querySelectorAll('.board-cell.board-hover').forEach(item => item.classList.remove('board-hover'));
    cell.classList.add('board-hover');
  });
  board.addEventListener('dragleave', event => {
    const cell = event.target.closest('.board-cell');
    if (cell && (!event.relatedTarget || !cell.contains(event.relatedTarget))) cell.classList.remove('board-hover');
  });
  board.addEventListener('drop', event => {
    const cell = event.target.closest('.board-cell');
    if (!cell) return;
    event.preventDefault();
    placeTile(cell);
  });
  board.addEventListener('pointerover', event => {
    const cell = event.target.closest('.board-cell');
    if (!cell) return;
    document.querySelectorAll('.board-cell.board-hover').forEach(item => item.classList.remove('board-hover'));
    cell.classList.add('board-hover');
  });
  board.addEventListener('pointerout', event => {
    const cell = event.target.closest('.board-cell');
    if (!cell || (event.relatedTarget instanceof Node && cell.contains(event.relatedTarget))) return;
    cell.classList.remove('board-hover');
  });
  board.addEventListener('pointerleave', () => {
    document.querySelectorAll('.board-cell.board-hover').forEach(item => item.classList.remove('board-hover'));
  });
}
document.addEventListener('keydown', event => {
  if (event.ctrlKey || event.altKey || event.metaKey || ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target?.tagName)) return;
  const vowels = {a:'a', e:'e', i:'I', o:'o', u:'u', '1':'a', '2':'e', '3':'I', '4':'o', '5':'u'};
  const vowel = vowels[event.key.toLowerCase()];
  if (!vowel || !hoveredTile || hoveredTile.classList.contains('committed-tile')) return;
  event.preventDefault();
  setTileVowel(hoveredTile, vowel);
});
function ensureLeaderActions() {
  if ($('leaderActions')) return;
  const panel = document.querySelector('.room-players');
  if (!panel) return;
  const leaderActions = document.createElement('div');
  leaderActions.id = 'leaderActions';
  leaderActions.className = 'room-leader-actions';
  leaderActions.hidden = true;
  const en=document.documentElement.lang==='en';
  leaderActions.innerHTML = `<h2>${en?'Game management':'Spielführung'}</h2><button id="startRound" type="button">${en?'Start round':'Runde starten'}</button><button id="setStarter" type="button">${en?'Set starter tile':'Starterstein setzen'}</button>`;
  panel.append(leaderActions);
  $('startRound').addEventListener('click', startRound);
  $('setStarter').addEventListener('click', setStarter);
}
function ensureRoomControls() {
  const stage = document.querySelector('.game-stage');
  if (stage && !$('turnInfo')) { const info = document.createElement('div'); info.id = 'turnInfo'; info.className = 'room-shoulder-info'; info.hidden = true; stage.append(info); }
  if (stage && !$('gameInfo')) { const info = document.createElement('div'); info.id = 'gameInfo'; info.className = 'room-shoulder-info'; info.hidden = true; stage.append(info); }
}
function formatDuration(seconds) { const value = Math.max(0, Math.floor(Number(seconds) || 0)); return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`; }
function renderRoomInfo(state) {
  ensureRoomControls();
  const visible = state?.gameKey !== 'dice';
  const left = $('turnInfo'); const right = $('gameInfo');
  if (!left || !right) return;
  left.hidden = right.hidden = !visible;
  if (!visible) { if (roomClockTimer) { clearInterval(roomClockTimer); roomClockTimer = null; } return; }
  const players = state.participants?.filter(item => item.role === 'player') || [];
  const current = players.find(item => item.id === state.currentTurnParticipantId);
  const en=document.documentElement.lang==='en';
  const name = current?.displayName || (state.gameStatus === 'active' ? (en?'nobody yet':'noch niemand') : (en?'Round has not started':'Runde noch nicht gestartet'));
  const render = () => {
    const deadline = state.turnDeadline ? new Date(state.turnDeadline).getTime() : 0;
    const remaining = deadline ? Math.ceil((deadline - Date.now()) / 1000) : 0;
    if (state.turnDeadline !== roomTimerDeadlineRequested) roomTimerDeadlineRequested = null;
    if (deadline && remaining <= 0 && roomTimerDeadlineRequested !== state.turnDeadline && session) {
      roomTimerDeadlineRequested = state.turnDeadline;
      const current = session;
      call(`/api/rooms/${current.roomCode}/state`, {}, current).then(next => { if (session === current) { session = {...session, state:next}; show(next); } }).catch(() => {});
    }
    const timer = state.turnTimeLimitSeconds > 0 && deadline ? `<strong>${formatDuration(remaining)}</strong>` : (en?'no limit':'kein Limit');
    left.innerHTML = `<span class="room-info-label">${en?'Current turn':'Am Zug'}</span><strong>${escapeHtml(name)}</strong><span>${timer}</span>`;
    const started = state.startedAt ? Math.max(0, Math.floor((Date.now() - new Date(state.startedAt).getTime()) / 1000)) : 0;
    right.innerHTML = `<span class="room-info-label">${en?'Game information':'Spielinformation'}</span><span>${en?'Game time':'Spielzeit'} <strong>${formatDuration(started)}</strong></span><span>${en?'Turn time':'Zugzeit'}: ${state.turnTimeLimitSeconds > 0 ? `${Math.floor(state.turnTimeLimitSeconds / 60)} min.` : (en?'unlimited':'unbegrenzt')}</span>`;
  };
  render();
  if (roomClockTimer) clearInterval(roomClockTimer);
  roomClockTimer = setInterval(render, 1000);
}
async function setStarter() {
  if (!session) return;
  const en = $('uiLanguage').value === 'en';
  const word = window.prompt(en ? 'Starter word (valid Klingon word, max. 12 tiles):' : 'Starterwort (gültiges klingonisches Wort, höchstens 12 Steine):', session.state.starter?.word || '');
  if (word === null) return;
  try {
    const state = await call(`/api/rooms/${session.roomCode}/starter`, {method:'POST', body:JSON.stringify({word})}, session);
    session = {...session, state};
    show(state);
  } catch (error) {
    console.error('[Starterstein-Fehler]', {word, status:error.status ?? null, message:error.message, error});
    fail(error);
  }
}
function ensureTurnActions() {
  if ($('endTurn')) return;
  const actions = document.querySelector('.game-actions');
  if (!actions) return;
  const checkButton = document.createElement('button');
  checkButton.id = 'checkTurn';
  checkButton.type = 'button';
  checkButton.textContent = 'Zug prüfen';
  checkButton.disabled = true;
  checkButton.addEventListener('click', checkTurn);
  actions.append(checkButton);
  const button = document.createElement('button');
  button.id = 'endTurn';
  button.type = 'button';
  button.textContent = 'Zug beenden';
  button.disabled = true;
  button.addEventListener('click', submitTurn);
  actions.append(button);
}
function updateTurnButton() {
  const button = $('endTurn');
  const players = session?.state?.participants?.filter(player => player.role === 'player' && player.online) ?? [];
  const storedTurn = session?.state?.currentTurnParticipantId;
  const currentTurn = storedTurn && players.some(player => player.id === storedTurn) ? storedTurn : (session?.state?.gameStatus === 'active' && players.length === 1 ? players[0].id : null);
  const isMyTurn = !currentTurn || currentTurn === session.participantId;
  if (button) button.disabled = placedTiles.length === 0 || !isMyTurn;
  const checkButton = $('checkTurn');
  if (checkButton) checkButton.disabled = placedTiles.length === 0 || !isMyTurn;
}
function currentRulePayload() {
  const code = session?.state?.rulesCode || '0AAAA';
  if (!/^[0-9A-Ea-e][A-Za-z0-9_-]{4}$/.test(code) || code[0].toUpperCase() === 'F') return 0;
  let body = 0;
  for (const character of code.slice(1)) body = body * 64 + 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'.indexOf(character);
  return (body >> 4) & ((1 << 18) - 1);
}
function currentWordValidationScope() {
  const scope = (currentRulePayload() >> 5) & 7;
  return scope <= 5 ? scope : 0;
}
function forbidDiagonalContacts() { return Boolean(currentRulePayload() & (1 << 8)); }
function allBoardTilesForTurn() {
  const board = new Map();
  for (const entry of (session?.state?.history || [])) for (const tile of (entry.data?.tiles || [])) board.set(`${tile.row}:${tile.column}`, tile);
  const hasStarterHistory = (session?.state?.history || []).some(entry => entry.type === 'starter');
  if (!hasStarterHistory) for (const tile of (session?.state?.starter?.tiles || [])) board.set(`${tile.row}:${tile.column}`, tile);
  return board;
}
function boardTilesForTurn() {
  // The validation scope belongs to scoring. Word formation always sees the full board.
  return allBoardTilesForTurn();
}
function placedWords() {
  const board = boardTilesForTurn();
  for (const item of placedTiles) board.set(`${item.row}:${item.column}`, {id:item.tile._tileData?.id,row:item.row,column:item.column,consonant:item.tile.dataset.consonant,face:item.tile.querySelector('.tile-face').textContent,points:item.tile.querySelector('.tile-points').textContent ? Number(item.tile.querySelector('.tile-points').textContent) : 0});
  const placedKeys = new Set(placedTiles.map(item => `${item.row}:${item.column}`));
  const seen = new Set();
  const words = [];
  const lineFor = (item, horizontal) => {
    const rowStep = horizontal ? 0 : 1;
    const columnStep = horizontal ? 1 : 0;
    let row = item.row;
    let column = item.column;
    while (board.has(`${row - rowStep}:${column - columnStep}`)) { row -= rowStep; column -= columnStep; }
    const start = `${row}:${column}`;
    const tiles = [];
    while (board.has(`${row}:${column}`)) { tiles.push(board.get(`${row}:${column}`)); row += rowStep; column += columnStep; }
    if (tiles.length < 2) return;
    const end = `${row - rowStep}:${column - columnStep}`;
    const key = `${horizontal ? 'h' : 'v'}:${start}:${end}`;
    if (seen.has(key)) return;
    seen.add(key);
    words.push({word:tiles.map(tile => tile.face).join(''),tiles,newTiles:tiles.filter(tile => placedKeys.has(`${tile.row}:${tile.column}`))});
  };
  for (const item of placedTiles) {
    lineFor(item, true);
    lineFor(item, false);
  }
  return words;
}
const klingonConsonants = ['tlh','ng','gh','ch','b','D','H','j','l','m','n','p','q','Q','r','S','t','v','w','y',"'"];
const klingonVowels = ['a','e','I','o','u'];
function validKlingonWordForm(word) {
  if (!word) return false;
  if (word.length === 2) return /^(?:tlh|ng|gh|ch|b|D|H|j|l|m|n|p|q|Q|r|S|t|v|w|y|')[aeIou]$/.test(word);
  if (['qIrq','pIqarD'].includes(word)) return true;
  if (word.length < 3 || /[ou]w/.test(word)) return false;
  const parse = (position, memo = new Map()) => {
    if (position === word.length) return true;
    if (memo.has(position)) return memo.get(position);
    const consonant = klingonConsonants.find(value => word.startsWith(value, position));
    if (!consonant) { memo.set(position, false); return false; }
    let cursor = position + consonant.length;
    const vowel = klingonVowels.find(value => word.startsWith(value, cursor));
    if (!vowel) { memo.set(position, false); return false; }
    cursor += vowel.length;
    const endings = ['rgh', "w'", "y'"].filter(value => word.startsWith(value, cursor)).map(value => cursor + value.length);
    const nextConsonant = klingonConsonants.find(value => word.startsWith(value, cursor));
    if (nextConsonant) endings.push(cursor + nextConsonant.length);
    endings.push(cursor);
    const valid = endings.some(next => parse(next, memo));
    memo.set(position, valid);
    return valid;
  };
  return parse(0);
}
function moveConnectsToBoard() {
  const existing = allBoardTilesForTurn();
  for (const item of placedTiles) existing.delete(`${item.row}:${item.column}`);
  if (!existing.size) return true;
  return placedTiles.some(item => [[item.row - 1, item.column], [item.row + 1, item.column], [item.row, item.column - 1], [item.row, item.column + 1]].some(([row, column]) => existing.has(`${row}:${column}`)));
}
function createsForbiddenDiagonalContact() {
  if (!forbidDiagonalContacts()) return false;
  const existing = allBoardTilesForTurn();
  const placed = new Set(placedTiles.map(item => `${item.row}:${item.column}`));
  return placedTiles.some(item => [[item.row - 1, item.column - 1], [item.row - 1, item.column + 1], [item.row + 1, item.column - 1], [item.row + 1, item.column + 1]].some(([row, column]) => existing.has(`${row}:${column}`) || [...placed].some(key => key === `${row}:${column}`)));
}
function turnPayload() {
  if (!session || !placedTiles.length) return {payload:null,error:null};
  const words = placedWords();
  if (!words) return {payload:null,error:new Error('invalid_request')};
  if (createsForbiddenDiagonalContact()) return {payload:null,error:new Error('diagonal_contact_not_allowed')};
  if (words.some(item => !validKlingonWordForm(item.word))) return {payload:null,error:new Error('invalid_word_form')};
  if (!moveConnectsToBoard()) return {payload:null,error:new Error('word_must_connect')};
  const tiles = words.flatMap(item => item.newTiles);
  const points = calculateMovePoints({data:{tiles}}, session.state);
  return {payload:{word:words.map(item => item.word).join(' '),words:words.map(item => ({word:item.word,tiles:item.tiles})),points,tiles},error:null};
}
function logTurnAttempt(action, prepared) {
  console.debug('[Zug-Diagnose]', {
    action,
    roomCode:session?.roomCode || null,
    placedTiles:placedTiles.map(item => ({row:item.row,column:item.column,consonant:item.tile.dataset.consonant,face:item.tile.querySelector('.tile-face')?.textContent || '',points:item.tile.querySelector('.tile-points')?.textContent || ''})),
    derivedWords:placedWords(),
    payload:prepared?.payload || null,
    localError:prepared?.error?.message || null
  });
}
async function checkTurn() {
  const prepared = turnPayload();
  logTurnAttempt('validate_turn', prepared);
  if (prepared.error) { setMoveMessage(`Zug nicht legal: ${errorText(prepared.error)}`); fail(prepared.error); updateTurnButton(); return; }
  const payload = prepared.payload;
  if (!payload) { updateTurnButton(); return; }
  const button = $('checkTurn');
  if (button) button.disabled = true;
  setMoveMessage('Zug wird geprüft …');
  try {
    const result = await call(`/api/rooms/${session.roomCode}/actions`, {method:'POST',body:JSON.stringify({type:'validate_turn',payload})}, session);
    console.debug('[Zug-Diagnose] Antwort', {action:'validate_turn',roomCode:session.roomCode,result});
    setMoveMessage(`Zug ist gültig · ${result.points ?? payload.points} P`);
  } catch (error) {
    setMoveMessage(`Zug nicht legal: ${errorText(error)}`);
    fail(error);
  } finally {
    updateTurnButton();
  }
}
async function submitTurn() {
  if (!session || !placedTiles.length) return;
  const prepared = turnPayload();
  logTurnAttempt('end_turn', prepared);
  if (prepared.error) { updateTurnButton(); fail(prepared.error); return; }
  const payload = prepared.payload;
  if (!payload) { updateTurnButton(); return; }
  setError('', true);
  const button = $('endTurn');
  if (button) button.disabled = true;
  try {
    const state = await call(`/api/rooms/${session.roomCode}/actions`, {method:'POST',body:JSON.stringify({type:'end_turn',payload})}, session);
    console.debug('[Zug-Diagnose] Antwort', {action:'end_turn',roomCode:session.roomCode,result:state});
    const hand = await call(`/api/rooms/${session.roomCode}/hand`, {}, {...session,state});
    session = {...session,state,hand};
    placedTiles.forEach(item => {
      item.tile.classList.add('committed-tile');
      item.tile.draggable = false;
    });
    placedTiles = [];
    setError('', true);
    show(state);
  } catch (error) {
    updateTurnButton();
    fail(error);
  }
}
function moveLeaveButtonToHeader() {
  const leave = $('leave');
  const meta = document.querySelector('.game-room-meta');
  if (!leave || !meta || leave.parentElement === meta) return;
  meta.append(leave);
}
function syncFeedHeight() {
  const feed = $('roomFeed');
  const rack = document.querySelector('.tile-rack');
  if (!feed || !rack) return;
  if (window.matchMedia('(max-width: 1050px)').matches) {
    feed.style.removeProperty('height');
    return;
  }
  const height = rack.getBoundingClientRect().bottom - feed.getBoundingClientRect().top;
  feed.style.height = `${Math.max(0, height)}px`;
}
function markCurrentTurn(players, state) {
  const storedTurn = state.currentTurnParticipantId;
  const currentId = storedTurn && players.some(player => player.id === storedTurn) ? storedTurn : (state.gameStatus === 'active' && players.length === 1 ? players[0].id : null);
  document.querySelectorAll('#players .participant-row').forEach((row, index) => {
    if (players[index]?.id !== currentId) return;
    row.classList.add('participant-current-turn');
    const line = row.querySelector('.participant-first-line');
    if (line && !line.querySelector('.current-turn-badge')) line.insertAdjacentHTML('beforeend', `<span class="current-turn-badge">${document.documentElement.lang==='en'?'Current turn':'Am Zug'}</span>`);
  });
}
function show(state) {
  ensureRoomControls();
  iconifyCopyButtons();
  ensureLeaderActions();
  ensureTurnActions();
  moveLeaveButtonToHeader();
  ensureRulesCodeDisplay();
  ensureRulesPanel();
  iconifyCopyButtons();
  const gameHeader=document.querySelector('.game-room-header'); if(gameHeader)gameHeader.dataset.gameTitle=state.gameKey==='dice'?'SCRABBLE DICE':state.gameKey==='boggle'?'BOGGLE':'SCRABBLE';
  $('roomNameDisplay').textContent = state.roomName || state.roomCode;
  $('roomCodeDisplay').textContent = state.roomCode || '';
  $('rulesCodeDisplay').textContent = state.rulesCode || '';
  updatePageTitle();
  renderRoomInfo(state);
  $('roll').hidden = true;
  if (state.gameKey === 'dice') {
    $('result').classList.remove('scrabble-board');
    $('result').textContent = state.lastRoll ? `${state.lastRoll} – ${state.lastRoller}` : ($('uiLanguage').value==='en'?'No roll yet':'Noch kein Wurf');
  } else {
    $('result').classList.add('scrabble-board');
    renderScrabbleBoard();
    const previewHistory = state.starter && !(state.history || []).some(item => item.type === 'starter') ? [...(state.history || []), {type:'starter', sequence:0, data:state.starter}] : state.history;
    renderHistoryTiles(previewHistory);
    if (session?.hand) renderRack(placedTiles.length ? rackTiles : (session.hand.tiles ?? []));
    bindRackInteraction();
    bindBoardInteraction();
  }
  const isLeader = state.participants.some(participant => participant.id === session?.participantId && participant.isLeader);
  updateRulesPanel(state);
  simplifyGlobalRules();
  updateRulesToggleLabel();
  refreshRuleEditor(state);
  iconifyCopyButtons();
  $('leaderActions').hidden = !isLeader;
  $('startRound').disabled = Boolean(session?.hand?.granted || state.gameStatus === 'active');
  const starterSet = (state.history || []).some(item => item.type === 'starter');
  $('setStarter').hidden = state.gameKey === 'dice';
  $('setStarter').textContent = $('uiLanguage').value==='en' ? (state.starter ? 'Change starter tile' : 'Set starter tile') : (state.starter ? 'Starterstein ändern' : 'Starterstein setzen');
  $('setStarter').disabled = state.gameStatus === 'active' || starterSet;
  updateTurnButton();
  requestAnimationFrame(syncFeedHeight);
  const players=state.participants.filter(p=>p.role==='player'&&p.online); const spectators=state.participants.filter(p=>p.role!=='player'&&p.online);
  const en=$('uiLanguage').value==='en'; $('playersHeading').textContent=en?'Players':'Spieler'; $('spectatorsHeading').textContent=en?'Spectators':'Zuschauer'; $('players').innerHTML=players.length?players.map(participantMarkup).join(''):`<li class="empty">${en?'No active players':'Keine aktiven Spieler'}</li>`; $('spectators').innerHTML=spectators.length?spectators.map(participantMarkup).join(''):`<li class="empty">${en?'No spectators':'Keine Zuschauer'}</li>`;
  markCurrentTurn(players, state);
  renderFeed(state);
  applyGeneratedLanguage();
  const enFeed=$('uiLanguage').value==='en';
  if (!(state.comments||[]).length) $('chatMessages').innerHTML=`<p class="empty">${enFeed?'No chat messages yet.':'Noch keine Chatnachrichten.'}</p>`;
  if (!(state.history||[]).length) $('historyEntries').innerHTML=`<p class="empty">${enFeed?'No history entries yet.':'Noch keine Historieneinträge.'}</p>`;
}
function stopPolling() { sessionRun++; if (roomClockTimer) { clearInterval(roomClockTimer); roomClockTimer = null; } }
function showLanding() { clearTileSelection(); placedTiles=[]; rackTiles=[]; setMoveMessage(''); document.querySelectorAll('#result .board-cell .rack-tile').forEach(tile => tile.remove()); const rulesPanel=$('rulesPanel'); if(rulesPanel)rulesPanel.hidden=true; hideRulesInfo(); $('setup').hidden=false; $('room').hidden=true; $('roomName').value=''; document.querySelector('main').classList.remove('game-room-active'); updatePageTitle(); setError('', false); setError('', true); loadRooms(); }
function fail(error, run = sessionRun) {
  if (run !== sessionRun) return;
  if (error.status === 401 || error.status === 410) { stopPolling(); session=null; showLanding(); }
  setError(errorText(error), !$('room').hidden);
  if (!$('room').hidden) $('connection').textContent = $('uiLanguage').value==='en'?'Error':'Fehler';
}
function startPolling() { const run = ++sessionRun; heartbeat(run); pollSignal(run); }
async function enter(path, role = selectedRole(), roomName = '', fallbackPath = '') {
  ensureRoomControls();
  stopPolling();
  setMoveMessage('');
  setError('', true);
  clearInvalid('name');
  if (!$('name').value.trim()) { markInvalid('name'); setError(errorText(new Error('display_name_required'))); return; }
  clearInvalid('initials');
  if ($('avatarType').value==='initials' && $('initialsFont').value==='piqad' && !validKlingonInitials($('initials').value.trim())) { markInvalid('initials'); setError(errorText(new Error('initials_invalid'))); return; }
  try {
    const currentProfile=await profile(); saveProfile(currentProfile);
    const rulesCode = $('rulesCode')?.value.trim() || '';
    const nextSession = await call(path, {method:'POST', body:JSON.stringify({profile:currentProfile, role, roomName, rulesCode})}, null);
    session = {...nextSession, hand: await call(`/api/rooms/${nextSession.roomCode}/hand`, {}, nextSession)};
    $('setup').hidden=true; $('room').hidden=false; document.querySelector('main').classList.add('game-room-active'); $('roll').disabled = role !== 'player';
    setError(''); show(session.state); startPolling();
  } catch(e) { if(fallbackPath&&e.message==='room_not_found')return enter(fallbackPath,role,roomName); fail(e); return false; }
}
async function startRound() {
  if (!session) return;
  const button = $('startRound');
  if (button) button.disabled = true;
  try {
    const state = await call(`/api/rooms/${session.roomCode}/start`, {method:'POST'}, session);
    const hand = await call(`/api/rooms/${session.roomCode}/hand`, {}, session);
    session = {...session, state, hand};
    show(state);
  } catch (error) {
    if (button) button.disabled = false;
    fail(error);
  }
}
async function heartbeat(run) {
  const current=session; if (!current || run!==sessionRun) return;
  try {
    const info=await call(`/api/rooms/${current.roomCode}/heartbeat`,{method:'POST',body:JSON.stringify({roomVersion:current.state?.version??0,clientVersion:window.APP_REVISION||'unknown'})},current);
    if(run!==sessionRun)return;
    if(info.roomVersion>(current.state?.version??0)){const state=await call(`/api/rooms/${current.roomCode}/state`,{},current);if(run!==sessionRun)return;session={...session,state};show(state);}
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
    if(version>(current.state?.version??0)){const state=await call(`/api/rooms/${current.roomCode}/state`,{},current);if(run!==sessionRun)return;session={...session,state};show(state);}
  }catch(e){fail(e,run);}
  if(run===sessionRun&&session)setTimeout(()=>pollSignal(run),SIGNAL_INTERVAL_MS);
}
async function loadRooms() {
  try { const rooms=await call('/api/rooms',{},null); const en=$('uiLanguage').value==='en'; $('roomCount').textContent=en?`${rooms.length} of 10 rooms`:`${rooms.length} von 10 Räumen`; $('roomList').innerHTML=rooms.length?rooms.map(room=>`<li><div><strong>${escapeHtml(room.roomName)}</strong><small>${escapeHtml(room.roomCode)} · ${room.players}/${room.playerSlots} ${en?'players':'Spieler'} · ${room.spectators} ${en?'spectators':'Zuschauer'}</small></div><span><button data-join="${escapeHtml(room.roomCode)}" data-role="spectator">${en?'Watch':'Zuschauen'}</button><button data-join="${escapeHtml(room.roomCode)}" data-role="player" ${room.players>=room.playerSlots?'disabled':''}>${en?'Join as player':'Als Spieler'}</button></span></li>`).join(''):''; }
  catch(e) { $('roomList').innerHTML=`<li class="empty">${$('uiLanguage').value==='en'?'Rooms could not be loaded':'Räume konnten nicht geladen werden'}</li>`; }
}
function startRoomListPolling(){loadRooms();if(roomListTimer)clearInterval(roomListTimer);roomListTimer=setInterval(()=>{if(!session)loadRooms();},ROOM_LIST_INTERVAL_MS);}
async function enterByNameOrCode() { clearInvalid('roomName'); const value=$('roomName').value.trim(); const role=selectedRole(); if(!value){if(role==='spectator'){markInvalid('roomName');setError(errorText(new Error('room_required')));return;}enter('/api/rooms',role,'');return;} try { const matches=await call(`/api/rooms?name=${encodeURIComponent(value)}`,{},null); if(matches.length){enter(`/api/rooms/${encodeURIComponent(matches[0].roomCode)}/participants`,role);return;} if(/^[A-Z0-9]{6}$/i.test(value)){enter(`/api/rooms/${encodeURIComponent(value.toUpperCase())}/participants`,role,value,role==='player'?'/api/rooms':'');return;} if(role==='spectator'){markInvalid('roomName');setError(errorText(new Error('room_not_found')));return;} enter('/api/rooms',role,value); } catch(e) { fail(e); } }
bind('enterRoom','click',enterByNameOrCode);
bind('roomName','input',()=>{clearInvalid('roomName');updateRoleAvailability();});
bind('copyRoomLink','click',copyRoomLink);
bind('chatTab','click',()=>selectFeedTab('chat'));
bind('historyTab','click',()=>selectFeedTab('history'));
bind('downloadHistory','click',downloadHistory);
bind('chatForm','submit',submitComment);
bind('avatarType','change',()=>{const managed=$('avatarType').value==='managed';if(!managed){managedAvatar=null;managedName=null;}$('name').disabled=managed;updateAvatarConfigurationVisibility();updateAvatarPreview();});
bind('name','input',updateLandingAvatarPreview);
bind('refreshRooms','click',loadRooms);
bind('roomList','click',event=>{const button=event.target.closest('[data-join]');if(button)enter(`/api/rooms/${encodeURIComponent(button.dataset.join)}/participants`,button.dataset.role);});
bind('participants','click',async event=>{const button=event.target.closest('[data-transfer-leader]');if(!button||!session)return;const participant=session.state.participants.find(item=>item.id===button.dataset.transferLeader);if(!participant)return;const en=$('uiLanguage').value==='en';if(!window.confirm(en?`Transfer room leadership to ${participant.displayName}?`:`Anführerrolle an ${participant.displayName} übertragen?`))return;try{session={...session,state:await call(`/api/rooms/${session.roomCode}/leader`,{method:'POST',body:JSON.stringify({participantId:participant.id})},session)};show(session.state);}catch(e){fail(e);}});
document.addEventListener('click',event=>{document.querySelectorAll('.participant-details[open]').forEach(detail=>{if(!detail.contains(event.target))detail.removeAttribute('open');});});
document.addEventListener('keydown',event=>{if(event.key==='Escape')document.querySelectorAll('.participant-details[open]').forEach(detail=>detail.removeAttribute('open'));});
window.addEventListener('resize',syncFeedHeight);
bind('roll','click',async()=>{const current=session;try{session={...current,state:await call(`/api/rooms/${current.roomCode}/roll`,{method:'POST'},current)};show(session.state);}catch(e){fail(e);}});
bind('leave','click',async()=>{const current=session;stopPolling();try{await call(`/api/rooms/${current.roomCode}/leave`,{method:'POST'},current);}catch(e){if(e.status!==401&&e.status!==410){fail(e);return;}}finally{session=null;showLanding();}});
bind('clearLocalData','click',()=>{const en=$('uiLanguage').value==='en';if(!window.confirm(en?'Delete this application’s local data? The room on the server will remain.':'Lokale Daten dieser Anwendung löschen? Der Raum auf dem Server bleibt bestehen.'))return;stopPolling();for(const key of Object.keys(localStorage))if(key.startsWith('klingon-'))localStorage.removeItem(key);session=null;savedGravatarHash=null;managedAvatar=null;managedName=null;fillProfile({});$('name').disabled=false;$('rememberProfile').checked=false;$('piqadDecoration').checked=false;renderPiqadDecoration();showLanding();});
bind('rememberProfile','change',async()=>{if(!$('rememberProfile').checked){localStorage.removeItem(PROFILE_KEY);return;}saveProfile(await profile());});
$('uiLanguage').value=localStorage.getItem(UI_LANGUAGE_KEY)==='en'?'en':'de';
$('uiLanguage').onchange=event=>{localStorage.setItem(UI_LANGUAGE_KEY,event.target.value);applyUiLanguage();applyAvatarLanguage();applyCommentColorLanguage();applyAvatarOptions();applyProfileHints();applyAvatarColorLanguage();updateAvatarConfigurationVisibility();loadRooms();if(session)show(session.state);};
$('piqadDecoration').onchange=event=>{localStorage.setItem(PIQAD_KEY,event.target.checked?'1':'0');renderPiqadDecoration();};
async function claimManagedAvatar() { const params=new URLSearchParams(location.hash.slice(1)); const id=params.get('managed'); const claim=params.get('claim'); if(!id||!claim)return; try { const result=await call(`/api/managed/${encodeURIComponent(id)}/claim`,{method:'POST',body:JSON.stringify({claimCode:claim})},null); fillProfile(result.profile); $('rememberProfile').checked=true; localStorage.setItem(PROFILE_KEY,JSON.stringify(result.profile)); $('extraProfile').open=false; history.replaceState(null,'',location.pathname+location.search); setError('Managed-Avatar wurde übernommen.'); } catch(e) { setError(errorText(e)); } }
ensureAvatarControls();const storedProfile=readStoredProfile();if(storedProfile){fillProfile(storedProfile);$('rememberProfile').checked=true;$('extraProfile').open=false;}['initials','initialsFont','initialsColor','avatarMotif','avatarBackground','avatarDecoration','avatarDecorationPosition'].forEach(id=>$(id)?.addEventListener('input',updateAvatarPreview));['initialsFont','initialsColor','avatarMotif','avatarBackground','avatarDecoration','avatarDecorationPosition'].forEach(id=>$(id)?.addEventListener('change',updateAvatarPreview));$('gravatarEmail')?.addEventListener('input',async event=>{savedGravatarHash=event.target.value.trim()?await gravatarHash(event.target.value):null;updateAvatarPreview();});updateAvatarPreview();
const storedPiqad=localStorage.getItem(PIQAD_KEY)==='1';$('avatarMotif')?.addEventListener('change',updateAvatarPreview);$('piqadDecoration').checked=storedPiqad;renderPiqadDecoration();
if($('appRevision'))$('appRevision').textContent=window.APP_REVISION||'unbekannt';
startRoomListPolling();claimManagedAvatar();
ensureCommentColorPicker();applyUiLanguage();applyAvatarLanguage();applyCommentColorLanguage();applyAvatarOptions();applyProfileHints();applyAvatarColorLanguage();updateAvatarConfigurationVisibility();
prepareRoomLink();
ensureRoomControls();
updateRoleAvailability();

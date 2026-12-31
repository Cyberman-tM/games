// Admin page. Names come from players, so they are only ever set as text and never as HTML.

const $ = id => document.getElementById(id);
const gameNames = {scrabble: 'Scrabble', dice: 'Scrabble Dice', boggle: 'Boggle'};
const statusNames = {waiting: 'wartet auf Start', active: 'Partie läuft', ended: 'Partie beendet'};
const errorTexts = {
  login_failed: 'Die Anmeldung bei GitHub hat nicht geklappt. Bitte versuche es noch einmal.',
  login_not_configured: 'Die Anmeldung ist in Azure noch nicht eingerichtet.',
  not_admin: 'Dieses GitHub-Konto ist nicht als Administrator eingetragen.',
  github_user_invalid: 'Das ist kein gültiger GitHub-Name.',
  github_user_not_found: 'Diesen Benutzer gibt es auf GitHub nicht.',
  github_unavailable: 'GitHub ist gerade nicht erreichbar.',
  main_admin_fixed: 'Der Hauptadministrator lässt sich nur in Azure ändern.',
  comment_invalid: 'Die Nachricht muss 1 bis 500 Zeichen lang sein.',
  html_not_allowed: 'Text darf kein HTML enthalten, also kein „<“ direkt vor einem Buchstaben.',
  comments_unavailable: 'Der Chat ist momentan nicht verfügbar.',
  room_not_found: 'Diesen Raum gibt es nicht mehr. Bitte aktualisiere die Liste.',
  spectator_limit_invalid: 'Die Höchstzahl der Zuschauer muss zwischen 0 und 100 liegen.',
  version_conflict: 'Im Raum ist gerade viel los. Bitte sende die Nachricht noch einmal.',
  managed_name_invalid: 'Der Name muss 1 bis 20 Zeichen lang sein.',
  managed_avatar_not_found: 'Diesen Avatar gibt es nicht mehr. Bitte aktualisiere die Seite.',
  name_blocked: 'Dieser Name ist gesperrt oder gehört schon zu einem anderen Managed Avatar.',
  motif_name_invalid: 'Die Namen des Motivs müssen 1 bis 40 Zeichen lang sein.',
  motif_not_found: 'Dieses Motiv gibt es nicht mehr. Bitte aktualisiere die Seite.',
  image_invalid: 'Dieses Bild kann der Server nicht annehmen.',
  images_unavailable: 'Der Speicher nimmt keine Bilder an. Ist in Azure der öffentliche Zugriff auf Blobs erlaubt?',
  picture_unreadable: 'Diese Datei lässt sich nicht als Bild öffnen.',
  picture_not_transparent: 'Ein einfärbbares Motiv braucht einen transparenten Hintergrund. '
    + 'Wähle sonst „Feste Farben behalten“.',
  too_many_requests:'Zu viele Anfragen. Bitte warte ein paar Sekunden.'
};

function showMessage(text, isError = false) {
  $('message').textContent = text;
  $('message').classList.toggle('error', isError);
}

function showError(error) {
  showMessage(errorTexts[error.message] ?? 'Die Anfrage konnte nicht verarbeitet werden.', true);
}

function showLogin() {
  $('loginArea').hidden = false;
  $('adminArea').hidden = true;
  $('account').hidden = true;
  clearClaimLink();
}

async function call(path, method = 'GET', body = null) {
  const response = await fetch(`/api/manage/${path}`, {
    method,
    cache: 'no-store',
    headers: body ? {'content-type': 'application/json'} : {},
    body: body ? JSON.stringify(body) : null
  });
  const data = await response.json().catch(() => ({}));
  if (response.ok) return data;
  const error = new Error(data.error ?? `http_${response.status}`);
  error.status = response.status;
  throw error;
}

function element(tag, text = '', className = '') {
  const result = document.createElement(tag);
  result.textContent = text;
  result.className = className;
  return result;
}

function duration(minutes) {
  if (minutes < 1) return 'weniger als 1 Minute';
  if (minutes < 60) return minutes === 1 ? '1 Minute' : `${minutes} Minuten`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return hours === 1 ? '1 Stunde' : `${hours} Stunden`;
  return `${Math.floor(hours / 24)} Tagen`;
}

function since(time) {
  if (!time) return 'unbekannt';
  return `vor ${duration(Math.floor((Date.now() - new Date(time)) / 60000))}`;
}

function participantText(participant) {
  const notes = [];
  if (participant.isLeader) notes.push('Spielführer');
  if (participant.role === 'spectator') notes.push('Zuschauer');
  if (participant.isNpc) notes.push('NPC');
  else notes.push(participant.online ? 'online' : `offline, zuletzt ${since(participant.lastSeen)}`);
  return `${participant.displayName} (${notes.join(', ')})`;
}

function actionButton(text, label, action) {
  const button = element('button', text);
  button.type = 'button';
  button.setAttribute('aria-label', label);
  button.addEventListener('click', () => run(button, action));
  return button;
}

function messageForm(room) {
  const form = element('form', '', 'input-row');
  const input = element('input');
  input.maxLength = 500;
  input.required = true;
  input.autocomplete = 'off';
  input.placeholder = 'Nachricht an den Raum';
  input.setAttribute('aria-label', `Nachricht an Raum ${room.roomName}`);
  const button = element('button', 'Senden');
  form.append(input, button);
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (button.disabled) return;
    run(button, async () => {
      await call(`rooms/${encodeURIComponent(room.roomCode)}/message`, 'POST', {text: input.value});
      input.value = '';
      showMessage(`Nachricht an Raum „${room.roomName}“ gesendet.`);
    });
  });
  return form;
}

// name: the room with its code, as shown in messages.
function spectatorLimitForm(room, name) {
  const form = element('form', '', 'input-row spectator-limit');
  const label = element('label', 'Zuschauer höchstens');
  const input = element('input');
  input.type = 'number';
  input.min = 0;
  input.max = 100;
  input.required = true;
  input.value = room.maxSpectators;
  label.append(input);
  const button = element('button', 'Ändern', 'secondary');
  button.setAttribute('aria-label', `Höchstzahl der Zuschauer in Raum ${name} ändern`);
  form.append(label, button);
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (button.disabled) return;
    run(button, async () => {
      const maxSpectators = input.valueAsNumber;
      show(await call(`rooms/${encodeURIComponent(room.roomCode)}/spectators`, 'POST', {maxSpectators}));
      showMessage(`Raum ${name} erlaubt jetzt höchstens ${maxSpectators} Zuschauer.`);
    });
  });
  return form;
}

function roomEntry(room) {
  const details = element('div', '', 'details');
  const game = gameNames[room.gameKey] ?? room.gameKey ?? 'Spiel unbekannt';
  details.append(
    element('strong', `${room.roomName} · ${room.roomCode}${room.isPrivate ? ' · privat' : ''}`),
    element('p', `${game}, ${statusNames[room.gameStatus] ?? room.gameStatus}`),
    element('p', `Erstellt ${since(room.createdAt)}, letzte Aktivität ${since(room.lastActivityAt)}`),
    element('p', room.participants.map(participantText).join(' · ') || 'Niemand im Raum')
  );
  // Several rooms can have the same name.
  const name = `„${room.roomName}“ (${room.roomCode})`;
  const path = `rooms/${encodeURIComponent(room.roomCode)}`;
  const visibility = room.isPrivate ? 'öffentlich' : 'privat';
  const visibilityButton = actionButton(
    room.isPrivate ? 'Öffentlich machen' : 'Privat machen',
    `Raum ${name} ${visibility} machen`,
    async () => {
      show(await call(`${path}/visibility`, 'POST', {isPrivate: !room.isPrivate}));
      showMessage(`Raum ${name} ist jetzt ${visibility}.`);
    }
  );
  const closeButton = actionButton('Schließen', `Raum ${name} schließen`, async () => {
    if (!window.confirm(`Raum ${name} schließen? Spielverlauf und Chat werden gelöscht.`)) return;
    show(await call(`${path}/close`, 'POST'));
    showMessage(`Raum ${name} ist geschlossen.`);
  });
  const entry = element('li');
  entry.append(details, visibilityButton, closeButton, spectatorLimitForm(room, name), messageForm(room));
  return entry;
}

function adminEntry(admin, me) {
  const isMe = admin.id === me.id;
  const details = element('div', '', 'details');
  details.append(
    element('strong', isMe ? `${admin.login} (du)` : admin.login),
    element('p', admin.addedBy ? `Eingetragen von ${admin.addedBy}` : '')
  );
  const entry = element('li');
  entry.append(details, actionButton('Entfernen', `${admin.login} entfernen`, async () => {
    const question = isMe
      ? 'Dich selbst als Administrator entfernen? Du wirst sofort abgemeldet.'
      : `${admin.login} als Administrator entfernen?`;
    if (!window.confirm(question)) return;
    show(await call(`admins/${admin.id}`, 'DELETE'));
    showMessage(`${admin.login} ist kein Administrator mehr.`);
  }));
  return entry;
}

function mainAdminEntry(mainAdminId, me) {
  const entry = element('li');
  const details = element('div', '', 'details');
  details.append(
    element('strong', mainAdminId === me.id ? `${me.login} (du)` : 'Hauptadministrator'),
    element('p', 'In Azure eingetragen, hier nicht änderbar')
  );
  entry.append(details);
  return entry;
}

function show(overview) {
  const {me, mainAdminId, rooms, admins, inactiveRoomMinutes} = overview;
  $('loginArea').hidden = true;
  $('adminArea').hidden = false;
  $('account').hidden = false;
  $('accountName').textContent = me.login;
  $('inactiveTime').textContent = duration(inactiveRoomMinutes);
  $('roomCount').textContent = rooms.length;
  $('rooms').replaceChildren(...(rooms.length ? rooms.map(roomEntry) : [element('li', 'Keine offenen Räume')]));
  $('admins').replaceChildren(
    mainAdminEntry(mainAdminId, me),
    ...admins.map(admin => adminEntry(admin, me))
  );
  showImages(overview);
}

// Runs an action once at a time and shows what went wrong.
async function run(button, action) {
  button.disabled = true;
  showMessage('');
  try {
    await action();
  } catch (error) {
    if (error.status === 401) {
      showLogin();
      showMessage('Bitte melde dich an.');
    } else showError(error);
  } finally {
    button.disabled = false;
  }
}

async function start() {
  startImages();
  $('refresh').addEventListener('click', () => run($('refresh'), async () => show(await call('overview'))));
  $('logout').addEventListener('click', () => run($('logout'), async () => {
    await call('logout', 'POST');
    showLogin();
    showMessage('Du bist abgemeldet.');
  }));
  $('addAdmin').addEventListener('submit', event => {
    event.preventDefault();
    run(event.submitter ?? $('addAdmin').querySelector('button'), async () => {
      const login = $('login').value.trim();
      show(await call('admins', 'POST', {login}));
      $('login').value = '';
      showMessage(`${login} ist jetzt Administrator.`);
    });
  });

  // The error of a failed login stands in the address once.
  const loginError = new URLSearchParams(location.search).get('error');
  if (loginError) history.replaceState(null, '', location.pathname);
  try {
    show(await call('overview'));
  } catch (error) {
    showLogin();
    if (loginError) showError(new Error(loginError));
    else if (error.status !== 401) showError(error);
  }
}

start();

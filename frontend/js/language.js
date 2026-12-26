// Switches the texts of existing elements between German and English.

function setLabelText(id, text) {
  const field = $(id);
  const label = field?.closest('label');
  const node = [...(label?.childNodes || [])].find(child =>
    child.nodeType === Node.TEXT_NODE && child.textContent.trim());
  if (node) node.textContent = `${text} `;
}

function setCheckText(id, text) {
  const input = $(id);
  const label = input?.closest('label');
  const node = [...(label?.childNodes || [])].find(child =>
    child.nodeType === Node.TEXT_NODE && child.textContent.trim());
  if (node) node.textContent = ` ${text} `;
}

function updatePageNavigation() {
  const inRoom = !$('room').hidden;
  document.title = inRoom ? 'tlhIngan Quj wIQuj' : 'tlhIngan Quj';
  const guide = $('howToPlayLink');
  guide.href = inRoom ? 'how-to-play.html?from=room' : 'how-to-play.html';
  if (inRoom) guide.target = '_blank';
  else guide.removeAttribute('target');
}

function applyStaticLanguage() {
  const subtitle = document.querySelector('.subtitle');
  if (subtitle) subtitle.firstChild.textContent = uiText('Gemeinsam spielen. ', 'Play together. ');
  const revision = document.querySelector('.revision');
  if (revision) revision.firstChild.textContent = uiText('Revision: ', 'Revision: ');
  const local = document.querySelector('main>details');
  if (local) {
    local.querySelector('summary').textContent = uiText('Lokale Daten', 'Local data');
    local.querySelector('p').textContent = uiText(
      'Nur lokale Daten dieser Anwendung werden gelöscht. Räume auf dem Server bleiben bestehen.',
      'Only this application’s local data is deleted. Rooms on the server remain.'
    );
    local.querySelector('button').textContent = uiText('Lokale Daten löschen', 'Delete local data');
  }
  $('privacyLink').textContent = uiText('Datenschutz und gespeicherte Daten', 'Privacy and stored data');
  $('howToPlayLink').textContent = uiText('Spielanleitung', 'How to play');
  updatePageNavigation();
}

function applyUiLanguage() {
  document.documentElement.lang = $('uiLanguage').value;
  applyStaticLanguage();
  setLabelText('name', uiText('Spielername', 'Player name'));
  setLabelText('uiLanguage', uiText('UI-Sprache', 'UI language'));
  setLabelText('playerLanguage', uiText('Kommunikationssprache', 'Communication language'));
  applyRoomEntryLanguage();
  $('leave').textContent = uiText('Raum verlassen', 'Leave room');
  $('copyRoomLink').textContent = uiText('Raumcode kopieren', 'Copy room code');
  feedTabLabel('chatTab', uiText('Chat', 'Chat'));
  feedTabLabel('historyTab', uiText('Historie', 'History'));
  $('downloadHistory').textContent = uiText('Historie herunterladen', 'Download history');
  $('chatInput').placeholder = uiText('Nachricht eingeben', 'Enter message');
  const extraSummary = $('extraProfile')?.querySelector('summary');
  if (extraSummary) extraSummary.textContent = uiText('Weitere Profildaten', 'Additional profile data');
  applyGeneratedLanguage();
  renderConnection();
  renderLandingChangelog();
}

function applyRoomEntryLanguage() {
  $('joinRoomHeading').textContent = uiText('Bestehendem Raum beitreten', 'Join an existing room');
  $('createRoomHeading').textContent = uiText('Neuen Raum erstellen', 'Create a new room');
  setLabelText('joinRoomCode', uiText('Raumcode oder Name', 'Room code or name'));
  setLabelText('joinRoomRole', uiText('Rolle', 'Role'));
  setLabelText('roomName', uiText('Raumname (optional)', 'Room name (optional)'));
  setLabelText('rulesCode', uiText('Regelcode', 'Rules code'));
  $('joinRoomRole').options[0].textContent = uiText('Spieler', 'Player');
  $('joinRoomRole').options[1].textContent = uiText('Zuschauer', 'Spectator');
  $('joinRoomCode').placeholder = uiText('z. B. 75QBA5', 'e.g. 75QBA5');
  $('roomName').placeholder = uiText('z. B. Abendrunde', 'e.g. Game night');
  $('joinRoomButton').textContent = uiText('Beitreten', 'Join');
  $('createRoomButton').textContent = uiText('Raum erstellen', 'Create room');
  $('refreshRooms').textContent = uiText('Aktualisieren', 'Refresh');
}

function applyGeneratedLanguage() {
  const text = (element, de, english) => {if (element) element.textContent = uiText(de, english);};
  text($('checkTurn'), 'Zug prüfen', 'Check move');
  text($('endTurn'), 'Zug beenden', 'End turn');
  if (session?.state?.gameKey === 'dice') text($('startRound'), 'Partie starten', 'Start game');
  else text($('startRound'), 'Runde starten', 'Start round');
  text($('endGame'), 'Partie beenden', 'End game');
  text($('leaderActions')?.querySelector('h2'), 'Spielführung', 'Game management');
  text($('addNpc'), 'NPC hinzufügen', 'Add NPC');
  if (session?.state?.starter) text($('setStarter'), 'Starterstein ändern', 'Change starter tile');
  else text($('setStarter'), 'Starterstein setzen', 'Set starter tile');
  text($('roomCodeLabel'), 'Raumcode:', 'Room code:');
  text($('rulesCodeLabel'), 'Regelcode:', 'Rules code:');
  updateRulesToggleLabel();
  $('roomFeed')?.setAttribute('aria-label', uiText('Chat und Historie', 'Chat and history'));
  text($('chatForm')?.querySelector('button'), 'Senden', 'Send');
  text(document.querySelector('label[for="chatInput"]'), 'Nachricht', 'Message');
  text(document.querySelector('label[for="rackSort"]'), 'Hand sortieren', 'Sort hand');
  const rack = $('rackSort');
  if (rack) {
    const labels = uiText([
      'Eigene Reihenfolge',
      'Nach Punktewert',
      'Alphabetisch'
    ], ['Original order', 'By point value', 'Alphabetically']);
    [...rack.options].forEach((option, index) => {option.textContent = labels[index];});
  }
  const move = $('moveMessage');
  if (move) move.placeholder = uiText('Zugmeldung', 'Move message');
  const tileRack = document.querySelector('.tile-rack');
  const rackLabel = session?.state?.gameKey === 'dice'
    ? uiText('Eigene Würfel', 'Own dice')
    : uiText('Eigene Spielsteine', 'Own tiles');
  tileRack?.setAttribute('aria-label', rackLabel);
  const rackHeading = tileRack?.querySelector('h2');
  if (rackHeading) rackHeading.textContent = rackLabel;
  document.querySelectorAll('.board-row').forEach((row, index) =>
    row.setAttribute('aria-label', uiText(`Brettreihe ${index + 1}`, `Board row ${index + 1}`)));
  document.querySelectorAll('.rack-tile').forEach(updateTileLabel);
  text($('appRevision'), window.APP_REVISION || 'unbekannt', window.APP_REVISION || 'unknown');

  const rulesPanel = $('rulesPanel');
  rulesPanel?.setAttribute('aria-label', uiText('Regeln', 'Rules'));
  text(rulesPanel?.querySelector('.rules-panel-header h2'), 'Regeln', 'Rules');
  $('closeRulesInfo')?.setAttribute('aria-label', uiText('Regelhinweis schließen', 'Close rule information'));
  text(rulesPanel?.querySelector('label[for="rulesCodeEditor"]'), 'Regelcode', 'Rules code');
  text($('applyRulesCode'), 'Übernehmen', 'Apply');
}

function applyAvatarLanguage() {
  $('initials').placeholder = uiText('z. B. tlhngch', 'e.g. tlhngch');
  $('gravatarEmail').placeholder = uiText('wird nicht gespeichert', 'not stored');
  if ($('initialsColor')) $('initialsColor').title = uiText('Farbe der Initialen', 'Initials color');
  $('landingAvatarPreview')?.setAttribute('aria-label', uiText('Avatar-Vorschau', 'Avatar preview'));
  const summary = $('avatarCustomize')?.querySelector('summary');
  if (summary) summary.textContent = uiText('Avatar anpassen', 'Customize avatar');
  setLabelText('avatarType', uiText('Avatar', 'Avatar'));
  setLabelText('initials', uiText('Initialen', 'Initials'));
  setLabelText('initialsFont', uiText('Schrift', 'Font'));
  setLabelText('initialsColor', uiText('Schriftfarbe', 'Text color'));
  setLabelText('avatarMotif', uiText('Motiv', 'Motif'));
  setLabelText('avatarBackground', uiText('Hintergrundfarbe', 'Background color'));
  setLabelText('avatarDecoration', uiText('Dekoration', 'Decoration'));
  setLabelText('avatarDecorationPosition', uiText('Deko-Position', 'Decoration position'));
  setLabelText('gravatarEmail', uiText('Gravatar-E-Mail', 'Gravatar email'));
  setLabelText('discord', uiText('Discord-Link', 'Discord link'));
  setLabelText('color', uiText('Kommentarfarbe', 'Comment color'));
  setLabelText('country', uiText('Land', 'Country'));
  setCheckText(
    'rememberProfile',
    uiText('Profildaten in diesem Browser merken', 'Remember profile data in this browser')
  );
  setCheckText('piqadDecoration', uiText('Dekorative pIqaD-Schrift verwenden', 'Use decorative pIqaD font'));
  const hint = $('extraProfile')?.querySelector('p.hint');
  if (hint)
    hint.textContent = uiText(
      'Gravatar-E-Mail wird nur im Browser in eine Bild-ID umgewandelt. Initialen und Dekoration werden aus kontrollierten Bausteinen zusammengesetzt. Managed Avatare werden über einen privaten Claim-Link übernommen.',
      'Gravatar email is converted to an image ID only in this browser. Initials and decoration use controlled components. Managed avatars are imported through a private claim link.'
    );
}

function applyAvatarOptions() {
  const options = {
    avatarType: uiText([
      'Kein Avatar',
      'Initialen',
      'Motiv',
      'Gravatar',
      'Managed Avatar'
    ], ['No avatar', 'Initials', 'Motif', 'Gravatar', 'Managed avatar']),
    initialsFont: ['Normal', 'Lexend', 'pIqaD'],
    avatarMotif: uiText([
      'Trefoil',
      'Bird of Prey',
      'Faust',
      'Buch',
      'Würfel',
      'Bat’leth'
    ], ['Trefoil', 'Bird of Prey', 'Fist', 'Book', 'Dice', 'Bat’leth']),
    avatarBackground: uiText(['Stahl', 'Karmesin', 'Gold', 'Dunkel'], ['Steel', 'Crimson', 'Gold', 'Dark'])
  };
  for (const [id, texts] of Object.entries(options)) {
    const select = $(id);
    if (!select) continue;
    const values = id === 'avatarMotif' ? ['trefoil', 'bop', 'fist', 'book', 'dice', 'batleth'] : null;
    const current = select.value;
    select.replaceChildren(...texts.map((text, index) => {
      const option = document.createElement('option');
      option.value = values ? values[index] : select.options[index]?.value || '';
      option.textContent = text;
      return option;
    }));
    if (id === 'avatarBackground' && /^#[0-9a-f]{6}$/i.test(current)) {
      const option = document.createElement('option');
      option.value = current;
      option.textContent = uiText('Eigene Farbe', 'Custom color');
      option.hidden = true;
      select.append(option);
    }
    if ([...select.options].some(option => option.value === current)) select.value = current;
  }
  const select = $('avatarBackground');
  if (select && !select.querySelector('option[value="military"]')) {
    const option = new Option(uiText('Militärgrün', 'Military green'), 'military');
    select.append(option);
  }
  ensureMilitaryPreset();
}

function applyProfileHints() {
  const hint = $('rememberProfile')?.closest('label')?.querySelector('.hint');
  if (hint)
    hint.textContent = uiText(
      '(Der Raumzugang wird nicht dauerhaft gespeichert)',
      '(Room access is not saved permanently)'
    );
}

function applyCommentColorLanguage() {
  setCheckText('colorEnabled', uiText('Kommentarfarbe verwenden', 'Use comment color'));
}

function applyAvatarColorLanguage() {
  const panel = $('avatarColorPicker')?.closest('.avatar-colors');
  if (!panel) return;
  panel.querySelector('.avatar-color-label').textContent = uiText('Avatar-Farben', 'Avatar colors');
  panel.querySelector('[data-avatar-preset="steel"]').textContent = uiText('Stahl', 'Steel');
  panel.querySelector('[data-avatar-preset="crimson"]').textContent = uiText('Karmesin', 'Crimson');
  panel.querySelector('[data-avatar-preset="gold"]').textContent = uiText('Gold', 'Gold');
  panel.querySelector('[data-avatar-preset="void"]').textContent = uiText('Dunkel', 'Dark');
  panel.querySelector('[data-avatar-color-target="background"]').textContent = uiText('Hintergrund ändern', 'Change background');
  panel.querySelector('[data-avatar-color-target="foreground"]').textContent = uiText('Vordergrund ändern', 'Change foreground');
  $('avatarColorBackgroundPreview')?.setAttribute('aria-label', uiText('Hintergrundfarbe', 'Background color'));
  $('avatarColorTextPreview')?.setAttribute('aria-label', uiText('Vordergrundfarbe', 'Foreground color'));
  $('avatarColorPicker').setAttribute('aria-label', uiText('Avatarfarbe wählen', 'Choose avatar color'));
  updateAvatarColorControls();
}

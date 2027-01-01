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
  $('tutorialButton').hidden = !$('room').hidden; // The tour needs the room view for itself.
  updatePageTitle();
}

function applyStaticLanguage() {
  const subtitle = document.querySelector('.subtitle');
  if (subtitle) subtitle.firstChild.textContent = uiText('Gemeinsam spielen. ', 'Play together. ');
  const revision = document.querySelector('.revision');
  if (revision) revision.firstChild.textContent = uiText('Revision: ', 'Revision: ');
  $('privacyLink').textContent = uiText('Datenschutz und gespeicherte Daten', 'Privacy and stored data');
  $('howToPlayLink').textContent = uiText('Spielanleitung', 'How to play');
  applyTutorialLanguage();
  updatePageNavigation();
}

function applyUiLanguage() {
  document.documentElement.lang = $('uiLanguage').value;
  applyStaticLanguage();
  setLabelText('name', uiText('Spielername', 'Player name'));
  setLabelText('uiLanguage', uiText('UI-Sprache', 'UI language'));
  setLabelText('playerLanguage', uiText('Kommunikationssprache', 'Communication language'));
  applyRoomEntryLanguage();
  applyReplayLanguage();
  $('copyRoomLink').textContent = uiText('Raumcode kopieren', 'Copy room code');
  feedTabLabel('chatTab', uiText('Chat', 'Chat'));
  feedTabLabel('historyTab', uiText('Historie', 'History'));
  $('downloadGame').textContent = uiText('Partie herunterladen', 'Download game');
  $('chatInput').placeholder = uiText('Nachricht eingeben', 'Enter message');
  const extraSummary = $('extraProfile')?.querySelector('summary');
  if (extraSummary) extraSummary.textContent = uiText('Avatar, Farbe und Land', 'Avatar, color and country');
  applyGeneratedLanguage();
  renderConnection();
  renderLandingChangelog();
}

function applyRoomEntryLanguage() {
  $('joinRoomHeading').textContent = uiText('Bestehendem Raum beitreten', 'Join an existing room');
  setLabelText('joinRoomCode', uiText('Raumcode oder Name', 'Room code or name'));
  setLabelText('joinRoomRole', uiText('Rolle', 'Role'));
  $('joinRoomRole').options[0].textContent = uiText('Spieler', 'Player');
  $('joinRoomRole').options[1].textContent = uiText('Zuschauer', 'Spectator');
  $('joinRoomCode').placeholder = uiText('z. B. 75QBA5', 'e.g. 75QBA5');
  $('joinRoomButton').textContent = uiText('Beitreten', 'Join');
  $('refreshRooms').textContent = uiText('Aktualisieren', 'Refresh');
  applyCreateRoomLanguage();
}

function applyGeneratedLanguage() {
  const text = (element, de, english) => {if (element) element.textContent = uiText(de, english);};
  applyTurnActionLanguage();
  text($('roomCodeLabel'), 'Raumcode:', 'Room code:');
  text($('rulesCodeLabel'), 'Regelcode:', 'Rules code:');
  const qrLabel = uiText('QR-Code für den Raum anzeigen', 'Show QR code for the room');
  $('showRoomQr').title = qrLabel;
  $('showRoomQr').setAttribute('aria-label', qrLabel);
  updateRulesToggleLabel();
  $('roomFeed')?.setAttribute('aria-label', uiText('Chat und Historie', 'Chat and history'));
  text($('chatForm')?.querySelector('button'), 'Senden', 'Send');
  text($('closeAdminNotice'), 'Verstanden', 'Got it');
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
  if (move) {
    move.placeholder = session?.state?.gameKey === 'boggle'
      ? uiText('Meldungen', 'Messages')
      : uiText('Zugmeldung', 'Move message');
    move.setAttribute('aria-label', move.placeholder);
  }
  const tileRack = document.querySelector('.tile-rack');
  let rackLabel = {
    dice: uiText('Eigene Würfel', 'Own dice'),
    boggle: uiText('Eigene Worte', 'Own words')
  }[session?.state?.gameKey] ?? uiText('Eigene Spielsteine', 'Own tiles');
  if (replayRunning()) rackLabel = session.handOwner
    ? uiText(`Hand von ${session.handOwner}`, `Hand of ${session.handOwner}`)
    : uiText('Gerade ist niemand am Zug', 'It is nobody’s turn right now');
  tileRack?.setAttribute('aria-label', rackLabel);
  const rackHeading = tileRack?.querySelector('h2');
  if (rackHeading) rackHeading.textContent = rackLabel;
  document.querySelectorAll('.rack-tile').forEach(updateTileLabel);
  updateBoardKeys();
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
  $('landingAvatarPreview')?.setAttribute('aria-label', uiText('Avatar ändern', 'Change avatar'));
  const summary = $('avatarCustomize')?.querySelector('summary');
  if (summary) summary.textContent = uiText('Avatar anpassen', 'Customize avatar');
  setLabelText('avatarType', uiText('Avatar', 'Avatar'));
  setLabelText('initials', uiText('Initialen', 'Initials'));
  setLabelText('initialsFont', uiText('Schrift', 'Font'));
  setLabelText('initialsColor', uiText('Schriftfarbe', 'Text color'));
  setLabelText('avatarMotif', uiText('Motiv', 'Motif'));
  setLabelText('avatarBackground', uiText('Hintergrundfarbe', 'Background color'));
  setLabelText('gravatarEmail', uiText('Gravatar-E-Mail', 'Gravatar email'));
  setLabelText('discord', uiText('Discord-Link (noch ohne Funktion)', 'Discord link (not in use yet)'));
  setLabelText('country', uiText('Land', 'Country'));
  applyCountryLanguage();
  setCheckText(
    'rememberProfile',
    uiText('Profildaten in diesem Browser merken', 'Remember profile data in this browser')
  );
  setCheckText('piqadDecoration', uiText('Dekorative pIqaD-Schrift verwenden', 'Use decorative pIqaD font'));
  setCheckText('turnSound', uiText(
    'Leiser Ton, wenn ich am Zug bin und der Tab im Hintergrund ist',
    'Soft sound when it’s my turn and the tab is in the background'
  ));
}

function applyAvatarOptions() {
  const options = {
    initialsFont: ['Normal', 'Lexend', 'pIqaD'],
    avatarBackground: uiText(
      ['Stahl', 'Karmesin', 'Gold', 'Dunkel', 'Militärgrün'],
      ['Steel', 'Crimson', 'Gold', 'Dark', 'Military green']
    )
  };
  for (const [id, texts] of Object.entries(options)) {
    const select = $(id);
    if (!select) continue;
    const current = select.value;
    select.replaceChildren(...texts.map((text, index) => {
      const option = document.createElement('option');
      option.value = select.options[index]?.value || '';
      option.textContent = text;
      if (text === 'pIqaD') option.lang = 'tlh';
      return option;
    }));
    if (id === 'avatarBackground') selectAvatarBackground(current);
    else select.value = current;
  }
  renderAvatarTypes();
  renderMotifOptions();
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
  $('commentColorLegend').textContent = uiText('Kommentarfarbe', 'Comment color');
  setCheckText('colorEnabled', uiText('Farbe verwenden', 'Use color'));
}

function applyAvatarColorLanguage() {
  const panel = $('avatarColorPicker')?.closest('.avatar-colors');
  if (!panel) return;
  panel.querySelector('.avatar-color-label').textContent = uiText('Avatar-Farben', 'Avatar colors');
  panel.querySelector('[data-avatar-preset="steel"]').textContent = uiText('Stahl', 'Steel');
  panel.querySelector('[data-avatar-preset="crimson"]').textContent = uiText('Karmesin', 'Crimson');
  panel.querySelector('[data-avatar-preset="gold"]').textContent = uiText('Gold', 'Gold');
  panel.querySelector('[data-avatar-preset="void"]').textContent = uiText('Dunkel', 'Dark');
  panel.querySelector('[data-avatar-color-target="background"]').textContent =
    uiText('Hintergrund ändern', 'Change background');
  panel.querySelector('[data-avatar-color-target="foreground"]').textContent =
    uiText('Vordergrund ändern', 'Change foreground');
  $('avatarColorBackgroundPreview')?.setAttribute('aria-label', uiText('Hintergrundfarbe', 'Background color'));
  $('avatarColorTextPreview')?.setAttribute('aria-label', uiText('Vordergrundfarbe', 'Foreground color'));
  $('avatarColorPicker').setAttribute('aria-label', uiText('Avatarfarbe wählen', 'Choose avatar color'));
  updateAvatarColorControls();
}

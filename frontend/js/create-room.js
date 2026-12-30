// Landing page: the form for a new room.

const codeChoice = 'code'; // Entry in the rules selection next to the presets.

function gameKeyOfRules(decoded) {
  return Object.keys(gameCatalog).find(key => gameCatalog[key].id === decoded?.gameId) ?? null;
}

function applyCreateRoomLanguage() {
  $('createRoomHeading').textContent = uiText('Neuen Raum erstellen', 'Create a new room');
  setLabelText('roomName', uiText('Raumname (optional)', 'Room name (optional)'));
  $('roomName').placeholder = uiText('z. B. Abendrunde', 'e.g. Game night');
  setLabelText('createRules', uiText('Regeln', 'Rules'));
  setLabelText('createGame', uiText('Spiel', 'Game'));
  setLabelText('rulesCode', uiText('Regelcode', 'Rules code'));
  setCheckText('createPrivate', uiText(
    'Privater Raum – nur mit Link oder Raumcode',
    'Private room – only with the link or room code'
  ));
  $('createRoomButton').textContent = uiText('Raum erstellen', 'Create room');
  $('createRoomHint').textContent = uiText(
    'Die Regeln kannst du im Raum noch ändern.',
    'You can still change the rules in the room.'
  );
  const rules = $('createRules');
  const chosen = rules.value;
  rules.replaceChildren(
    ...presetOptions(),
    new Option(uiText('Code eingeben …', 'Enter a code …'), codeChoice)
  );
  if (chosen) rules.value = chosen;
  updateCreateRoom();
}

// Shows what belongs to the chosen rules: a preset needs a game, a code already contains one.
function updateCreateRoom() {
  const choice = $('createRules').value;
  const withCode = choice === codeChoice;
  $('createGame').closest('label').hidden = withCode;
  $('createCodeArea').hidden = !withCode;
  $('createRulesHint').hidden = withCode;
  if (withCode) $('rulesCodeHint').textContent = rulesCodeMeaning($('rulesCode').value.trim());
  else $('createRulesHint').textContent = rulePresets[choice].description[$('createGame').value]();
}

function rulesCodeMeaning(code) {
  if (!code) return uiText(
    'Den Regelcode eines Raums siehst du dort oben unter dem Raumnamen.',
    'The rules code of a room is shown there at the top, below the room name.'
  );
  const decoded = decodeRulesCode(code);
  const gameKey = gameKeyOfRules(decoded);
  if (!gameKey) return uiText('Das ist noch kein gültiger Regelcode.', 'This is not a valid rules code yet.');
  const preset = Object.keys(rulePresets).find(key => presetPayload(key, gameKey) === decoded.payload);
  const rules = preset ? rulePresets[preset].name() : uiText('eigene Regeln', 'custom rules');
  return `${gameCatalog[gameKey].name}, ${rules}`;
}

function createRoom(event) {
  event.preventDefault();
  clearInvalid('rulesCode');
  const choice = $('createRules').value;
  let rulesCode = $('rulesCode').value.trim();
  if (choice !== codeChoice) rulesCode = presetRulesCode(choice, $('createGame').value);
  else if (!gameKeyOfRules(decodeRulesCode(rulesCode))) {
    markInvalid('rulesCode');
    setError(errorText(new Error('invalid_rules_code')));
    return;
  }
  enter('/api/rooms', 'player', {
    roomName: $('roomName').value.trim(),
    rulesCode,
    isPrivate: $('createPrivate').checked
  });
}

function bindCreateRoom() {
  $('createGame').replaceChildren(...Object.entries(gameCatalog).map(([key, {name}]) => new Option(name, key)));
  bind('createRoomForm', 'submit', createRoom);
  bind('createGame', 'change', updateCreateRoom);
  bind('createRules', 'change', () => {
    updateCreateRoom();
    if ($('createRules').value === codeChoice) $('rulesCode').focus();
  });
  bind('rulesCode', 'input', () => {
    clearInvalid('rulesCode');
    updateCreateRoom();
  });
}

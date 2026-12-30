// Ready-made rules for beginners, advanced players and experts.
// They are only a starting point: the leader can still change every rule in the room.

// How long a game lasts is no question of experience, so a preset leaves these rules alone.
const durationRules = ['totalTime', 'scoreTarget', 'roundCount'];

// The numbers are the values from docs/rule-code-format.md. "shared" applies to every game.
const rulePresets = {
  beginner: {
    name: () => uiText('Anfänger', 'Beginners'),
    shared: {wordHint: 2, turnTime: 0},
    scrabble: {fullHandBonus: 0, leftoverTiles: 0},
    dice: {enclosedVowel: 0},
    description: {
      scrabble: () => uiText(
        'Worthilfe frei, kein Zeitlimit, keine Minuspunkte.',
        'Free word help, no time limit, no penalties.'
      ),
      dice: () => uiText(
        'Worthilfe frei, kein Zeitlimit, Vokale einschließen erlaubt.',
        'Free word help, no time limit, enclosing vowels is allowed.'
      )
    }
  },
  advanced: {
    name: () => uiText('Fortgeschrittene', 'Advanced'),
    shared: {wordHint: 1, turnTime: 3},
    scrabble: {fullHandBonus: 2, leftoverTiles: 1},
    dice: {enclosedVowel: 1},
    description: {
      scrabble: () => uiText(
        'Worthilfe für halbe Punkte, 5 Minuten pro Zug, Bonus für die ganze Hand, Minuspunkte für Reststeine.',
        'Word help for half the points, 5 minutes per turn, bonus for the whole hand, penalty for leftover tiles.'
      ),
      dice: () => uiText(
        'Worthilfe für halbe Punkte, 5 Minuten pro Zug, 2 Punkte Abzug für das Einschließen von Vokalen.',
        'Word help for half the points, 5 minutes per turn, 2 points off for enclosing vowels.'
      )
    }
  },
  expert: {
    name: () => uiText('Experten', 'Experts'),
    shared: {wordHint: 0, turnTime: 2},
    scrabble: {fullHandBonus: 2, leftoverTiles: 2},
    dice: {enclosedVowel: 3},
    description: {
      scrabble: () => uiText(
        'Keine Worthilfe, 2 Minuten pro Zug, Bonus für die ganze Hand. '
          + 'Die Punkte der Reststeine gehen an den, der fertig ist.',
        'No word help, 2 minutes per turn, bonus for the whole hand. '
          + 'The points of leftover tiles go to the player who finishes.'
      ),
      dice: () => uiText(
        'Keine Worthilfe, 2 Minuten pro Zug, Vokale einschließen verboten.',
        'No word help, 2 minutes per turn, enclosing vowels is forbidden.'
      )
    }
  }
};

function presetPayload(presetKey, gameKey) {
  const game = gameCatalog[gameKey];
  const preset = rulePresets[presetKey];
  const rules = {...game.baseRules, ...preset.shared, ...preset[gameKey]};
  return Object.entries(rules).reduce(
    (payload, [rule, value]) => withRuleValue(payload, rule, value),
    BigInt(game.id)
  );
}

function presetRulesCode(presetKey, gameKey) {
  return encodeRulesCode(ruleSchemaVersion, presetPayload(presetKey, gameKey));
}

function withDurationFrom(payload, source) {
  return durationRules.reduce(
    (result, rule) => withRuleValue(result, rule, source === null ? 0 : ruleValue(source, rule)),
    payload
  );
}

// Returns the key of the preset with the same rules, or null if the rules were adjusted.
function matchingPreset(payload, gameKey) {
  return Object.keys(rulePresets).find(key =>
    withDurationFrom(presetPayload(key, gameKey), null) === withDurationFrom(payload, null)) ?? null;
}

function presetOptions() {
  return Object.entries(rulePresets).map(([key, {name}]) => new Option(name(), key));
}

// Preset selection in the rules panel. It follows the code in the editor, like all other fields there.
function updateRulePreset() {
  const select = $('rulePreset');
  const selected = decodeRulesCode($('rulesCodeEditor').value);
  const editable = !$('rulesCodeEditor').readOnly;
  const custom = new Option(uiText('Angepasst', 'Adjusted'), 'custom');
  $('rulePresetLabel').textContent = uiText('Voreinstellung', 'Preset');
  select.replaceChildren(...presetOptions(), custom);
  const match = isRoomGame(selected) ? matchingPreset(selected.payload, roomGameKey()) : null;
  select.value = match ?? 'custom';
  setRuleSelectEditable(select, editable);
  if (editable) custom.disabled = true; // Only shows that something was changed.
}

function roomGameKey() {return session?.state?.gameKey || 'scrabble';}

function chooseRulePreset() {
  const {schemaVersion, payload} = decodeRulesCode(ruleCodeFromControls());
  const chosen = withDurationFrom(presetPayload($('rulePreset').value, roomGameKey()), payload);
  $('rulesCodeEditor').value = formatRulesCode(encodeRulesCode(schemaVersion, chosen));
  previewRulesCode();
}

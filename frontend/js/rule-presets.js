// Ready-made rules for beginners, advanced players and experts.
// They are only a starting point: the leader can still change every rule in the room.

// How long a game lasts is no question of experience, so a preset leaves these rules alone.
const durationRules = ['totalTime', 'scoreTarget', 'roundCount'];

// The numbers are the values from docs/rule-code-format.md.
// "shared" applies to every game that has no value of its own.
const rulePresets = {
  beginner: {
    name: () => uiText('Anfänger', 'Beginners'),
    shared: {wordHint: wordHintKinds.fullWord, turnTime: 0},
    scrabble: {fullHandBonus: 0, leftoverTiles: 0},
    dice: {enclosedVowel: 0},
    boggle: {wordHint: wordHintKinds.none, turnTime: 2},
    description: {
      boggle: () => uiText(
        'Nur benachbarte Würfel, sie dürfen in einem Wort mehrmals vorkommen.',
        'Only neighboring dice, they may appear several times in a word.'
      ),
      scrabble: () => uiText(
        'Worthilfe zeigt das volle Wort, kein Zeitlimit, keine Minuspunkte.',
        'Word help shows the full word, no time limit, no penalties.'
      ),
      dice: () => uiText(
        'Worthilfe zeigt das volle Wort, kein Zeitlimit, Vokale einschließen erlaubt.',
        'Word help shows the full word, no time limit, enclosing vowels is allowed.'
      )
    }
  },
  advanced: {
    name: () => uiText('Fortgeschrittene', 'Advanced'),
    shared: {turnTime: 3},
    scrabble: {wordHint: wordHintKinds.consonants, fullHandBonus: 2, leftoverTiles: 1},
    dice: {wordHint: wordHintKinds.translation, enclosedVowel: 1},
    boggle: {turnTime: 2, eachDieOnce: 1, wrongWords: 1},
    description: {
      boggle: () => uiText(
        'Nur benachbarte Würfel, jeder nur einmal pro Wort, 1 Punkt Abzug für falsche Worte.',
        'Only neighboring dice, each only once per word, 1 point off for wrong words.'
      ),
      scrabble: () => uiText(
        'Worthilfe zeigt nur Konsonanten, 5 Minuten pro Zug, Bonus für die ganze Hand, Minuspunkte für Reststeine.',
        'Word help shows only consonants, 5 minutes per turn, bonus for the whole hand, penalty for leftover tiles.'
      ),
      dice: () => uiText(
        'Worthilfe zeigt nur die Übersetzung, 5 Minuten pro Zug, 2 Punkte Abzug für das Einschließen von Vokalen.',
        'Word help shows only the translation, 5 minutes per turn, 2 points off for enclosing vowels.'
      )
    }
  },
  expert: {
    name: () => uiText('Experten', 'Experts'),
    shared: {wordHint: wordHintKinds.none, turnTime: 2},
    scrabble: {fullHandBonus: 2, leftoverTiles: 2},
    dice: {enclosedVowel: 3},
    boggle: {turnTime: 2, eachDieOnce: 1, wrongWords: 2},
    description: {
      boggle: () => uiText(
        'Nur benachbarte Würfel, jeder nur einmal pro Wort, 2 Punkte Abzug für falsche Worte.',
        'Only neighboring dice, each only once per word, 2 points off for wrong words.'
      ),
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

// Rules code, rules panel and game selection.

let rulesSaveRun = null;

function clearRulesCodeError() {
  const field = $('rulesEditHint');
  if (!field) return;
  field.textContent = '';
  field.classList.remove('rules-code-error');
}

function setRulesCodeError(error) {
  const field = $('rulesEditHint');
  if (!field) return;
  field.textContent = errorText(error);
  field.classList.add('rules-code-error');
}

const ruleSchemaVersion = 2;
// Not Base64: "~" replaces "-", so that a hyphen always separates the groups of a code.
const ruleCodeAlphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789~_';
const rulePayloadBits = 60n;

// Position and mask of each rule in the payload, see docs/rule-code-format.md.
const ruleBits = {
  turnTime: [4, 7],
  totalTime: [7, 7],
  scoreTarget: [10, 7],
  roundCount: [13, 7],
  allPass: [16, 3],
  refillHand: [18, 1],
  wordHint: [19, 7],
  hintHalfPoints: [22, 1],
  // From bit 32 on, every game has its own rules: first Scrabble, then Scrabble Dice, then Boggle.
  handSize: [32, 15],
  multipleWords: [36, 1],
  scoringScope: [37, 7],
  // Reserved for later. The panel does not show it, because it has no effect yet.
  boardMultipliers: [40, 7],
  fullHandBonus: [43, 7],
  leftoverTiles: [46, 3],
  enclosedVowel: [32, 3],
  minimumTwoDice: [34, 1],
  firstWordAllDice: [35, 1],
  adjacentDice: [32, 1],
  eachDieOnce: [33, 1],
  derivedWords: [34, 1],
  sharedWords: [35, 1],
  wrongWords: [36, 3]
};
const unusedSharedBits = ((1n << 9n) - 1n) << 23n;
const unusedScrabbleBits = unusedSharedBits | (((1n << 12n) - 1n) << 48n);
const unusedDiceBits = unusedSharedBits | (((1n << 24n) - 1n) << 36n);
// Boggle has no total time and no turns, so it does not use the rules in bits 7 to 9 and 16 to 22 either.
const unusedBoggleBits = (7n << 7n) | (((1n << 16n) - 1n) << 16n) | (((1n << 22n) - 1n) << 38n);
// These profiles take their value from the room.
const customRuleProfiles = {turnTime: 7, totalTime: 7, scoreTarget: 6, roundCount: 6};
// Values of the rule wordHint: what the word help shows at first.
const wordHintKinds = {none: 0, fullWord: 1, consonants: 2, vowels: 3, translation: 4};

// The payload is a BigInt, because >> on numbers only works for the lower 32 bits.
function ruleValue(payload, rule) {
  const [shift, mask] = ruleBits[rule];
  return Number((payload >> BigInt(shift)) & BigInt(mask));
}

function withRuleValue(payload, rule, value) {
  const [shift, mask] = ruleBits[rule].map(BigInt);
  return (payload & ~(mask << shift)) | (BigInt(value) << shift);
}

function usesCustomValue(decoded, rule) {
  return decoded !== null && ruleValue(decoded.payload, rule) === customRuleProfiles[rule];
}

function hasReservedRuleValue(gameId, payload) {
  if (['scoreTarget', 'roundCount'].some(rule => ruleValue(payload, rule) === 7)) return true;
  const wordHint = ruleValue(payload, 'wordHint');
  if (wordHint > wordHintKinds.translation) return true;
  if (gameId === gameCatalog.dice.id) return (payload & unusedDiceBits) !== 0n
    || [wordHintKinds.consonants, wordHintKinds.vowels].includes(wordHint);
  if (gameId === gameCatalog.boggle.id) return (payload & unusedBoggleBits) !== 0n
    || !Object.hasOwn(boggleTimeProfiles, ruleValue(payload, 'turnTime'))
    || ruleValue(payload, 'wrongWords') === 3;
  return (payload & unusedScrabbleBits) !== 0n
    || ruleValue(payload, 'scoringScope') > 5
    || ruleValue(payload, 'boardMultipliers') === 7
    || ruleValue(payload, 'leftoverTiles') === 3;
}

function ruleCodeChecksum(schemaVersion, payload) {
  let value = BigInt(schemaVersion * 0xA7);
  for (let shift = 0n; shift < rulePayloadBits; shift += 8n) value ^= payload >> shift;
  return Number(value & 255n);
}

function encodeRulesCode(schemaVersion, payload) {
  const body = (BigInt(schemaVersion) << (rulePayloadBits + 8n)) | (payload << 8n)
    | BigInt(ruleCodeChecksum(schemaVersion, payload));
  let code = '';
  for (let shift = 66n; shift >= 0n; shift -= 6n) code += ruleCodeAlphabet[Number((body >> shift) & 63n)];
  return code;
}

// Codes may be written in one piece or as three groups of four: XXXX-XXXX-XXXX.
// Returns the code without separators, or null if the length or the separators are wrong.
function withoutCodeSeparators(code) {
  const text = String(code ?? '').trim();
  const groups = /^(.{4})[- ]?(.{4})[- ]?(.{4})$/.exec(text);
  return groups && [12, 14].includes(text.length) ? groups.slice(1).join('') : null;
}

// How players see a code. Anything that is not a code stays as it is.
function formatRulesCode(code) {
  return withoutCodeSeparators(code)?.replace(/(.{4})(.{4})/, '$1-$2-') ?? code ?? '';
}

const ruleCodeDefault = encodeRulesCode(
  ruleSchemaVersion,
  withRuleValue(withRuleValue(0n, 'refillHand', 1), 'wordHint', wordHintKinds.fullWord)
);

function wordScopeLabels() {
  return uiText([
    'neu gelegte Steine',
    'neu gelegte Steine + Starterstein',
    'neu gelegte Steine + Starterstein + fremde Steine',
    'alle eigenen Steine',
    'alle eigenen Steine + Starterstein',
    'alle eigenen Steine + Starterstein + fremde Steine'
  ], [
    'newly placed tiles',
    'newly placed tiles + starter',
    'newly placed tiles + starter + foreign tiles',
    'all own tiles',
    'all own tiles + starter',
    'all own tiles + starter + foreign tiles'
  ]);
}

const turnTimeProfiles = [0, 1, 2, 5, 10, 15, 30];
// Boggle always has a time limit. The other profiles do not exist there, 7 is the custom value.
const boggleTimeProfiles = {1: 2, 2: 3, 3: 5, 7: null};

// An option without a name does not exist in the current game.
function ruleFields() {
  const unlimited = uiText('Unbegrenzt', 'Unlimited');
  const custom = uiText('Freie Eingabe', 'Leader-defined');
  const minutes = value => `${value} min`;
  const dice = session?.state?.gameKey === 'dice';
  const boggle = session?.state?.gameKey === 'boggle';
  const {limits} = gameOf(session?.state);
  const roundCountName = value => {
    if (dice) return uiText(`Jeder beginnt ${value}×`, `Everyone starts ${value}×`);
    if (!boggle) return `${value} ${uiText('Runden', 'rounds')}`;
    return value === 1 ? uiText('1 Durchgang', '1 set') : `${value} ${uiText('Durchgänge', 'sets')}`;
  };
  const turnTimeNames = boggle
    ? [null, ...[1, 2, 3].map(profile => minutes(boggleTimeProfiles[profile])), null, null, null, custom]
    : [unlimited, ...turnTimeProfiles.slice(1).map(minutes), custom];
  const allPassNames = dice
    ? uiText(
      [
        'Immer neu würfeln',
        'Durchgang endet',
        'Durchgang endet beim 2. Mal hintereinander',
        'Durchgang endet beim 2. Mal insgesamt'
      ],
      ['Always reroll', 'Set ends', 'Set ends on the 2nd time in a row', 'Set ends on the 2nd time in total']
    )
    : uiText(
      ['Immer neu verteilen', 'Partie endet', 'Ende beim 2. Mal hintereinander', 'Ende beim 2. Mal insgesamt'],
      ['Always redeal', 'Game ends', 'Ends on the 2nd time in a row', 'Ends on the 2nd time in total']
    );
  return [
    [
      'ruleHandSize',
      'handSize',
      uiText('Handgröße', 'Hand size'),
      [uiText('Spielstandard (7)', 'Game default (7)'), ...Array.from({length: 15}, (_, i) => String(i + 2))],
      'hand'
    ],
    [
      'ruleMultipleWords',
      'multipleWords',
      uiText('Mehrere Worte pro Zug erlauben', 'Allow multiple words per turn'),
      null,
      'multiple'
    ],
    ['ruleScoringScope', 'scoringScope', uiText('Punkteumfang', 'Tiles that score'), wordScopeLabels(), 'scope'],
    [
      'ruleEnclosedVowel',
      'enclosedVowel',
      uiText('Vokal einschließen', 'Enclosing a vowel'),
      uiText(
        ['Erlaubt', '2 Punkte Abzug', '4 Punkte Abzug', 'Verboten'],
        ['Allowed', '2 points off', '4 points off', 'Forbidden']
      ),
      'enclosedVowel'
    ],
    [
      'ruleMinimumTwoDice',
      'minimumTwoDice',
      uiText('Mindestens zwei Würfel legen', 'Place at least two dice'),
      null,
      'minimumTwoDice'
    ],
    [
      'ruleFirstWordAllDice',
      'firstWordAllDice',
      uiText('Erstes Wort mit allen Würfeln', 'First word uses all dice'),
      null,
      'firstWordAllDice'
    ],
    [
      'ruleAdjacentDice',
      'adjacentDice',
      uiText('Nur benachbarte Würfel', 'Only neighboring dice'),
      null,
      'adjacentDice'
    ],
    [
      'ruleEachDieOnce',
      'eachDieOnce',
      uiText('Jeder Würfel nur einmal pro Wort', 'Each die only once per word'),
      null,
      'eachDieOnce'
    ],
    [
      'ruleDerivedWords',
      'derivedWords',
      uiText('Ableitungen erlauben', 'Allow derived words'),
      null,
      'derivedWords'
    ],
    [
      'ruleSharedWords',
      'sharedWords',
      uiText('Gemeinsame Worte zählen nicht', 'Shared words do not count'),
      null,
      'sharedWords'
    ],
    [
      'ruleWrongWords',
      'wrongWords',
      uiText('Falsche Worte', 'Wrong words'),
      uiText(['Kein Abzug', '1 Punkt Abzug', '2 Punkte Abzug'], ['No penalty', '1 point off', '2 points off']),
      'wrongWords'
    ],
    [
      'ruleRefillHand',
      'refillHand',
      uiText('Hand auffüllen', 'Refill hand'),
      null,
      dice ? 'refillDice' : 'refill'
    ],
    [
      'ruleWordHint',
      'wordHint',
      uiText('Worthilfe', 'Word help'),
      [
        uiText('Keine', 'None'),
        uiText('Volles Wort', 'Full word'),
        dice ? null : uiText('Nur Konsonanten', 'Only consonants'),
        dice ? null : uiText('Nur Vokale', 'Only vowels'),
        uiText('Nur Übersetzung', 'Only translation')
      ],
      'wordHint'
    ],
    [
      'ruleHintHalfPoints',
      'hintHalfPoints',
      uiText('Halbe Punkte bei Worthilfe', 'Half points with word help'),
      null,
      'hintHalfPoints'
    ],
    [
      'ruleTurnTimeLimit',
      'turnTime',
      boggle ? uiText('Dauer eines Durchgangs', 'Length of a set') : uiText('Zugzeitlimit', 'Turn time limit'),
      turnTimeNames
    ],
    [
      'ruleScoreTarget',
      'scoreTarget',
      uiText('Punkteziel', 'Score target'),
      [unlimited, ...limits.scoreTarget.map(value => `${value} ${uiText('Punkte', 'points')}`), custom],
      dice || boggle ? 'diceLimits' : undefined
    ],
    [
      'ruleAllPass',
      'allPass',
      uiText('Wenn alle Spieler passen', 'When everyone passes'),
      allPassNames,
      'allPass'
    ],
    [
      'ruleTotalTimeLimit',
      'totalTime',
      uiText('Gesamtzeitlimit', 'Total time limit'),
      [unlimited, ...limits.totalTime.map(minutes), custom],
      dice ? 'diceLimits' : undefined
    ],
    [
      'ruleRoundCount',
      'roundCount',
      dice || boggle ? uiText('Durchgänge', 'Sets') : uiText('Rundenlimit', 'Round limit'),
      [unlimited, ...limits.roundCount.map(roundCountName), custom],
      {dice: 'legs', boggle: 'boggleLegs'}[session?.state?.gameKey]
    ],
    [
      'ruleFullHandBonus',
      'fullHandBonus',
      uiText('Bonus für die ganze Hand', 'Bonus for the whole hand'),
      [
        uiText('Kein Bonus', 'No bonus'),
        ...[1, 2, 3, 4, 5, 6, 7].map(value => uiText(`${value} P je Stein`, `${value} pts per tile`))
      ],
      'fullHandBonus'
    ],
    [
      'ruleLeftoverTiles',
      'leftoverTiles',
      uiText('Minuspunkte für Reststeine', 'Penalty for leftover tiles'),
      uiText(
        ['Nein', 'Abzug', 'Abzug, wer fertig ist, bekommt die Punkte'],
        ['No', 'Deducted', 'Deducted, whoever finishes gets the points']
      ),
      'leftoverTiles'
    ]
  ].map(([id, rule, label, options, info]) => ({id, rule, label, options, info}));
}

function renderRuleField({id, label, options, info}) {
  const help = info ? ruleInfoButton(info, uiText(`${label} erklären`, `Explain ${label}`)) : '';
  if (!options)
    return `<li class="rule-field"><label class="inline-rule-control">`
      + `<input id="${id}" type="checkbox"> ${label}</label>${help}</li>`;
  const labelMarkup = `<span class="rule-field-label"><label for="${id}">${label}</label>${help}</span>`;
  const choices = options
    .map((name, value) => name === null ? '' : `<option value="${value}">${escapeHtml(name)}</option>`)
    .join('');
  const custom = {
    ruleScoreTarget: ['ruleCustomScoreTarget', 2147483647, uiText('Punktzahl', 'Target points')],
    ruleTotalTimeLimit: ['ruleCustomTotalTime', 1440, uiText('Gesamtzeit in Minuten', 'Total time in minutes')],
    ruleRoundCount: [
      'ruleCustomRoundLimit',
      2147483647,
      {
        dice: uiText('So oft beginnt jeder Spieler', 'How often each player starts'),
        boggle: uiText('Anzahl Durchgänge', 'Number of sets')
      }[session?.state?.gameKey] ?? uiText('Anzahl Runden', 'Number of rounds')
    ]
  }[id];
  const customInput = custom
    ? `<input class="rule-custom-input" id="${custom[0]}" type="number" min="1" max="${custom[1]}" step="1"`
      + ` aria-label="${custom[2]}" required data-custom-rule-field hidden>`
    : '';
  return `<li class="rule-field">${labelMarkup}<select id="${id}">${choices}</select>${customInput}</li>`;
}

function setRuleSelectEditable(select, editable) {
  for (const option of select.options) option.toggleAttribute('disabled', !editable && !option.selected);
  if (editable) select.removeAttribute('aria-readonly');
  else select.setAttribute('aria-readonly', 'true');
}

// Long values are cut off in the panel.
function updateRuleTitle(control) {
  control.title = control.selectedOptions[0]?.textContent ?? '';
}

// Not every game shows all rules. Fields missing in the panel keep their value from the code.
function shownRuleFields() {
  return ruleFields().filter(({id}) => $(id));
}

function isRoomGame(decoded) {
  return decoded?.gameId === gameOf(session?.state).id;
}

function updateCustomRuleFields() {
  const readOnly = $('rulesCodeEditor').readOnly;
  for (const [selectId, fieldId, profile] of [
    ['ruleTurnTimeLimit', 'ruleCustomTurnTime', '7'],
    ['ruleScoreTarget', 'ruleCustomScoreTarget', '6'],
    ['ruleTotalTimeLimit', 'ruleCustomTotalTime', '7'],
    ['ruleRoundCount', 'ruleCustomRoundLimit', '6']
  ]) {
    const field = $(fieldId);
    if (!field) continue;
    const enabled = $(selectId).value === profile;
    field.closest('[data-custom-rule-field]').hidden = !enabled;
    field.disabled = !enabled || readOnly;
  }
}

// Without word help there is nothing that could cost points. Boggle has no word help at all.
function updateHintPointsField() {
  const field = $('ruleHintHalfPoints');
  if (!field) return;
  const hasHelp = Number($('ruleWordHint').value) !== wordHintKinds.none;
  if (!hasHelp) field.checked = false;
  field.disabled = !hasHelp || $('rulesCodeEditor').readOnly;
}

function previewRulesCode() {
  clearRulesCodeError();
  const input = $('rulesCodeEditor');
  const decoded = decodeRulesCode(input.value.trim());
  updateRulePreset();
  if (!isRoomGame(decoded)) return;
  for (const {id, rule, options} of shownRuleFields()) {
    const control = $(id);
    const value = ruleValue(decoded.payload, rule);
    if (options) {
      control.value = String(value);
      setRuleSelectEditable(control, !input.readOnly);
      updateRuleTitle(control);
    } else {
      control.checked = Boolean(value);
      control.disabled = input.readOnly;
    }
  }
  updateCustomRuleFields();
  updateHintPointsField();
}

function ruleCodeFromControls() {
  const draft = decodeRulesCode($('rulesCodeEditor').value.trim());
  const savedRules = session.state.nextRules ?? session.state;
  const current = isRoomGame(draft)
    ? draft
    : decodeRulesCode(savedRules.rulesCode) ?? decodeRulesCode(ruleCodeDefault);
  let payload = current.payload;
  for (const {id, rule, options} of shownRuleFields()) {
    const control = $(id);
    payload = withRuleValue(payload, rule, options ? control.value : Number(control.checked));
  }
  return encodeRulesCode(current.schemaVersion, payload);
}

function updateRulesToggleLabel() {
  const button = $('rulesButton');
  if (!button) return;
  const open = !$('rulesPanel').hidden;
  button.setAttribute('aria-expanded', open);
  button.textContent = open ? uiText('Regeln ausblenden', 'Hide rules') : uiText('Regeln anzeigen', 'Show rules');
}

document.addEventListener('keydown', event => {if (event.key === 'Escape') hideRulesInfo();});

document.addEventListener('click', event => {
  const popup = $('rulesInfoPopup');
  if (!popup || popup.hidden || event.target.closest('.rules-info-popup, [data-rule-info]')) return;
  hideRulesInfo();
});

function decodeRulesCode(code) {
  const characters = withoutCodeSeparators(code);
  if (!characters) return null;
  let body = 0n;
  for (const character of characters) {
    const digit = ruleCodeAlphabet.indexOf(character);
    if (digit < 0) return null;
    body = (body << 6n) | BigInt(digit);
  }
  const schemaVersion = Number(body >> (rulePayloadBits + 8n));
  const payload = (body >> 8n) & ((1n << rulePayloadBits) - 1n);
  const gameId = Number(payload & 15n);
  if (schemaVersion !== ruleSchemaVersion || gameId === 15) return null;
  const checksum = Number(body & 255n);
  if (checksum !== ruleCodeChecksum(schemaVersion, payload)) return null;
  const knownGame = Object.values(gameCatalog).some(game => game.id === gameId);
  if (knownGame && hasReservedRuleValue(gameId, payload)) return null;
  return {gameId, schemaVersion, payload};
}

function ruleInfoButton(key, label) {
  return `<button type="button" class="rule-info-button" data-rule-info="${key}"`
    + ` aria-label="${escapeHtml(label)}" aria-expanded="false">i</button>`;
}

// Every "\n" starts a new paragraph.
function ruleInfoText(key) {
  const texts = {
    hand: {
      de: 'Legt fest, wie viele Spielsteine ein Spieler höchstens auf der Hand haben darf.\n'
        + 'Spielstandard verwendet die für diesen Spieltyp vorgesehene Größe.',
      en: 'Sets the maximum number of tiles a player may hold.\n'
        + 'Game default uses the hand size defined for this game type.'
    },
    multiple: {
      de: 'Bei ausgeschalteter Option müssen alle neu gelegten Steine zu einem Wort gehören.\n'
        + 'Weitere Worte, die dabei senkrecht oder waagerecht entstehen, zählen ebenfalls.',
      en: 'When disabled, all newly placed tiles must belong to one word.\n'
        + 'Additional words formed horizontally or vertically still count.'
    },
    scope: {
      de: 'Legt fest, welche Steine eines Worts Punkte bringen.\n'
        + 'Geprüft wird immer das vollständige Wort.',
      en: 'Sets which tiles in a word earn points.\n'
        + 'Every word is checked in full.'
    },
    allPass: {
      de: 'Legt fest, was passiert, wenn alle Spieler nacheinander passen.\n'
        + 'Beim Neuverteilen kommen alle Hände zurück in den Vorrat und werden neu ausgegeben.\n'
        + '„Hintereinander“ heißt, dass dazwischen niemand ein Wort gelegt hat.',
      en: 'Sets what happens when all players pass one after another.\n'
        + 'For a redeal, all hands go back into the supply and are dealt again.\n'
        + '“In a row” means that nobody placed a word in between.'
    },
    enclosedVowel: {
      de: 'Gilt, wenn ein Spieler in einem Zug direkt vor und direkt hinter einen Vokal legt, '
        + 'der schon auf dem Brett liegt, zum Beispiel SoS quer durch das o von SoS. '
        + 'Danach kann kaum noch jemand anlegen.\n'
        + 'Der Abzug nimmt höchstens die Punkte dieses Zugs weg.',
      en: 'Applies when a player places dice directly before and after a vowel '
        + 'that is already on the board, for example SoS across the o of SoS. '
        + 'After that, hardly anyone can add a word.\n'
        + 'The penalty takes away the points of this turn at most.'
    },
    minimumTwoDice: {
      de: 'Wer keine zwei Würfel legen kann, muss passen.\n'
        + 'Mit nur einem Würfel in der Hand darf man einen legen.',
      en: 'Players who cannot place two dice have to pass.\n'
        + 'With only one die in hand, one may be placed.'
    },
    firstWordAllDice: {
      de: 'Wer das erste Wort eines Durchgangs legt, muss alle drei Würfel verwenden oder passen. '
        + 'Damit liegt genug auf dem Brett, um anzulegen.\n'
        + 'Der Starterwürfel geht beim Passen an den nächsten Spieler.',
      en: 'Whoever places the first word of a set has to use all three dice or pass. '
        + 'This leaves enough on the board to build on.\n'
        + 'When a player passes, the starter die goes to the next player.'
    },
    fullHandBonus: {
      de: 'Wer alle Steine der Hand in einem Zug legt, erhält für jeden Stein die eingestellten Punkte dazu.\n'
        + 'Das gilt nur, wenn die Hand vor dem Zug voll war.',
      en: 'Players who place all tiles of their hand in one turn get the chosen points for each tile on top.\n'
        + 'This only applies if the hand was full before the turn.'
    },
    leftoverTiles: {
      de: 'Am Ende der Partie werden jedem Spieler die Punkte der Konsonanten abgezogen, '
        + 'die er noch auf der Hand hat, egal wodurch die Partie endet. '
        + 'Der Punktestand kann dabei negativ werden.\n'
        + 'Auf Wunsch bekommt der Spieler, der mit seinem letzten Zug die Hand geleert hat, '
        + 'die abgezogenen Punkte aller anderen.',
      en: 'At the end of the game, each player loses the points of the consonants still in their hand, '
        + 'however the game ends. Scores may become negative.\n'
        + 'Optionally, the player who emptied their hand with the last turn '
        + 'gets the points taken from all others.'
    },
    wordHint: {
      de: 'Wer am Zug ist, kann sich mögliche Worte mit Übersetzung zeigen lassen. '
        + 'Der Chat meldet das jedes Mal.\n'
        + 'Hier stellst du ein, welche der eigenen Buchstaben dabei zu sehen sind. '
        + 'Fehlende deckt man einzeln per Klick auf, das kostet nichts.\n'
        + 'Was schon auf dem Brett liegt, ist immer zu sehen.',
      en: 'The player on turn can ask for possible words with their translation. '
        + 'The chat reports this every time.\n'
        + 'This sets which of their own letters are shown. '
        + 'Missing letters can be revealed one by one with a click at no cost.\n'
        + 'Letters already on the board are always shown.'
    },
    hintHalfPoints: {
      de: 'Wer die Worthilfe verwendet, bekommt für diesen Zug nur die halben Punkte, '
        + 'auch wenn man ein anderes Wort legt.\n'
        + 'Findet die Hilfe nichts, kostet sie nichts.',
      en: 'Players who use the word help only get half of the points for this turn, '
        + 'even if they place another word.\n'
        + 'If no word is found, it costs nothing.'
    },
    refillDice: {
      de: 'Aus: Ein Durchgang ist zu Ende, wenn jeder einmal dran war.\n'
        + 'Ein: Nach jeder Runde gibt es neue Würfel, bis alle Würfel liegen. '
        + 'Das passt für zwei oder drei Spieler.',
      en: 'Off: A set ends after everyone has had one turn.\n'
        + 'On: New dice are dealt after each round until all dice are on the board. '
        + 'This suits two or three players.'
    },
    diceLimits: {
      de: 'Ist die Grenze erreicht, wird der laufende Durchgang noch zu Ende gespielt.',
      en: 'When the limit is reached, the current set is still played to its end.'
    },
    legs: {
      de: 'Nach jedem Durchgang startet der Spielführer den nächsten. '
        + 'Dabei wird das Brett geleert und neu gewürfelt, die Punkte laufen weiter.\n'
        + 'Es beginnt der nächste Spieler.',
      en: 'After each set, the leader starts the next one. '
        + 'This clears the board and rolls all dice again. The scores continue.\n'
        + 'The next player begins.'
    },
    boggleLegs: {
      de: 'Nach jedem Durchgang seht ihr die Auswertung.\n'
        + 'Dann startet der Spielführer den nächsten mit neu geworfenen Würfeln, die Punkte laufen weiter.',
      en: 'After each set, you see the evaluation.\n'
        + 'Then the leader starts the next one with newly rolled dice. The scores continue.'
    },
    adjacentDice: {
      de: 'Aus: Die Lage der Würfel ist egal.\n'
        + 'Ein: Aufeinanderfolgende Buchstaben müssen auf Würfeln liegen, die sich berühren, auch diagonal. '
        + 'Hin und zurück ist erlaubt.',
      en: 'Off: The position of the dice does not matter.\n'
        + 'On: Consecutive letters must be on dice that touch each other, including diagonally. '
        + 'Going back and forth is allowed.'
    },
    eachDieOnce: {
      de: 'Aus: Ein Würfel darf in einem Wort mehrmals vorkommen, aber immer mit derselben Seite '
        + 'und nie zweimal direkt hintereinander. Aus q/e und b/a wird qaq, aber nicht baq.\n'
        + 'Ein: Jeder Würfel zählt nur für einen Buchstaben des Worts.',
      en: 'Off: A die may appear several times in a word, but always with the same side '
        + 'and never twice in a row. From q/e and b/a you can make qaq, but not baq.\n'
        + 'On: Each die counts for only one letter of the word.'
    },
    derivedWords: {
      de: 'Aus: Es zählen nur Worte, die so im Wörterbuch stehen.\n'
        + 'Ein: Auch Worte mit Präfixen und Suffixen zählen, zum Beispiel qoqDaq.',
      en: 'Off: Only words that are in the dictionary count.\n'
        + 'On: Words with prefixes and suffixes count as well, for example qoqDaq.'
    },
    sharedWords: {
      de: 'Aus: Ein Wort, das mehrere Spieler gefunden haben, zählt für alle, die es gefunden haben.\n'
        + 'Ein: Es zählt für niemanden, wie beim klassischen Boggle.',
      en: 'Off: A word found by several players counts for everyone who found it.\n'
        + 'On: It counts for nobody, as in classic Boggle.'
    },
    wrongWords: {
      de: 'Ob es ein Wort gibt, zeigt erst die Auswertung.\n'
        + 'Hier stellst du ein, ob jedes falsche Wort Punkte kostet. Der Punktestand kann dabei negativ werden.',
      en: 'Only the evaluation shows whether a word exists.\n'
        + 'This sets whether each wrong word costs points. Scores may become negative.'
    },
    refill: {
      de: 'Wenn diese Option aktiviert ist, werden nach einem gültigen Zug automatisch neue Steine aus dem Vorrat gezogen, bis die Handgröße erreicht ist oder der Vorrat leer ist.',
      en: 'When enabled, new tiles are drawn automatically after a valid turn until the hand size is reached or the bag is empty.'
    }
  };
  return texts[key]?.[uiText('de', 'en')] || '';
}

function showRulesInfo(key, source) {
  const popup = $('rulesInfoPopup');
  if (!popup) return;
  popup.dataset.ruleInfo = key;
  $('rulesInfoTitle').textContent = uiText('Regelhinweis', 'Rule information');
  $('rulesInfoText').innerHTML = paragraphsMarkup(ruleInfoText(key));
  popup.hidden = false;
  document
    .querySelectorAll('.rule-info-button')
    .forEach(button => button.setAttribute('aria-expanded', button === source ? 'true' : 'false'));
  source?.focus();
  announce(textMarkup(ruleInfoText(key))); // The focus stays on the button.
}

function hideRulesInfo() {
  const popup = $('rulesInfoPopup');
  if (!popup || popup.hidden) return;
  if (popup.contains(document.activeElement)) document.querySelector('.rule-info-button[aria-expanded="true"]')?.focus();
  popup.hidden = true;
  document.querySelectorAll('.rule-info-button').forEach(button => button.setAttribute('aria-expanded', 'false'));
}

function ensureRulesPanel() {
  if ($('rulesPanel')) return;
  const button = document.createElement('button');
  button.id = 'rulesButton';
  button.type = 'button';
  button.textContent = 'Regeln anzeigen';
  document.querySelector('.game-room-meta')?.prepend(button);
  const panel = document.createElement('section');
  panel.id = 'rulesPanel';
  panel.className = 'rules-panel';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Regeln');
  const gameChoices = Object.entries(gameCatalog)
    .map(([key, {name}]) => `<option value="${key}">${name}</option>`)
    .join('');
  panel.innerHTML = `
    <div class="rules-panel-header"><h2>Regeln</h2></div>
    <div class="rules-game-selection">
      <label id="gameSelectionLabel" for="gameSelection">Spieltyp</label>
      <select id="gameSelection" disabled>${gameChoices}</select>
      <label id="rulePresetLabel" for="rulePreset">Voreinstellung</label>
      <select id="rulePreset"></select>
    </div>
    <div id="rulesContent"></div>
    <div id="rulesInfoPopup" class="rules-info-popup" role="note" aria-labelledby="rulesInfoTitle" hidden>
      <button id="closeRulesInfo" type="button" aria-label="Regelhinweis schließen">×</button>
      <h3 id="rulesInfoTitle"></h3><div id="rulesInfoText" class="paragraphs"></div>
    </div>
    <div class="rules-code-editor">
      <label for="rulesCodeEditor">Regelcode</label>
      <div><input id="rulesCodeEditor" type="text" maxlength="20" autocapitalize="none" spellcheck="false">
        <button id="applyRulesCode" type="button">Übernehmen</button><button id="copyRulesPanel" type="button">Code kopieren</button></div>
      <p id="rulesEditHint"></p>
    </div>`;
  $('roomFeed')?.append(panel);
  button.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    if (!panel.hidden) updateRulesPanel(session.state);
    updateRulesToggleLabel();
  });
  $('gameSelection').addEventListener('change', selectGame);
  $('copyRulesPanel').addEventListener('click', copyRulesPanel);
  $('applyRulesCode').addEventListener('click', async () => {
    if (await applyRulesCode()) closeRulesPanel();
  });
  $('rulesContent').addEventListener('change', event => {
    if (!event.target.matches('select, input[type=checkbox]')) return;
    if ($('rulesCodeEditor').readOnly) {
      previewRulesCode();
      return;
    }
    if (event.target.matches('select')) updateRuleTitle(event.target);
    updateCustomRuleFields();
    updateHintPointsField();
    $('rulesCodeEditor').value = formatRulesCode(ruleCodeFromControls());
    updateRulePreset();
    clearRulesCodeError();
  });
  $('rulePreset').addEventListener('change', chooseRulePreset);
  $('rulesContent').addEventListener('click', event => {
    const info = event.target.closest('[data-rule-info]');
    if (!info) return;
    const popup = $('rulesInfoPopup');
    if (!popup.hidden && popup.dataset.ruleInfo === info.dataset.ruleInfo) hideRulesInfo();
    else showRulesInfo(info.dataset.ruleInfo, info);
  });
  $('closeRulesInfo').addEventListener('click', hideRulesInfo);
  $('rulesCodeEditor').addEventListener('input', previewRulesCode);
}

function closeRulesPanel() {
  const panel = $('rulesPanel');
  const focused = document.activeElement;
  // The apply button loses focus while saving. Do not take focus from a field outside the panel.
  const moveFocus = focused === document.body || panel.contains(focused);
  panel.hidden = true;
  updateRulesToggleLabel();
  if (moveFocus) $('rulesButton').focus({preventScroll: true});
}

function canConfigureGame(state) {
  return ['waiting', 'ended'].includes(state.gameStatus) &&
    state.participants.some(participant => participant.id === session?.participantId && participant.isLeader);
}

function updateGameSelection(state) {
  const select = $('gameSelection');
  $('gameSelectionLabel').textContent = uiText('Spieltyp', 'Game type');
  const pending = select.dataset.pendingRun === String(sessionRun);
  if (!pending) select.value = state.gameKey || 'scrabble';
  select.disabled = pending;
  setRuleSelectEditable(select, !pending && canConfigureGame(state));
}

function updateRulesPanel(state) {
  ensureRulesPanel();
  updateGameSelection(state);
  const en = isEnglish();
  const dice = state.gameKey === 'dice';
  const boggle = state.gameKey === 'boggle';
  const ended = state.gameStatus === 'ended';
  const editable = canConfigureGame(state);
  const settings = state.nextRules ?? state;
  const code = settings.rulesCode || ruleCodeDefault;
  const content = $('rulesContent');
  const renderKey = JSON.stringify([
    sessionRun,
    state.roomCode,
    state.gameId,
    ended,
    code,
    settings.turnTimeLimitSeconds,
    settings.scoreTargetPoints,
    settings.totalTimeLimitSeconds,
    settings.roundLimit,
    editable,
    en
  ]);
  if (content.dataset.renderKey === renderKey) return;
  content.dataset.renderKey = renderKey;
  hideRulesInfo();
  const input = $('rulesCodeEditor');
  input.value = formatRulesCode(code);
  input.readOnly = !editable;
  $('applyRulesCode').disabled = !editable || rulesSaveRun === sessionRun;
  $('applyRulesCode').textContent = uiText('Übernehmen', 'Apply');
  const fields = ruleFields();
  const renderFields = rules => rules
    .map(name => renderRuleField(fields.find(({rule}) => rule === name)))
    .join('');
  const customTurnTimeLabel = boggle
    ? uiText('Minuten pro Durchgang', 'Minutes per set')
    : uiText('Minuten pro Zug', 'Minutes per turn');
  const customTurnTime = `<li class="rule-field" data-custom-rule-field hidden>
    <label class="rule-field-label" for="ruleCustomTurnTime">${customTurnTimeLabel}</label>
    <input id="ruleCustomTurnTime" type="number" min="1" max="60" step="1" required></li>`;
  const nextGameHint = ended
    ? `<p class="hint">${uiText('Regeln für die nächste Partie', 'Rules for the next game')}</p>`
    : '';
  if (dice) content.innerHTML = `${nextGameHint}<p class="hint">${uiText(
    'Jeder Spieler hat zwei Würfel. Wer den Durchgang beginnt, erhält den Starterwürfel dazu.',
    'Each player has two dice. The player who starts the set also receives the starter die.'
  )}</p>
    <div class="rules-group"><h3>${uiText('Zugregeln', 'Turn rules')}</h3>
      <ul>${renderFields([
    'firstWordAllDice',
    'enclosedVowel',
    'minimumTwoDice',
    'refillHand',
    'wordHint',
    'hintHalfPoints',
    'turnTime'
  ])}${customTurnTime}</ul>
    </div>
    <div class="rules-group"><h3>${uiText('Partieregeln', 'Game rules')}</h3>
      <ul>${renderFields(['roundCount', 'scoreTarget', 'totalTime', 'allPass'])}</ul>
    </div>`;
  else if (boggle) content.innerHTML = `${nextGameHint}<div class="hint paragraphs">${paragraphsMarkup(uiText(
    'Alle suchen gleichzeitig Worte in denselben neun Würfeln. In einem Wort zeigt jeder Würfel nur eine Seite.\n'
      + 'Anders als bei Scrabble müssen die Buchstaben nicht in einer Reihe liegen. Mit der Regel '
      + '„Nur benachbarte Würfel“ müssen aufeinanderfolgende Buchstaben auf Würfeln liegen, die sich berühren, '
      + 'auch diagonal.',
    'Everyone looks for words in the same nine dice at the same time. Within a word, each die shows only one side.\n'
      + 'Unlike in Scrabble, the letters do not have to be in a line. With the rule “Only neighboring dice”, '
      + 'consecutive letters must be on dice that touch each other, including diagonally.'
  ))}</div>
    <div class="rules-group"><h3>${uiText('Worte', 'Words')}</h3>
      <ul>${renderFields(['adjacentDice', 'eachDieOnce', 'derivedWords', 'sharedWords', 'wrongWords'])}</ul>
    </div>
    <div class="rules-group"><h3>${uiText('Partieregeln', 'Game rules')}</h3>
      <ul>${renderFields(['turnTime'])}${customTurnTime}${renderFields(['roundCount', 'scoreTarget'])}</ul>
    </div>`;
  else content.innerHTML = `
    ${nextGameHint}
    <div class="rules-group"><h3>${uiText('Globale Regeln', 'Global rules')}</h3>
      <ul>
        <li>${uiText(
    'Worte verlaufen horizontal oder vertikal. Diagonale Berührungen sind erlaubt.',
    'Words run horizontally or vertically. Diagonal contact is allowed.'
  )}</li>
        <li>${uiText(
    'Jeder Stein hat einen Konsonanten und alle fünf Vokale (a, e, I, o, u). Durch Drehen wählst du den sichtbaren Buchstaben.',
    'Each tile has one consonant and all five vowels (a, e, I, o, u). Rotate the tile to choose which letter faces up.'
  )}</li>
      </ul>
    </div>
    <div class="rules-group"><h3>${uiText('Zugregeln', 'Turn rules')}</h3>
      <ul>${renderFields([
    'handSize',
    'multipleWords',
    'scoringScope',
    'fullHandBonus',
    'refillHand',
    'wordHint',
    'hintHalfPoints',
    'turnTime'
  ])}${customTurnTime}</ul>
    </div>
    <div class="rules-group"><h3>${uiText('Partieregeln', 'Game rules')}</h3>
      <ul>${renderFields(['scoreTarget', 'allPass', 'totalTime', 'roundCount', 'leftoverTiles'])}</ul>
    </div>`;
  const decoded = decodeRulesCode(code);
  const customMinutes = usesCustomValue(decoded, 'turnTime')
    ? Math.round((Number(settings.turnTimeLimitSeconds) || 0) / 60)
    : 1;
  $('ruleCustomTurnTime').value = Math.max(1, customMinutes);
  $('ruleCustomScoreTarget').value = usesCustomValue(decoded, 'scoreTarget') ? settings.scoreTargetPoints ?? '' : '';
  const customTotalTime = $('ruleCustomTotalTime'); // Boggle has no total time.
  if (customTotalTime)
    customTotalTime.value = usesCustomValue(decoded, 'totalTime') && settings.totalTimeLimitSeconds != null
      ? settings.totalTimeLimitSeconds / 60
      : '';
  $('ruleCustomRoundLimit').value = usesCustomValue(decoded, 'roundCount') ? settings.roundLimit ?? '' : '';
  previewRulesCode();
}

async function copyRulesPanel() {
  const input = $('rulesCodeEditor');
  if (!input?.value) return;
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(input.value); else {
      input.select();
      document.execCommand('copy');
    }
    showCopySuccess('copyRulesPanel');
  } catch {
    setError(uiText('Der Regelcode konnte nicht kopiert werden.', 'The rules code could not be copied.'), true);
  }
}

function readRulesDraft() {
  const entered = $('rulesCodeEditor').value;
  const rulesCode = withoutCodeSeparators(entered) ?? entered.trim();
  const decoded = decodeRulesCode(rulesCode);
  const customTime = usesCustomValue(decoded, 'turnTime') ? $('ruleCustomTurnTime') : null;
  const customTarget = usesCustomValue(decoded, 'scoreTarget') ? $('ruleCustomScoreTarget') : null;
  const customTotalTime = usesCustomValue(decoded, 'totalTime') ? $('ruleCustomTotalTime') : null;
  const customRounds = usesCustomValue(decoded, 'roundCount') ? $('ruleCustomRoundLimit') : null;
  const optionalNumber = field => field && (field.value !== '' || field.validity.badInput) ? field.valueAsNumber : null;
  return {
    rulesCode, decoded, customTime, customTarget, customTotalTime, customRounds,
    turnTimeLimitMinutes: customTime?.valueAsNumber ?? 0,
    scoreTargetPoints: optionalNumber(customTarget),
    totalTimeLimitMinutes: optionalNumber(customTotalTime),
    roundLimit: optionalNumber(customRounds)
  };
}

function hasUnappliedRules(state) {
  if ($('rulesCodeEditor').readOnly) return false;
  const draft = readRulesDraft();
  const saved = state.nextRules ?? state;
  return draft.rulesCode !== (saved.rulesCode || ruleCodeDefault) ||
    (draft.customTime !== null && draft.turnTimeLimitMinutes * 60 !== saved.turnTimeLimitSeconds) ||
    (draft.customTarget !== null && draft.scoreTargetPoints !== (saved.scoreTargetPoints ?? null)) ||
    (draft.customTotalTime !== null
      && draft.totalTimeLimitMinutes !== (saved.totalTimeLimitSeconds == null
        ? null
        : saved.totalTimeLimitSeconds / 60)) ||
    (draft.customRounds !== null && draft.roundLimit !== (saved.roundLimit ?? null));
}

async function applyRulesCode() {
  if (!session) return false;
  const current = session;
  const run = sessionRun;
  const input = $('rulesCodeEditor');
  const button = $('applyRulesCode');
  if (input.readOnly || button.disabled || rulesSaveRun === run) return false;
  const {
    rulesCode, decoded, customTime, customTarget, customTotalTime, customRounds,
    turnTimeLimitMinutes, scoreTargetPoints, totalTimeLimitMinutes, roundLimit
  } = readRulesDraft();
  if (!isRoomGame(decoded)) {
    setRulesCodeError(new Error('invalid_rules_code'));
    return false;
  }
  if ([customTime, customTarget, customTotalTime, customRounds].some(field => field && !field.reportValidity()))
    return false;
  clearRulesCodeError();
  rulesSaveRun = run;
  button.disabled = true;
  updateStartButtons(current.state);
  try {
    const state = await call(
      `/api/rooms/${current.roomCode}/rules`,
      {
        method: 'POST',
        body: JSON.stringify({rulesCode, turnTimeLimitMinutes, scoreTargetPoints, totalTimeLimitMinutes, roundLimit})
      },
      current
    );
    await applyRoomState(state, run);
    return run === sessionRun;
  } catch (error) {
    if (run === sessionRun) setRulesCodeError(error);
    return false;
  } finally {
    if (rulesSaveRun === run) rulesSaveRun = null;
    if (run === sessionRun) {
      button.disabled = input.readOnly;
      if (session) updateStartButtons(session.state);
    }
  }
}

function ensureRulesCodeDisplay() {
  if ($('rulesCodeDisplay')) return;
  const heading = document.querySelector('.room-heading');
  if (!heading) return;
  const roomButton = $('copyRoomLink');
  const row = document.createElement('span');
  row.className = 'room-codes';
  row.innerHTML = '<span><span id="roomCodeLabel">Raumcode:</span> <code id="roomCodeDisplay"></code></span><span>'
    + '<span id="rulesCodeLabel">Regelcode:</span> <code id="rulesCodeDisplay"></code>'
    + ' <button id="copyRulesCode" type="button">Regelcode kopieren</button></span>';
  heading.append(row);
  if (roomButton) row.firstElementChild.append(roomButton, $('showRoomQr'));
  $('copyRulesCode').addEventListener('click', copyRulesCode);
}

async function copyRulesCode() {
  const code = formatRulesCode(session?.state?.rulesCode);
  if (!code) return;
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(code); else {
      const field = document.createElement('textarea');
      field.value = code;
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.append(field);
      field.select();
      document.execCommand('copy');
      field.remove();
    }
    showCopySuccess('copyRulesCode');
  } catch {
    setError(uiText('Der Regelcode konnte nicht kopiert werden.', 'The rules code could not be copied.'), true);
  }
}

function handSizeOf(payload) {
  const additionalTiles = ruleValue(payload, 'handSize');
  return Math.min(16, Math.max(2, additionalTiles ? additionalTiles + 1 : 7));
}

function configuredHandSize() {return handSizeOf(currentRulePayload());}

function currentRulePayload() {return decodeRulesCode(session?.state?.rulesCode || ruleCodeDefault)?.payload ?? 0n;}

async function selectGame(event) {
  if (!session) return;
  const current = session;
  const run = sessionRun;
  const select = event.target;
  if (!canConfigureGame(current.state) || select.disabled) {
    updateGameSelection(current.state);
    return;
  }
  select.dataset.pendingRun = String(run);
  updateGameSelection(current.state);
  try {
    const next = await call(
      `/api/rooms/${current.roomCode}/game`,
      {method: 'POST', body: JSON.stringify({gameKey: select.value})},
      current
    );
    if (run !== sessionRun) return;
    await applyRoomState(next, run);
    setError('', true);
  } catch (error) {
    fail(error, run);
  } finally {
    if (select.dataset.pendingRun === String(run)) delete select.dataset.pendingRun;
    if (session) updateGameSelection(session.state);
  }
}

function confirmStartRules() {
  const dialog = document.createElement('dialog');
  dialog.id = 'startRulesDialog';
  dialog.className = 'start-rules-dialog';
  dialog.setAttribute('aria-labelledby', 'startRulesTitle');
  dialog.setAttribute('aria-describedby', 'startRulesDescription');
  dialog.innerHTML = `
    <h2 id="startRulesTitle">${uiText('Offene Regeländerungen', 'Unapplied rule changes')}</h2>
    <p id="startRulesDescription">${uiText(
    'Möchtest du die Änderungen vor dem Start übernehmen?',
    'Apply your changes before starting?'
  )}</p>
    <form method="dialog">
      <button value="apply">${uiText('Übernehmen und starten', 'Apply and start')}</button>
      <button value="saved">${uiText('Mit gespeicherten Regeln starten', 'Start with saved rules')}</button>
      <button value="cancel" autofocus>${uiText('Abbrechen', 'Cancel')}</button>
    </form>`;
  document.body.append(dialog);
  return new Promise(resolve => {
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(dialog.returnValue);
    }, {once: true});
    dialog.showModal();
  });
}

async function confirmRulesBeforeStart(state, canStart) {
  if (!hasUnappliedRules(state)) return true;
  const choice = await confirmStartRules();
  if (!canStart() || (choice !== 'apply' && choice !== 'saved')) return false;
  if (choice === 'saved') return true;
  $('rulesPanel').hidden = false;
  updateRulesToggleLabel();
  return applyRulesCode();
}

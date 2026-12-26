// Version: 2026.12.15.10
const base = (window.API_BASE_URL || '').replace(/\/$/, '');
const signalBase = (window.SIGNAL_BASE_URL || '/signals').replace(/\/$/, '');
const SIGNAL_INTERVAL_MS = 1000;
const HEARTBEAT_INTERVAL_MS = 5000;
const ROOM_LIST_INTERVAL_MS = 10000;
const PROFILE_KEY = 'klingon-profile';
const NPC_WORDS_KEY = 'klingon-npc-words';
const PIQAD_KEY = 'klingon-piqad-decoration';
const UI_LANGUAGE_KEY = 'klingon-ui-language';
localStorage.removeItem('klingon-session');
let session = null;
let sessionRun = 0;
let roomListTimer = null;
let landingChangelog = [];
let roomClockTimer = null;
let roomTimerDeadlineRequested = null;
let turnRequest = null;
let rematchRequest = null;
let startRoundRun = null;
let rulesSaveRun = null;
let playerOrderDraft = null;
let npcWordListPromise = null;
let npcWordListCheckedRun = null;
let npcWorker = null;
let npcWorkerVersion = null;
let npcWorkerRequest = 0;
let npcTurnInFlight = null;
let npcTurnHandled = null;
let initialsCustomized = false;
let savedGravatarHash = null;
let managedAvatar = null;
let managedName = null;
let avatarColorTarget = 'background';
let connected = null;
let feedTab = 'chat';
let feedRoomCode = null;
let feedUnread = {chat: 0, history: 0};
let feedSequences = {chat: 0, history: 0};
const avatarColorPresets = {
  steel: {background: '#536572', text: '#ffffff'},
  crimson: {background: '#9f263d', text: '#ffffff'},
  gold: {background: '#a87918', text: '#101820'},
  void: {background: '#101820', text: '#f5ead0'},
  military: {background: '#30452f', text: '#f1ead0'}
};
const $ = id => document.getElementById(id);
const bind = (id, event, handler) => $(id)?.addEventListener(event, handler);
// The page language is the only source for the UI language.
const isEnglish = () => document.documentElement.lang === 'en';
const uiText = (de, en) => isEnglish() ? en : de;

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}
const errorTexts = {
  comment_invalid: {
    de: 'Die Nachricht muss zwischen 1 und 500 Zeichen lang sein.',
    en: 'The comment must be between 1 and 500 characters.'
  },
  comments_unavailable: {
    de: 'Der Chat ist momentan nicht verfügbar.',
    en: 'Chat is currently unavailable.'
  },
  dice_must_be_used: {
    de: 'Die Partie endet, sobald alle Würfel aufgebraucht sind.',
    en: 'The game ends when all dice have been used.'
  },
  dice_too_many_players: {
    de: 'Scrabble Dice hat Würfel für bis zu sechs Spieler.',
    en: 'Scrabble Dice has dice for up to six players.'
  },
  dictionary_unavailable: {
    de: 'Das Wörterbuch ist gerade nicht verfügbar.',
    en: 'The dictionary is currently unavailable.'
  },
  die_cannot_reroll: {
    de: 'Nur Würfel mit Trefoil können neu gewürfelt werden.',
    en: 'Only dice showing a Trefoil can be rerolled.'
  },
  display_name_required: {
    de: 'Bitte gib einen Namen ein.',
    en: 'Please enter a player name.'
  },
  display_name_too_long: {
    de: 'Der Name darf höchstens 20 Zeichen haben.',
    en: 'The name can be up to 20 characters.'
  },
  forbidden: {
    de: 'Diese Aktion ist nicht erlaubt.',
    en: 'This action is not allowed.'
  },
  game_limit_required: {
    de: 'Gib im Regelpanel den freien Wert für Gesamtzeit oder Rundenzahl ein und übernimm die Regeln.',
    en: 'Enter the custom total time or round limit in the rules panel and apply the rules.'
  },
  game_not_active: {
    de: 'Die Partie ist bereits beendet.',
    en: 'The game has already ended.'
  },
  game_not_ended: {
    de: 'Eine Revanche ist nach Partieende möglich.',
    en: 'A rematch is available after the game ends.'
  },
  game_not_ready: {
    de: 'Für Scrabble Dice ist der Spielablauf in Vorbereitung.',
    en: 'Scrabble Dice gameplay is in development.'
  },
  game_switch_unavailable: {
    de: 'Beende zuerst die laufende Partie.',
    en: 'End the current game before switching.'
  },
  history_unavailable: {
    de: 'Der Spielverlauf ist nicht verfügbar.',
    en: 'The game history is unavailable.'
  },
  initials_invalid: {
    de: 'pIqaD-Initialen dürfen höchstens drei gültige klingonische Zeichen enthalten.',
    en: 'pIqaD initials must contain up to three valid Klingon letters.'
  },
  invalid_request: {
    de: 'Bitte prüfe deine Eingaben.',
    en: 'Please check your input.'
  },
  invalid_rules_code: {
    de: 'Der Regelcode ist ungültig.',
    en: 'The rules code is invalid.'
  },
  invalid_session: {
    de: 'Die Session ist nicht mehr gültig.',
    en: 'This session is no longer valid.'
  },
  invalid_w_coda: {
    de: "Nach o oder u darf w (auch w') keine klingonische Silbe abschließen. Es kann am Anfang der nächsten Silbe stehen.",
    en: "After o or u, w (or w') cannot end a Klingon syllable. It can start the next syllable."
  },
  invalid_word_form: {
    de: 'Das gelegte Wort entspricht keinem gültigen klingonischen Silbenmuster.',
    en: 'The word does not match a valid Klingon syllable pattern.'
  },
  leader_must_be_player: {
    de: 'Der Anführer muss ein Spieler sein.',
    en: 'The leader must be a player.'
  },
  leave_pending: {
    de: 'Der Austritt wird noch verarbeitet. Bitte klicke erneut auf „Raum verlassen“.',
    en: 'Your departure is still being processed. Please select “Leave room” again.'
  },
  managed_claim_invalid: {
    de: 'Der Managed-Avatar-Link ist ungültig.',
    en: 'The managed-avatar link is invalid.'
  },
  managed_profile_invalid: {
    de: 'Das Managed-Profil ist momentan nicht verfügbar.',
    en: 'The managed profile is currently unavailable.'
  },
  multiple_words_not_allowed: {
    de: 'In diesem Regelset müssen alle neu gelegten Steine zu einem Wort gehören.',
    en: 'In this ruleset, all newly placed tiles must belong to one word.'
  },
  name_blocked: {
    de: 'Dieser Name ist nicht verfügbar.',
    en: 'This name is not available.'
  },
  name_taken: {
    de: 'Dieser Name ist bereits aktiv.',
    en: 'This player name is already active.'
  },
  not_found: {
    de: 'Die angeforderte Seite oder Aktion wurde nicht gefunden.',
    en: 'The requested page or action was not found.'
  },
  not_your_turn: {
    de: 'Du bist noch nicht an der Reihe.',
    en: 'It is not your turn yet.'
  },
  npc_configuration_locked: {
    de: 'NPCs können nur vor dem Start oder nach Spielende geändert werden.',
    en: 'NPCs can only be changed before a game starts or after it ends.'
  },
  npc_game_unsupported: {
    de: 'NPCs können aktuell nur bei Scrabble mitspielen. Entferne sie vor dem Start eines anderen Spiels.',
    en: 'NPCs can currently only play Scrabble. Remove them before starting another game.'
  },
  npc_not_found: {
    de: 'Dieser NPC ist nicht mehr im Raum.',
    en: 'This NPC is no longer in the room.'
  },
  payload_too_large: {
    de: 'Die Eingabe ist zu groß.',
    en: 'The input is too large.'
  },
  player_order_changed: {
    de: 'Die Spielerliste hat sich geändert. Prüfe die Reihenfolge und speichere erneut.',
    en: 'The player list changed. Check the order and save again.'
  },
  player_order_locked: {
    de: 'Die Spielerreihenfolge kann vor dem Start oder nach Partieende geändert werden.',
    en: 'Player order can be changed before or after a game.'
  },
  player_slots_full: {
    de: 'In diesem Raum sind bereits sechs Spieler.',
    en: 'This room already has six players.'
  },
  room_expired: {
    de: 'Dieser Raum ist nicht mehr verfügbar.',
    en: 'This room is no longer available.'
  },
  room_name_taken: {
    de: 'Dieser Raumname ist bereits vergeben.',
    en: 'This room name is already in use.'
  },
  room_not_found: {
    de: 'Dieser Raumcode wurde nicht gefunden.',
    en: 'This room code was not found.'
  },
  room_required: {
    de: 'Bitte gib einen Raumnamen oder Code ein.',
    en: 'Please enter a room name or code.'
  },
  round_already_started: {
    de: 'Die Runde wurde bereits gestartet.',
    en: 'The round has already started.'
  },
  score_target_required: {
    de: 'Gib im Regelpanel ein Punkteziel ein und übernimm die Regeln.',
    en: 'Enter a score target in the rules panel and apply the rules.'
  },
  signal_unavailable: {
    de: 'Der Raumstatus ist momentan nicht erreichbar.',
    en: 'The room status is currently unavailable.'
  },
  spectator_requires_existing_room: {
    de: 'Als Zuschauer musst du einen bestehenden Raum angeben.',
    en: 'Spectators must select an existing room.'
  },
  starter_already_set: {
    de: 'Der Starterstein wurde bereits gesetzt.',
    en: 'The starter tile has already been set.'
  },
  starter_word_too_long: {
    de: 'Das Starterwort passt nicht in die mittlere Spalte.',
    en: 'The starter word does not fit the center column.'
  },
  tile_must_form_word: {
    de: 'Jeder neu gelegte Stein muss ein Wort bilden.',
    en: 'Each newly placed tile must form a word.'
  },
  tile_not_in_hand: {
    de: 'Mindestens ein gelegter Stein gehört nicht zu deiner aktuellen Hand.',
    en: 'At least one placed tile is not in your current hand.'
  },
  unknown_word: {
    de: 'Dieses Wort steht nicht im Wörterbuch und ist keine erlaubte Ableitung eines bekannten Worts.',
    en: 'This word is not in the dictionary and is not a valid derivation of a known word.'
  },
  version_conflict: {
    de: 'Der Raumzustand hat sich geändert. Bitte versuche es erneut.',
    en: 'The room state changed. Please try again.'
  },
  word_must_connect: {
    de: 'Jede neu gelegte Wortgruppe muss waagerecht oder senkrecht an bereits liegende Steine anschließen.',
    en: 'Each newly placed group must connect horizontally or vertically to existing tiles.'
  }
};
function errorText(error) {
  const text = Object.hasOwn(errorTexts, error?.message) ? errorTexts[error.message] : null;
  return text
    ? uiText(text.de, text.en)
    : uiText('Die Anfrage konnte nicht verarbeitet werden.', 'The request could not be processed.');
}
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
function ruleCodeChecksum(gameId, schemaVersion, payload) {
  const value = BigInt(payload)
    ^ (BigInt(payload) >> 8n)
    ^ (BigInt(payload) >> 16n)
    ^ (BigInt(payload) >> 24n)
    ^ (BigInt(payload) >> 32n)
    ^ BigInt(gameId * 0x5D)
    ^ BigInt(schemaVersion * 0xA7);
  return Number(value & 255n);
}
function encodeRulesCode(gameId, schemaVersion, payload) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const body = (BigInt(schemaVersion) << 50n) | (BigInt(payload) << 8n) | BigInt(ruleCodeChecksum(gameId, schemaVersion, payload));
  let code = '';
  for (let shift = 48n; shift >= 0n; shift -= 6n) code += alphabet[Number((body >> shift) & 63n)];
  return code;
}
const ruleCodeDefault = encodeRulesCode(0, 0, 1 << 12);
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
function ruleFields() {
  const unlimited = uiText('Unbegrenzt', 'Unlimited');
  const custom = uiText('Freie Eingabe', 'Leader-defined');
  const minutes = value => `${value} min`;
  return [
    [
      'ruleHandSize',
      4,
      15,
      uiText('Handgröße', 'Hand size'),
      [uiText('Spielstandard (7)', 'Game default (7)'), ...Array.from({length: 15}, (_, i) => String(i + 2))],
      'hand'
    ],
    [
      'ruleMultipleWords',
      8,
      1,
      uiText('Mehrere Wörter pro Zug erlauben', 'Allow multiple words per turn'),
      null,
      'multiple'
    ],
    ['ruleScoringScope', 9, 7, uiText('Punkteumfang', 'Tiles that score'), wordScopeLabels(), 'scope'],
    ['ruleRefillHand', 12, 1, uiText('Hand auffüllen', 'Refill hand'), null, 'refill'],
    [
      'ruleTurnTimeLimit',
      13,
      7,
      uiText('Zugzeitlimit', 'Turn time limit'),
      [unlimited, ...turnTimeProfiles.slice(1).map(minutes), custom]
    ],
    [
      'ruleScoreTarget',
      22,
      7,
      uiText('Punkteziel', 'Score target'),
      [unlimited, ...[50, 100, 150, 250, 500].map(value => `${value} ${uiText('Punkte', 'points')}`), custom]
    ],
    [
      'ruleAllPass',
      28,
      1,
      uiText('Wenn alle Spieler passen', 'When everyone passes'),
      [uiText('Steine neu verteilen', 'Redeal tiles'), uiText('Partie beenden', 'End the game')]
    ],
    [
      'ruleTotalTimeLimit',
      19,
      7,
      uiText('Gesamtzeitlimit', 'Total time limit'),
      [unlimited, ...[15, 30, 60, 90, 120, 180].map(minutes), custom]
    ],
    [
      'ruleRoundCount',
      25,
      7,
      uiText('Rundenlimit', 'Round limit'),
      [unlimited, ...[5, 10, 15, 20, 30].map(value => `${value} ${uiText('Runden', 'rounds')}`), custom]
    ],
    [
      'ruleBoardMultipliers',
      16,
      7,
      uiText('Brettmultiplikatoren', 'Board multipliers'),
      [uiText('Keine', 'None'), ...[1, 2, 3, 4, 5].map(value => `${uiText('Satz', 'Set')} ${value}`), custom]
    ]
  ].map(([id, shift, mask, label, options, info]) => ({id, shift, mask, label, options, info}));
}
function renderRuleField({id, label, options, info}) {
  const help = info ? ruleInfoButton(info, uiText(`${label} erklären`, `Explain ${label}`)) : '';
  if (!options)
    return `<li class="rule-field"><label class="inline-rule-control">`
      + `<input id="${id}" type="checkbox"> ${label}</label>${help}</li>`;
  const labelMarkup = `<span class="rule-field-label"><label for="${id}">${label}</label>${help}</span>`;
  if (id === 'ruleHandSize') {
    const choices = options.map((name, value) => `<option value="${value}">${escapeHtml(name)}</option>`).join('');
    return `<li class="rule-field">${labelMarkup}<select id="${id}">${choices}</select></li>`;
  }
  const choices = options
    .map((name, value) => `<option value="${value}">${value} – ${escapeHtml(name)}</option>`)
    .join('');
  const custom = {
    ruleScoreTarget: ['ruleCustomScoreTarget', 2147483647, uiText('Punktzahl', 'Target points')],
    ruleTotalTimeLimit: ['ruleCustomTotalTime', 1440, uiText('Gesamtzeit in Minuten', 'Total time in minutes')],
    ruleRoundCount: ['ruleCustomRoundLimit', 2147483647, uiText('Anzahl Runden', 'Number of rounds')]
  }[id];
  const customInput = custom
    ? `<input class="rule-custom-input" id="${custom[0]}" type="number" min="1" max="${custom[1]}" step="1" aria-label="${custom[2]}" required data-custom-rule-field hidden>`
    : '';
  return `<li class="rule-field">${labelMarkup}<span class="rule-profile-select">`
    + `<select id="${id}">${choices}</select>`
    + `<span class="rule-profile-key" aria-hidden="true">0</span></span>${customInput}</li>`;
}
function setRuleSelectEditable(select, editable) {
  for (const option of select.options) option.toggleAttribute('disabled', !editable && !option.selected);
  if (editable) select.removeAttribute('aria-readonly');
  else select.setAttribute('aria-readonly', 'true');
}
function updateRuleProfileKey(control, reservedValue) {
  const key = control.nextElementSibling;
  if (!key?.classList.contains('rule-profile-key')) return;
  key.textContent = control.value || (reservedValue ?? '–');
  control.title = control.selectedOptions[0]?.textContent ??
    (reservedValue == null ? '' : uiText(`Reservierter Wert ${reservedValue}`, `Reserved value ${reservedValue}`));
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
    const enabled = $(selectId).value === profile;
    field.closest('[data-custom-rule-field]').hidden = !enabled;
    field.disabled = !enabled || readOnly;
  }
}
function previewRulesCode() {
  clearRulesCodeError();
  const input = $('rulesCodeEditor');
  const decoded = decodeRulesCode(input.value.trim());
  if (!decoded || decoded.gameId !== 0) return;
  for (const {id, shift, mask, options} of ruleFields()) {
    const control = $(id);
    const value = (decoded.payload >> shift) & mask;
    if (options) {
      control.value = String(value);
      setRuleSelectEditable(control, !input.readOnly);
      updateRuleProfileKey(control, value);
    } else {
      control.checked = Boolean(value);
      control.disabled = input.readOnly;
    }
  }
  updateCustomRuleFields();
}
function ruleCodeFromControls() {
  const draft = decodeRulesCode($('rulesCodeEditor').value.trim());
  const savedRules = session.state.nextRules ?? session.state;
  const current = draft?.gameId === 0
    ? draft
    : decodeRulesCode(savedRules.rulesCode) ?? decodeRulesCode(ruleCodeDefault);
  let payload = BigInt(current.payload);
  for (const {id, shift, mask, options} of ruleFields()) {
    const control = $(id);
    // A code can contain a reserved value with no matching dropdown option.
    if (options && control.value === '') continue;
    const bitOffset = BigInt(shift);
    const value = BigInt(options ? control.value : Number(control.checked));
    payload = (payload & ~(BigInt(mask) << bitOffset)) | (value << bitOffset);
  }
  return encodeRulesCode(Number(payload & 15n), current.schemaVersion, payload);
}
function markInvalid(id) {
  const field = $(id);
  field.classList.add('invalid');
  field.setAttribute('aria-invalid', 'true');
  field.focus();
}
function clearInvalid(id) {
  const field = $(id);
  field.classList.remove('invalid');
  field.removeAttribute('aria-invalid');
}
function toXifanHol(text) {
  let converted = text;
  for (const [source, replacement] of [['tlh', 'x'], ['ch', 'c'], ['gh', 'g'], ['ng', 'f']])
    converted = converted.split(source).join(replacement);
  const singles = {
    q: 'k',
    u: 'u',
    j: 'j',
    a: 'a',
    "'": 'z',
    Q: 'q',
    m: 'm',
    I: 'i',
    o: 'o',
    e: 'e',
    H: 'h',
    D: 'd',
    v: 'v',
    l: 'l',
    t: 't',
    b: 'b',
    S: 's',
    p: 'p',
    y: 'y',
    r: 'r',
    w: 'w',
    n: 'n'
  };
  return [...converted].map(character => singles[character] ?? character).join('');
}
function klingonToPiqad(text) {return toXifanHol(text);}
const klingonInitialLetters = new Set("quja'QmIoeHDvltbSpyrwn");
const klingonInitialDigraphs = ['tlh', 'ch', 'gh', 'ng'];
function validKlingonInitials(value) {
  let rest = value;
  let count = 0;
  while (rest) {
    const letter = klingonInitialDigraphs.find(item => rest.startsWith(item)) ??
      (klingonInitialLetters.has(rest[0]) ? rest[0] : null);
    if (!letter || ++count > 3) return false;
    rest = rest.slice(letter.length);
  }
  return count > 0;
}
function suggestAvatarInitials(name, font) {
  const words = name.normalize('NFC').trim().split(/\s+/);
  if (font === 'piqad') {
    return words.flatMap(word => {
      const start = /[\p{L}']/u.exec(word);
      if (!start) return [];
      const first = start[0];
      const tail = word.slice(start.index).toLowerCase();
      const letter = klingonInitialDigraphs.find(item => tail.startsWith(item)) ??
        [first, first.toLowerCase(), first.toUpperCase()].find(item => klingonInitialLetters.has(item));
      return letter ? [letter] : [];
    }).slice(0, 3).join('');
  }
  let initials = '';
  for (const word of words) {
    const letter = /\p{L}\p{M}*/u.exec(word)?.[0];
    if (!letter) continue;
    const initial = letter === 'ß' ? 'ẞ' : letter.toUpperCase();
    if (initials.length + initial.length > 12) break;
    initials += initial;
  }
  return initials;
}
function updateAvatarInitials() {
  if (initialsCustomized || $('avatarType').value !== 'initials') return;
  $('initials').value = suggestAvatarInitials($('name').value, $('initialsFont').value);
}
function renderPiqadDecoration() {
  const enabled = $('piqadDecoration').checked;
  const title = $('pageTitle');
  const motto = $('klingonMotto');
  title.textContent = enabled ? klingonToPiqad('tlhIngan Quj') : 'tlhIngan Quj';
  motto.textContent = enabled ? klingonToPiqad("Qapla'") : "Qapla'";
  title.classList.toggle('piqad', enabled);
  motto.classList.toggle('piqad', enabled);
}
function readStoredProfile() {
  try {
    return JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null');
  } catch {
    localStorage.removeItem(PROFILE_KEY);
    return null;
  }
}
function authHeaders(authSession) {
  return authSession?.sessionToken ? {authorization: `Bearer ${authSession.sessionToken}`} : {};
}
function readNpcWordCache() {
  try {
    const stored = JSON.parse(localStorage.getItem(NPC_WORDS_KEY) || 'null');
    return stored && typeof stored.version === 'string' && Array.isArray(stored.words) ? stored : null;
  } catch {
    localStorage.removeItem(NPC_WORDS_KEY);
    return null;
  }
}
async function ensureNpcWordCache() {
  if (npcWordListCheckedRun === sessionRun) return readNpcWordCache();
  if (npcWordListPromise) return npcWordListPromise;
  const requestRun = sessionRun;
  npcWordListPromise = (async () => {
    const cached = readNpcWordCache();
    const headers = cached ? {'if-none-match': `"${cached.version}"`} : {};
    try {
      const response = await fetch(`${base}/api/dictionary/words`, {headers});
      if (response.status === 304 && cached) return cached;
      if (!response.ok) throw new Error(`dictionary_http_${response.status}`);
      const data = await response.json();
      if (typeof data.version !== 'string'
        || !Array.isArray(data.words)
        || data.words.some(word => typeof word !== 'string') ||
        !Array.isArray(data.nounStems) || data.nounStems.some(word => typeof word !== 'string') ||
        !Array.isArray(data.verbStems) || data.verbStems.some(word => typeof word !== 'string'))
        throw new Error('dictionary_response_invalid');
      localStorage.setItem(NPC_WORDS_KEY, JSON.stringify(data));
      return data;
    } catch (error) {
      if (cached) return cached;
      throw error;
    }
  })().finally(() => {
    npcWordListPromise = null;
    if (sessionRun === requestRun) npcWordListCheckedRun = requestRun;
  });
  return npcWordListPromise;
}
function findNpcMoves(dictionary, state, hand, difficulty, preferences = null) {
  npcWorker ??= new Worker(new URL('npc/word-npc-worker.mjs', location.href), {type: 'module'});
  const requestId = ++npcWorkerRequest;
  return new Promise((resolve, reject) => {
    const onMessage = event => {
      if (event.data?.requestId !== requestId) return;
      npcWorker.removeEventListener('message', onMessage);
      clearTimeout(timeout);
      resolve(event.data.moves ?? []);
    };
    npcWorker.addEventListener('message', onMessage);
    npcWorker.postMessage({
      requestId, version: dictionary.version, words: npcWorkerVersion === dictionary.version ? null : dictionary.words,
      nounStems: npcWorkerVersion === dictionary.version
        ? null
        : dictionary.nounStems, verbStems: npcWorkerVersion === dictionary.version
          ? null
          : dictionary.verbStems, boardTiles: state.boardTiles ?? [], hand, difficulty, preferences
    });
    npcWorkerVersion = dictionary.version;
    const timeout = setTimeout(() => {
      npcWorker.removeEventListener('message', onMessage);
      reject(new Error('npc_search_timeout'));
    }, 30000);
  });
}
async function maybeRunNpcTurn(state, isLeader) {
  const npc = state.participants?.find(player => player.id === state.currentTurnParticipantId && player.isNpc);
  if (!isLeader || !npc || state.gameKey !== 'scrabble' || state.gameStatus !== 'active') return;
  const lastSequence = state.history?.at(-1)?.sequence ?? 0;
  const turnKey = `${state.gameId}:${npc.id}:${lastSequence}`;
  if (npcTurnInFlight === turnKey || npcTurnHandled === turnKey) return;
  npcTurnInFlight = turnKey;
  npcTurnHandled = turnKey;
  const current = session;
  const run = sessionRun;
  try {
    const [dictionary, privateHand] = await Promise.all([
      ensureNpcWordCache(),
      call(`/api/rooms/${current.roomCode}/npcs/${encodeURIComponent(npc.id)}/hand`, {}, current)
    ]);
    if (!session || run !== sessionRun || session.state.currentTurnParticipantId !== npc.id) return;
    const difficulty = npc.npcDifficulty ?? 'easy';
    const passChance = difficulty === 'strong' ? 0.03 : difficulty === 'medium' ? 0.10 : 0.22;
    if (Math.random() < passChance) {
      const result = await call(
        `/api/rooms/${current.roomCode}/npcs/${encodeURIComponent(npc.id)}/actions`,
        {
          method: 'POST',
          body: JSON.stringify({gameId: session.state.gameId, type: 'end_turn', payload: {emptyTurn: true}})
        },
        current
      );
      await applyRoomState(result, run);
      return;
    }
    const moves = await findNpcMoves(
      dictionary,
      session.state,
      privateHand.tiles ?? [],
      npc.npcDifficulty ?? 'easy',
      npc.npcPreferences
    );
    let committed = false;
    for (const move of moves) {
      const baseAction = {gameId: session.state.gameId, type: 'validate_turn', payload: {tiles: move.tiles}};
      try {
        const validation = await call(
          `/api/rooms/${current.roomCode}/npcs/${encodeURIComponent(npc.id)}/actions`,
          {method: 'POST', body: JSON.stringify(baseAction)},
          current
        );
        if (!Array.isArray(validation.words)
          || !Array.isArray(validation.dictionaries)
          || validation.words.length !== validation.dictionaries.length)
          continue;
        const unknownWords = validation.words.filter((word, index) => validation.dictionaries[index]?.known !== true);
        if (unknownWords.some(word => !move.derived || word.word !== move.word)) continue;
        const result = await call(
          `/api/rooms/${current.roomCode}/npcs/${encodeURIComponent(npc.id)}/actions`,
          {method: 'POST', body: JSON.stringify({...baseAction, type: 'end_turn'})},
          current
        );
        committed = true;
        await applyRoomState(result, run);
        break;
      } catch (error) {
        if (error.message === 'not_your_turn'
          || error.message === 'game_not_active'
          || error.message === 'version_conflict')
          break;
      }
    }
    if (!committed && session && run === sessionRun && session.state.currentTurnParticipantId === npc.id) {
      const result = await call(`/api/rooms/${current.roomCode}/npcs/${encodeURIComponent(npc.id)}/actions`, {
        method: 'POST', body: JSON.stringify({
          gameId: session.state.gameId,
          type: 'end_turn',
          payload: {emptyTurn: true}
        })
      }, current);
      await applyRoomState(result, run);
    }
  } catch (error) {
    if (npcTurnHandled === turnKey) npcTurnHandled = null;
    console.warn('[NPC] Zug konnte nicht ausgeführt werden', error);
  } finally {
    if (npcTurnInFlight === turnKey) npcTurnInFlight = null;
  }
}
async function call(path, options = {}, authSession = session) {
  const request = {method: options.method || 'GET', url: base + path};
  const headers = new Headers(authHeaders(authSession));
  if (options.body != null) headers.set('content-type', 'application/json');
  for (const [name, value] of new Headers(options.headers)) headers.set(name, value);
  let response;
  try {
    response = await fetch(request.url, {...options, headers});
  } catch (cause) {
    console.error('[API-Fehler] Netzwerkfehler', {...request, error: cause?.message || String(cause), cause});
    throw cause;
  }
  const raw = await response.text();
  let data = {};
  try {data = raw ? JSON.parse(raw) : {};} catch {data = {};}
  if (!response.ok) {
    const responseText = data.error || data.message || data.detail || raw || '(leere Antwort)';
    console.error('[API-Fehler]', {
      ...request,
      status: response.status,
      statusText: response.statusText,
      responseText,
      rawResponse: raw || null
    });
    const error = new Error(data.error || `http_${response.status}`);
    error.status = response.status;
    throw error;
  }
  return data;
}
function setError(message, room = false) {$(room ? 'error' : 'landingError').textContent = message || '';}
function ensureCommentColorPicker() {
  const input = $('color');
  if (!input || $('colorEnabled')) return;
  input.type = 'color';
  input.removeAttribute('maxlength');
  input.value = '#e5b84b';
  const label = input.closest('label');
  const option = document.createElement('label');
  option.className = 'check comment-color-toggle';
  option.innerHTML = '<input id="colorEnabled" type="checkbox"> Farbe verwenden';
  label?.after(option);
  input.addEventListener('input', () => {
    $('colorEnabled').checked = true;
  });
}
function fillProfile(profile) {
  ensureCommentColorPicker();
  if (!profile) return;
  const avatar = profile.avatar || {};
  savedGravatarHash = avatar.gravatarHash || null;
  managedAvatar = avatar.type === 'managed' ? avatar : null;
  managedName = managedAvatar ? profile.name || null : null;
  $('name').value = profile.name || '';
  $('avatarType').value = avatar.type || 'none';
  $('avatarMotif').value = avatar.motif || 'trefoil';
  $('initials').value = avatar.initials || '';
  initialsCustomized = Boolean(avatar.initials);
  $('initialsFont').value = avatar.font || 'normal';
  if ($('initialsColor')) $('initialsColor').value = avatar.initialsColor || '#ffffff';
  $('avatarBackground').value = avatar.background || 'steel';
  $('gravatarEmail').value = '';
  $('discord').value = profile.discord || '';
  $('color').value = /^#[0-9a-f]{6}$/i.test(profile.color || '') ? profile.color : '#e5b84b';
  if ($('colorEnabled')) $('colorEnabled').checked = Boolean(profile.color);
  $('playerLanguage').value = profile.language || 'de';
  $('country').value = profile.country || '';
  $('name').disabled = avatar.type === 'managed';
  updateAvatarConfigurationVisibility();
  updateAvatarPreview();
}
async function gravatarHash(email) {
  const data = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email.trim().toLowerCase()));
  return [...new Uint8Array(data)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
async function profile() {
  updateAvatarInitials();
  const type = $('avatarType').value;
  const email = $('gravatarEmail').value.trim();
  const hash = type === 'gravatar' ? (email ? await gravatarHash(email) : savedGravatarHash) : null;
  const avatar = type === 'managed' && managedAvatar
    ? managedAvatar
    : {
      type,
      gravatarHash: hash || null,
      initials: type === 'initials' ? $('initials').value.trim().slice(0, 12) : null,
      motif: type === 'motif' ? $('avatarMotif').value : null,
      font: $('initialsFont')?.value || 'normal',
      initialsColor: $('initialsColor')?.value || '#ffffff',
      background: $('avatarBackground').value
    };
  return {
    name: type === 'managed' && managedName ? managedName : $('name').value.trim(),
    avatar,
    discord: $('discord').value.trim() || null,
    color: $('colorEnabled')?.checked ? $('color').value : null,
    language: $('playerLanguage').value,
    country: $('country').value.trim() || null
  };
}
function prepareRoomLink() {
  const linkedRoom = new URLSearchParams(location.search).get('room')?.trim();
  if (linkedRoom) $('joinRoomCode').value = linkedRoom;
}
function iconifyCopyButton(id, label) {
  const button = $(id);
  if (!button) return;
  button.classList.add('icon-button');
  button.textContent = '⧉';
  button.setAttribute('aria-label', label);
  button.title = label;
}
function iconifyCopyButtons() {
  iconifyCopyButton('copyRoomLink', uiText('Raumcode kopieren', 'Copy room code'));
  iconifyCopyButton('copyRulesPanel', uiText('Regelcode kopieren', 'Copy rules code'));
  iconifyCopyButton('copyRulesCode', uiText('Regelcode kopieren', 'Copy rules code'));
}
function showCopySuccess(id) {
  const button = $(id);
  if (!button) return;
  button.textContent = '✓';
  setTimeout(iconifyCopyButtons, 1600);
}
function updateRulesToggleLabel() {
  const button = $('rulesButton');
  if (!button) return;
  button.textContent = $('rulesPanel')?.hidden
    ? uiText('Regeln anzeigen', 'Show rules')
    : uiText('Regeln ausblenden', 'Hide rules');
}
document.addEventListener('click', event => {
  const popup = $('rulesInfoPopup');
  if (!popup || popup.hidden || event.target.closest('.rules-info-popup, [data-rule-info]')) return;
  hideRulesInfo();
});
async function copyRoomLink() {
  if (!session) return;
  const button = $('copyRoomLink');
  try {
    const value = session.roomCode;
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value); else {
      const field = document.createElement('textarea');
      field.value = value;
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.append(field);
      field.select();
      document.execCommand('copy');
      field.remove();
    }
    showCopySuccess('copyRoomLink');
  } catch {
    setError(uiText('Der Raumcode konnte nicht kopiert werden.', 'The room code could not be copied.'), true);
  }
}
function decodeRulesCode(code) {
  if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{9}$/.test(code)) return null;
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let body = 0n;
  for (const character of code) {
    const digit = alphabet.indexOf(character);
    if (digit < 0) return null;
    body = (body << 6n) | BigInt(digit);
  }
  const schemaVersion = Number((body >> 50n) & 15n);
  const payload = Number((body >> 8n) & ((1n << 42n) - 1n));
  const gameId = payload & 15;
  if (schemaVersion !== 0 || gameId === 15) return null;
  const checksum = Number(body & 255n);
  if (checksum !== ruleCodeChecksum(gameId, schemaVersion, payload)) return null;
  return {gameId, schemaVersion, payload};
}
function ruleInfoButton(key, label) {
  return `<button type="button" class="rule-info-button" data-rule-info="${key}" aria-label="${escapeHtml(label)}" aria-expanded="false">i</button>`;
}
function ruleInfoText(key) {
  const texts = {
    global: {
      de: 'Diese Regeln legen fest, wie Wörter auf dem Spielfeld gebildet und geprüft werden. Horizontale und vertikale Reihen können Wörter bilden; diagonale Reihen gelten nicht als Wörter.',
      en: 'These rules define how words are formed and checked on the board. Horizontal and vertical rows can form words; diagonal rows do not count as words.'
    },
    game: {
      de: 'Der Spieltyp bestimmt die grundlegenden Abläufe und den verfügbaren Regelsatz. Weitere Spieltypen können später eigene Optionen erhalten.',
      en: 'The game type determines the basic flow and the available rule set. Additional game types may receive their own options later.'
    },
    hand: {
      de: 'Legt fest, wie viele Spielsteine ein Spieler höchstens auf der Hand haben darf. Spielstandard verwendet die für diesen Spieltyp vorgesehene Größe.',
      en: 'Sets the maximum number of tiles a player may hold. Game default uses the hand size defined for this game type.'
    },
    multiple: {
      de: 'Bei ausgeschalteter Option müssen alle neu gelegten Steine zu einem Wort gehören. Weitere Wörter, die dabei senkrecht oder waagerecht entstehen, zählen ebenfalls.',
      en: 'When disabled, all newly placed tiles must belong to one word. Additional words formed horizontally or vertically still count.'
    },
    scope: {
      de: 'Legt fest, welche Steine bei der Wortprüfung berücksichtigt werden. Damit kann zwischen einer Prüfung der neu gelegten Steine und einer umfassenderen Prüfung gewählt werden.',
      en: 'Defines which tiles are considered during word validation. This can range from checking only newly placed tiles to checking a more comprehensive word area.'
    },
    diagonal: {
      de: 'Standardmäßig sind diagonale Berührungen erlaubt. Ist diese Option aktiviert, wird ein Zug abgelehnt, wenn dadurch diagonal benachbarte Buchstabenfolgen entstehen.',
      en: 'Diagonal contacts are allowed by default. When enabled, a move is rejected if it creates diagonally adjacent letter sequences.'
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
  $('rulesInfoText').textContent = key === 'scope'
    ? uiText(
      'Legt fest, welche Steine eines Worts Punkte bringen. Geprüft wird immer das vollständige Wort.',
      'Sets which tiles in a word earn points. Every word is checked in full.'
    )
    : ruleInfoText(key);
  popup.hidden = false;
  document
    .querySelectorAll('.rule-info-button')
    .forEach(button => button.setAttribute('aria-expanded', button === source ? 'true' : 'false'));
  source?.focus();
}
function hideRulesInfo() {
  const popup = $('rulesInfoPopup');
  if (!popup) return;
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
  panel.innerHTML = `
    <div class="rules-panel-header"><h2>Regeln</h2></div>
    <div class="rules-game-selection">
      <label id="gameSelectionLabel" for="gameSelection">Spieltyp</label>
      <select id="gameSelection" disabled><option value="scrabble">Scrabble</option><option value="dice">Scrabble Dice</option></select>
    </div>
    <div id="rulesContent"></div>
    <div id="rulesInfoPopup" class="rules-info-popup" role="dialog" aria-labelledby="rulesInfoTitle" hidden>
      <button id="closeRulesInfo" type="button" aria-label="Regelhinweis schließen">×</button>
      <h3 id="rulesInfoTitle"></h3><p id="rulesInfoText"></p>
    </div>
    <div class="rules-code-editor">
      <label for="rulesCodeEditor">Regelcode</label>
      <div><input id="rulesCodeEditor" maxlength="9" pattern="[A-Za-z0-9_\\-]{9}" autocapitalize="none" spellcheck="false">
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
  $('applyRulesCode').addEventListener('click', applyRulesCode);
  $('rulesContent').addEventListener('change', event => {
    if (!event.target.matches('select, input[type=checkbox]')) return;
    if ($('rulesCodeEditor').readOnly) {
      previewRulesCode();
      return;
    }
    if (event.target.matches('select')) updateRuleProfileKey(event.target);
    updateCustomRuleFields();
    $('rulesCodeEditor').value = ruleCodeFromControls();
    clearRulesCodeError();
  });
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
function canConfigureGame(state) {
  return ['waiting', 'ended'].includes(state.gameStatus) &&
    state.participants.some(participant => participant.id === session?.participantId && participant.isLeader);
}
function roomPlayersInTurnOrder(state) {
  const positions = new Map((state.playerOrder ?? []).map((id, index) => [id, index]));
  const last = Number.MAX_SAFE_INTEGER;
  return state.participants.filter(player => player.role === 'player')
    .sort((a, b) => (positions.get(a.id) ?? last) - (positions.get(b.id) ?? last));
}
function openPlayerOrder() {
  const state = session?.state;
  if (!state || !canConfigureGame(state)) return;
  const dialog = $('playerOrderDialog') ?? createPlayerOrderDialog();
  playerOrderDraft = {
    gameId: state.gameId,
    run: sessionRun,
    ids: roomPlayersInTurnOrder(state).map(player => player.id)
  };
  $('playerOrderTitle').textContent = uiText('Spieler-Reihenfolge', 'Player order');
  $('playerOrderError').textContent = '';
  dialog.showModal();
  renderPlayerOrderDialog(state);
}
function createPlayerOrderDialog() {
  const dialog = document.createElement('dialog');
  dialog.id = 'playerOrderDialog';
  dialog.className = 'player-order-dialog';
  dialog.setAttribute('aria-labelledby', 'playerOrderTitle');
  dialog.innerHTML = `
    <h2 id="playerOrderTitle"></h2>
    <div class="player-order-tools">
      <button id="shufflePlayerOrder" type="button"></button>
      <button id="sortPlayerOrder" type="button"></button>
    </div>
    <ol id="playerOrderList"></ol>
    <p id="playerOrderError" role="alert"></p>
    <footer>
      <button id="savePlayerOrder" type="button"></button>
      <button id="closePlayerOrder" type="button"></button>
    </footer>`;
  document.body.append(dialog);
  const list = $('playerOrderList');
  let dragged = null;
  let dropTarget = null;
  function clearDropTarget() {
    dropTarget?.classList.remove('player-order-drop-target');
    dropTarget = null;
  }
  function movePlayer(id, target) {
    const ids = playerOrderDraft.ids;
    const index = ids.indexOf(id);
    if (index < 0 || target < 0 || target >= ids.length || index === target) return;
    const [player] = ids.splice(index, 1);
    ids.splice(target, 0, player);
    renderPlayerOrderDialog(session.state);
  }
  list.addEventListener('dragstart', event => {
    const row = event.target.closest('li[data-player-id]');
    if (!row?.draggable) return;
    dragged = row.dataset.playerId;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', dragged);
  });
  list.addEventListener('dragover', event => {
    const row = event.target.closest('li[data-player-id]');
    if (!dragged || !row || playerOrderDraft?.pending) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (dropTarget !== row) {
      clearDropTarget();
      dropTarget = row;
      row.classList.add('player-order-drop-target');
    }
  });
  list.addEventListener('drop', event => {
    const row = event.target.closest('li[data-player-id]');
    if (!dragged || !row || playerOrderDraft?.pending) return;
    event.preventDefault();
    movePlayer(dragged, playerOrderDraft.ids.indexOf(row.dataset.playerId));
    clearDropTarget();
    dragged = null;
  });
  list.addEventListener('dragend', () => {
    clearDropTarget();
    dragged = null;
  });
  list.addEventListener('click', event => {
    const button = event.target.closest('[data-step]');
    if (!button || !playerOrderDraft || playerOrderDraft.pending) return;
    const id = button.closest('li').dataset.playerId;
    const step = Number(button.dataset.step);
    movePlayer(id, playerOrderDraft.ids.indexOf(id) + step);
    const row = [...list.children].find(entry => entry.dataset.playerId === id);
    (row?.querySelector(`[data-step="${step}"]:enabled`) ?? row?.querySelector('button:enabled'))?.focus();
  });
  $('shufflePlayerOrder').addEventListener('click', () => {
    const {ids} = playerOrderDraft;
    for (let index = ids.length - 1; index > 0; index--) {
      const peer = Math.floor(Math.random() * (index + 1));
      [ids[index], ids[peer]] = [ids[peer], ids[index]];
    }
    renderPlayerOrderDialog(session.state);
  });
  $('sortPlayerOrder').addEventListener('click', () => {
    const names = new Map(roomPlayersInTurnOrder(session.state).map(player => [player.id, player.displayName]));
    const collator = new Intl.Collator(document.documentElement.lang, {sensitivity: 'base', numeric: true});
    playerOrderDraft.ids.sort((a, b) => collator.compare(names.get(a), names.get(b)));
    renderPlayerOrderDialog(session.state);
  });
  $('savePlayerOrder').addEventListener('click', savePlayerOrder);
  $('closePlayerOrder').addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => {if (playerOrderDraft?.pending) event.preventDefault();});
  dialog.addEventListener('close', () => {if (!dialog.open) playerOrderDraft = null;});
  return dialog;
}
function renderPlayerOrderDialog(state) {
  const dialog = $('playerOrderDialog');
  if (!dialog?.open) return;
  const draft = playerOrderDraft;
  if (!draft || draft.run !== sessionRun || draft.gameId !== state.gameId || !canConfigureGame(state)) {
    dialog.close();
    return;
  }
  const players = new Map(roomPlayersInTurnOrder(state).map(player => [player.id, player]));
  draft.ids = [...new Set([...draft.ids.filter(id => players.has(id)), ...players.keys()])];
  const list = $('playerOrderList');
  const pending = draft.pending === true;
  $('playerOrderTitle').textContent = uiText('Spieler-Reihenfolge', 'Player order');
  $('shufflePlayerOrder').textContent = uiText('Zufällig', 'Shuffle');
  $('sortPlayerOrder').textContent = uiText('Nach Name', 'By name');
  $('savePlayerOrder').textContent = uiText('Speichern', 'Save');
  $('closePlayerOrder').textContent = uiText('Schließen', 'Close');
  $('shufflePlayerOrder').disabled = $('sortPlayerOrder').disabled = pending || draft.ids.length < 2;
  $('savePlayerOrder').disabled = pending;
  $('closePlayerOrder').disabled = pending;
  const renderKey = JSON.stringify([
    pending,
    document.documentElement.lang,
    draft.ids.map(id => [id, players.get(id).displayName])
  ]);
  if (list.dataset.renderKey === renderKey) return;
  list.dataset.renderKey = renderKey;
  list.replaceChildren(...draft.ids.map((id, index) => {
    const name = players.get(id).displayName;
    const row = document.createElement('li');
    row.dataset.playerId = id;
    row.draggable = !pending && draft.ids.length > 1;
    const content = document.createElement('div');
    const label = document.createElement('span');
    label.textContent = name;
    content.append(label);
    for (const step of [-1, 1]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.step = step;
      button.textContent = step < 0 ? '↑' : '↓';
      button.setAttribute('aria-label', step < 0 ? uiText(`${name} nach oben`, `Move ${name} up`) :
        uiText(`${name} nach unten`, `Move ${name} down`));
      button.disabled = pending || index + step < 0 || index + step >= draft.ids.length;
      content.append(button);
    }
    row.append(content);
    return row;
  }));
}
async function savePlayerOrder() {
  const draft = playerOrderDraft;
  const current = session;
  if (!current || !draft || draft.pending || !canConfigureGame(current.state)) return;
  draft.pending = true;
  $('playerOrderError').textContent = '';
  renderPlayerOrderDialog(current.state);
  try {
    const state = await call(`/api/rooms/${current.roomCode}/player-order`, {
      method: 'POST',
      body: JSON.stringify({gameId: draft.gameId, playerIds: draft.ids})
    }, current);
    await applyRoomState(state, draft.run);
    if (draft === playerOrderDraft) $('playerOrderDialog').close();
  } catch (error) {
    if (draft.run !== sessionRun || draft !== playerOrderDraft) return;
    if (error.status === 401 || error.status === 410) {
      $('playerOrderDialog').close();
      fail(error, draft.run);
      return;
    }
    $('playerOrderError').textContent = errorText(error);
    if (error.status === 409) {
      await call(`/api/rooms/${current.roomCode}/state`, {}, current)
        .then(state => applyRoomState(state, draft.run)).catch(() => {});
    }
  } finally {
    draft.pending = false;
    if (draft === playerOrderDraft && session) renderPlayerOrderDialog(session.state);
  }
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
  const ended = state.gameStatus === 'ended';
  const editable = !dice && canConfigureGame(state);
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
  input.value = code;
  input.readOnly = !editable;
  $('applyRulesCode').disabled = !editable || rulesSaveRun === sessionRun;
  $('applyRulesCode').textContent = uiText('Übernehmen', 'Apply');
  if (dice) {
    content.innerHTML = `<p class="hint">${uiText(
      'Bis zu zwei Würfel pro Spieler. Der erste Spieler erhält den Starterwürfel einmalig. Gelegte Würfel bleiben beim Rundenwechsel liegen. Wer passt, behält seine Würfel.',
      'Up to two dice per player. The first player receives the starter die once. Placed dice stay on the board between rounds. Players who pass keep their dice.'
    )}</p>`;
    clearRulesCodeError();
    return;
  }

  const fields = ruleFields();
  content.innerHTML = `
    ${ended ? `<p class="hint">${uiText('Regeln für die nächste Partie', 'Rules for the next game')}</p>` : ''}
    <div class="rules-group"><h3>${uiText('Globale Regeln', 'Global rules')}</h3>
      <ul>
        <li>${uiText(
    'Wörter verlaufen horizontal oder vertikal. Diagonale Berührungen sind erlaubt.',
    'Words run horizontally or vertically. Diagonal contact is allowed.'
  )}</li>
        <li>${uiText(
    'Jeder Stein hat einen Konsonanten und alle fünf Vokale (a, e, I, o, u). Durch Drehen wählst du den sichtbaren Buchstaben.',
    'Each tile has one consonant and all five vowels (a, e, I, o, u). Rotate the tile to choose which letter faces up.'
  )}</li>
      </ul>
    </div>
    <div class="rules-group"><h3>${uiText('Zugregeln', 'Turn rules')}</h3>
      <ul>${fields.slice(0, 5).map(field => renderRuleField(field)).join('')}
        <li class="rule-field" data-custom-rule-field hidden><label class="rule-field-label" for="ruleCustomTurnTime">${uiText('Minuten pro Zug', 'Minutes per turn')}</label>
          <input id="ruleCustomTurnTime" type="number" min="1" max="60" step="1" required></li>
      </ul>
    </div>
    <div class="rules-group"><h3>${uiText('Partieregeln', 'Game rules')}</h3>
      <ul>${fields.slice(5, 9).map(field => renderRuleField(field)).join('')}</ul>
    </div>
    <div class="rules-group planned-rules"><h3>${uiText('Vorbereitete Regeln', 'Prepared rules')}</h3>
      <p class="hint">${uiText(
    'Diese Profile werden im Code gespeichert. Ihre Spielwirkung und freie Werte folgen später.',
    'These profiles are saved in the code. Their effects and custom values are pending.'
  )}</p>
      <ul>${fields.slice(9).map(field => renderRuleField(field)).join('')}</ul>
    </div>`;
  const decoded = decodeRulesCode(code);
  const customMinutes = ((decoded?.payload >> 13) & 7) === 7
    ? Math.round((Number(settings.turnTimeLimitSeconds) || 0) / 60)
    : 1;
  $('ruleCustomTurnTime').value = Math.max(1, customMinutes);
  $('ruleCustomScoreTarget').value = ((decoded?.payload >> 22) & 7) === 6 ? settings.scoreTargetPoints ?? '' : '';
  $('ruleCustomTotalTime').value = ((decoded?.payload >> 19) & 7) === 7 && settings.totalTimeLimitSeconds != null
    ? settings.totalTimeLimitSeconds / 60
    : '';
  $('ruleCustomRoundLimit').value = ((decoded?.payload >> 25) & 7) === 6 ? settings.roundLimit ?? '' : '';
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
  const rulesCode = $('rulesCodeEditor').value.trim();
  const decoded = decodeRulesCode(rulesCode);
  const customTime = ((decoded?.payload >> 13) & 7) === 7 ? $('ruleCustomTurnTime') : null;
  const customTarget = ((decoded?.payload >> 22) & 7) === 6 ? $('ruleCustomScoreTarget') : null;
  const customTotalTime = ((decoded?.payload >> 19) & 7) === 7 ? $('ruleCustomTotalTime') : null;
  const customRounds = ((decoded?.payload >> 25) & 7) === 6 ? $('ruleCustomRoundLimit') : null;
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
  if (!decoded || decoded.gameId !== 0) {
    setRulesCodeError(new Error('invalid_rules_code'));
    return false;
  }
  if ([customTime, customTarget, customTotalTime, customRounds].some(field => field && !field.reportValidity()))
    return false;
  clearRulesCodeError();
  rulesSaveRun = run;
  button.disabled = true;
  updateStartRoundButton(current.state);
  updateRematchButtons(current.state);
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
      updateStartRoundButton(session?.state);
      if (session) updateRematchButtons(session.state);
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
    + '<span id="rulesCodeLabel">Regelcode:</span> <code id="rulesCodeDisplay"></code> <button id="copyRulesCode" type="button">Regelcode kopieren</button></span>';
  heading.append(row);
  if (roomButton) row.firstElementChild.append(roomButton);
  $('copyRulesCode').addEventListener('click', copyRulesCode);
}
async function copyRulesCode() {
  const code = session?.state?.rulesCode;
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
function feedTabLabel(id, text) {
  const button = $(id);
  if (button?.firstChild) button.firstChild.textContent = `${text} `;
}
function updateFeedTabs() {
  const chatActive = feedTab === 'chat';
  $('chatTab').classList.toggle('active', chatActive);
  $('historyTab').classList.toggle('active', !chatActive);
  $('chatTab').setAttribute('aria-selected', chatActive ? 'true' : 'false');
  $('historyTab').setAttribute('aria-selected', chatActive ? 'false' : 'true');
  $('chatPanel').hidden = !chatActive;
  $('historyPanel').hidden = chatActive;
  for (const kind of ['chat', 'history']) {
    const badge = $(kind === 'chat' ? 'chatUnread' : 'historyUnread');
    badge.textContent = feedUnread[kind];
    badge.hidden = feedUnread[kind] === 0;
  }
}
function renderFeed(state) {
  if (feedRoomCode !== state.roomCode) {
    feedRoomCode = state.roomCode;
    feedUnread = {chat: 0, history: 0};
    feedSequences = {chat: 0, history: 0};
    feedTab = 'chat';
  }
  const comments = state.comments ?? [];
  const history = state.history ?? [];
  for (const [kind, entries] of [['chat', comments], ['history', history]]) {
    const newEntries = entries.filter(entry => entry.sequence > feedSequences[kind]);
    if (feedTab !== kind) feedUnread[kind] += newEntries.length;
    if (newEntries.length) feedSequences[kind] = Math.max(...newEntries.map(entry => entry.sequence));
  }
  const chatBox = $('chatMessages');
  const historyBox = $('historyEntries');
  chatBox.innerHTML = comments.length ? comments.slice().reverse().map(item => {
    const color = /^#[0-9a-f]{6}$/i.test(item.color || '') ? item.color : '';
    return `<p${color ? ` style="color:${color}"` : ''}>`
      + `<strong>${escapeHtml(item.displayName || '')}</strong>: ${escapeHtml(item.text || '')}</p>`;
  }).join('') : `<p class="empty">${uiText('Noch keine Chatnachrichten.', 'No chat messages yet.')}</p>`;
  historyBox.innerHTML = history.length ? history.slice().reverse().map(item => {
    const name = escapeHtml(item.displayName || '');
    const parts = [historyHeading(item), name].filter(Boolean);
    const label = historyLabelMarkup(item);
    const points = historyPointsMarkup(item);
    return `<p class="history-entry">`
      + `<span class="history-entry-main">${parts.length ? `${parts.join(' · ')}${name ? ' -> ' : ' · '}` : ''}${label}</span>`
      + `${points ? `<span class="history-entry-points">${points}</span>` : ''}</p>`;
  }).join('') : `<p class="empty">${uiText('Noch keine Historieneinträge.', 'No history entries yet.')}</p>`;
  $('downloadHistory').disabled = !history.length;
  updateFeedTabs();
  positionHistoryPopups();
}
function positionHistoryPopups() {
  const history = $('historyEntries');
  const links = history.querySelectorAll('.history-word-link:is(:hover, :focus-visible)');
  if (!links.length) return;
  const {clientWidth, clientHeight} = document.documentElement;
  const feed = history.getBoundingClientRect();
  const margin = 8;
  const gap = 6;

  for (const link of links) {
    const popup = link.querySelector('.history-word-popup');
    if (!popup) continue;
    const anchor = link.getBoundingClientRect();
    const visible = anchor.bottom > Math.max(feed.top, 0) &&
      anchor.top < Math.min(feed.bottom, clientHeight);
    popup.style.visibility = visible ? 'visible' : 'hidden';
    if (!visible) continue;

    const {width, height} = popup.getBoundingClientRect();
    const left = (anchor.left + anchor.right - width) / 2;
    const below = anchor.bottom + gap;
    const above = anchor.top - gap - height;
    const top = below + height > clientHeight - margin && above >= margin ? above : below;
    popup.style.left = `${Math.max(margin, Math.min(left, clientWidth - width - margin))}px`;
    popup.style.top = `${Math.max(margin, Math.min(top, clientHeight - height - margin))}px`;
  }
}
function historyHeading(item) {
  const move = item.data?.move ?? item.move;
  const round = item.data?.round ?? item.round;
  const labels = [];
  if (move != null) labels.push(`${uiText('Zug', 'Turn')} ${escapeHtml(move)}`);
  if (round != null) labels.push(`${uiText('Runde', 'Round')} ${escapeHtml(round)}`);
  return labels.length ? `<strong>${labels.join(' · ')}</strong>` : '';
}
function recordedMovePoints(item) {return Number.isFinite(item.data?.points) ? item.data.points : 0;}
function pointsText(points) {return `${points} ${uiText('P', 'pts')}`;}
function historyWordTiles(item) {
  const tiles = item.type === 'starter' ? item.data?.tiles : item.data?.words?.[0]?.tiles;
  if (!Array.isArray(tiles)) return [];
  const newPositions = new Set((item.data?.tiles ?? []).map(boardPosition));
  return tiles.map(tile => ({...tile, isNew: newPositions.has(boardPosition(tile))}));
}
function historyWordMarkup(item) {
  const data = item.data && typeof item.data === 'object' ? item.data : {};
  const line = historyWordTiles(item);
  const plainWord = line.length ? line.map(tile => tile.face || '').join('') : String(data.word || item.word || '');
  const word = line.length
    ? line
      .map(tile => `<span class="history-letter${tile.isNew ? '' : ' history-letter-existing'}">${escapeHtml(tile.face || '')}</span>`)
      .join('')
    : escapeHtml(plainWord);
  const dictionary = data.dictionary && typeof data.dictionary === 'object' ? data.dictionary : {};
  const url = uiText(dictionary.wikiUrlDe, dictionary.wikiUrlEn);
  const translation = uiText(dictionary.german, dictionary.english);
  const partOfSpeech = typeof dictionary.partOfSpeech === 'string' ? dictionary.partOfSpeech.split(':')[0] : '';
  const popupText = `${plainWord}${partOfSpeech ? ` (${partOfSpeech})` : ''}${translation ? `: ${translation}` : ''}`;
  const popup = `<span class="history-word-popup" role="tooltip">${escapeHtml(popupText)}</span>`;
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return word;
  return `<a class="history-word-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${word}${popup}</a>`;
}
function historyMultipleWordMarkup(item) {
  const data = item.data && typeof item.data === 'object' ? item.data : {};
  const words = Array.isArray(data.words)
    ? data.words.filter(entry => entry && typeof entry.word === 'string' && entry.word)
    : [];
  const dictionaries = Array.isArray(data.dictionaries) ? data.dictionaries : [];
  return words.map((entry, index) => {
    const dictionary = dictionaries[index] && typeof dictionaries[index] === 'object' ? dictionaries[index] : {};
    const url = uiText(dictionary.wikiUrlDe, dictionary.wikiUrlEn);
    const translation = uiText(dictionary.german, dictionary.english);
    const popup = translation
      ? `<span class="history-word-popup" role="tooltip">${escapeHtml(`${entry.word}: ${translation}`)}</span>`
      : '';
    const word = escapeHtml(entry.word);
    return typeof url === 'string' && /^https:\/\//i.test(url)
      ? `<a class="history-word-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${word}${popup}</a>`
      : `${word}${popup}`;
  }).join(' · ');
}
function historyLabelMarkup(item) {
  const data = item.data && typeof item.data === 'object' ? item.data : {};
  if (Array.isArray(data.words) && data.words.length > 1) return historyMultipleWordMarkup(item);
  if (item.type === 'starter' || item.word || data.word) return historyWordMarkup(item);
  return escapeHtml(historyLabel(item));
}
function historyPointsMarkup(item) {
  const data = item.data && typeof item.data === 'object' ? item.data : {};
  if (item.type === 'starter') return uiText('Starterstein', 'Starter tile');
  if (item.word || data.word) return pointsText(recordedMovePoints(item));
  return '';
}
function historyLabel(item) {
  const data = item.data ?? {};
  if (item.type === 'word') {
    const words = Array.isArray(data.words) ? data.words.map(entry => entry.word).filter(Boolean).join(' · ') : '';
    return `${words || data.word || item.word || uiText('Wortzug', 'Word turn')} · ${pointsText(recordedMovePoints(item))}`;
  }
  if (item.type === 'starter') return `${uiText('Starterwort', 'Starter word')}: ${data.word ?? ''}`;
  if (item.type === 'timeout') {
    const label = uiText('Zeit abgelaufen', 'Time expired');
    return data.skippedDisplayName ? `${label} (${data.skippedDisplayName})` : label;
  }
  if (item.type === 'empty_turn') return uiText('Leerer Zug', 'Empty turn');
  if (item.type === 'scrabble_redeal')
    return uiText('Alle haben gepasst. Steine neu verteilt.', 'Everyone passed. Tiles redealt.');
  if (item.type === 'game_end') {
    if (data.reason === 'total_time_expired')
      return uiText('Partie beendet: Gesamtzeit abgelaufen', 'Game ended: total time expired');
    if (data.reason === 'round_limit_reached')
      return uiText('Partie beendet: Rundenlimit erreicht', 'Game ended: round limit reached');
    if (data.reason === 'score_target_reached')
      return uiText('Partie beendet: Punkteziel erreicht', 'Game ended: score target reached');
    if (data.reason === 'hand_emptied') return uiText('Partie beendet: Hand leer', 'Game ended: hand emptied');
    if (data.reason === 'all_passed')
      return uiText('Partie beendet: Alle haben gepasst', 'Game ended: everyone passed');
    if (data.reason === 'dice_exhausted')
      return uiText('Partie beendet: Alle Würfel aufgebraucht', 'Game ended: all dice used');
    if (data.reason === 'manual') return uiText('Partie manuell beendet', 'Game ended manually');
    return uiText('Partie beendet', 'Game ended');
  }
  return item.type || uiText('Ereignis', 'Event');
}
function selectFeedTab(tab) {
  feedTab = tab;
  feedUnread[tab] = 0;
  updateFeedTabs();
}
async function submitComment(event) {
  event.preventDefault();
  const input = $('chatInput');
  const text = input.value.trim();
  if (!text || !session) return;
  const button = $('chatForm').querySelector('button');
  input.disabled = true;
  button.disabled = true;
  try {
    const comment = await call(
      `/api/rooms/${session.roomCode}/comments`,
      {method: 'POST', body: JSON.stringify({text})},
      session
    );
    session = {...session, state: {...session.state, comments: [...(session.state.comments || []), comment]}};
    input.value = '';
    show(session.state);
  } catch (e) {
    fail(e);
  } finally {
    input.disabled = false;
    button.disabled = false;
    input.focus();
  }
}
function downloadHistory() {
  const history = Array.isArray(session?.state?.history) ? session.state.history : [];
  if (!history.length) return;
  const rows = [
    uiText(['Sequenz', 'Absender', 'Ereignis'], ['Sequence', 'Author', 'Event']),
    ...history.map(item => [item.sequence ?? '', item.displayName ?? '', historyLabel(item)])
  ];
  const csv = rows.map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([`\ufeff${csv}`], {type: 'text/csv;charset=utf-8'}));
  link.download = `${session.roomCode}-${uiText('historie', 'history')}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
function saveProfile(profileValue) {
  if ($('rememberProfile').checked)
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profileValue)); else localStorage.removeItem(PROFILE_KEY);
}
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
function updateAvatarColorControls() {
  const picker = $('avatarColorPicker');
  if (!picker) return;
  const value = avatarColorTarget === 'background' ? $('avatarBackground').value : $('initialsColor').value;
  picker.value = /^#[0-9a-f]{6}$/i.test(value)
    ? value
    : (avatarColorPresets[value]?.[avatarColorTarget === 'background' ? 'background' : 'text'] || '#ffffff');
  $('avatarColorText').textContent = avatarColorTarget === 'background'
    ? uiText('Hintergrund', 'Background')
    : uiText('Vordergrund', 'Foreground');
  $('avatarColorBackgroundPreview').style.background = $('avatarBackground').value.startsWith('#')
    ? $('avatarBackground').value
    : (avatarColorPresets[$('avatarBackground').value]?.background || avatarColorPresets.steel.background);
  $('avatarColorTextPreview').style.background = $('initialsColor').value.startsWith('#')
    ? $('initialsColor').value
    : (avatarColorPresets[$('avatarBackground').value]?.text || avatarColorPresets.steel.text);
}
function setAvatarColorTarget(target) {
  avatarColorTarget = target;
  document.querySelectorAll('[data-avatar-color-target]').forEach(button => {
    const selected = button.dataset.avatarColorTarget === target;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', selected ? 'true' : 'false');
  });
  updateAvatarColorControls();
}
function setAvatarPreset(name) {
  const preset = avatarColorPresets[name];
  if (!preset) return;
  if (avatarColorTarget === 'background') {
    $('avatarBackground').value = name;
  } else $('initialsColor').value = preset.background;
  updateAvatarPreview();
  updateAvatarColorControls();
}
function ensureAvatarColorControls() {
  if ($('avatarColorPicker')) return;
  const panel = document.createElement('div');
  panel.className = 'avatar-colors';
  panel.innerHTML = '<span class="avatar-color-label">Avatar-Farben</span><div class="avatar-color-presets">'
    + '<button type="button" data-avatar-preset="steel">Stahl</button>'
    + '<button type="button" data-avatar-preset="crimson">Karmesin</button>'
    + '<button type="button" data-avatar-preset="gold">Gold</button>'
    + '<button type="button" data-avatar-preset="void">Dunkel</button></div><div class="avatar-color-editor">'
    + '<button type="button" data-avatar-color-target="background">Hintergrund ändern</button>'
    + '<button type="button" data-avatar-color-target="foreground">Vordergrund ändern</button>'
    + '<input id="avatarColorPicker" type="color" value="#536572"><span id="avatarColorText">Hintergrund</span>'
    + '<button type="button" class="avatar-color-preview" id="avatarColorBackgroundPreview" data-avatar-color-target="background" aria-label="Hintergrundfarbe"></button>'
    + '<button type="button" class="avatar-color-preview" id="avatarColorTextPreview" data-avatar-color-target="foreground" aria-label="Vordergrundfarbe"></button></div>';
  const background = $('avatarBackground')?.closest('label');
  const text = $('initialsColor')?.closest('label');
  const grid = $('avatarBackground')?.closest('.grid');
  const state = document.createElement('div');
  state.className = 'avatar-color-state';
  state.hidden = true;
  document.body.append(state);
  if (background) state.append(background);
  if (text) state.append(text);
  grid?.after(panel);
  panel.querySelectorAll('[data-avatar-preset]').forEach(button => button.addEventListener('click', event => {
    event.preventDefault();
    setAvatarPreset(button.dataset.avatarPreset);
  }));
  panel.querySelectorAll('[data-avatar-color-target]').forEach(button => button.addEventListener('click', event => {
    event.preventDefault();
    setAvatarColorTarget(button.dataset.avatarColorTarget);
  }));
  $('avatarColorPicker').addEventListener('input', event => {
    const value = event.target.value;
    if (avatarColorTarget === 'background') {
      $('avatarBackground').value = value;
      const option = document.createElement('option');
      option.value = value;
      option.textContent = uiText('Eigene Farbe', 'Custom color');
      option.hidden = true;
      $('avatarBackground').append(option);
      $('avatarBackground').value = value;
    } else $('initialsColor').value = value;
    updateAvatarPreview();
    updateAvatarColorControls();
  });
  setAvatarColorTarget('background');
}
function updateAvatarConfigurationVisibility() {
  const type = $('avatarType')?.value;
  const detail = $('avatarCustomize');
  if (!detail) return;
  const ids = ['initials', 'initialsFont', 'initialsColor', 'avatarMotif', 'gravatarEmail'];
  const labels = Object.fromEntries(ids.map(id => [id, $(id)?.closest('label')]));
  const colorPanel = $('avatarColorPicker')?.closest('.avatar-colors');
  ids.forEach(id => {
    if (labels[id]) labels[id].hidden = true;
  });
  if (colorPanel) colorPanel.hidden = true;
  detail.hidden = type === 'none';
  detail.open = type !== 'none';
  const visible = {
    initials: ['initials', 'initialsFont', 'initialsColor'],
    motif: ['avatarMotif'],
    gravatar: ['gravatarEmail']
  }[type]
    || [];
  visible.forEach(id => {
    if (labels[id]) labels[id].hidden = false;
  });
  if (type === 'initials' || type === 'motif') if (colorPanel) colorPanel.hidden = false;
  if (type === 'managed') {
    let status = $('managedAvatarStatus');
    if (!status) {
      status = document.createElement('p');
      status.id = 'managedAvatarStatus';
      status.className = 'hint';
      detail.append(status);
    }
    status.textContent = managedAvatar
      ? uiText('Managed Avatar geladen.', 'Managed avatar loaded.')
      : uiText('Kein Managed Avatar verfügbar.', 'No managed avatar is available.');
    status.hidden = false;
  }
}
function ensureAvatarControls() {
  const initials = $('initials');
  if (initials) {
    initials.maxLength = 12;
    initials.placeholder = 'z.B. tlhngch';
  }
  const font = $('initialsFont');
  if (font && !$('initialsColor')) {
    const label = document.createElement('label');
    label.append(document.createTextNode('Schriftfarbe '));
    const input = document.createElement('input');
    input.id = 'initialsColor';
    input.type = 'color';
    input.value = '#ffffff';
    input.title = 'Farbe der Initialen';
    label.append(input);
    font.closest('label')?.after(label);
  }
  const grid = $('avatarBackground')?.closest('.grid');
  const motif = $('avatarMotif')?.closest('label');
  const background = $('avatarBackground')?.closest('label');
  if (grid && motif && background) {
    grid.classList.add('avatar-settings-grid');
    grid.insertBefore(background, motif);
  }
  ensureAvatarColorControls();
  updateAvatarConfigurationVisibility();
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
function setConnected(value) {
  connected = value;
  renderConnection();
}
function renderConnection() {
  if (connected !== null)
    $('connection').textContent = connected ? uiText('verbunden', 'connected') : uiText('Fehler', 'Error');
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
function avatarMarkup(profile) {
  const avatar = profile?.avatar || {};
  if (avatar.type === 'system' && avatar.url === 'assets/avatar-beq.png')
    return '<img class="avatar" src="assets/avatar-beq.png" alt="">';
  if (avatar.type === 'image' && /^assets\/avatars\/[a-z0-9._-]+$/i.test(avatar.url || ''))
    return `<img class="avatar" src="${escapeHtml(avatar.url)}" alt="">`;
  if ((avatar.type === 'gravatar' && /^[a-f0-9]{64}$/.test(avatar.gravatarHash || ''))
    || (avatar.type === 'managed' && /^https:\/\//.test(avatar.url || '')))
    return `<img class="avatar" src="${escapeHtml(avatar.type === 'managed' ? avatar.url : `https://0.gravatar.com/avatar/${avatar.gravatarHash}?s=96&d=mp`)}" alt="">`;
  if (!['initials', 'motif'].includes(avatar.type)) return '';
  const backgrounds = ['steel', 'crimson', 'gold', 'void'];
  const fonts = ['normal', 'lexend', 'piqad'];
  const preset = avatarColorPresets[avatar.background];
  const background = backgrounds.includes(avatar.background) ? avatar.background : 'custom';
  const backgroundColor = /^#[0-9a-f]{6}$/i.test(avatar.background || '')
    ? avatar.background
    : (preset?.background || avatarColorPresets.steel.background);
  const font = fonts.includes(avatar.font) ? avatar.font : 'normal';
  const color = /^#[0-9a-f]{6}$/i.test(avatar.initialsColor || '')
    ? avatar.initialsColor
    : (preset?.text || avatarColorPresets.steel.text);
  const motifFiles = {fist: 'avatar-fist.png', book: 'avatar-book.png', dice: 'avatar-dice.png'};
  const svgMotif = ['trefoil', 'bop', 'batleth'].includes(avatar.motif)
    ? `<span class="avatar-motif-svg avatar-motif-svg-${avatar.motif}" aria-hidden="true"></span>`
    : '';
  const motifFile = motifFiles[avatar.motif] || motifFiles.fist;
  const content = avatar.type === 'motif'
    ? (svgMotif || `<img class="avatar-motif-image" src="assets/${motifFile}" alt="">`)
    : escapeHtml(font === 'piqad' ? klingonToPiqad(avatar.initials || '') : avatar.initials || '');
  return `<span class="avatar-badge ${backgrounds.includes(background) ? `avatar-bg-${background}` : ''}`
    + ` ${avatar.type === 'motif' ? 'avatar-motif' : ''} avatar-font-${font}"`
    + ` style="color:${color};background:${backgroundColor}">${content}</span>`;
}
function ensureMilitaryPreset() {
  const panel = $('avatarColorPicker')?.closest('.avatar-colors');
  if (!panel) return;
  let button = panel.querySelector('[data-avatar-preset="military"]');
  if (button) {
    button.textContent = uiText('Militärgrün', 'Military green');
    return;
  }
  button = document.createElement('button');
  button.type = 'button';
  button.dataset.avatarPreset = 'military';
  button.textContent = uiText('Militärgrün', 'Military green');
  button.addEventListener('click', event => {
    event.preventDefault();
    setAvatarPreset('military');
  });
  panel.querySelector('.avatar-color-presets')?.append(button);
}
function currentAvatarPreview() {
  const type = $('avatarType')?.value || 'none';
  return type === 'managed' && managedAvatar
    ? managedAvatar
    : {
      type,
      initials: $('initials')?.value.trim().slice(0, 12),
      motif: type === 'motif' ? $('avatarMotif')?.value : 'trefoil',
      font: $('initialsFont')?.value || 'normal',
      initialsColor: $('initialsColor')?.value || '#ffffff',
      background: $('avatarBackground')?.value || 'steel',
      gravatarHash: savedGravatarHash
    };
}
function ensureLandingAvatarPreview() {
  const nameLabel = $('name')?.closest('label');
  if (!nameLabel || $('landingAvatarPreview')) return;
  const preview = document.createElement('div');
  preview.id = 'landingAvatarPreview';
  preview.className = 'landing-avatar-preview';
  preview.setAttribute('aria-label', 'Avatar-Vorschau');
  nameLabel.after(preview);
}
function updateLandingAvatarPreview() {
  ensureLandingAvatarPreview();
  const target = $('landingAvatarPreview');
  if (!target) return;
  const markup = avatarMarkup({avatar: currentAvatarPreview()});
  target.hidden = !markup;
  target.innerHTML = markup;
}
function updateAvatarPreview() {
  updateAvatarInitials();
  const target = $('avatarPreview');
  if (!target) return;
  target.innerHTML = avatarMarkup({avatar: currentAvatarPreview()})
    || '<span class="avatar-preview-placeholder" aria-hidden="true"></span>';
  updateLandingAvatarPreview();
}
const languageFlags = {de: 'assets/language-de.png', en: 'assets/language-en.png', tlh: 'assets/language-tlh.svg'};
function flag(code, language = false) {
  const raw = String(code || '').trim().toLowerCase();
  const url = language
    ? (Object.hasOwn(languageFlags, raw) ? languageFlags[raw] : null)
    : (/^[a-z]{2}$/.test(raw) ? `https://flagcdn.com/w40/${raw}.png` : null);
  if (!url) return '';
  const label = escapeHtml(language
    ? uiText(`Sprache ${code}`, `Language ${code}`)
    : uiText(`Land ${raw.toUpperCase()}`, `Country ${raw.toUpperCase()}`));
  return `<span class="participant-flag" role="img" aria-label="${label}" title="${label}">`
    + `<img class="language-flag" src="${url}" alt="${label}"></span>`;
}
function offlinePlayerMarkup() {
  return '<span class="participant-offline">Offline</span>';
}
function participantMarkup(p, scoreTarget) {
  const profile = p.profile || {};
  const avatar = avatarMarkup(profile);
  const languageCode = profile.language === 'tlh' ? 'tlh' : String(profile.language || '').toUpperCase();
  const language = profile.language
    ? `<span class="participant-language" title="${uiText('Kommunikationssprache', 'Communication language')}: ${escapeHtml(languageCode)}">${escapeHtml(languageCode)}</span>`
    : '';
  const languageNames = {
    de: uiText('Deutsch', 'German'),
    en: uiText('Englisch', 'English'),
    tlh: uiText('Klingonisch', 'Klingon')
  };
  const languageKey = languageCode.toLowerCase();
  const languageName = Object.hasOwn(languageNames, languageKey) ? languageNames[languageKey] : languageCode;
  const languageFlag = flag(languageKey, true);
  const spokenLanguage = languageName
    ? `<span class="participant-spoken-language">${uiText('Spricht', 'Speaks')} ${escapeHtml(languageName)}${languageFlag ? ` <span aria-hidden="true">${languageFlag}</span>` : ''}</span>`
    : '';
  const currentPoints = p.totalPoints ?? 0;
  const lastWordPoints = p.lastWordPoints ?? 0;
  const hasTarget = scoreTarget > 0;
  const total = `<span title="${uiText('Punkte insgesamt', 'Total points')}">${escapeHtml(currentPoints)}</span>`;
  const detail = hasTarget
    ? `<span title="${uiText('Punkteziel', 'Score target')}">/ ${escapeHtml(scoreTarget)}</span>`
    : `<span aria-hidden="true">·</span>`
      + `<span title="${uiText('Punkte im letzten Wortzug', 'Points last word turn')}">${escapeHtml(lastWordPoints)}</span>`;
  const points = p.role === 'player'
    ? `<span class="participant-points${hasTarget ? ' participant-points-target' : ''}" data-points-label="${uiText('Punkte:', 'Points:')}">${total}${detail}</span>`
    : '';
  const systemBadge = p.isSystem ? '<span class="participant-system-badge">System</span>' : '';
  const country = flag(profile.country) || '<span>–</span>';
  const largeAvatar = avatar || '<span class="participant-placeholder" aria-hidden="true"></span>';
  const profileDetails = p.isSystem
    ? `<span>${uiText('Meldet automatische Spielereignisse.', 'Reports automatic game events.')}</span>`
    : `<span>${uiText('Will sprechen', 'Wants to speak')}: ${escapeHtml(languageName || '–')}</span>`
      + `<span>${uiText('Land', 'Country')}: ${country}</span>${p.role === 'player'
      ? `<span>${uiText('Punkte aktuell', 'Current score')}: ${escapeHtml(currentPoints)}</span>`
        + `<span>${uiText('Letzter Wortzug', 'Last word turn')}: ${escapeHtml(lastWordPoints)}</span>`
      : ''}`;
  const currentIsLeader = session?.state?.participants?.some(item => item.id === session.participantId && item.isLeader);
  const transfer = currentIsLeader && p.role === 'player' && !p.isNpc && p.online && !p.isLeader && !p.departed
    ? `<button type="button" class="leader-transfer" data-transfer-leader="${escapeHtml(p.id)}">${uiText('Anführer übertragen', 'Make leader')}</button>`
    : '';
  const removeNpc = currentIsLeader && p.isNpc && ['waiting', 'ended'].includes(session?.state?.gameStatus)
    ? `<button type="button" class="leader-transfer" data-remove-npc="${escapeHtml(p.id)}">${uiText('NPC entfernen', 'Remove NPC')}</button>` : '';
  const name = escapeHtml(p.displayName);
  const npcBadge = p.isNpc ? '<span class="participant-npc-badge">NPC</span>' : '';
  const avatarSlot = `<span class="participant-summary-avatar${avatar && p.isLeader ? ' leader-avatar-frame' : ''}">${avatar}</span>`;
  const offline = p.departed || !p.online ? offlinePlayerMarkup() : '';
  const nameLine = `<span class="participant-name" title="${name}">${name}</span>${npcBadge}`;
  // Keep the player name full-width; reserve the avatar column only for metadata.
  const summary = p.role === 'player'
    ? `<span class="participant-summary-content participant-player-summary">${nameLine}`
      + `<span class="participant-player-status">${avatarSlot}<span class="participant-player-meta">`
      + `<span class="participant-turn-status">${offline}</span>${spokenLanguage}${points}</span></span></span>`
    : `<span class="participant-summary-content">${avatarSlot}<span class="participant-summary-text">`
      + `<span class="participant-first-line">${nameLine}${systemBadge}${language}${offline}</span></span></span>`;
  const npcDifficulty = {
    easy: uiText('Anfänger', 'Beginner'),
    medium: uiText('Fortschrittlich', 'Advanced'),
    strong: uiText('Experte', 'Expert')
  }[p.npcDifficulty]
    || uiText('Anfänger', 'Beginner');
  const popup = `<div class="participant-popup"><div class="participant-popup-avatar">${largeAvatar}</div>`
    + `<div class="participant-popup-details">`
    + `<strong>${name} ${npcBadge}</strong>${profileDetails}`
    + `${p.isNpc ? `<span>NPC · ${escapeHtml(npcDifficulty)}</span>` : ''}${transfer}${removeNpc}</div></div>`;
  return `<li class="participant-row participant-${escapeHtml(p.role)}"><details class="participant-details">`
    + `<summary>${summary}</summary>${popup}</details></li>`;
}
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
    } else {
      const round = document.createElement('span');
      round.id = 'scrabbleRoundInfo';
      round.hidden = true;
      row.append(round);
    }
    grid.append(row);
  });
  const remaining = document.createElement('span');
  remaining.id = 'remainingTiles';
  remaining.className = 'remaining-tiles';
  remaining.hidden = true;
  remaining.setAttribute('aria-live', 'polite');
  board.replaceChildren(grid, remaining);
}
function renderRemainingTiles(state) {
  const counter = $('remainingTiles');
  if (!counter) return;
  const count = state?.remainingTiles;
  const available = Number.isInteger(count) && count >= 0;
  counter.hidden = !available;
  if (available) counter.textContent = `${uiText('Verbleibende Steine', 'Tiles remaining')}: ${count}`;
}
function boardPosition({row, column}) {return `${row}:${column}`;}
function renderBoardState({boardTiles = [], starter}) {
  const board = new Map(boardTiles.map(tile => [boardPosition(tile), tile]));
  if (starter && !boardTiles.some(tile => tile.isStarter)) {
    for (const tile of starter.tiles) board.set(boardPosition(tile), {...tile, sequence: 0, isStarter: true});
  }
  if (placedTiles.some(tile => board.has(boardPosition(tile)))) discardPendingMove();
  const latestSequence = Math.max(0, ...boardTiles.map(tile => tile.sequence));
  for (const cell of document.querySelectorAll('.board-cell')) {
    const data = board.get(`${cell.dataset.boardRow}:${cell.dataset.boardColumn}`);
    let tile = cell.querySelector('.committed-tile');
    if (!data) {
      tile?.remove();
      continue;
    }
    const faceIndex = Math.max(0, [data.consonant, ...tileVowels].indexOf(data.face));
    if (tile && (tile.dataset.consonant !== data.consonant || Number(tile.dataset.faceIndex) !== faceIndex)) {
      tile.remove();
      tile = null;
    }
    if (!tile) {
      tile = createRackTile({id: `board-${data.row}-${data.column}`, consonant: data.consonant});
      tile.dataset.faceIndex = String(faceIndex);
      updateTileFace(tile);
      tile.classList.add('placed-tile', 'committed-tile');
      tile.draggable = false;
      cell.append(tile);
    }
    tile.classList.toggle('starter-tile', data.isStarter);
    tile.classList.toggle('history-tile', data.sequence !== latestSequence);
  }
}
const tileVowels = ['a', 'e', 'I', 'o', 'u'];
const tilePointValues = {
  n: 1,
  H: 1,
  "'": 1,
  r: 2,
  q: 2,
  m: 2,
  p: 2,
  j: 2,
  S: 2,
  D: 2,
  l: 2,
  gh: 2,
  b: 3,
  tlh: 3,
  ch: 3,
  Q: 3,
  v: 3,
  ng: 3,
  y: 3,
  w: 3,
  t: 3
};
let rackTiles = [];
let selectedTile = null;
let hoveredTile = null;
let placedTiles = [];
function tilePoints(tile) {return tilePointValues[tile.consonant] ?? 0;}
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
  updateTileLabel(element);
}
function updateTileLabel(element) {
  const face = element.querySelector('.tile-face').textContent;
  const points = element.querySelector('.tile-points').textContent;
  const label = uiText(`Spielstein: ${face}`, `Tile: ${face}`);
  const unit = points === '1' ? uiText('Punkt', 'point') : uiText('Punkte', 'points');
  element.setAttribute('aria-label', points ? `${label}, ${points} ${unit}` : label);
}
function clearTileSelection() {
  selectedTile?.classList.remove('selected');
  selectedTile = null;
  document
    .querySelectorAll('.board-cell.board-target,.board-cell.board-hover')
    .forEach(cell => cell.classList.remove('board-target', 'board-hover'));
}
function selectTile(tile) {
  if (session?.state?.gameStatus === 'ended') return;
  if (tile.classList.contains('committed-tile')) return;
  const players = session?.state?.participants?.filter(player => player.role === 'player' && player.online) ?? [];
  const storedTurn = session?.state?.currentTurnParticipantId;
  const currentTurn = storedTurn && players.some(player => player.id === storedTurn)
    ? storedTurn
    : (session?.state?.gameStatus === 'active' && players.length === 1 ? players[0].id : null);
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
  placedTiles.push({tile, row: Number(cell.dataset.boardRow), column: Number(cell.dataset.boardColumn)});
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
  setMoveMessage('');
  updateTurnButton();
}
function createRackTile(tileData) {
  const tile = document.createElement('button');
  tile.type = 'button';
  tile.className = 'rack-tile';
  tile.draggable = session?.state?.gameStatus !== 'ended';
  tile._tileData = tileData;
  tile.dataset.consonant = tileData.consonant;
  tile.dataset.faceIndex = '0';
  tile.innerHTML = '<span class="tile-face"></span><span class="tile-points"></span>';
  updateTileFace(tile);
  tile.addEventListener('wheel', event => {
    if (tile.classList.contains('committed-tile')) return;
    event.preventDefault();
    tile.dataset.faceIndex = String((Number(tile.dataset.faceIndex) + (event.deltaY > 0
      ? 1
      : -1) + tileVowels.length + 1) % (tileVowels.length + 1));
    updateTileFace(tile);
  }, {passive: false});
  tile.addEventListener('pointerenter', () => {hoveredTile = tile;});
  tile.addEventListener('pointerleave', () => {if (hoveredTile === tile) hoveredTile = null;});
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
  tile.addEventListener('dragend', () => {if (selectedTile === tile) clearTileSelection();});
  return tile;
}
function ensureRackControls() {
  if ($('rackSort')) return;
  const rack = document.querySelector('.tile-rack');
  const slots = rack?.querySelector('.rack-slots');
  if (!rack || !slots) return;
  const tools = document.createElement('div');
  tools.className = 'rack-tools';
  tools.innerHTML = `<label for="rackSort">${uiText('Hand sortieren', 'Sort hand')}</label><select id="rackSort">`
    + `<option value="manual">${uiText('Eigene Reihenfolge', 'Original order')}</option>`
    + `<option value="points">${uiText('Nach Punktewert', 'By point value')}</option>`
    + `<option value="alphabetical">${uiText('Alphabetisch', 'Alphabetically')}</select>`
    + `<input id="moveMessage" type="text" readonly aria-live="polite" placeholder="${uiText('Zugmeldung', 'Move message')}">`;
  rack.insertBefore(tools, slots);
  $('rackSort').addEventListener('change', event => sortRack(event.target.value));
}
function setMoveMessage(message) {
  const field = $('moveMessage');
  if (field) field.value = message || '';
}
function sortRack(mode) {
  if (mode === 'points')
    rackTiles.sort((a, b) => tilePoints(b) - tilePoints(a) || a.consonant.localeCompare(b.consonant));
  if (mode === 'alphabetical') rackTiles.sort((a, b) => a.consonant.localeCompare(b.consonant));
  renderRack(rackTiles);
}
function configuredHandSize() {
  const payload = currentRulePayload();
  const additionalTiles = (payload >> 4) & 15;
  return Math.min(16, Math.max(2, additionalTiles ? additionalTiles + 1 : 7));
}
function ensureRackSlots(count) {
  const rack = document.querySelector('.rack-slots');
  if (!rack) return;
  while (rack.children.length < count) {
    const slot = document.createElement('span');
    slot.className = 'rack-slot';
    slot.setAttribute('aria-hidden', 'true');
    rack.append(slot);
  }
  while (rack.children.length > count) rack.lastElementChild.remove();
  rack.dataset.handSize = String(count);
  rack.style.setProperty('--rack-columns', String(count));
  rack.style.setProperty('--rack-tile-size', `${Math.min(2, Math.max(.72, 13 / count))}rem`);
  rack.style.maxWidth = `${count * 4}rem`;
}
function renderRack(tiles) {
  rackTiles = tiles
    .map((tile, index) => typeof tile === 'string' ? {id: `tile-${index}`, consonant: tile} : tile)
    .filter(tile => tile?.consonant);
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
  rack.addEventListener('dragover', event => {
    if (event.target.closest('.rack-slot') && selectedTile) event.preventDefault();
  });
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
    if (event.detail === 0 && tile?.classList.contains('placed-tile')) returnTileToRack(tile);
    const cell = event.target.closest('.board-cell');
    if (cell && !tile) placeTile(cell);
  });
  board.addEventListener('dblclick', event => {
    const tile = event.target.closest('.placed-tile:not(.committed-tile)');
    if (tile) returnTileToRack(tile);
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
  if (event.ctrlKey || event.altKey || event.metaKey || ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target?.tagName))
    return;
  const vowels = {a: 'a', e: 'e', i: 'I', o: 'o', u: 'u', '1': 'a', '2': 'e', '3': 'I', '4': 'o', '5': 'u'};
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
  leaderActions.innerHTML = `<h2>${uiText('Spielführung', 'Game management')}</h2>`
    + `<button id="startRound" type="button">${uiText('Runde starten', 'Start round')}</button>`
    + `<button id="startLeaderRematch" type="button" hidden></button>`
    + `<button id="editPlayerOrder" type="button"></button><div class="npc-controls">`
    + `<button id="addNpc" type="button">${uiText('NPC auswählen…', 'Choose NPC…')}</button></div>`
    + `<button id="setStarter" type="button">${uiText('Starterstein setzen', 'Set starter tile')}</button>`
    + `<button id="endGame" type="button">${uiText('Partie beenden', 'End game')}</button>`;
  panel.append(leaderActions);
  $('startRound').addEventListener('click', startRound);
  $('startLeaderRematch').addEventListener('click', startRematch);
  $('editPlayerOrder').addEventListener('click', openPlayerOrder);
  $('addNpc').addEventListener('click', addNpc);
  $('setStarter').addEventListener('click', setStarter);
  $('endGame').addEventListener('click', endGame);
}
async function addNpc() {
  const current = session;
  const run = sessionRun;
  if (!current || !canConfigureGame(current.state) || current.state.gameKey !== 'scrabble') return;
  try {
    const catalog = await call('/api/npc-catalog', {}, current);
    const existing = new Set(current.state.participants
      .filter(player => player.isNpc)
      .map(player => player.npcCatalogId));
    const dialog = document.createElement('dialog');
    dialog.className = 'npc-picker-dialog';
    const cards = catalog.profiles.map(profile => {
      const pref = profile.preferences || {};
      const ability = profile.abilities?.[current.state.gameKey];
      const scope = pref.wordScope === 'stems'
        ? uiText('Nur Wortstämme', 'Word stems only')
        : pref.partsOfSpeech?.includes('noun')
          ? uiText('Nur Nomen', 'Nouns only')
          : uiText('Alle Wörterbuchwörter', 'All dictionary words');
      const preference = pref.preferredPartsOfSpeech?.includes('noun')
        ? uiText(' · bevorzugt Nomen', ' · prefers nouns')
        : '';
      const summary = scope + preference;
      const abilityLabel = {
        easy: uiText('Anfänger', 'Beginner'),
        medium: uiText('Fortschrittlich', 'Advanced'),
        strong: uiText('Experte', 'Expert')
      }[ability]
        || uiText('Für dieses Spiel nicht verfügbar', 'Unavailable for this game');
      const disabled = existing.has(profile.id) || !ability;
      return `<article class="npc-picker-card">`
        + `<div class="npc-picker-avatar">${avatarMarkup({avatar: profile.avatar})}</div>`
        + `<div class="npc-picker-info">`
        + `<strong>${escapeHtml(uiText(profile.name, profile.nameEn || profile.name))}</strong>`
        + `<span>${abilityLabel}</span>`
        + `<small>${summary}${pref.allowNounSuffixes ? uiText(' · Nominal-Suffixe', ' · noun suffixes') : ''}</small></div>`
        + `<button type="button" data-catalog-id="${escapeHtml(profile.id)}" ${disabled ? 'disabled' : ''}>`
        + `${existing.has(profile.id) ? uiText('Hinzugefügt', 'Added') : uiText('Hinzufügen', 'Add')}</button></article>`;
    }).join('');
    dialog.innerHTML = `<header><h2>${uiText('NPC auswählen', 'Choose an NPC')}</h2>`
      + `<button type="button" class="npc-picker-close">${uiText('Schließen', 'Close')}</button></header>`
      + `<div class="npc-picker-list">${cards || `<p>${uiText(
      'Aktuell sind keine NPCs freigegeben.',
      'No NPCs are currently available.'
    )}</p>`}</div>`;
    document.body.append(dialog);
    dialog.querySelector('.npc-picker-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => dialog.remove());
    dialog.querySelectorAll('[data-catalog-id]').forEach(button => button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        const state = await call(
          `/api/rooms/${current.roomCode}/npcs`,
          {method: 'POST', body: JSON.stringify({catalogId: button.dataset.catalogId})},
          current
        );
        await applyRoomState(state, run);
        dialog.close();
      }
      catch (error) {
        button.disabled = false;
        fail(error, run);
      }
    }));
    dialog.showModal();
  } catch (error) {fail(error, run);}
}
async function removeNpc(id) {
  const current = session;
  const run = sessionRun;
  if (!current || !id) return;
  try {
    const state = await call(
      `/api/rooms/${current.roomCode}/npcs/${encodeURIComponent(id)}`,
      {method: 'DELETE'},
      current
    );
    await applyRoomState(state, run);
  } catch (error) {fail(error, run);}
}
function ensureRoomControls() {
  const stage = document.querySelector('.game-stage');
  if (stage && !$('turnInfo')) {
    const info = document.createElement('div');
    info.id = 'turnInfo';
    info.className = 'room-shoulder-info';
    info.hidden = true;
    stage.append(info);
  }
  if (stage && !$('gameInfo')) {
    const info = document.createElement('div');
    info.id = 'gameInfo';
    info.className = 'room-shoulder-info';
    info.hidden = true;
    stage.append(info);
  }
  if (stage && !$('initialHandNotice')) {
    const notice = document.createElement('p');
    notice.id = 'initialHandNotice';
    notice.className = 'initial-hand-notice';
    notice.setAttribute('role', 'status');
    notice.hidden = true;
    stage.insertBefore(notice, stage.querySelector('.tile-rack'));
  }
}
function formatDuration(seconds) {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}
function discardPendingMove() {
  clearTileSelection();
  placedTiles.forEach(item => item.tile.remove());
  placedTiles = [];
  rackTiles = [];
  hoveredTile = null;
}
async function applyRoomState(next, run) {
  const current = session;
  if (!current || run !== sessionRun || next.version <= current.state.version) return;
  const isPlayer = next.participants.some(player => player.id === current.participantId && player.role === 'player');
  const newGame = next.gameId !== current.state.gameId || next.gameKey !== current.state.gameKey;
  const newDiceRound = next.gameKey === 'dice' && next.diceRound !== current.state.diceRound;
  const redealt = next.scrabbleRedealSequence != null
    && next.scrabbleRedealSequence !== current.state.scrabbleRedealSequence;
  const initialHand = !current.hand?.granted && (next.gameKey !== 'dice' || next.diceRound != null);
  const hand = isPlayer && (redealt || (next.gameStatus === 'active' && (newGame || newDiceRound || initialHand)))
    ? await call(`/api/rooms/${current.roomCode}/hand`, {}, current)
    : null;
  if (!session || run !== sessionRun || next.version <= session.state.version) return;
  const previous = session.state;
  if (newGame) {
    discardPendingMove();
    setMoveMessage('');
    feedUnread.history = 0;
  }
  if (redealt && isPlayer && next.scrabbleRedealSequence !== previous.scrabbleRedealSequence) {
    discardPendingMove();
    setMoveMessage(uiText('Steine neu verteilt', 'Tiles redealt'));
  }
  const previousTimeouts = new Set((previous.history || [])
    .filter(item => item.type === 'timeout')
    .map(item => item.sequence));
  if (next.gameStatus === 'ended' || (next.history || []).some(item => item.type === 'timeout' &&
    (item.data?.skippedParticipantId ?? item.actorId) === current.participantId && !previousTimeouts.has(item.sequence))) discardPendingMove();
  session = {...session, state: next, hand: hand ?? (newGame ? null : session.hand)};
  show(next);
}
function renderRoomInfo(state) {
  ensureRoomControls();
  renderInitialHandNotice(state);
  const visible = state?.gameKey !== 'dice';
  const left = $('turnInfo');
  const right = $('gameInfo');
  if (!left || !right) return;
  left.hidden = right.hidden = !visible;
  if (!visible) {
    if (roomClockTimer) {
      clearInterval(roomClockTimer);
      roomClockTimer = null;
    }
    return;
  }
  const players = state.participants?.filter(item => item.role === 'player') || [];
  const current = players.find(item => item.id === state.currentTurnParticipantId);
  const ended = state.gameStatus === 'ended';
  const endEvent = ended ? state.history?.findLast(item => item.type === 'game_end') : null;
  const name = current?.displayName
    || (state.gameStatus === 'active'
      ? uiText('noch niemand', 'nobody yet')
      : uiText('Runde noch nicht gestartet', 'Round has not started'));
  const totalDeadline = state.startedAt && state.totalTimeLimitSeconds
    ? new Date(state.startedAt).getTime() + state.totalTimeLimitSeconds * 1000 : 0;
  const render = () => {
    const deadline = state.turnDeadline ? new Date(state.turnDeadline).getTime() : 0;
    const remaining = deadline ? Math.ceil((deadline - Date.now()) / 1000) : 0;
    const expiresAt = Math.min(deadline || Infinity, totalDeadline || Infinity);
    if (expiresAt !== roomTimerDeadlineRequested) roomTimerDeadlineRequested = null;
    if (state.gameStatus === 'active'
      && expiresAt <= Date.now()
      && roomTimerDeadlineRequested !== expiresAt
      && session) {
      roomTimerDeadlineRequested = expiresAt;
      const current = session;
      const run = sessionRun;
      call(`/api/rooms/${current.roomCode}/state`, {}, current).then(next => applyRoomState(next, run)).catch(() => {});
    }
    const timer = state.gameStatus === 'active' && current && state.turnTimeLimitSeconds > 0 && deadline
      ? `<span class="turn-remaining">· ${formatDuration(remaining)} ${uiText('übrig', 'remaining')}</span>`
      : '';
    left.innerHTML = ended
      ? `<strong class="turn-ended">${escapeHtml(endEvent ? historyLabel(endEvent) : uiText('Partie beendet', 'Game ended'))}</strong>`
      : `<span class="room-info-label">${uiText('Am Zug', 'Current turn')}</span><div class="turn-player">`
        + `<strong>${escapeHtml(name)}</strong>${timer}</div>`;
    const time = endEvent ? new Date(endEvent.createdAt).getTime() : Date.now();
    const elapsed = state.startedAt ? (time - new Date(state.startedAt).getTime()) / 1000 : 0;
    const limit = state.totalTimeLimitSeconds;
    const timeLabel = limit
      ? `${formatDuration(Math.min(elapsed, limit))} / ${formatDuration(limit)}`
      : formatDuration(elapsed);
    right.innerHTML = `<span class="room-info-label">${uiText('Spielinformation', 'Game information')}</span>`
      + `<span>${uiText('Spielzeit', 'Game time')} <strong>${timeLabel}</strong></span>`;
  };
  render();
  if (roomClockTimer) clearInterval(roomClockTimer);
  roomClockTimer = ended ? null : setInterval(render, 1000);
}
function renderInitialHandNotice(state) {
  const notice = $('initialHandNotice');
  if (!notice) return;
  const shortage = state.initialHandShortage;
  const waiting = state.gameStatus === 'waiting';
  const message = shortage && (waiting || state.gameStatus === 'active')
    ? uiText(
      `Anfangshände: ${shortage.availableTiles} von ${shortage.requiredTiles} Steinen verfügbar. `
        + `${waiting ? 'Es wird' : 'Es wurde'} in Beitrittsreihenfolge ausgeteilt, bis der Vorrat leer ${waiting ? 'ist' : 'war'}.`,
      `Starting hands: ${shortage.availableTiles} of ${shortage.requiredTiles} tiles available. `
        + `${waiting ? 'Hands will be dealt' : 'Hands were dealt'} in join order until the bag ${waiting ? 'runs' : 'ran'} out.`
    )
    : '';
  if (notice.textContent !== message) notice.textContent = message;
  notice.hidden = !message;
}
async function setStarter() {
  if (!session) return;
  const word = window.prompt(
    uiText(
      'Starterwort (gültiges klingonisches Wort, höchstens 11 Lautzeichen):',
      'Starter word (valid Klingon word, max. 11 letters):'
    ),
    session.state.starter?.word || ''
  );
  if (word === null || !word.trim()) return;
  try {
    const state = await call(
      `/api/rooms/${session.roomCode}/starter`,
      {method: 'POST', body: JSON.stringify({word: word.trim()})},
      session
    );
    session = {...session, state};
    show(state);
  } catch (error) {
    console.error('[Starterstein-Fehler]', {word, status: error.status ?? null, message: error.message, error});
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
  const state = session?.state;
  const dice = state?.gameKey === 'dice';
  const players = session?.state?.participants?.filter(player => player.role === 'player') ?? [];
  const storedTurn = state?.currentTurnParticipantId;
  const currentTurn = players.some(player => player.id === storedTurn)
    ? storedTurn
    : (!dice && players.length === 1 ? players[0].id : null);
  const pending = turnRequest?.run === sessionRun;
  const ready = state?.gameStatus === 'active' && currentTurn === session?.participantId &&
    (!dice || (state.diceTurn != null && session.hand?.granted)) && !pending;
  dicePreviews.get($('result'))?.setBusy(!ready);
  if (button) button.disabled = !ready;
  const checkButton = $('checkTurn');
  if (checkButton) checkButton.disabled = !ready || turnPayload().empty;
}
function currentRulePayload() {return decodeRulesCode(session?.state?.rulesCode || ruleCodeDefault)?.payload ?? 0;}
function turnPayload() {
  if (session?.state?.gameKey === 'dice') {
    const tiles = dicePreviews.get($('result'))?.placements() ?? [];
    return {payload: {tiles}, empty: tiles.length === 0};
  }
  const tiles = placedTiles.map(item => ({
    id: item.tile._tileData?.id,
    row: item.row,
    column: item.column,
    consonant: item.tile.dataset.consonant,
    face: item.tile.querySelector('.tile-face').textContent
  }));
  return {payload: {tiles}, empty: tiles.length === 0};
}
function logTurnCheck(boardTiles, tiles) {
  const board = new Map([...boardTiles, ...tiles].map(tile => [boardPosition(tile), tile.face]));
  const words = [];
  const seen = new Set();
  for (const tile of tiles) {
    for (const [dr, dc] of [[0, 1], [1, 0]]) {
      let {row, column} = tile;
      while (board.has(boardPosition({row: row - dr, column: column - dc}))) {
        row -= dr;
        column -= dc;
      }
      const start = `${boardPosition({row, column})}:${dr}`;
      if (seen.has(start)) continue;
      seen.add(start);
      const letters = [];
      while (board.has(boardPosition({row, column}))) {
        letters.push(board.get(boardPosition({row, column})));
        row += dr;
        column += dc;
      }
      if (letters.length > 1) words.push(letters.join(''));
    }
  }
  console.info(`[Zugprüfung] ${words.join(' · ') || 'Keine Wortfolge'}`, {
    words, tiles: tiles.map(({row, column, face}) => ({row, column, face}))
  });
}
async function checkTurn() {
  if (!session || $('checkTurn')?.disabled) return;
  const current = session;
  const run = sessionRun;
  const prepared = turnPayload();
  if (prepared.empty) {
    updateTurnButton();
    return;
  }
  const payload = prepared.payload;
  const {gameId, diceTurn} = current.state;
  const matchesMove = () => run === sessionRun && session?.state.gameStatus === 'active' &&
    session.state.gameId === gameId && session.state.diceTurn === diceTurn &&
    JSON.stringify(turnPayload().payload) === JSON.stringify(payload);
  const request = turnRequest = {run};
  updateTurnButton();
  setMoveMessage(uiText('Zug wird geprüft …', 'Checking move …'));
  try {
    logTurnCheck(current.state.boardTiles ?? [], payload.tiles);
    const result = await call(`/api/rooms/${current.roomCode}/actions`, {
      method: 'POST', body: JSON.stringify({
        gameId, diceTurn, type: 'validate_turn', payload
      })
    }, current);
    if (matchesMove())
      setMoveMessage(`${uiText('Zug ist gültig', 'Move is valid')} · ${pointsText(result.points)}`);
  } catch (error) {
    if (run !== sessionRun) return;
    if (error.status === 401 || error.status === 410) {
      fail(error, run);
      return;
    }
    if (!matchesMove()) return;
    const message = `${uiText('Ungültiger Zug', 'Invalid move')}: ${errorText(error)}`;
    const dice = current.state.gameKey === 'dice';
    if (!dice) setMoveMessage(message);
    fail(error, run, {moveMessage: dice ? message : null});
  } finally {
    if (turnRequest === request) turnRequest = null;
    updateTurnButton();
  }
}
async function submitTurn() {
  if (!session || $('endTurn')?.disabled) return;
  const current = session;
  const run = sessionRun;
  const prepared = turnPayload();
  let payload = prepared.payload;
  if (prepared.empty) {
    if (!window.confirm(uiText('Diesen Zug ohne gelegte Steine beenden?', 'End this turn without placing a tile?'))) {
      updateTurnButton();
      return;
    }
    payload = {emptyTurn: true};
  }
  setError('', true);
  const request = turnRequest = {run};
  updateTurnButton();
  try {
    const state = await call(`/api/rooms/${current.roomCode}/actions`, {
      method: 'POST', body: JSON.stringify({
        gameId: current.state.gameId, diceTurn: current.state.diceTurn, type: 'end_turn', payload
      })
    }, current);
    if (run !== sessionRun || state.gameId !== session?.state?.gameId || state.version < session.state.version) return;
    const hand = await call(`/api/rooms/${current.roomCode}/hand`, {}, current);
    if (run !== sessionRun || state.gameId !== session?.state?.gameId || state.version < session.state.version) return;
    const committedMove = (state.history || [])
      .slice()
      .reverse()
      .find(item => item.type === 'word' && item.actorId === session.participantId);
    const committedPoints = committedMove?.data?.points;
    const redealt = state.scrabbleRedealSequence != null
      && state.scrabbleRedealSequence !== current.state.scrabbleRedealSequence;
    setMoveMessage(redealt ? uiText('Steine neu verteilt', 'Tiles redealt') : prepared.empty
      ? uiText('Leerer Zug beendet', 'Empty turn ended')
      : `${uiText('Zug beendet', 'Turn ended')} · ${pointsText(committedPoints ?? 0)}`);
    session = {...session, state, hand};
    placedTiles.forEach(item => {
      item.tile.classList.add('committed-tile');
      item.tile.draggable = false;
    });
    placedTiles = [];
    setError('', true);
    show(state);
  } catch (error) {
    if (run !== sessionRun) return;
    fail(error, run, {moveMessage: current.state.gameKey === 'dice' ? errorText(error) : null});
  } finally {
    if (turnRequest === request) turnRequest = null;
    updateTurnButton();
  }
}
async function rerollDice(id) {
  const current = session;
  const run = sessionRun;
  if (!current || turnRequest?.run === run) return;
  const {gameId, diceTurn} = current.state;
  const matchesTurn = () => run === sessionRun && session?.state.gameId === gameId &&
    session.state.gameStatus === 'active' && session.state.diceTurn === diceTurn;
  const request = turnRequest = {run};
  updateTurnButton();
  try {
    const hand = await call(`/api/rooms/${current.roomCode}/actions`, {
      method: 'POST', body: JSON.stringify({
        gameId, diceTurn, type: 'reroll_die', payload: {id}
      })
    }, current);
    if (!matchesTurn()) return;
    session = {...session, hand};
    show(session.state);
    setMoveMessage(uiText('Würfel neu gewürfelt', 'Die rerolled'));
  } catch (error) {
    if (!matchesTurn()) return;
    fail(error, run, {moveMessage: errorText(error)});
    if (matchesTurn()) {
      // The server may have applied the roll before the response was lost.
      const hand = await call(`/api/rooms/${current.roomCode}/hand`, {}, current).catch(() => null);
      if (hand?.granted && matchesTurn()) {
        session = {...session, hand};
        show(session.state);
      }
    }
  } finally {
    if (turnRequest === request) turnRequest = null;
    updateTurnButton();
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
  if (rack.hidden || window.matchMedia('(max-width: 1050px)').matches) {
    feed.style.removeProperty('height');
    return;
  }
  const height = rack.getBoundingClientRect().bottom - feed.getBoundingClientRect().top;
  feed.style.height = `${Math.max(0, height)}px`;
}
function markCurrentTurn(players, state) {
  if (state.gameStatus !== 'active') return;
  const activePlayers = state.participants.filter(player => player.role === 'player');
  const currentId = state.currentTurnParticipantId ||
    (state.gameKey !== 'dice' && activePlayers.length === 1 ? activePlayers[0].id : null);
  document.querySelectorAll('#players .participant-row').forEach((row, index) => {
    if (players[index]?.departed || players[index]?.id !== currentId) return;
    row.classList.add('participant-current-turn');
    const status = row.querySelector('.participant-turn-status');
    status?.insertAdjacentHTML('afterbegin', `<span class="current-turn-badge">${uiText('Am Zug', 'Current turn')}</span>`);
  });
}
function ensureGameResults() {
  const board = $('result');
  const frame = document.createElement('div');
  frame.className = 'game-board-frame';
  board.before(frame);
  frame.append(board);

  const panel = document.createElement('section');
  panel.id = 'gameResults';
  panel.className = 'game-results';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-labelledby', 'gameResultsTitle');
  panel.innerHTML = `
    <div class="game-results-header">
      <h2 id="gameResultsTitle" tabindex="-1"></h2>
      <button id="closeGameResults" type="button">×</button>
    </div>
    <ol class="game-results-standings"></ol>
    <button id="startRematch" type="button"></button>
    <p id="rematchError" role="alert"></p>`;
  frame.append(panel);

  const reopen = document.createElement('button');
  reopen.type = 'button';
  reopen.id = 'showGameResults';
  reopen.setAttribute('aria-controls', panel.id);
  document.querySelector('.game-actions').append(reopen);

  let drag = null;
  function move(left, top) {
    panel.style.setProperty('--result-x', `${left}px`);
    panel.style.setProperty('--result-y', `${top}px`);
  }
  const handle = panel.querySelector('.game-results-header');
  handle.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || event.target.closest('button')) return;
    event.preventDefault();
    drag = {
      id: event.pointerId, startX: event.clientX, startY: event.clientY, bounds: panel.getBoundingClientRect(),
      x: parseFloat(panel.style.getPropertyValue('--result-x')) || 0,
      y: parseFloat(panel.style.getPropertyValue('--result-y')) || 0
    };
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const dx = Math.min(innerWidth - drag.bounds.right, Math.max(-drag.bounds.left, event.clientX - drag.startX));
    const dy = Math.min(innerHeight - drag.bounds.bottom, Math.max(-drag.bounds.top, event.clientY - drag.startY));
    move(drag.x + dx, drag.y + dy);
  });
  handle.addEventListener('lostpointercapture', () => {drag = null;});

  const close = () => {
    panel.hidden = true;
    reopen.hidden = false;
    reopen.focus();
  };
  $('closeGameResults').addEventListener('click', close);
  panel.addEventListener('keydown', event => {if (event.key === 'Escape') close();});
  reopen.addEventListener('click', () => {
    panel.hidden = false;
    reopen.hidden = true;
    move(0, 0);
    $('gameResultsTitle').focus();
  });
  $('startRematch').addEventListener('click', startRematch);
  return panel;
}

function renderGameResults(state) {
  const ended = state.gameStatus === 'ended';
  const panel = $('gameResults') ?? (ended ? ensureGameResults() : null);
  if (!panel) return;
  const game = JSON.stringify([state.roomCode, state.gameId]);
  const reopen = $('showGameResults');
  if (!ended) {
    panel.hidden = reopen.hidden = true;
    delete panel.dataset.game;
    return;
  }
  if (panel.dataset.game !== game) {
    panel.dataset.game = game;
    panel.hidden = false;
    panel.style.removeProperty('--result-x');
    panel.style.removeProperty('--result-y');
    $('rematchError').textContent = '';
  }
  const end = state.history?.findLast(event => event.type === 'game_end');
  const departedPlayers = state.departedPlayers ?? [];
  const departedIds = new Set(departedPlayers.map(player => player.id));
  const standings = [...(state.finalStandings ?? end?.data?.standings ?? [
    ...state.participants.filter(player => player.role === 'player'),
    ...departedPlayers.map(player => ({...player, departed: true}))
  ])]
    .sort((a, b) => b.totalPoints - a.totalPoints || a.displayName.localeCompare(b.displayName));
  const winners = standings.filter(player => player.totalPoints === standings[0].totalPoints);
  const names = new Intl.ListFormat(document.documentElement.lang).format(winners.map(player => player.displayName));
  const title = $('gameResultsTitle');
  title.textContent = winners.length === 1 ? uiText(`Sieger ist ${names}`, `Winner: ${names}`)
    : winners.length ? uiText(`Gleichstand: ${names}`, `Tie: ${names}`) : uiText('Partie beendet', 'Game ended');

  let rank = 0;
  panel.querySelector('ol').replaceChildren(...standings.map((player, index) => {
    if (index === 0 || player.totalPoints !== standings[index - 1].totalPoints) rank = index + 1;
    const row = document.createElement('li');
    row.value = rank;
    const name = document.createElement('span');
    name.textContent = player.displayName;
    if (player.departed || departedIds.has(player.participantId))
      name.insertAdjacentHTML('beforeend', offlinePlayerMarkup());
    const points = document.createElement('strong');
    points.textContent = pointsText(player.totalPoints);
    const details = document.createElement('div');
    details.append(name, points);
    row.append(details);
    return row;
  }));
  $('closeGameResults').setAttribute('aria-label', uiText('Ergebnis schließen', 'Close results'));
  reopen.textContent = uiText('Ergebnis anzeigen', 'Show results');
  reopen.hidden = !panel.hidden;
}

function updateRematchButtons(state) {
  const isLeader = state.participants.some(player => player.id === session?.participantId && player.isLeader);
  const available = state.gameStatus === 'ended' && isLeader;
  const pending = rematchRequest?.run === sessionRun && rematchRequest.gameId === state.gameId;
  for (const id of ['startRematch', 'startLeaderRematch']) {
    const button = $(id);
    if (!button) continue;
    button.textContent = uiText('Neue Partie starten', 'Start new game');
    button.hidden = !available;
    button.disabled = !available || pending || rulesSaveRun === sessionRun;
  }
}

async function startRematch() {
  const current = session;
  const run = sessionRun;
  if (!current || current.state.gameStatus !== 'ended' || rulesSaveRun === run ||
    !current.state.participants.some(player => player.id === current.participantId && player.isLeader)) return;
  const {gameId} = current.state;
  if (rematchRequest?.run === run && rematchRequest.gameId === gameId) return;
  const request = rematchRequest = {run, gameId};
  updateRematchButtons(current.state);
  if ($('rematchError')) $('rematchError').textContent = '';
  setError('', true);
  try {
    const canStart = () => run === sessionRun && session && session.state.gameId === gameId &&
      session.state.gameStatus === 'ended' && canConfigureGame(session.state);
    if (!await confirmRulesBeforeStart(current.state, canStart) || !canStart()) return;
    const state = await call(`/api/rooms/${current.roomCode}/rematch`, {
      method: 'POST',
      body: JSON.stringify({gameId})
    }, session);
    await applyRoomState(state, run);
  } catch (error) {
    if (run !== sessionRun || session?.state.gameId !== gameId) return;
    if (error.status === 401 || error.status === 410) fail(error, run);
    else if ($('gameResults')?.hidden === false) $('rematchError').textContent = errorText(error);
    else setError(errorText(error), true);
  } finally {
    if (rematchRequest === request) rematchRequest = null;
    if (run === sessionRun && session) updateRematchButtons(session.state);
  }
}

function show(state) {
  ensureRoomControls();
  ensureLeaderActions();
  ensureTurnActions();
  ensureRackControls();
  moveLeaveButtonToHeader();
  ensureRulesCodeDisplay();
  ensureRulesPanel();
  const dice = state.gameKey === 'dice';
  const player = state.participants.find(participant => participant.id === session?.participantId);
  const gameHeader = document.querySelector('.game-room-header');
  if (gameHeader) gameHeader.dataset.gameTitle = dice ? 'SCRABBLE DICE' : 'SCRABBLE';
  $('roomNameDisplay').textContent = state.roomName || state.roomCode;
  $('roomCodeDisplay').textContent = state.roomCode || '';
  $('rulesCodeDisplay').textContent = state.rulesCode || '';
  updatePageNavigation();
  renderRoomInfo(state);
  document.querySelector('label[for="rackSort"]').hidden = $('rackSort').hidden = dice;
  document.querySelector('.rack-slots').hidden = dice;
  $('checkTurn').hidden = $('endTurn').hidden = dice && player?.role !== 'player';
  $('result').classList.toggle('dice-board', dice);
  if (dice) {
    $('result').classList.remove('scrabble-board');
    renderDicePreview($('result'), state, session?.participantId, document.documentElement.lang, session?.hand, () => {
      setMoveMessage('');
      updateTurnButton();
    }, rerollDice);
  } else {
    removeDicePreview($('result'));
    $('result').classList.add('scrabble-board');
    renderScrabbleBoard();
    const roundInfo = $('scrabbleRoundInfo');
    roundInfo.hidden = state.scrabbleRound == null;
    if (!roundInfo.hidden)
      roundInfo.textContent = `${uiText('Runde', 'Round')} ${state.scrabbleRound}${state.roundLimit == null ? '' : ` / ${state.roundLimit}`}`;
    renderRemainingTiles(state);
    renderBoardState(state);
    renderRack(placedTiles.length ? rackTiles : (session?.hand?.tiles ?? []));
    bindRackInteraction();
    bindBoardInteraction();
  }
  const isLeader = state.participants.some(participant =>
    participant.id === session?.participantId && participant.isLeader);
  updateRulesPanel(state);
  updateRulesToggleLabel();
  iconifyCopyButtons();
  $('leaderActions').hidden = !isLeader;
  $('editPlayerOrder').textContent = uiText('Spieler-Reihenfolge', 'Player order');
  $('editPlayerOrder').disabled = !canConfigureGame(state);
  renderPlayerOrderDialog(state);
  $('startRound').hidden = state.gameStatus === 'ended';
  updateStartRoundButton(state);
  const starterSet = (state.boardTiles || []).some(tile => tile.isStarter);
  $('setStarter').hidden = dice;
  $('setStarter').textContent = uiText(
    (state.starter ? 'Starterstein ändern' : 'Starterstein setzen'),
    (state.starter ? 'Change starter tile' : 'Set starter tile')
  );
  $('setStarter').disabled = !['waiting', 'ended'].includes(state.gameStatus)
    || (state.gameStatus === 'waiting' && starterSet);
  $('endGame').hidden = dice;
  $('endGame').disabled = dice || state.gameStatus !== 'active';
  updateTurnButton();
  requestAnimationFrame(syncFeedHeight);
  const players = roomPlayersInTurnOrder(state);
  const spectators = state.participants.filter(p => p.role === 'spectator' && p.online);
  players.push(...(state.departedPlayers ?? []).map(player => ({...player, role: 'player', departed: true})));
  $('playersHeading').textContent = uiText('Spieler', 'Players');
  $('spectatorsHeading').textContent = uiText('Zuschauer', 'Spectators');
  $('players').innerHTML = players.length
    ? players
      .map(player => participantMarkup(player, state.gameKey === 'scrabble' ? state.scoreTargetPoints : null))
      .join('')
    : `<li class="empty">${uiText('Keine aktiven Spieler', 'No active players')}</li>`;
  $('spectators').innerHTML = spectators.length
    ? spectators.map(player => participantMarkup(player)).join('')
    : `<li class="empty">${uiText('Keine Zuschauer', 'No spectators')}</li>`;
  document
    .querySelectorAll('[data-remove-npc]')
    .forEach(button => button.addEventListener('click', () => removeNpc(button.dataset.removeNpc)));
  $('addNpc').hidden = state.gameKey !== 'scrabble' || !['waiting', 'ended'].includes(state.gameStatus);
  $('addNpc').disabled = state.participants.filter(item => item.role === 'player').length >= 6;
  if (isLeader)
    ensureNpcWordCache()
      .then(() => maybeRunNpcTurn(state, isLeader))
      .catch(error => console.warn('[NPC] Wortliste nicht verfügbar', error));
  else {
    npcTurnHandled = null;
    npcWordListCheckedRun = null;
  }
  maybeRunNpcTurn(state, isLeader);
  markCurrentTurn(players, state);
  renderFeed(state);
  renderGameResults(state);
  updateRematchButtons(state);
  applyGeneratedLanguage();
}
function stopPolling() {
  sessionRun++;
  $('startRulesDialog')?.close();
  if (roomClockTimer) {
    clearInterval(roomClockTimer);
    roomClockTimer = null;
  }
}
function showLanding() {
  if ($('playerOrderDialog')?.open) $('playerOrderDialog').close();
  clearTileSelection();
  placedTiles = [];
  rackTiles = [];
  setMoveMessage('');
  document.querySelectorAll('#result .board-cell .rack-tile').forEach(tile => tile.remove());
  const rulesPanel = $('rulesPanel');
  if (rulesPanel) rulesPanel.hidden = true;
  hideRulesInfo();
  $('setup').hidden = false;
  $('room').hidden = true;
  $('roomName').value = '';
  $('joinRoomCode').value = '';
  document.querySelector('main').classList.remove('game-room-active');
  updatePageNavigation();
  setError('', false);
  setError('', true);
  loadRooms();
}
function fail(error, run = sessionRun, {moveMessage = null} = {}) {
  if (run !== sessionRun) return;
  if (error.status === 401 || error.status === 410) {
    stopPolling();
    session = null;
    showLanding();
  }
  if (moveMessage !== null && !$('room').hidden) {
    setMoveMessage(moveMessage);
    return;
  }
  setError(errorText(error), !$('room').hidden);
  if (!$('room').hidden) setConnected(false);
}
function startPolling() {
  const run = ++sessionRun;
  heartbeat(run);
  pollSignal(run);
}
async function leaveRoom() {
  const current = session;
  const button = $('leave');
  if (!current || button.disabled) return;
  if (!window.confirm(uiText('Möchtest du den Raum wirklich verlassen?', 'Are you sure you want to leave the room?')))
    return;
  button.disabled = true;
  stopPolling();
  const run = sessionRun;
  try {
    await call(`/api/rooms/${current.roomCode}/leave`, {method: 'POST'}, current);
  } catch (error) {
    if (run !== sessionRun) return;
    if (error.status !== 401 && error.status !== 410) {
      fail(error, run);
      if (error.message !== 'leave_pending') startPolling();
      return;
    }
  } finally {
    button.disabled = false;
  }
  if (run === sessionRun) {
    session = null;
    showLanding();
  }
}
async function enter(path, role, roomName = '') {
  ensureRoomControls();
  stopPolling();
  setMoveMessage('');
  setError('', true);
  clearInvalid('name');
  if (!$('name').value.trim()) {
    markInvalid('name');
    setError(errorText(new Error('display_name_required')));
    return;
  }
  if ($('name').value.trim().length > $('name').maxLength) {
    markInvalid('name');
    setError(errorText(new Error('display_name_too_long')));
    return;
  }
  clearInvalid('initials');
  updateAvatarInitials();
  if ($('avatarType').value === 'initials'
    && $('initialsFont').value === 'piqad'
    && !validKlingonInitials($('initials').value.trim())) {
    markInvalid('initials');
    setError(errorText(new Error('initials_invalid')));
    return;
  }
  try {
    const currentProfile = await profile();
    saveProfile(currentProfile);
    const body = {profile: currentProfile, role};
    if (path === '/api/rooms') {
      body.roomName = roomName;
      body.rulesCode = $('rulesCode').value.trim();
    }
    const nextSession = await call(path, {method: 'POST', body: JSON.stringify(body)}, null);
    const joinedRole = nextSession.state.participants.find(participant => participant.id === nextSession.participantId)?.role;
    const waitingForDice = nextSession.state.gameKey === 'dice' && nextSession.state.gameStatus === 'waiting';
    const hand = joinedRole === 'player' && !waitingForDice
      ? await call(`/api/rooms/${nextSession.roomCode}/hand`, {}, nextSession)
      : null;
    session = {...nextSession, hand};
    $('setup').hidden = true;
    $('room').hidden = false;
    document.querySelector('main').classList.add('game-room-active');
    setError('');
    show(session.state);
    if (role === 'player' && joinedRole === 'spectator') {
      setMoveMessage(uiText(
        'Die Partie läuft bereits. Du bist als Zuschauer beigetreten.',
        'The game has already started. You joined as a spectator.'
      ));
    }
    startPolling();
  } catch (e) {
    fail(e);
    return false;
  }
}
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
function updateStartRoundButton(state) {
  $('startRound').disabled = state?.gameStatus !== 'waiting'
    || startRoundRun === sessionRun
    || rulesSaveRun === sessionRun;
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
async function startRound() {
  if (!session || $('startRound').disabled) return;
  const current = session;
  const run = sessionRun;
  const canStart = () => run === sessionRun && session && session.state.gameId === current.state.gameId &&
    session.state.gameStatus === 'waiting' && canConfigureGame(session.state);
  if (!canStart()) return;
  startRoundRun = run;
  updateStartRoundButton(current.state);
  try {
    if (!await confirmRulesBeforeStart(current.state, canStart) || !canStart()) return;
    const state = await call(`/api/rooms/${current.roomCode}/start`, {method: 'POST'}, session);
    await applyRoomState(state, run);
    if (run === sessionRun) setError('', true);
  } catch (error) {
    if (run !== sessionRun) return;
    if (current.state.gameKey === 'dice' && error.message === 'game_not_ready') {
      setError(uiText('Der Dice-Partiestart ist auf dem verbundenen Server noch nicht verfügbar.',
        'Starting Scrabble Dice is not available on the connected server yet.'), true);
      return;
    }
    fail(error, run);
  } finally {
    if (startRoundRun === run) startRoundRun = null;
    if (run === sessionRun) updateStartRoundButton(session?.state);
  }
}
async function endGame() {
  if (!session || session.state?.gameStatus !== 'active') return;
  if (!window.confirm(uiText('Die Partie für alle beenden?', 'End the game for everyone?'))) return;
  const button = $('endGame');
  if (button) button.disabled = true;
  try {
    const state = await call(`/api/rooms/${session.roomCode}/end`, {method: 'POST'}, session);
    discardPendingMove();
    session = {...session, state};
    setMoveMessage(uiText('Partie manuell beendet', 'Game ended manually'));
    show(state);
  } catch (error) {
    fail(error);
    if (session?.state?.gameStatus === 'active') button.disabled = false;
  }
}
async function heartbeat(run) {
  const current = session;
  if (!current || run !== sessionRun) return;
  try {
    const info = await call(
      `/api/rooms/${current.roomCode}/heartbeat`,
      {
        method: 'POST',
        body: JSON.stringify({
          roomVersion: current.state?.version ?? 0,
          clientVersion: window.APP_REVISION || 'unknown'
        })
      },
      current
    );
    if (run !== sessionRun) return;
    if (info.roomVersion > (current.state?.version ?? 0)) {
      const state = await call(`/api/rooms/${current.roomCode}/state`, {}, current);
      await applyRoomState(state, run);
    }
    if (run !== sessionRun) return;
    setConnected(true);
  } catch (e) {fail(e, run);}
  if (run === sessionRun && session) setTimeout(() => heartbeat(run), HEARTBEAT_INTERVAL_MS);
}
async function pollSignal(run) {
  const current = session;
  if (!current || run !== sessionRun) return;
  try {
    const response = await fetch(`${signalBase}/${encodeURIComponent(current.roomCode)}.json`, {cache: 'no-store'});
    if (response.status === 404) {
      const error = new Error('room_not_found');
      error.status = 410;
      throw error;
    }
    if (!response.ok) throw new Error('signal_unavailable');
    const version = Number((await response.text()).trim());
    if (run !== sessionRun) return;
    if (version > (current.state?.version ?? 0)) {
      const state = await call(`/api/rooms/${current.roomCode}/state`, {}, current);
      await applyRoomState(state, run);
    }
  } catch (e) {fail(e, run);}
  if (run === sessionRun && session) setTimeout(() => pollSignal(run), SIGNAL_INTERVAL_MS);
}
async function loadRooms() {
  try {
    const rooms = await call('/api/rooms', {}, null);
    $('roomCount').textContent = rooms.length === 1
      ? uiText('1 offener Raum', '1 open room')
      : uiText(`${rooms.length} offene Räume`, `${rooms.length} open rooms`);
    $('roomList').innerHTML = rooms.length ? rooms.map(room => {
      const code = escapeHtml(room.roomCode);
      const spectators = room.spectators > 0 ? ` · ${room.spectators} ${uiText('Zuschauer', 'spectators')}` : '';
      return `<li><div class="room-list-name"><strong>${escapeHtml(room.roomName)}</strong>
        <small>${code} · ${room.players}/${room.playerSlots} ${uiText('Spieler', 'players')}${spectators}</small></div>
        <div class="room-list-actions">
          <button type="button" data-join="${code}" data-role="player" ${room.players >= room.playerSlots ? 'disabled' : ''}>${uiText('Als Spieler beitreten', 'Join as player')}</button>
          <button type="button" class="room-secondary-action" data-join="${code}" data-role="spectator">${uiText('Zuschauen', 'Watch')}</button>
        </div></li>`;
    }).join('') : `<li class="empty">${uiText('Keine offenen Räume', 'No open rooms')}</li>`;
  } catch {
    $('roomCount').textContent = '';
    $('roomList').innerHTML = `<li class="empty">${uiText('Räume konnten nicht geladen werden', 'Rooms could not be loaded')}</li>`;
  }
}
function startRoomListPolling() {
  loadRooms();
  if (roomListTimer) clearInterval(roomListTimer);
  roomListTimer = setInterval(() => {
    if (!session) loadRooms();
  }, ROOM_LIST_INTERVAL_MS);
}
function renderLandingChangelog() {
  const details = $('landingChangelog');
  if (!details) return;
  details.hidden = landingChangelog.length === 0;
  $('landingChangelogTitle').textContent = uiText('Änderungshistorie', 'Change history');
  const formatter = new Intl.DateTimeFormat(document.documentElement.lang, {dateStyle: 'medium', timeStyle: 'short'});
  $('landingChangelogEntries').replaceChildren(...landingChangelog.map(({timestamp, summaries, url}) => {
    const row = document.createElement('li');
    const time = document.createElement('time');
    time.dateTime = timestamp;
    time.textContent = formatter.format(new Date(timestamp));
    const link = document.createElement('a');
    link.href = url;
    link.append(time);
    row.append(link);
    if (summaries.length) {
      const list = document.createElement('ul');
      list.replaceChildren(...summaries.map(summary => {
        const item = document.createElement('li');
        item.textContent = summary;
        return item;
      }));
      row.append(list);
    }
    return row;
  }));
}
async function loadLandingChangelog() {
  try {
    const url = new URL('changelog.json', document.baseURI);
    if (window.APP_REVISION) url.searchParams.set('v', window.APP_REVISION);
    const response = await fetch(url);
    if (!response.ok) return;
    const entries = await response.json();
    landingChangelog = entries.filter(entry => typeof entry?.timestamp === 'string' &&
      Number.isFinite(Date.parse(entry.timestamp)) && Array.isArray(entry.summaries) &&
      typeof entry.url === 'string' && entry.url.startsWith('https://'));
    renderLandingChangelog();
  } catch {
    // The local frontend works without a generated deployment changelog.
  }
}
function joinRoom(code, role) {
  return enter(`/api/rooms/${encodeURIComponent(code)}/participants`, role);
}
async function joinRoomFromForm(event) {
  event.preventDefault();
  clearInvalid('joinRoomCode');
  const value = $('joinRoomCode').value.trim();
  if (!value) {
    markInvalid('joinRoomCode');
    setError(errorText(new Error('room_required')));
    return;
  }
  const role = $('joinRoomRole').value;
  try {
    const matches = await call(`/api/rooms?name=${encodeURIComponent(value)}`, {}, null);
    const code = matches[0]?.roomCode ?? (/^[A-Z0-9_-]{6}$/i.test(value) ? value.toUpperCase() : null);
    if (code) await joinRoom(code, role);
    else {
      markInvalid('joinRoomCode');
      setError(errorText(new Error('room_not_found')));
    }
  } catch (error) {fail(error);}
}
bind('joinRoomForm', 'submit', joinRoomFromForm);
bind('joinRoomCode', 'input', () => clearInvalid('joinRoomCode'));
bind('createRoomForm', 'submit', event => {
  event.preventDefault();
  enter('/api/rooms', 'player', $('roomName').value.trim());
});
bind('copyRoomLink', 'click', copyRoomLink);
bind('chatTab', 'click', () => selectFeedTab('chat'));
bind('historyTab', 'click', () => selectFeedTab('history'));
bind('historyEntries', 'pointerover', positionHistoryPopups);
bind('historyEntries', 'focusin', positionHistoryPopups);
window.addEventListener('scroll', positionHistoryPopups, {capture: true, passive: true});
window.addEventListener('resize', positionHistoryPopups);
bind('downloadHistory', 'click', downloadHistory);
bind('chatForm', 'submit', submitComment);
bind('avatarType', 'change', () => {
  const managed = $('avatarType').value === 'managed';
  if (!managed) {
    managedAvatar = null;
    managedName = null;
  }
  $('name').disabled = managed;
  updateAvatarConfigurationVisibility();
  updateAvatarPreview();
});
bind('name', 'input', updateAvatarPreview);
bind('initials', 'input', () => {
  initialsCustomized = true;
  updateAvatarPreview();
});
bind('refreshRooms', 'click', loadRooms);
bind('roomList', 'click', event => {
  const button = event.target.closest('[data-join]');
  if (button) joinRoom(button.dataset.join, button.dataset.role);
});
bind('participants', 'click', async event => {
  const button = event.target.closest('[data-transfer-leader]');
  if (!button || !session) return;
  const participant = session.state.participants.find(item => item.id === button.dataset.transferLeader);
  if (!participant) return;
  if (!window.confirm(uiText(`Anführerrolle an ${participant.displayName} übertragen?`, `Transfer room leadership to ${participant.displayName}?`)))
    return;
  try {
    session = {
      ...session,
      state: await call(
        `/api/rooms/${session.roomCode}/leader`,
        {method: 'POST', body: JSON.stringify({participantId: participant.id})},
        session
      )
    };
    show(session.state);
  } catch (e) {
    fail(e);
  }
});
document.addEventListener('click', event => {
  document.querySelectorAll('.participant-details[open]').forEach(detail => {
    if (!detail.contains(event.target)) detail.removeAttribute('open');
  });
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape')
    document.querySelectorAll('.participant-details[open]').forEach(detail => detail.removeAttribute('open'));
});
window.addEventListener('resize', syncFeedHeight);
bind('leave', 'click', leaveRoom);
bind('clearLocalData', 'click', () => {
  if (!window.confirm(uiText(
    'Lokale Daten dieser Anwendung löschen? Der Raum auf dem Server bleibt bestehen.',
    'Delete this application’s local data? The room on the server will remain.'
  )))
    return;
  stopPolling();
  for (const key of Object.keys(localStorage)) if (key.startsWith('klingon-')) localStorage.removeItem(key);
  session = null;
  savedGravatarHash = null;
  managedAvatar = null;
  managedName = null;
  fillProfile({});
  $('name').disabled = false;
  $('rememberProfile').checked = false;
  $('piqadDecoration').checked = false;
  renderPiqadDecoration();
  showLanding();
});
bind('rememberProfile', 'change', async () => {
  if (!$('rememberProfile').checked) {
    localStorage.removeItem(PROFILE_KEY);
    return;
  }
  saveProfile(await profile());
});
$('uiLanguage').value = localStorage.getItem(UI_LANGUAGE_KEY) === 'en' ? 'en' : 'de';
document.documentElement.lang = $('uiLanguage').value;
$('uiLanguage').onchange = event => {
  localStorage.setItem(UI_LANGUAGE_KEY, event.target.value);
  applyUiLanguage();
  applyAvatarLanguage();
  applyCommentColorLanguage();
  applyAvatarOptions();
  applyProfileHints();
  applyAvatarColorLanguage();
  updateAvatarConfigurationVisibility();
  loadRooms();
  if (session) show(session.state);
};
$('piqadDecoration').onchange = event => {
  localStorage.setItem(PIQAD_KEY, event.target.checked ? '1' : '0');
  renderPiqadDecoration();
};
async function claimManagedAvatar() {
  const params = new URLSearchParams(location.hash.slice(1));
  const id = params.get('managed');
  const claim = params.get('claim');
  if (!id || !claim) return;
  try {
    const result = await call(
      `/api/managed/${encodeURIComponent(id)}/claim`,
      {method: 'POST', body: JSON.stringify({claimCode: claim})},
      null
    );
    fillProfile(result.profile);
    $('rememberProfile').checked = true;
    localStorage.setItem(PROFILE_KEY, JSON.stringify(result.profile));
    $('extraProfile').open = false;
    history.replaceState(null, '', location.pathname + location.search);
    setError(uiText('Managed-Avatar wurde übernommen.', 'Managed avatar imported.'));
  } catch (e) {
    setError(errorText(e));
  }
}
ensureAvatarControls();
const storedProfile = readStoredProfile();
if (storedProfile) {
  fillProfile(storedProfile);
  $('rememberProfile').checked = true;
  $('extraProfile').open = false;
}
[
  'initialsFont',
  'initialsColor',
  'avatarMotif',
  'avatarBackground',
  'avatarDecoration',
  'avatarDecorationPosition'
].forEach(id => $(id)?.addEventListener('input', updateAvatarPreview));
[
  'initialsFont',
  'initialsColor',
  'avatarMotif',
  'avatarBackground',
  'avatarDecoration',
  'avatarDecorationPosition'
].forEach(id => $(id)?.addEventListener('change', updateAvatarPreview));
$('gravatarEmail')?.addEventListener('input', async event => {
  savedGravatarHash = event.target.value.trim() ? await gravatarHash(event.target.value) : null;
  updateAvatarPreview();
});
updateAvatarPreview();
const storedPiqad = localStorage.getItem(PIQAD_KEY) === '1';
$('avatarMotif')?.addEventListener('change', updateAvatarPreview);
$('piqadDecoration').checked = storedPiqad;
renderPiqadDecoration();
startRoomListPolling();
claimManagedAvatar();
ensureCommentColorPicker();
applyUiLanguage();
applyAvatarLanguage();
applyCommentColorLanguage();
applyAvatarOptions();
applyProfileHints();
applyAvatarColorLanguage();
updateAvatarConfigurationVisibility();
loadLandingChangelog();
prepareRoomLink();
ensureRoomControls();

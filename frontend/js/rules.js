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

function configuredHandSize() {
  const payload = currentRulePayload();
  const additionalTiles = (payload >> 4) & 15;
  return Math.min(16, Math.max(2, additionalTiles ? additionalTiles + 1 : 7));
}

function currentRulePayload() {return decodeRulesCode(session?.state?.rulesCode || ruleCodeDefault)?.payload ?? 0;}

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

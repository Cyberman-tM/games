// Chat and game history.

let feedTab = 'chat';
let feedRoomCode = null;
let feedUnread = {chat: 0, history: 0};
let feedSequences = {chat: 0, history: 0};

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
  const rounds = historyRounds(history);
  historyBox.innerHTML = history.length ? history.map((item, index) => {
    const name = escapeHtml(item.displayName || '');
    const parts = [historyHeading(item), name].filter(Boolean);
    const label = historyLabelMarkup(item);
    const points = historyPointsMarkup(item);
    // The newest entry is shown first, so the heading goes above the last entry of a round.
    const startsRound = rounds[index] !== '' && rounds[index] !== rounds[index + 1];
    const heading = startsRound ? `<p class="history-round">${escapeHtml(rounds[index])}</p>` : '';
    return `${heading}<p class="history-entry">`
      + `<span class="history-entry-main">${parts.length ? `${parts.join(' · ')}${name ? ' -> ' : ' · '}` : ''}${label}</span>`
      + `${points ? `<span class="history-entry-points">${points}</span>` : ''}</p>`;
  }).reverse().join('') : `<p class="empty">${uiText('Noch keine Historieneinträge.', 'No history entries yet.')}</p>`;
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

// The heading of every entry. Entries without a round, such as the end of the game, belong to the round before them.
function historyRounds(history) {
  let heading = '';
  return history.map(({data}) => {
    if (data?.leg != null) heading = legLabel(data.leg, data.round);
    else if (data?.round != null) heading = `${uiText('Runde', 'Round')} ${data.round}`;
    return heading;
  });
}

// The page calls a leg "Durchgang" in German and "set" in English.
// Most legs have a single round, so the round is only named from the second one on.
function legLabel(leg, round) {
  const label = `${uiText('Durchgang', 'Set')} ${leg}`;
  return round > 1 ? `${label} · ${uiText('Runde', 'Round')} ${round}` : label;
}

function legStartText(state) {
  const start = state.history?.findLast(item => item.type === 'leg_start');
  return start ? `${historyLabel(start)}.` : '';
}

function legEndText(state) {
  const end = state.history?.findLast(item => item.type === 'leg_end');
  if (!end) return '';
  const isLeader = state.participants.some(player => player.id === session?.participantId && player.isLeader);
  const next = isLeader
    ? uiText('Weiter mit „Nächster Durchgang“.', 'Continue with “Next set”.')
    : uiText('Der Spielführer startet den nächsten.', 'The leader starts the next one.');
  return `${historyLabel(end)}. ${next}`;
}

function historyHeading(item) {
  const move = item.data?.move ?? item.move;
  return move != null ? `<strong>${uiText('Zug', 'Turn')} ${escapeHtml(move)}</strong>` : '';
}

function recordedMovePoints(item) {return Number.isFinite(item.data?.points) ? item.data.points : 0;}

// Reasons for extra or missing points are named behind the total.
function pointsText(points, {penalty = 0, bonus = 0, leftoverPoints = 0} = {}) {
  const text = `${numberText(points)} ${uiText('P', 'pts')}`;
  const reasons = [
    penalty > 0 && `${uiText('Vokal eingeschlossen', 'vowel enclosed')}: ${signedPoints(-penalty)}`,
    bonus > 0 && `${uiText('ganze Hand', 'whole hand')}: ${signedPoints(bonus)}`,
    leftoverPoints !== 0 && `${uiText('Reststeine', 'leftover tiles')}: ${signedPoints(leftoverPoints)}`
  ].filter(Boolean);
  return reasons.length ? `${text} (${reasons.join(', ')})` : text;
}

// With a real minus sign instead of a hyphen.
function numberText(value) {return value < 0 ? `−${-value}` : String(value);}

function signedPoints(points) {return points > 0 ? `+${points}` : numberText(points);}

function leftoverText(standings = []) {
  const changes = standings
    .filter(player => player.leftoverPoints)
    .map(player => `${player.displayName} ${signedPoints(player.leftoverPoints)}`);
  return changes.length ? `. ${uiText('Reststeine', 'Leftover tiles')}: ${changes.join(', ')}` : '';
}

function historyWordTiles(item) {
  const tiles = item.type === 'starter' ? item.data?.tiles : item.data?.words?.[0]?.tiles;
  if (!Array.isArray(tiles)) return [];
  const newPositions = new Set((item.data?.tiles ?? []).map(boardPosition));
  return tiles.map(tile => ({...tile, isNew: newPositions.has(boardPosition(tile))}));
}

// The meanings of a word or of its parts, one line per reading. See dictionaries in BACKEND_CONTRACT.md.
function wordMeaningText(word, dictionary) {
  const translate = meaning => uiText(meaning.german, meaning.english) || '';
  const partOfSpeech = meaning => (meaning.partOfSpeech ?? '').split(':')[0];
  return (dictionary?.analyses ?? []).map(parts => {
    if (parts.length === 1) {
      const meanings = parts[0].meanings.map(meaning => `${translate(meaning)} (${partOfSpeech(meaning)})`);
      return `${word}: ${meanings.join(' / ')}`;
    }
    const described = parts.map(part => `${part.text} (${part.meanings.map(translate).join(' / ')})`);
    return `${word} = ${described.join(' + ')}`;
  }).join('\n');
}

// markup: the word as HTML. It becomes a link to the wiki with the meaning as a popup.
function wordLinkMarkup(word, markup, dictionary) {
  const url = uiText(dictionary?.wikiUrlDe, dictionary?.wikiUrlEn);
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return markup;
  const meaning = wordMeaningText(word, dictionary);
  const popup = meaning ? `<span class="history-word-popup" role="tooltip">${escapeHtml(meaning)}</span>` : '';
  return `<a class="history-word-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">`
    + `${markup}${popup}</a>`;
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
  return wordLinkMarkup(plainWord, word, data.dictionaries?.[0]);
}

function historyMultipleWordMarkup(item) {
  const data = item.data && typeof item.data === 'object' ? item.data : {};
  const words = Array.isArray(data.words)
    ? data.words.filter(entry => entry && typeof entry.word === 'string' && entry.word)
    : [];
  const dictionaries = Array.isArray(data.dictionaries) ? data.dictionaries : [];
  return words
    .map((entry, index) => wordLinkMarkup(entry.word, escapeHtml(entry.word), dictionaries[index]))
    .join(' · ');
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
  if (item.word || data.word) return pointsText(recordedMovePoints(item), data);
  return '';
}

function historyLabel(item) {
  const data = item.data ?? {};
  if (item.type === 'word') {
    const words = Array.isArray(data.words) ? data.words.map(entry => entry.word).filter(Boolean).join(' · ') : '';
    return `${words || data.word || item.word || uiText('Wortzug', 'Word turn')} · ${pointsText(recordedMovePoints(item), data)}`;
  }
  if (item.type === 'starter') return `${uiText('Starterwort', 'Starter word')}: ${data.word ?? ''}`;
  if (item.type === 'timeout' && data.reason === 'player_offline')
    return uiText(
      `${data.skippedDisplayName} ist offline und wird übersprungen`,
      `${data.skippedDisplayName} is offline and is skipped`
    );
  if (item.type === 'timeout') {
    const label = uiText('Zeit abgelaufen', 'Time expired');
    return data.skippedDisplayName ? `${label} (${data.skippedDisplayName})` : label;
  }
  if (item.type === 'empty_turn') return uiText('Leerer Zug', 'Empty turn');
  if (item.type === 'redeal') return `${uiText('Alle haben gepasst', 'Everyone passed')}. ${redealText(item)}.`;
  if (item.type === 'leg_start')
    return uiText(
      `Durchgang ${data.leg} beginnt, Startspieler ist ${data.starter}`,
      `Set ${data.leg} begins, ${data.starter} starts`
    );
  if (item.type === 'leg_end') {
    const label = uiText(`Durchgang ${data.leg} beendet`, `Set ${data.leg} ended`);
    if (data.reason === 'all_passed') return `${label}: ${uiText('Alle haben gepasst', 'everyone passed')}`;
    if (data.reason === 'dice_exhausted') return `${label}: ${uiText('Alle Würfel liegen', 'all dice played')}`;
    return label;
  }
  if (item.type === 'game_end') return gameEndLabel(data.reason) + leftoverText(data.standings);
  return item.type || uiText('Ereignis', 'Event');
}

function gameEndLabel(reason) {
  if (reason === 'leg_limit_reached')
    return uiText('Partie beendet: Alle Durchgänge gespielt', 'Game ended: all sets played');
  if (reason === 'total_time_expired')
    return uiText('Partie beendet: Gesamtzeit abgelaufen', 'Game ended: total time expired');
  if (reason === 'round_limit_reached')
    return uiText('Partie beendet: Rundenlimit erreicht', 'Game ended: round limit reached');
  if (reason === 'score_target_reached')
    return uiText('Partie beendet: Punkteziel erreicht', 'Game ended: score target reached');
  if (reason === 'hand_emptied') return uiText('Partie beendet: Hand leer', 'Game ended: hand emptied');
  if (reason === 'all_passed') return uiText('Partie beendet: Alle haben gepasst', 'Game ended: everyone passed');
  if (reason === 'no_players')
    return uiText('Partie beendet: Keine Spieler mehr im Raum', 'Game ended: no players left in the room');
  if (reason === 'manual') return uiText('Partie manuell beendet', 'Game ended manually');
  return uiText('Partie beendet', 'Game ended');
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

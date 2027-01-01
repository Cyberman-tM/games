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
  // The Tab key only stops at the active tab, the arrow keys switch between them.
  $('chatTab').tabIndex = chatActive ? 0 : -1;
  $('historyTab').tabIndex = chatActive ? -1 : 0;
  $('chatPanel').hidden = !chatActive;
  $('historyPanel').hidden = chatActive;
  for (const kind of ['chat', 'history']) {
    const badge = $(kind === 'chat' ? 'chatUnread' : 'historyUnread');
    badge.textContent = feedUnread[kind];
    badge.hidden = feedUnread[kind] === 0;
  }
}

// NPCs may be set to Klingon. In which language people write is unknown.
function commentTextMarkup({displayName, text}) {
  const speaksKlingon = session.state.participants.some(person =>
    person.isNpc && person.npcLanguage === 'tlh' && person.displayName === displayName);
  return speaksKlingon ? klingonMarkup(text || '') : escapeHtml(text || '');
}

const maxAnnouncedEntries = 5; // Whoever comes back after a while should not have to listen to everything.

// Reads out what the others have written and played. The own moves are reported by the move message.
function announceFeed(kind, entries) {
  const own = ownParticipant(session);
  const texts = kind === 'chat'
    ? entries
      // The banner reports the end of a set.
      .filter(item => item.event ? item.event.type !== 'leg_end' : item.displayName !== own?.displayName)
      .map(item => [item.displayName, item.event ? escapeHtml(chatEventText(item.event)) : commentTextMarkup(item)])
    : entries
      .filter(item => ['word', 'empty_turn', 'timeout'].includes(item.type) && item.actorId !== own?.id)
      .map(item => [item.displayName, item.type === 'word'
        ? `${historyLabelMarkupWithoutLinks(item)} · ${escapeHtml(pointsText(recordedMovePoints(item), item.data))}`
        : escapeHtml(historyLabel(item))]);
  for (const [name, markup] of texts.slice(-maxAnnouncedEntries)) announce(`${escapeHtml(name || '')}: ${markup}`);
}

function historyLabelMarkupWithoutLinks({word, data}) {
  const words = (data?.words ?? []).map(entry => entry.word).filter(Boolean);
  return klingonMarkup(words.join(' · ') || data?.word || word || '');
}

// The entries are drawn again with every change. The focus goes back to the same link or button.
function keepHistoryFocus(draw) {
  const controls = entry => [...entry?.querySelectorAll('a, button') ?? []];
  const focused = document.activeElement?.closest('.history-entry');
  const index = controls(focused).indexOf(document.activeElement);
  draw();
  if (index < 0) return;
  const entry = $('historyEntries').querySelector(`[data-sequence="${focused.dataset.sequence}"]`);
  controls(entry)[index]?.focus({preventScroll: true});
}

function renderFeed(state) {
  const isNewRoom = feedRoomCode !== state.roomCode;
  if (isNewRoom) {
    feedRoomCode = state.roomCode;
    feedUnread = {chat: 0, history: 0};
    feedSequences = {chat: 0, history: 0};
    openReactionPicker = null;
    feedTab = 'chat';
  }
  const comments = state.comments ?? [];
  const history = state.history ?? [];
  for (const [kind, entries] of [['chat', comments], ['history', history]]) {
    const newEntries = entries.filter(entry => entry.sequence > feedSequences[kind]);
    if (!isNewRoom) announceFeed(kind, newEntries);
    if (feedTab !== kind) feedUnread[kind] += newEntries.length;
    if (newEntries.length) feedSequences[kind] = Math.max(...newEntries.map(entry => entry.sequence));
  }
  const chatBox = $('chatMessages');
  const historyBox = $('historyEntries');
  chatBox.innerHTML = comments.length ? comments.slice().reverse().map(item => {
    if (item.event) {
      return `<p class="chat-event"><strong>${escapeHtml(item.displayName || '')}</strong>: `
        + `${escapeHtml(chatEventText(item.event))}</p>`;
    }
    if (item.isAdmin) {
      return `<p class="chat-admin"><strong>${escapeHtml(item.displayName)}</strong>: `
        + `${escapeHtml(item.text)}</p>`;
    }
    const color = /^#[0-9a-f]{6}$/i.test(item.color || '') ? item.color : '';
    return `<p${color ? ` style="color:${color}"` : ''}>`
      + `<strong>${escapeHtml(item.displayName || '')}</strong>: ${commentTextMarkup(item)}</p>`;
  }).join('') : `<p class="empty">${uiText('Noch keine Chatnachrichten.', 'No chat messages yet.')}</p>`;
  const rounds = historyRounds(history);
  const historyMarkup = history.length ? history.map((item, index) => {
    const name = escapeHtml(item.displayName || '');
    const parts = [historyHeading(item), name].filter(Boolean);
    const label = historyLabelMarkup(item);
    const points = historyPointsMarkup(item);
    const reasons = pointReasons(item.data ?? {}).join(', ');
    // The newest entry is shown first, so the heading goes above the last entry of a round.
    const startsRound = rounds[index] !== '' && rounds[index] !== rounds[index + 1];
    const heading = startsRound ? `<p class="history-round">${escapeHtml(rounds[index])}</p>` : '';
    // Nobody else can have this name, the server refuses it.
    const systemClass = item.displayName === 'beq' ? ' history-system' : '';
    return `${heading}<p class="history-entry${systemClass}" data-sequence="${item.sequence}">`
      + `<span class="history-entry-main">${parts.length ? `${parts.join(' · ')}${name ? ' -> ' : ' · '}` : ''}${label}</span>`
      + `<span class="history-entry-points">${points}</span>`
      + `${reasons ? `<span class="history-entry-reasons">${escapeHtml(reasons)}</span>` : ''}`
      + `${reactionsMarkup(item)}</p>`;
  }).reverse().join('') : `<p class="empty">${uiText('Noch keine Historieneinträge.', 'No history entries yet.')}</p>`;
  keepHistoryFocus(() => {historyBox.innerHTML = historyMarkup;});
  $('downloadGame').disabled = !history.length;
  updateFeedTabs();
  positionHistoryPopups();
  highlightHistoryMove();
}

let highlightedSequence = null; // The history entry whose move is marked on the Scrabble board.

function highlightHistoryMove(sequence = highlightedSequence) {
  highlightedSequence = sequence;
  const move = session?.state?.history?.find(item => item.sequence === sequence);
  const placed = new Set((move?.data?.tiles ?? []).map(boardPosition));
  const inWord = new Set((move?.data?.words ?? []).flatMap(word => word.tiles ?? []).map(boardPosition));
  for (const cell of document.querySelectorAll('.board-cell')) {
    const position = `${cell.dataset.boardRow}:${cell.dataset.boardColumn}`;
    cell.classList.toggle('history-placed', placed.has(position));
    cell.classList.toggle('history-in-word', inWord.has(position) && !placed.has(position));
  }
}

function highlightEntryOf(element) {
  const entry = element.closest('.history-entry');
  highlightHistoryMove(entry ? Number(entry.dataset.sequence) : null);
}

const reactionImage = file => `<img class="reaction-image" src="assets/${file}" alt="">`;

// The names are the same as in ReactionNames in the API.
const reactionEmojis = {
  like: ['👍', 'Gefällt mir', 'Like'],
  clap: ['👏', 'Applaus', 'Applause'],
  laugh: ['😂', 'Lustig', 'Funny'],
  wow: ['😮', 'Erstaunlich', 'Wow'],
  think: ['🤔', 'Fragwürdig', 'Questionable'],
  klingon: [reactionImage('reaction-klingon.webp'), 'Klingonisch', 'Klingon'],
  qapla: [reactionImage('language-tlh.svg'), "Qapla'!", "Qapla'!"],
  batleth: [reactionImage('avatar-batleth.svg'), 'Kämpferisch', 'Fighting spirit']
};
let openReactionPicker = null; // The sequence of the entry whose choices are shown.

// Existing reactions with their number, the button to react and, when opened, the choices.
function reactionsMarkup({sequence, reactions}) {
  const names = new Map([...session.state.participants, ...(session.state.departedPlayers ?? [])]
    .map(person => [person.id, person.displayName]));
  const own = reactions?.[session.participantId];
  const button = (reaction, text, label, pressed) =>
    `<button type="button" class="reaction" data-reaction="${reaction}" data-sequence="${sequence}"`
      + ` aria-pressed="${pressed}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${text}</button>`;
  const given = Object.entries(reactionEmojis).flatMap(([reaction, [emoji, german, english]]) => {
    const people = Object.keys(reactions ?? {}).filter(id => reactions[id] === reaction);
    if (!people.length) return [];
    const who = people.map(id => names.get(id)).filter(Boolean).join(', ');
    const label = `${uiText(german, english)}${who ? `: ${who}` : ''}`;
    return button(reaction, `${emoji} ${people.length}`, label, own === reaction);
  }).join('');
  const open = openReactionPicker === sequence;
  const choices = open
    ? Object.entries(reactionEmojis).map(([reaction, [emoji, german, english]]) =>
      button(reaction, emoji, uiText(german, english), own === reaction)).join('')
    : '';
  const label = uiText('Reagieren', 'React');
  return `<button type="button" class="reaction-add" data-reaction-picker="${sequence}" aria-expanded="${open}"`
    + ` aria-label="${label}" title="${label}">☺</button>`
    + `${given ? `<span class="reactions">${given}</span>` : ''}`
    + `${choices ? `<span class="reactions reaction-choices">${choices}</span>` : ''}`;
}

async function handleReactionClick(event) {
  const add = event.target.closest('[data-reaction-picker]');
  const chosen = event.target.closest('[data-reaction]');
  if (!session?.sessionToken || (!add && !chosen)) return;
  const sequence = Number(add ? add.dataset.reactionPicker : chosen.dataset.sequence);
  // Drawing the history again replaces the buttons, so the focus goes back to the one of this entry.
  const redraw = () => {
    renderFeed(session.state);
    $('historyEntries').querySelector(`[data-reaction-picker="${sequence}"]`)?.focus({preventScroll: true});
  };
  if (add) {
    openReactionPicker = openReactionPicker === sequence ? null : sequence;
    redraw();
    return;
  }
  openReactionPicker = null;
  redraw();
  const current = session;
  const run = sessionRun;
  const {reaction} = chosen.dataset;
  const own = current.state.history.find(item => item.sequence === sequence)?.reactions?.[current.participantId];
  try {
    const state = await call(`/api/rooms/${current.roomCode}/history/${sequence}/reaction`, {
      method: 'POST',
      // The same reaction again takes it back.
      body: JSON.stringify({gameId: current.state.gameId, reaction: own === reaction ? null : reaction})
    }, current);
    await applyRoomState(state, run);
    if (run === sessionRun) setError('', true);
  } catch (error) {
    fail(error, run);
  }
}

// What the system reports in the chat about the course of the games.
function chatEventText(event) {
  if (event.type === 'game_start') {
    const {name} = gameOf(event);
    return uiText(`Neue Partie: ${name}`, `New game: ${name}`);
  }
  if (event.type === 'hint_used') {
    const {player, halfPoints} = event.data;
    const text = uiText(`${player} hat die Worthilfe verwendet`, `${player} used the word help`);
    return halfPoints ? `${text} ${uiText('(halbe Punkte)', '(half points)')}` : text;
  }
  if (event.type !== 'game_end') return historyLabel(event);
  const results = rankedStandings(event.data?.standings ?? [])
    .map(player => `${player.rank}. ${player.displayName}: ${pointsText(player.totalPoints, player)}`);
  return [gameEndLabel(event.data?.reason), ...results].join('\n');
}

function positionHistoryPopups() {
  const history = $('historyEntries');
  const links = history.querySelectorAll('.history-word-link:is(:hover, :focus-visible)');
  if (!links.length) return;
  const {clientWidth, clientHeight} = document.documentElement;
  const feed = history.getBoundingClientRect();
  const margin = 8;
  const gap = 6;
  const pointerGap = 26; // Below the word, the mouse pointer would cover the text.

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
    const above = anchor.top - gap - height;
    const top = above >= margin ? above : anchor.bottom + pointerGap;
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

// Messages of an administrator stay on top until they are confirmed, even after a reload.
function renderAdminNotice(state) {
  const read = JSON.parse(sessionStorage.getItem(ADMIN_NOTICE_KEY));
  const readSequence = read?.roomCode === state.roomCode ? read.sequence : 0;
  const texts = (state.comments ?? [])
    .filter(item => item.isAdmin && item.sequence > readSequence)
    .map(item => `<p>${escapeHtml(item.text)}</p>`)
    .join('');
  const box = $('adminNoticeText');
  // Only when something changed, because screen readers read every change aloud.
  if (box.dataset.shown !== texts) {
    box.dataset.shown = texts;
    box.innerHTML = texts;
  }
  $('adminNotice').hidden = !texts;
}

function markAdminMessagesRead(state) {
  const last = state.comments?.findLast(item => item.isAdmin);
  if (last)
    sessionStorage.setItem(ADMIN_NOTICE_KEY, JSON.stringify({roomCode: state.roomCode, sequence: last.sequence}));
}

function closeAdminNotice() {
  if (!session) return;
  markAdminMessagesRead(session.state);
  renderAdminNotice(session.state);
}

// Shows the end of a set above the rack until the leader goes on.
function renderLegBanner(state) {
  const end = state.diceLegFinished ? state.history?.findLast(item => item.type === 'leg_end') : null;
  let banner = $('legBanner');
  if (!banner && !end) return;
  if (!banner) {
    banner = document.createElement('section');
    banner.id = 'legBanner';
    banner.className = 'leg-banner';
    banner.setAttribute('role', 'status');
    banner.addEventListener('click', event => {if (event.target.closest('button')) startNextLeg();});
    document.querySelector('.tile-rack').before(banner);
  }
  banner.hidden = !end;
  if (!end) return;
  const isLeader = state.participants.some(player => player.id === session?.participantId && player.isLeader);
  let next = `<span>${uiText('Der Spielführer startet den nächsten.', 'The leader starts the next one.')}</span>`;
  if (isLeader) next = `<button type="button">${uiText('Nächster Durchgang', 'Next set')}</button>`;
  if (replayRunning()) next = '';
  const points = legPoints(state.history, end.data.leg)
    .map(([name, total]) => `${name} ${pointsText(total)}`).join(' · ');
  const markup = `<strong>${escapeHtml(historyLabel(end))}</strong>`
    + `${points ? `<span>${escapeHtml(points)}</span>` : ''}${next}`;
  // Unchanged content stays, so that it is not read out again and the button keeps the focus.
  if (banner.dataset.markup === markup) return;
  banner.dataset.markup = markup;
  banner.innerHTML = markup;
}

// Names and points of everyone who placed a word in this set, best first. Boggle has them in a single entry.
function legPoints(history, leg) {
  const totals = new Map();
  const result = history.findLast(item => item.type === 'leg_result' && item.data?.leg === leg);
  for (const {displayName, points} of result?.data.scores ?? []) totals.set(displayName, points);
  for (const item of history) {
    if (item.type !== 'word' || item.data?.leg !== leg) continue;
    totals.set(item.displayName, (totals.get(item.displayName) ?? 0) + recordedMovePoints(item));
  }
  return [...totals].sort((a, b) => b[1] - a[1]);
}

function historyHeading(item) {
  const move = item.data?.move ?? item.move;
  return move != null ? `<strong>${uiText('Zug', 'Turn')} ${escapeHtml(move)}</strong>` : '';
}

function recordedMovePoints(item) {return Number.isFinite(item.data?.points) ? item.data.points : 0;}

// Reasons for extra or missing points are named behind the total.
function pointsText(points, details = {}) {
  const text = `${numberText(points)} ${uiText('P', 'pts')}`;
  const reasons = pointReasons(details);
  return reasons.length ? `${text} (${reasons.join(', ')})` : text;
}

function pointReasons({penalty = 0, bonus = 0, hintPenalty = 0, leftoverPoints = 0}) {
  return [
    penalty > 0 && `${uiText('Vokal eingeschlossen', 'vowel enclosed')}: ${signedPoints(-penalty)}`,
    bonus > 0 && `${uiText('ganze Hand', 'whole hand')}: ${signedPoints(bonus)}`,
    hintPenalty > 0 && `${uiText('Worthilfe', 'word help')}: ${signedPoints(-hintPenalty)}`,
    leftoverPoints !== 0 &&`${uiText('Reststeine', 'leftover tiles')}: ${signedPoints(leftoverPoints)}`
  ].filter(Boolean);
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

// The meanings of a word or of its parts as HTML, one line per reading. See dictionaries in BACKEND_CONTRACT.md.
// Without showWord, the text does not give the word away.
function wordMeaningMarkup(word, dictionary, showWord = true) {
  const translate = meaning => escapeHtml(uiText(meaning.german, meaning.english) || '');
  const partOfSpeech = meaning => escapeHtml((meaning.partOfSpeech ?? '').split(':')[0]);
  return (dictionary?.analyses ?? []).map(parts => {
    if (parts.length === 1) {
      const meanings = parts[0].meanings.map(meaning => `${translate(meaning)} (${partOfSpeech(meaning)})`);
      return `${showWord ? `${klingonMarkup(word)}: ` : ''}${meanings.join(' / ')}`;
    }
    const described = parts.map(part => {
      const meanings = part.meanings.map(translate).join(' / ');
      return showWord ? `${klingonMarkup(part.text)} (${meanings})` : meanings;
    });
    return `${showWord ? `${klingonMarkup(word)} = ` : ''}${described.join(' + ')}`;
  }).join('\n');
}

// The meanings of all words of a move that the server has checked.
function moveMeaningMarkup({words, dictionaries}) {
  return words.map(({word}, index) => wordMeaningMarkup(word, dictionaries[index])).filter(Boolean).join('\n');
}

// markup: the word as HTML. It becomes a link to the wiki with the meaning as a popup.
function wordLinkMarkup(word, markup, dictionary) {
  const klingon = `<span lang="tlh">${markup}</span>`;
  const url = uiText(dictionary?.wikiUrlDe, dictionary?.wikiUrlEn);
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return klingon;
  const meaning = wordMeaningMarkup(word, dictionary);
  const popup = meaning ? `<span class="history-word-popup" role="tooltip">${meaning}</span>` : '';
  return `<a class="history-word-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">`
    + `${klingon}${popup}</a>`;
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
  if (item.type === 'leg_result') return escapeHtml(historyLabel(item)); // Its words belong to several players.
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
  if (item.type === 'leg_start' && !data.starter) // In Boggle, everyone starts at the same time.
    return uiText(`Durchgang ${data.leg} beginnt`, `Set ${data.leg} begins`);
  if (item.type === 'leg_result') {
    const points = legPoints([item], data.leg).map(([name, total]) => `${name} ${pointsText(total)}`);
    return `${uiText('Auswertung', 'Evaluation')}: ${points.join(', ')}`;
  }
  if (item.type === 'leg_start')
    return uiText(
      `Durchgang ${data.leg} beginnt, Startspieler ist ${data.starter}`,
      `Set ${data.leg} begins, ${data.starter} starts`
    );
  if (item.type === 'leg_end') {
    const label = uiText(`Durchgang ${data.leg} beendet`, `Set ${data.leg} ended`);
    if (data.reason === 'all_passed') return `${label}: ${uiText('Alle haben gepasst', 'everyone passed')}`;
    if (data.reason === 'all_agreed') return `${label}: ${uiText('Alle wollten beenden', 'everyone wanted to end it')}`;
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

function switchFeedTabByKey(event) {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key) || event.ctrlKey || event.altKey || event.metaKey) return;
  event.preventDefault();
  // There are only two tabs, so both keys lead to the other one.
  selectFeedTab(feedTab === 'chat' ? 'history' : 'chat');
  $(`${feedTab}Tab`).focus();
}

async function submitComment(event) {
  event.preventDefault();
  const input = $('chatInput');
  const text = input.value.trim();
  if (!text || !session) return;
  const button = $('chatForm').querySelector('button');
  const current = session;
  const run = sessionRun;
  input.disabled = true;
  button.disabled = true;
  try {
    const comment = await call(
      `/api/rooms/${current.roomCode}/comments`,
      {method: 'POST', body: JSON.stringify({text})},
      current
    );
    input.value = '';
    if (run !== sessionRun) return;
    const comments = session.state.comments || [];
    // The polling may have been faster than this answer.
    if (!comments.some(item => item.sequence === comment.sequence))
      session = {...session, state: {...session.state, comments: [...comments, comment]}};
    show(session.state);
    setError('', true);
  } catch (e) {
    fail(e, run);
  } finally {
    input.disabled = false;
    button.disabled = false;
    if (run === sessionRun) input.focus();
  }
}

// For example "scrabble-2026-12-30-1945.json". Without the room code, because the file may be passed on.
function gameFileName(gameKey, now = new Date()) {
  const twoDigits = value => String(value).padStart(2, '0');
  const date = [now.getFullYear(), twoDigits(now.getMonth() + 1), twoDigits(now.getDate())].join('-');
  return `${gameKey}-${date}-${twoDigits(now.getHours())}${twoDigits(now.getMinutes())}.json`;
}

// Saves the whole game as JSON. The server adds the hands once the game has ended.
async function downloadGame() {
  if (!session) return;
  const current = session;
  const run = sessionRun;
  try {
    const game = await call(`/api/rooms/${current.roomCode}/export`, {}, current);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(game, null, 2)], {type: 'application/json'}));
    link.download = gameFileName(game.gameKey);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  } catch (error) {
    fail(error, run);
  }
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

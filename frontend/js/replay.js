// Shows a downloaded game again, as if somebody were watching it in the room. The file stays in the browser.
// The modules in replay/ check the file and calculate what the room looked like after each step.

const replayViewerId = 'replay-viewer'; // Nobody in the room, so the page offers nothing to do there.
const scrabbleTileCount = 85;
const replayTickMs = 200;
const replaySameMomentMs = 100; // Steps closer together than this belong together and appear at once.
// How long a step stays, in milliseconds. At the real speed, as long as it took in the game.
const replaySpeeds = {slow: 6000, normal: 3000, fast: 1000, real: null};

let replay = null;
let replayCount = 0;
let replayLandingInputs = null; // What was typed on the landing page, because leaving a room clears it.

function replayRunning() {return replay !== null;}

// ----- Opening a file -----

function loadReplayModules() {
  const load = name => {
    const url = new URL(`replay/${name}.mjs`, document.baseURI);
    if (window.APP_REVISION) url.searchParams.set('v', window.APP_REVISION);
    return import(url).catch(cause => {throw markUnreachable(cause);});
  };
  return Promise.all(['check-game', 'replay-core', 'room-state'].map(load));
}

function gameKeyOfRules(rulesCode) {
  const decoded = decodeRulesCode(rulesCode);
  return Object.keys(gameCatalog).find(key => gameCatalog[key].id === decoded?.gameId) ?? null;
}

function replayRules({rules}) {
  const {payload} = decodeRulesCode(rules.rulesCode);
  return {
    refillHand: ruleValue(payload, 'refillHand') === 1,
    hintHalfPoints: ruleValue(payload, 'hintHalfPoints') === 1,
    handSize: handSizeOf(payload),
    tileCount: scrabbleTileCount
  };
}

async function openReplayFile(file) {
  const button = $('chooseReplay');
  if (!file || button.disabled || !hasNoRoom()) return;
  setReplayError(null);
  button.disabled = true;
  try {
    const [{MAX_FILE_BYTES, readGameFile}, {buildSteps, createPicture, handBeforeTurn}, {roomState}] =
      await loadReplayModules();
    if (file.size > MAX_FILE_BYTES) throw new Error('replay_too_large');
    const game = readGameFile(await file.text(), {
      gameKeyOf: gameKeyOfRules,
      pictureOrigin: new URL(signalBase, location.href).origin
    });
    const steps = buildSteps(game);
    const next = {game, steps, pictureOf: createPicture(game, steps, replayRules(game)), handBeforeTurn, roomState};
    // Somebody may have entered a room in the meantime.
    if (hasNoRoom()) startReplay(next);
  } catch (error) {
    if (!Object.hasOwn(errorTexts, error.message)) console.error('[Replay]', error);
    setReplayError(error);
  } finally {
    button.disabled = false;
  }
}

function setReplayError(error) {
  const place = error?.place ? ` (${uiText('Stelle', 'Place')}: ${error.place})` : '';
  $('replayError').textContent = error ? errorText(error) + place : '';
}

function startReplay(next) {
  stopPolling();
  replayLandingInputs = ['roomName', 'joinRoomCode'].map(id => [id, $(id).value]);
  const {game} = next;
  const hasHands = game.events.some(event => event.hand) || Object.keys(game.remainingHands ?? {}).length > 0;
  replay = {
    ...next,
    roomCode: `REPLAY-${++replayCount}`,
    index: 0,
    share: 0, // How much of the time until the next step has passed, from 0 to 1.
    playing: false,
    lastTick: 0,
    timer: setInterval(tickReplay, replayTickMs)
  };
  setError('');
  $('setup').hidden = true;
  $('room').hidden = false;
  $('replayControls').hidden = false;
  document.querySelector('.tile-rack').hidden = !hasHands;
  document.querySelector('main').classList.add('game-room-active', 'replay-active');
  $('replayPosition').max = String(next.steps.length - 1);
  applyReplayLanguage();
  showReplayStep(0);
  selectFeedTab('history');
  window.scrollTo(0, 0);
  $('replayPlay').focus({preventScroll: true});
}

function closeReplay() {
  clearInterval(replay.timer);
  replay = null;
  stopPolling();
  session = null;
  $('replayControls').hidden = true;
  document.querySelector('.tile-rack').hidden = false;
  document.querySelector('main').classList.remove('replay-active');
  applyReplayLanguage();
  showLanding();
  for (const [id, value] of replayLandingInputs) $(id).value = value;
}

// ----- Showing a step -----

// Every player holds other tiles, so the rack shows the hand of the one whose turn it is.
function replayHand(picture) {
  const ownerId = picture.currentTurnParticipantId;
  const tiles = ownerId && replay.handBeforeTurn(replay.game, picture.history.length, ownerId);
  return {
    hand: {tiles: tiles || [], granted: false},
    handOwner: ownerId ? picture.participants.get(ownerId).profile.name : null,
    handOwnerId: ownerId
  };
}

function replayState(picture) {
  const {game, index, roomCode} = replay;
  return replay.roomState(game, picture, {
    roomCode,
    roomName: game.roomName || uiText('Gespeicherte Partie', 'Saved game'),
    version: index + 1
  });
}

function replayGap() {
  const {steps, index} = replay;
  return index < steps.length - 1 ? steps[index + 1].at - steps[index].at : 0;
}

function showReplayStep(index) {
  const isBackwards = index < replay.index;
  replay.index = index;
  replay.share = 0;
  replay.lastTick = performance.now();
  const picture = replay.pictureOf(index);
  const state = replayState(picture);
  session = {
    roomCode: replay.roomCode,
    participantId: replayViewerId,
    sessionToken: null,
    state,
    ...replayHand(picture)
  };
  // Otherwise nothing would be read out until the replay is further than before.
  if (isBackwards) feedSequences = {
    chat: state.comments.at(-1)?.sequence ?? 0,
    history: state.history.at(-1)?.sequence ?? 0
  };
  show(state);
  stopReplayClock();
  updateReplayControls();
}

// The clock follows the game and not the present.
function stopReplayClock() {
  clearInterval(roomClockTimer);
  roomClockTimer = null;
}

function tickReplay() {
  if (!replay.playing) return;
  const now = performance.now();
  const passed = now - replay.lastTick;
  replay.lastTick = now;
  const gap = replayGap();
  const duration = gap < replaySameMomentMs ? 0 : replaySpeeds[$('replaySpeed').value] ?? gap;
  replay.share = duration ? replay.share + passed / duration : 1;
  if (replay.share < 1) {
    renderRoomInfo(replayState(replay.pictureOf(replay.index, gap * replay.share)));
    stopReplayClock();
    return;
  }
  const last = replay.steps.length - 1;
  let next = Math.min(replay.index + 1, last);
  while (next < last && replay.steps[next + 1].at - replay.steps[next].at < replaySameMomentMs) next++;
  if (next === last) replay.playing = false;
  showReplayStep(next);
}

// ----- Controls -----

function toggleReplay() {
  const isAtEnd = replay.index === replay.steps.length - 1;
  replay.playing = !replay.playing;
  if (replay.playing && isAtEnd) showReplayStep(0);
  replay.lastTick = performance.now();
  updateReplayControls();
}

// Whoever steps through the game wants to look at each step, so the replay stops.
function stepReplay(change) {
  replay.playing = false;
  const index = Math.max(0, Math.min(replay.index + change, replay.steps.length - 1));
  if (index === replay.index) updateReplayControls();
  else showReplayStep(index);
}

function updateReplayControls() {
  const {index, steps, playing} = replay;
  const last = steps.length - 1;
  const position = $('replayPosition');
  position.value = String(index);
  const progress = uiText(`Schritt ${index} von ${last}`, `Step ${index} of ${last}`);
  position.setAttribute('aria-valuetext', progress);
  $('replayProgress').textContent = `${index} / ${last}`;
  // The focus would get lost on a disabled button.
  $('replayBack').setAttribute('aria-disabled', String(index === 0));
  $('replayForward').setAttribute('aria-disabled', String(index === last));
  const label = playing ? uiText('Pause', 'Pause') : uiText('Abspielen', 'Play');
  $('replayPlay').textContent = playing ? '❚❚' : '▶';
  $('replayPlay').title = label;
  $('replayPlay').setAttribute('aria-label', label);
}

function applyReplayLanguage() {
  $('replayHeading').textContent = uiText('Partie ansehen', 'Watch a game');
  $('replayHint').textContent = uiText(
    'Spielt eine heruntergeladene Partie noch einmal ab. Die Datei bleibt in deinem Browser.',
    'Plays a downloaded game again. The file stays in your browser.'
  );
  $('chooseReplay').textContent = uiText('Datei auswählen', 'Choose file');
  $('leave').textContent = replayRunning()
    ? uiText('Replay beenden', 'Close replay')
    : uiText('Raum verlassen', 'Leave room');
  $('replayControls').setAttribute('aria-label', uiText('Wiedergabe', 'Playback'));
  for (const [id, label] of [
    ['replayBack', uiText('Schritt zurück', 'Step back')],
    ['replayForward', uiText('Schritt vor', 'Step forward')]
  ]) {
    $(id).title = label;
    $(id).setAttribute('aria-label', label);
  }
  $('replayPosition').setAttribute('aria-label', uiText('Stelle in der Partie', 'Position in the game'));
  $('replaySpeedLabel').textContent = uiText('Tempo', 'Speed');
  const speeds = uiText(['Langsam', 'Normal', 'Schnell', 'Echtzeit'], ['Slow', 'Normal', 'Fast', 'Real time']);
  [...$('replaySpeed').options].forEach((option, index) => {option.textContent = speeds[index];});
}

function bindReplay() {
  bind('chooseReplay', 'click', () => $('replayFile').click());
  bind('replayFile', 'change', () => {
    const [file] = $('replayFile').files;
    $('replayFile').value = ''; // So that the same file can be chosen again.
    openReplayFile(file);
  });
  bind('replayPlay', 'click', toggleReplay);
  bind('replayBack', 'click', () => stepReplay(-1));
  bind('replayForward', 'click', () => stepReplay(1));
  bind('replayPosition', 'input', () => showReplayStep(Number($('replayPosition').value)));
}

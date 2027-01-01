// Shows in the title of a background tab that the game is waiting for the player.

let turnNoticeShown = false;

// Only one player left: the server names nobody then, but it is still that player's turn.
function isOwnTurn(state) {
  if (!session || state.gameKey === 'boggle' || state.gameStatus !== 'active' || state.diceLegFinished) return false;
  const players = state.participants.filter(person => person.role === 'player');
  const current = state.currentTurnParticipantId ?? (players.length === 1 ? players[0].id : null);
  return current === session.participantId;
}

// In Boggle nobody has a turn, but the time runs for everyone.
function turnNoticeText() {
  if (!session || tutorialRunning()) return '';
  const {state} = session;
  if (isOwnTurn(state)) return uiText('Du bist am Zug', 'It’s your turn');
  const boggleRunning = state.gameKey === 'boggle' && state.gameStatus === 'active' && !state.diceLegFinished;
  return boggleRunning && ownRole(session) === 'player'
    ? uiText('Die Zeit läuft', 'The clock is running')
    : '';
}

// The sound comes once, when the turn begins, and never while the page is visible.
function updatePageTitle() {
  const notice = turnNoticeText();
  if (notice && !turnNoticeShown && document.hidden) playTurnSound();
  turnNoticeShown = Boolean(notice);
  const title = $('room').hidden ? 'tlhIngan Quj' : 'tlhIngan Quj wIQuj';
  document.title = notice && document.hidden ? `● ${notice} – ${title}` : title;
}

// Two short, soft tones. Browsers only allow them after the player has used the page.
function playTurnSound() {
  if (!$('turnSound').checked || !navigator.userActivation?.hasBeenActive) return;
  const audio = new AudioContext();
  const volume = audio.createGain();
  volume.connect(audio.destination);
  const start = audio.currentTime + 0.05;
  [[523, 0], [784, 0.16]].forEach(([frequency, delay]) => {
    const tone = audio.createOscillator();
    tone.frequency.value = frequency;
    tone.connect(volume);
    tone.start(start + delay);
    tone.stop(start + delay + 0.15);
  });
  volume.gain.setValueAtTime(0.0001, start);
  volume.gain.exponentialRampToValueAtTime(0.12, start + 0.03);
  volume.gain.setValueAtTime(0.12, start + 0.16);
  volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.31);
  setTimeout(() => audio.close(), 1000);
}

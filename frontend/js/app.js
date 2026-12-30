// Startup: connects the controls and prepares the page. Loaded last.

localStorage.removeItem('klingon-session');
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
bind('historyEntries', 'click', handleReactionClick);
// The move of a history entry is marked on the board: with the mouse, with the keyboard or by tapping the entry.
bind('historyEntries', 'pointerover', event => {
  if (event.pointerType === 'mouse') highlightEntryOf(event.target);
});
bind('historyEntries', 'pointerleave', event => {
  if (event.pointerType === 'mouse') highlightHistoryMove(null);
});
bind('historyEntries', 'focusin', event => highlightEntryOf(event.target));
bind('historyEntries', 'focusout', event => {
  if (event.relatedTarget && !$('historyEntries').contains(event.relatedTarget)) highlightHistoryMove(null);
});
// Capturing, because the click on a reaction replaces the entries.
document.addEventListener('click', event => highlightEntryOf(event.target), {capture: true});
bind('downloadGame', 'click', downloadGame);
bind('chatForm', 'submit', submitComment);
bind('closeAdminNotice', 'click', closeAdminNotice);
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
bind('participants', 'click', event => {
  const button = event.target.closest('[data-change-role], [data-remove-participant]');
  if (button) manageParticipant(button);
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
bind('privacyLink', 'click', openHelpPage);
bind('howToPlayLink', 'click', openHelpPage);
bind('tutorialButton', 'click', startTutorial);
bind('acceptTutorial', 'click', startTutorial);
bind('declineTutorial', 'click', rememberTutorial);
// Local data deleted in the privacy dialog must not be saved again when entering a room.
window.addEventListener('storage', event => {
  if (event.key === PROFILE_KEY && event.newValue === null) $('rememberProfile').checked = false;
});
bind('color', 'input', () => {$('colorEnabled').checked = true;});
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
  'avatarBackground'
].forEach(id => $(id)?.addEventListener('input', updateAvatarPreview));
[
  'initialsFont',
  'initialsColor',
  'avatarMotif',
  'avatarBackground'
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
applyUiLanguage();
applyAvatarLanguage();
applyCommentColorLanguage();
applyAvatarOptions();
applyProfileHints();
applyAvatarColorLanguage();
updateAvatarConfigurationVisibility();
loadLandingChangelog();
prepareRoomLink();
offerTutorial();
ensureRoomControls();
startHeartbeatTimer();
resumeSession();

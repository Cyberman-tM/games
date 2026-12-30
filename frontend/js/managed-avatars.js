// Managed avatars claimed in this browser, and switching between them and the player's own avatar.

let managedAvatars = readManagedAvatars(); // Entries: {name, avatar}
let managedAvatar = null; // The chosen entry, or null while the player's own avatar is chosen.
let ownName = ''; // Kept here while the name field shows the name of a managed avatar.
let ownAvatarType = 'none';

const managedChoice = entry => `managed:${entry.avatar.managedId}`;

function readManagedAvatars() {
  try {
    const stored = JSON.parse(localStorage.getItem(MANAGED_AVATARS_KEY) || '[]');
    return stored.filter(entry => entry?.name && entry.avatar?.managedId);
  } catch {
    localStorage.removeItem(MANAGED_AVATARS_KEY);
    return [];
  }
}

// Reads the list again first, because another tab may have changed it.
function changeManagedAvatars(change) {
  managedAvatars = change(readManagedAvatars());
  localStorage.setItem(MANAGED_AVATARS_KEY, JSON.stringify(managedAvatars));
}

// Claiming an avatar again replaces its old name and picture.
function rememberManagedAvatar({name, avatar}) {
  changeManagedAvatars(list => [...list.filter(entry => entry.avatar.managedId !== avatar.managedId), {name, avatar}]);
}

// The room state does not contain the proof for a managed avatar. This browser still has it from the claim.
function withManagedProof(profile) {
  if (profile.avatar?.type !== 'managed') return profile;
  const claimed = managedAvatars.find(entry => entry.avatar.managedId === profile.avatar.managedId);
  return claimed ? {...profile, avatar: claimed.avatar} : profile;
}

function renderAvatarTypes() {
  const select = $('avatarType');
  const current = select.value;
  const options = [
    new Option(uiText('Kein Avatar', 'No avatar'), 'none'),
    new Option(uiText('Initialen', 'Initials'), 'initials'),
    new Option(uiText('Motiv', 'Motif'), 'motif'),
    new Option('Gravatar', 'gravatar')
  ];
  if (managedAvatars.length) {
    const group = document.createElement('optgroup');
    group.label = uiText('Managed Avatare', 'Managed avatars');
    group.append(...managedAvatars.map(entry => new Option(entry.name, managedChoice(entry))));
    options.push(group);
  } else options.push(new Option(uiText('Managed Avatar', 'Managed avatar'), 'managed'));
  select.replaceChildren(...options);
  if ([...select.options].some(option => option.value === current)) select.value = current;
}

// The choice "managed" only explains how to get such an avatar. It counts as no avatar.
function chooseAvatar(choice) {
  if (!managedAvatar) ownName = $('name').value;
  managedAvatar = managedAvatars.find(entry => managedChoice(entry) === choice) ?? null;
  if (!managedAvatar) ownAvatarType = choice === 'managed' ? 'none' : choice;
  $('avatarType').value = choice;
  $('name').value = managedAvatar ? managedAvatar.name : ownName;
  $('name').disabled = Boolean(managedAvatar);
  clearInvalid('name');
  updateAvatarConfigurationVisibility();
  updateAvatarPreview();
}

async function removeManagedAvatar() {
  if (!managedAvatar) return;
  const {name, avatar} = managedAvatar;
  if (!window.confirm(uiText(
    `„${name}“ aus diesem Browser entfernen? Um den Avatar wieder zu übernehmen, brauchst du seinen Link.`,
    `Remove “${name}” from this browser? To import the avatar again, you need its link.`
  ))) return;
  changeManagedAvatars(list => list.filter(entry => entry.avatar.managedId !== avatar.managedId));
  chooseAvatar(ownAvatarType);
  renderAvatarTypes();
  $('avatarType').focus();
  await saveProfile();
}

// Another tab or the privacy dialog changed the list.
function reloadManagedAvatars() {
  managedAvatars = readManagedAvatars();
  const id = managedAvatar?.avatar.managedId;
  const kept = managedAvatars.find(entry => entry.avatar.managedId === id);
  renderAvatarTypes();
  if (managedAvatar) chooseAvatar(kept ? managedChoice(kept) : ownAvatarType);
}

async function claimManagedAvatar() {
  const params = new URLSearchParams(location.hash.slice(1));
  const id = params.get('managed');
  const claim = params.get('claim');
  if (!id || !claim) return;
  try {
    const {profile: claimed} = await call(
      `/api/managed/${encodeURIComponent(id)}/claim`,
      {method: 'POST', body: JSON.stringify({claimCode: claim})},
      null
    );
    rememberManagedAvatar(claimed);
    renderAvatarTypes();
    chooseAvatar(managedChoice(claimed));
    if (claimed.language) $('playerLanguage').value = claimed.language;
    $('rememberProfile').checked = true;
    await saveProfile();
    $('extraProfile').open = false;
    history.replaceState(null, '', location.pathname + location.search);
    setError(uiText('Managed-Avatar wurde übernommen.', 'Managed avatar imported.'));
  } catch (e) {
    setError(errorText(e));
  }
}

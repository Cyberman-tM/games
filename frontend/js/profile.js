// Player profile on the landing page.

// The saved profile holds the player's own name and avatar. If a managed avatar is chosen, managedId names it.
function readStoredProfile() {
  try {
    const stored = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null');
    if (stored?.avatar?.type !== 'managed') return stored;
    // Older profiles contain the managed avatar itself instead of the player's own data.
    rememberManagedAvatar(stored);
    return {...stored, name: '', avatar: null, managedId: stored.avatar.managedId};
  } catch {
    localStorage.removeItem(PROFILE_KEY);
    return null;
  }
}

function fillProfile(profile) {
  if (!profile) return;
  const avatar = profile.avatar || {};
  savedGravatarHash = avatar.gravatarHash || null;
  $('name').value = profile.name || '';
  selectMotif(avatar);
  $('initials').value = avatar.initials || '';
  initialsCustomized = Boolean(avatar.initials);
  $('initialsFont').value = avatar.font || 'normal';
  if ($('initialsColor')) $('initialsColor').value = avatar.initialsColor || '#ffffff';
  $('avatarBackground').value = avatar.background || 'steel';
  $('gravatarEmail').value = '';
  $('discord').value = profile.discord || '';
  $('color').value = /^#[0-9a-f]{6}$/i.test(profile.color || '') ? profile.color : '#e5b84b';
  $('colorEnabled').checked = Boolean(profile.color);
  $('playerLanguage').value = profile.language || 'de';
  $('country').value = profile.country || '';
  updateCountryField();
  chooseAvatar(avatar.type || 'none');
  const managed = managedAvatars.find(entry => entry.avatar.managedId === profile.managedId);
  if (managed) chooseAvatar(managedChoice(managed));
}

async function ownAvatar() {
  updateAvatarInitials();
  const type = ownAvatarType;
  const email = $('gravatarEmail').value.trim();
  const hash = type === 'gravatar' ? (email ? await gravatarHash(email) : savedGravatarHash) : null;
  return {
    type,
    gravatarHash: hash || null,
    initials: type === 'initials' ? $('initials').value.trim().slice(0, 12) : null,
    ...(type === 'motif' ? selectedMotif() : {motif: null}),
    font: $('initialsFont')?.value || 'normal',
    initialsColor: $('initialsColor')?.value || '#ffffff',
    background: $('avatarBackground').value
  };
}

// What the server gets. The Discord link is not part of it as long as nothing uses it.
async function profile() {
  return {
    name: $('name').value.trim(),
    avatar: managedAvatar ? managedAvatar.avatar : await ownAvatar(),
    color: $('colorEnabled').checked ? $('color').value : null,
    language: $('playerLanguage').value,
    country: countryCode($('country').value)
  };
}

async function saveProfile() {
  if (!$('rememberProfile').checked) {
    localStorage.removeItem(PROFILE_KEY);
    return;
  }
  // The field is disabled, but a link that was entered earlier is kept.
  const saved = {...await profile(), discord: $('discord').value.trim() || null};
  if (managedAvatar)
    Object.assign(saved, {
      name: ownName.trim(),
      avatar: await ownAvatar(),
      managedId: managedAvatar.avatar.managedId
    });
  localStorage.setItem(PROFILE_KEY, JSON.stringify(saved));
}

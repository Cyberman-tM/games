// Player profile on the landing page.

function readStoredProfile() {
  try {
    return JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null');
  } catch {
    localStorage.removeItem(PROFILE_KEY);
    return null;
  }
}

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

function saveProfile(profileValue) {
  if ($('rememberProfile').checked)
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profileValue)); else localStorage.removeItem(PROFILE_KEY);
}

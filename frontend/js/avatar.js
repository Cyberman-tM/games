// Avatars, initials and pIqaD lettering.

let initialsCustomized = false;
let savedGravatarHash = null;
let avatarColorTarget = 'background';
const avatarColorPresets = {
  steel: {background: '#536572', text: '#ffffff'},
  crimson: {background: '#9f263d', text: '#ffffff'},
  gold: {background: '#a87918', text: '#101820'},
  void: {background: '#101820', text: '#f5ead0'},
  military: {background: '#30452f', text: '#f1ead0'}
};

const builtInMotifs = [
  {id: 'trefoil', nameDe: 'Trefoil', nameEn: 'Trefoil'},
  {id: 'bop', nameDe: 'Bird of Prey', nameEn: 'Bird of Prey'},
  {id: 'fist', nameDe: 'Faust', nameEn: 'Fist'},
  {id: 'book', nameDe: 'Buch', nameEn: 'Book'},
  {id: 'dice', nameDe: 'Würfel', nameEn: 'Dice'},
  {id: 'batleth', nameDe: 'Bat’leth', nameEn: 'Bat’leth'}
];
// Uploaded on the admin page. Loaded when a player first chooses the avatar type "motif".
let uploadedMotifs = [];
let motifsRequest = null;

// The address also goes into the style of a tinted motif, so nothing may end the text there.
const isPictureUrl = url => /^https:\/\/[^\s"'()<>\\]+$/.test(url || '');

const motifLabel = motif => uiText(motif.nameDe, motif.nameEn);

// Hidden motifs can only be kept by players who already use one.
function renderMotifOptions(selected = $('avatarMotif').value) {
  const uploaded = uploadedMotifs.filter(motif => !motif.hidden || motif.id === selected);
  $('avatarMotif').replaceChildren(
    ...[...builtInMotifs, ...uploaded].map(motif => new Option(motifLabel(motif), motif.id))
  );
  $('avatarMotif').value = selected;
}

// A saved profile may use an uploaded motif before the list is loaded.
function selectMotif({motif, url, tinted}) {
  if (motif && isPictureUrl(url) && ![...builtInMotifs, ...uploadedMotifs].some(known => known.id === motif))
    uploadedMotifs.push({id: motif, nameDe: 'Eigenes Motiv', nameEn: 'Custom motif', url, tinted, hidden: true});
  renderMotifOptions(motif || 'trefoil');
}

// Without the list the built-in motifs still work, and the next choice of "motif" tries again.
function loadMotifs() {
  motifsRequest ??= call('/api/avatar-motifs', {}, null).then(({motifs}) => {
    const known = new Set(motifs.map(motif => motif.id));
    uploadedMotifs = [...motifs, ...uploadedMotifs.filter(motif => !known.has(motif.id))];
    renderMotifOptions();
    updateAvatarPreview();
  }).catch(() => {motifsRequest = null;});
}

// Url and color mode are only for the preview and the saved profile. The server looks them up itself.
function selectedMotif() {
  const id = $('avatarMotif').value;
  const uploaded = uploadedMotifs.find(motif => motif.id === id);
  return {motif: id, url: uploaded?.url ?? null, tinted: uploaded ? Boolean(uploaded.tinted) : null};
}

function toXifanHol(text) {
  let converted = text;
  // "ngh" is n and gh, because there is no letter h.
  for (const [source, replacement] of [[/tlh/g, 'x'], [/ch/g, 'c'], [/ng(?!h)/g, 'f'], [/gh/g, 'g']])
    converted = converted.replace(source, replacement);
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
    const digraphs = rest.startsWith('ngh') ? [] : klingonInitialDigraphs; // "ngh" is n and gh.
    const letter = digraphs.find(item => rest.startsWith(item)) ??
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

async function gravatarHash(email) {
  const data = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email.trim().toLowerCase()));
  return [...new Uint8Array(data)].map(byte => byte.toString(16).padStart(2, '0')).join('');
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

// A custom color gets its own hidden option, otherwise the selection could not hold it.
function selectAvatarBackground(value) {
  const select = $('avatarBackground');
  if (/^#[0-9a-f]{6}$/i.test(value)) {
    let custom = select.querySelector('option[hidden]');
    if (!custom) {
      custom = new Option();
      custom.hidden = true;
      select.append(custom);
    }
    custom.value = value;
    custom.textContent = uiText('Eigene Farbe', 'Custom color');
  }
  select.value = [...select.options].some(option => option.value === value) ? value : 'steel';
}

function setAvatarPreset(name) {
  const preset = avatarColorPresets[name];
  if (!preset) return;
  if (avatarColorTarget === 'background') {
    selectAvatarBackground(name);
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
    + '<button type="button" class="avatar-color-preview" id="avatarColorBackgroundPreview"'
    + ' data-avatar-color-target="background" aria-label="Hintergrundfarbe"></button>'
    + '<button type="button" class="avatar-color-preview" id="avatarColorTextPreview"'
    + ' data-avatar-color-target="foreground" aria-label="Vordergrundfarbe"></button></div>';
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
    if (avatarColorTarget === 'background') selectAvatarBackground(value);
    else $('initialsColor').value = value;
    updateAvatarPreview();
    updateAvatarColorControls();
  });
  setAvatarColorTarget('background');
}

// Explains where the picture comes from. The other types need no explanation.
function updateAvatarHint(type) {
  const text = {
    gravatar: uiText(
      'Die Gravatar-E-Mail wird nur im Browser in eine Bild-ID umgewandelt.',
      'The Gravatar email is converted to an image ID only in this browser.'
    ),
    managed: managedAvatar
      ? uiText(
        'Name und Bild sind fest vergeben. Der Avatar bleibt in diesem Browser gespeichert, auch wenn du einen anderen wählst.',
        'Name and picture are fixed. The avatar stays saved in this browser even if you choose another one.'
      )
      : uiText(
        'Managed Avatare werden über einen privaten Claim-Link übernommen.',
        'Managed avatars are imported through a private claim link.'
      )
  }[type];
  $('avatarHint').textContent = text ?? '';
  $('avatarHint').hidden = !text;
  $('removeManagedAvatar').textContent = uiText('Aus diesem Browser entfernen', 'Remove from this browser');
  $('removeManagedAvatar').hidden = !managedAvatar;
}

function updateAvatarConfigurationVisibility() {
  const type = managedAvatar ? 'managed' : $('avatarType')?.value;
  updateAvatarHint(type);
  if (type === 'motif') loadMotifs();
  const detail = $('avatarCustomize');
  if (!detail) return;
  const ids = ['initials', 'initialsFont', 'initialsColor', 'avatarMotif', 'gravatarEmail'];
  const labels = Object.fromEntries(ids.map(id => [id, $(id)?.closest('label')]));
  const colorPanel = $('avatarColorPicker')?.closest('.avatar-colors');
  ids.forEach(id => {
    if (labels[id]) labels[id].hidden = true;
  });
  if (colorPanel) colorPanel.hidden = true;
  detail.hidden = type === 'none' || type === 'managed';
  detail.open = !detail.hidden;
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

function motifMarkup({motif, url, tinted}) {
  if (['trefoil', 'bop', 'batleth'].includes(motif))
    return `<span class="avatar-motif-svg avatar-motif-svg-${motif}" aria-hidden="true"></span>`;
  const files = {fist: 'avatar-fist.png', book: 'avatar-book.png', dice: 'avatar-dice.png'};
  if (!files[motif] && isPictureUrl(url)) {
    const address = escapeHtml(url);
    return tinted
      ? `<span class="avatar-motif-svg" style="mask-image:url('${address}');-webkit-mask-image:url('${address}')"`
        + ' aria-hidden="true"></span>'
      : `<img class="avatar-motif-image" src="${address}" alt="">`;
  }
  return `<img class="avatar-motif-image" src="assets/${files[motif] || files.fist}" alt="">`;
}

function avatarMarkup(profile) {
  const avatar = profile?.avatar || {};
  if (avatar.type === 'system' && avatar.url === 'assets/avatar-beq.png')
    return '<img class="avatar" src="assets/avatar-beq.png" alt="">';
  if (avatar.type === 'image' && /^assets\/avatars\/[a-z0-9._-]+$/i.test(avatar.url || ''))
    return `<img class="avatar" src="${escapeHtml(avatar.url)}" alt="">`;
  if ((avatar.type === 'gravatar' && /^[a-f0-9]{64}$/.test(avatar.gravatarHash || ''))
    || (avatar.type === 'managed' && isPictureUrl(avatar.url))) {
    const url = avatar.type === 'managed'
      ? avatar.url
      : `https://0.gravatar.com/avatar/${avatar.gravatarHash}?s=96&d=mp`;
    return `<img class="avatar" src="${escapeHtml(url)}" alt="">`;
  }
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
  const content = avatar.type === 'motif'
    ? motifMarkup(avatar)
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
  return managedAvatar
    ? managedAvatar.avatar
    : {
      type,
      initials: $('initials')?.value.trim().slice(0, 12),
      ...selectedMotif(),
      font: $('initialsFont')?.value || 'normal',
      initialsColor: $('initialsColor')?.value || '#ffffff',
      background: $('avatarBackground')?.value || 'steel',
      gravatarHash: savedGravatarHash
    };
}

function ensureLandingAvatarPreview() {
  const nameLabel = $('name')?.closest('label');
  if (!nameLabel || $('landingAvatarPreview')) return;
  const preview = document.createElement('button');
  preview.type = 'button';
  preview.id = 'landingAvatarPreview';
  preview.className = 'landing-avatar-preview';
  preview.setAttribute('aria-label', uiText('Avatar ändern', 'Change avatar'));
  preview.addEventListener('click', toggleAvatarSettings);
  nameLabel.after(preview);
}

function toggleAvatarSettings() {
  const settings = $('extraProfile');
  settings.open = !settings.open;
  if (!settings.open) return;
  $('avatarType').focus({preventScroll: true});
  settings.scrollIntoView({block: 'nearest'});
}

function updateLandingAvatarPreview() {
  ensureLandingAvatarPreview();
  const target = $('landingAvatarPreview');
  if (!target) return;
  target.innerHTML = avatarPreviewMarkup();
}

// Without an avatar, an empty circle takes its place.
function avatarPreviewMarkup() {
  return avatarMarkup({avatar: currentAvatarPreview()})
    || '<span class="avatar-preview-placeholder" aria-hidden="true"></span>';
}

function updateAvatarPreview() {
  updateAvatarInitials();
  const target = $('avatarPreview');
  if (!target) return;
  target.innerHTML = avatarPreviewMarkup();
  updateLandingAvatarPreview();
}

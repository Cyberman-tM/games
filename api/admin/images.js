// Managed avatars and motifs on the admin page. Uses the helpers of admin.js.

const imageSide = 256;
const languageNames = {de: 'Deutsch', en: 'English', tlh: 'tlhIngan Hol'};

function loadPicture(file) {
  return new Promise((resolve, reject) => {
    const picture = new Image();
    const url = URL.createObjectURL(file);
    picture.onload = () => {
      URL.revokeObjectURL(url);
      if (picture.naturalWidth && picture.naturalHeight) resolve(picture);
      else reject(new Error('picture_unreadable'));
    };
    picture.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('picture_unreadable'));
    };
    picture.src = url;
  });
}

// An avatar fills a square, so its edges are cut off if necessary.
function drawAvatar(picture) {
  const side = Math.min(picture.naturalWidth, picture.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = imageSide;
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(
    picture,
    (picture.naturalWidth - side) / 2,
    (picture.naturalHeight - side) / 2,
    side,
    side,
    0,
    0,
    imageSide,
    imageSide
  );
  return canvas;
}

// A motif keeps its shape. Only vector graphics are enlarged, because they stay sharp.
function drawMotif(picture, isVector) {
  const fit = imageSide / Math.max(picture.naturalWidth, picture.naturalHeight);
  const scale = isVector ? fit : Math.min(1, fit);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(picture.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(picture.naturalHeight * scale));
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// A tinted motif is a stencil. Without transparent parts only a filled rectangle would be left.
function hasTransparency(canvas) {
  const {data} = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  for (let index = 3; index < data.length; index += 4) if (data[index] < 128) return true;
  return false;
}

const pngContent = canvas => canvas.toDataURL('image/png').split(',')[1];

// The link stays until the next one or the logout, because nobody can look it up again.
function showClaimLink(claim, name) {
  $('claimArea').hidden = false;
  $('claimName').textContent = name;
  $('claimLink').value = claim.link;
  $('claimIncomplete').hidden = claim.complete;
  $('claimLink').focus();
  $('claimLink').select();
}

function clearClaimLink() {
  $('claimArea').hidden = true;
  $('claimLink').value = '';
}

async function copyClaimLink() {
  $('claimLink').select();
  await navigator.clipboard.writeText($('claimLink').value);
  showMessage('Link kopiert.');
}

function pictureElement(url) {
  const picture = element('img', '', 'picture');
  picture.alt = '';
  if (url) picture.src = url;
  return picture;
}

function labeled(text, control) {
  const label = element('label', text);
  label.append(control);
  return label;
}

function fileInput(required) {
  const input = element('input');
  input.type = 'file';
  input.accept = 'image/png,image/jpeg,image/webp,image/svg+xml';
  input.required = required;
  return input;
}

function nameInput(value, maxLength) {
  const input = element('input');
  input.value = value;
  input.maxLength = maxLength;
  input.required = true;
  input.autocomplete = 'off';
  return input;
}

function onSubmit(form, button, action) {
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!button.disabled) run(button, action);
  });
}

// The same form creates an avatar and changes an existing one.
function avatarForm(avatar = null) {
  const name = nameInput(avatar?.name ?? '', 20);
  const language = element('select');
  for (const [value, text] of Object.entries(languageNames)) language.append(new Option(text, value));
  language.querySelector('[value="tlh"]').lang = 'tlh';
  language.value = avatar?.language ?? 'de';
  const file = fileInput(!avatar);
  const button = element('button', avatar ? 'Speichern' : 'Anlegen');
  const form = element('form', '', 'fields');
  form.append(
    labeled('Name', name),
    labeled('Sprache', language),
    labeled(avatar ? 'Neues Bild (optional)' : 'Bild', file),
    button
  );
  onSubmit(form, button, async () => {
    const image = file.files[0] ? pngContent(drawAvatar(await loadPicture(file.files[0]))) : null;
    const input = {name: name.value.trim(), language: language.value, image};
    const path = avatar ? `avatars/${encodeURIComponent(avatar.id)}` : 'avatars';
    const overview = await call(path, 'POST', input);
    form.reset();
    show(overview);
    showMessage(avatar
      ? `„${input.name}“ ist gespeichert. Wer den Avatar schon hat, muss den Link dafür neu öffnen.`
      : `„${input.name}“ ist angelegt.`);
  });
  return form;
}

function avatarEntry(avatar) {
  const path = `avatars/${encodeURIComponent(avatar.id)}`;
  const details = element('div', '', 'details');
  details.append(
    element('strong', avatar.name || 'Ohne Namen'),
    element('p', [
      languageNames[avatar.language] ?? avatar.language,
      avatar.disabled ? 'gesperrt' : 'aktiv',
      avatar.addedBy ? `angelegt von ${avatar.addedBy}` : ''
    ].filter(Boolean).join(', '))
  );

  const actions = element('div', '', 'actions');
  actions.append(
    actionButton('Neuer Link', `Neuen Link für ${avatar.name} erstellen`, async () => {
      const question = `Neuen Link für „${avatar.name}“ erstellen? Der bisherige Link gilt dann nicht mehr.`;
      if (!window.confirm(question)) return;
      show(await call(`${path}/link`, 'POST'));
      showMessage(`Neuer Link für „${avatar.name}“ erstellt.`);
    }),
    actionButton(
      avatar.disabled ? 'Entsperren' : 'Sperren',
      `${avatar.name} ${avatar.disabled ? 'entsperren' : 'sperren'}`,
      async () => {
        show(await call(`${path}/status`, 'POST', {disabled: !avatar.disabled}));
        showMessage(avatar.disabled
          ? `„${avatar.name}“ ist wieder freigegeben.`
          : `„${avatar.name}“ ist gesperrt. Wer gerade in einem Raum ist, bleibt bis zum Verlassen drin.`);
      }
    ),
    actionButton('Löschen', `${avatar.name} löschen`, async () => {
      const question = `„${avatar.name}“ samt Bildern endgültig löschen? `
        + 'Der Avatar lässt sich dann nicht mehr verwenden.';
      if (!window.confirm(question)) return;
      show(await call(path, 'DELETE'));
      showMessage(`„${avatar.name}“ ist gelöscht.`);
    })
  );

  const edit = element('details', '', 'edit');
  edit.append(element('summary', 'Bearbeiten'), avatarForm(avatar));
  const entry = element('li');
  entry.append(pictureElement(avatar.url), details, actions, edit);
  return entry;
}

function motifForm() {
  const nameDe = nameInput('', 40);
  const nameEn = nameInput('', 40);
  const file = fileInput(true);
  const tinted = element('select');
  tinted.append(
    new Option('Vordergrundfarbe des Spielers übernehmen', 'tinted'),
    new Option('Feste Farben behalten', 'fixed')
  );
  const button = element('button', 'Hochladen');
  const form = element('form', '', 'fields');
  form.append(
    labeled('Name deutsch', nameDe),
    labeled('Name englisch', nameEn),
    labeled('Farben', tinted),
    labeled('Bild', file),
    button
  );
  onSubmit(form, button, async () => {
    const [source] = file.files;
    const canvas = drawMotif(await loadPicture(source), source.type === 'image/svg+xml');
    const isTinted = tinted.value === 'tinted';
    if (isTinted && !hasTransparency(canvas)) throw new Error('picture_not_transparent');
    const input = {
      nameDe: nameDe.value.trim(),
      nameEn: nameEn.value.trim(),
      tinted: isTinted,
      image: pngContent(canvas)
    };
    const overview = await call('motifs', 'POST', input);
    form.reset();
    show(overview);
    showMessage(`Motiv „${input.nameDe}“ ist hochgeladen.`);
  });
  return form;
}

function motifEntry(motif) {
  const details = element('div', '', 'details');
  details.append(
    element('strong', `${motif.nameDe} / ${motif.nameEn}`),
    element('p', `${motif.tinted ? 'Einfärbbar' : 'Feste Farben'}, ${motif.hidden ? 'ausgeblendet' : 'auswählbar'}`)
  );
  const action = motif.hidden ? 'Einblenden' : 'Ausblenden';
  const entry = element('li');
  entry.append(
    pictureElement(motif.url),
    details,
    actionButton(action, `Motiv ${motif.nameDe} ${action.toLowerCase()}`, async () => {
      show(await call(`motifs/${motif.id}/status`, 'POST', {hidden: !motif.hidden}));
      showMessage(motif.hidden
        ? `Motiv „${motif.nameDe}“ ist wieder auswählbar.`
        : `Motiv „${motif.nameDe}“ ist ausgeblendet. Wer es schon verwendet, behält es.`);
    })
  );
  return entry;
}

function showImages({avatars, motifs, newClaim}) {
  $('avatars').replaceChildren(
    ...(avatars.length ? avatars.map(avatarEntry) : [element('li', 'Noch keine Managed Avatare')])
  );
  $('motifs').replaceChildren(
    ...(motifs.length ? motifs.map(motifEntry) : [element('li', 'Noch keine hochgeladenen Motive')])
  );
  if (newClaim) showClaimLink(newClaim, avatars.find(avatar => avatar.id === newClaim.id)?.name ?? '');
}

function startImages() {
  $('newAvatar').append(avatarForm());
  $('newMotif').append(motifForm());
  $('copyClaim').addEventListener('click', () => run($('copyClaim'), copyClaimLink));
}

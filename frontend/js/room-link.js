// The link to a room: as a QR code in the room, and what the landing page does with it.

const linkedRoom = new URLSearchParams(location.search).get('room')?.trim() ?? '';

function roomLink(roomCode) {
  const link = new URL(location.pathname, location.origin);
  link.searchParams.set('room', roomCode);
  return link.href;
}

function prepareRoomLink() {
  if (!linkedRoom) return;
  $('joinRoomCode').value = linkedRoom;
  document.querySelector('.landing-room-actions').classList.add('room-linked');
  showRoomLinkHint();
}

// Not on the way back into a room after a reload.
function showRoomLinkHint() {
  if (session || sessionStorage.getItem(SESSION_KEY)) return;
  if (!/^[A-Z0-9]{6}$/i.test(linkedRoom) || $('joinRoomCode').value !== linkedRoom) return;
  setError(uiText(
    `Du bist in den Raum ${linkedRoom} eingeladen. Gib deinen Namen ein und wähle „Beitreten“.`,
    `You are invited to room ${linkedRoom}. Enter your name and choose “Join”.`
  ));
}

function openRoomQr() {
  if (!session || $('roomQrDialog')) return;
  const {roomCode, roomName} = session.state;
  const link = roomLink(roomCode);
  const image = qrImage(link);
  const title = uiText('QR-Code für den Raum', 'QR code for the room');
  const dialog = document.createElement('dialog');
  dialog.id = 'roomQrDialog';
  dialog.className = 'help-dialog room-qr-dialog';
  dialog.setAttribute('aria-labelledby', 'roomQrTitle');
  dialog.innerHTML = `
    <header>
      <h2 id="roomQrTitle">${title}</h2>
      <button type="button" data-close>${uiText('Schließen', 'Close')}</button>
    </header>
    <img src="${image}" alt="${title}">
    <p><strong>${escapeHtml(roomName || roomCode)}</strong><br>
      ${uiText('Raumcode:', 'Room code:')} <code>${escapeHtml(roomCode)}</code></p>
    <p><span class="room-qr-link">${escapeHtml(link)}</span> <button id="copyRoomUrl" type="button"></button></p>
    <a class="room-qr-save" href="${image}" download="tlhIngan-Quj-${escapeHtml(roomCode)}.png">${
      uiText('Bild speichern', 'Save image')}</a>`;
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  $('copyRoomUrl').addEventListener('click', () => copyRoomUrl(link));
  iconifyCopyButtons();
  dialog.showModal();
}

async function copyRoomUrl(link) {
  try {
    await copyText(link);
    showCopySuccess('copyRoomUrl');
  } catch {
    // The dialog covers the error message of the page, so the link is selected for copying by hand.
    getSelection().selectAllChildren(document.querySelector('.room-qr-link'));
  }
}

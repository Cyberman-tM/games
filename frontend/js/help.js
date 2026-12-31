// Privacy notes and instructions in a dialog, so that nobody has to leave the room to read them.

function openHelpPage(event) {
  // Opening the link in a new tab or window still works as usual.
  if (event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  const link = event.currentTarget;
  const title = escapeHtml(link.textContent);
  const dialog = document.createElement('dialog');
  dialog.className = 'help-dialog';
  dialog.setAttribute('aria-labelledby', 'helpDialogTitle');
  dialog.innerHTML = `<header><h2 id="helpDialogTitle">${title}</h2>`
    + `<button type="button">${uiText('Schließen', 'Close')}</button></header>`
    + `<iframe src="${escapeHtml(link.getAttribute('href'))}?embedded" title="${title}"></iframe>`;
  const frame = dialog.querySelector('iframe');
  dialog.querySelector('button').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => dialog.remove());
  // Key presses inside the frame do not reach the dialog.
  frame.addEventListener('load', () => frame.contentWindow.addEventListener('keydown', keyEvent => {
    if (keyEvent.key === 'Escape') dialog.close();
  }));
  document.body.append(dialog);
  dialog.showModal();
}

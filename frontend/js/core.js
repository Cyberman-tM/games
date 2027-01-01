// Shared basics: settings, session, DOM helpers, API calls.

const base = (window.API_BASE_URL || '').replace(/\/$/, '');
const signalBase = (window.SIGNAL_BASE_URL || '/signals').replace(/\/$/, '');
const SIGNAL_INTERVAL_MS = 1000;
const HEARTBEAT_INTERVAL_MS = 5000;
const ROOM_LIST_INTERVAL_MS = 10000;
const RESUME_INTERVAL_MS = 3000;
const LOST_PLACE_AFTER_MS = 45000; // A little less than on the server, which measures from an earlier contact.
const SESSION_KEY = 'klingon-session'; // In sessionStorage, so it survives a reload but not closing the tab.
const ADMIN_NOTICE_KEY = 'klingon-admin-notice'; // In sessionStorage: the last confirmed message of an administrator.
const PROFILE_KEY = 'klingon-profile';
const MANAGED_AVATARS_KEY = 'klingon-managed-avatars';
const NPC_WORDS_KEY = 'klingon-npc-words';
const PIQAD_KEY = 'klingon-piqad-decoration';
const UI_LANGUAGE_KEY = 'klingon-ui-language';
const TURN_SOUND_KEY = 'klingon-turn-sound';
let session = null;
let sessionRun = 0;
const $ = id => document.getElementById(id);
const bind = (id, event, handler) => $(id)?.addEventListener(event, handler);
// The page language is the only source for the UI language.
const isEnglish = () => document.documentElement.lang === 'en';
const uiText = (de, en) => isEnglish() ? en : de;

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

// Marks a text as Klingon, so that screen readers know that it is another language.
function klingonMarkup(text) {return `<span lang="tlh">${escapeHtml(text)}</span>`;}

// The Klingon words that appear in the texts of the page itself.
const klingonWordsInTexts = /(?<![\w'])(Qapla'|qoqDaq|qaq|baq|SoS|be'|bom|Soj|Sogh|ma')(?![\w'])/;

function textMarkup(text) {
  // Because of the group in the expression, every second part is a Klingon word.
  return text.split(klingonWordsInTexts)
    .map((part, index) => index % 2 ? klingonMarkup(part) : escapeHtml(part))
    .join('');
}

// Every line of the text becomes a paragraph. The element around them has the class "paragraphs".
function paragraphsMarkup(text) {
  return text.split('\n').map(line => `<p>${textMarkup(line)}</p>`).join('');
}

const MAX_ANNOUNCEMENTS = 20;

// Reads something out in screen readers. Nothing of it is visible on the page.
function announce(markup) {
  const box = $('announcements');
  const entry = document.createElement('p');
  entry.innerHTML = markup;
  box.append(entry);
  while (box.children.length > MAX_ANNOUNCEMENTS) box.firstElementChild.remove();
}

function markInvalid(id) {
  const field = $(id);
  field.classList.add('invalid');
  field.setAttribute('aria-invalid', 'true');
  field.focus();
}

function clearInvalid(id) {
  const field = $(id);
  field.classList.remove('invalid');
  field.removeAttribute('aria-invalid');
}

function authHeaders(authSession) {
  return authSession?.sessionToken ? {authorization: `Bearer ${authSession.sessionToken}`} : {};
}

// The server does not answer or does not work. Everything else is a refusal over a working connection.
function markUnreachable(error) {
  error.unreachable = true;
  return error;
}

async function call(path, options = {}, authSession = session) {
  const request = {method: options.method || 'GET', url: base + path};
  const headers = new Headers(authHeaders(authSession));
  if (options.body != null) headers.set('content-type', 'application/json');
  for (const [name, value] of new Headers(options.headers)) headers.set(name, value);
  let response;
  try {
    response = await fetch(request.url, {...options, headers});
  } catch (cause) {
    console.error('[API-Fehler] Netzwerkfehler', {...request, error: cause?.message || String(cause), cause});
    throw markUnreachable(cause);
  }
  const raw = await response.text();
  let data = {};
  try {data = raw ? JSON.parse(raw) : {};} catch {data = {};}
  if (!response.ok) {
    const responseText = data.error || data.message || data.detail || raw || '(leere Antwort)';
    console.error('[API-Fehler]', {
      ...request,
      status: response.status,
      statusText: response.statusText,
      responseText,
      rawResponse: raw || null
    });
    const error = new Error(data.error || `http_${response.status}`);
    error.status = response.status;
    throw response.status >= 500 ? markUnreachable(error) : error;
  }
  return data;
}

function setError(message, room = false) {$(room ? 'error' : 'landingError').textContent = message || '';}

function iconifyCopyButton(id, label) {
  const button = $(id);
  if (!button) return;
  button.classList.add('icon-button');
  button.textContent = '⧉';
  button.setAttribute('aria-label', label);
  button.title = label;
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const field = document.createElement('textarea');
  field.value = text;
  field.style.position = 'fixed';
  field.style.opacity = '0';
  // While a dialog is open, nothing outside of it can be selected.
  (document.querySelector('dialog[open]') ?? document.body).append(field);
  field.select();
  document.execCommand('copy');
  field.remove();
}

function iconifyCopyButtons() {
  iconifyCopyButton('copyRoomLink', uiText('Raumcode kopieren', 'Copy room code'));
  iconifyCopyButton('copyRoomUrl', uiText('Link kopieren', 'Copy link'));
  iconifyCopyButton('copyRulesPanel', uiText('Regelcode kopieren', 'Copy rules code'));
  iconifyCopyButton('copyRulesCode', uiText('Regelcode kopieren', 'Copy rules code'));
}

function showCopySuccess(id) {
  const button = $(id);
  if (!button) return;
  button.textContent = '✓';
  setTimeout(iconifyCopyButtons, 1600);
}

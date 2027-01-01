// Usage: node scripts/video/capture.mjs export.json new-directory [port] [msedge|chrome]
import {spawn} from 'node:child_process';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';

const [input, folder, port = '7072', channel] = process.argv.slice(2);
if (!folder || !/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
  throw Error('capture.mjs export.json neuer-Ordner [Port] [msedge|chrome]');
}
const {chromium} = createRequire(import.meta.url)('playwright');
const game = JSON.parse((await readFile(input, 'utf8')).replace(/^\uFEFF/, ''));
const events = new Map(game.events.map(event => [event.sequence, event]));
const base = 'http://localhost:' + Number(port);
const path = name => join(folder, name);
const titles = {dice: 'Scrabble Dice', scrabble: 'Scrabble', boggle: 'Boggle'};
const title = titles[game.gameKey];
if (typeof title !== 'string') throw Error('Unbekanntes Spiel');

async function api(command, body) {
  const response = await fetch(base + '/api/replay/' + command, {
    method: body ? 'POST' : 'GET',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000)
  });
  const result = await response.json();
  if (!response.ok) throw Error(command + ': ' + result.error);
  return result;
}

async function waitForCamera(step) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    const status = await api('status');
    if (step === -1 ? status.readyToRecord : status.step === step && status.cameraUpToDate) return;
    await delay(80);
  }
  throw Error('Kamera nicht aktuell bei Schritt ' + step);
}

// Only send an export to our own server, never to an existing listener.
function startup(child) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Zeitüberschreitung beim Serverstart')), 20000);
    timer.unref();
    child.once('error', reject);
    child.once('exit', code => reject(Error('Testserver beendet: ' + code)));
    child.stdout.on('data', chunk => {
      if (chunk.toString().includes('Testserver: ' + base + '/frontend/')) {
        clearTimeout(timer);
        resolve();
      }
    });
  });
}

async function capture(browser) {
  const {camera} = await api('load', {game});
  const {steps} = await api('timeline');
  const page = await browser.newPage({
    viewport: {width: 1600, height: 900},
    locale: 'de-DE',
    serviceWorkers: 'block'
  });
  await page.route('**/*', route => {
    return new URL(route.request().url()).origin === base ? route.continue() : route.abort();
  });
  await page.addInitScript(c => sessionStorage.setItem(c.storageKey, c.storageValue), camera);
  await page.goto(base + '/frontend/');
  await waitForCamera(-1);
  await page.addStyleTag({path: fileURLToPath(new URL('video.css', import.meta.url))});
  const frames = [];
  const briefing = [title];
  const players = game.participants.filter(p => p.role === 'player').map(p => p.displayName);
  await page.evaluate(({title, players}) => {
    const card = document.createElement('div');
    card.id = 'videoIntro';
    for (const text of [title, players.join('   ·   '), 'Wer hat das letzte Wort?']) {
      const line = document.createElement('div');
      line.textContent = text;
      card.append(line);
    }
    document.body.append(card);
  }, {title, players});
  await page.screenshot({path: path('intro.png')});
  await page.locator('#videoIntro').evaluate(card => card.remove());
  frames.push({image: 'intro.png', seconds: 6});
  for (const {step, type, sequence} of steps) {
    await api('step', {});
    await waitForCamera(step);
    const event = events.get(sequence);
    const word = type === 'word' ? event : null;
    if (event && type === event.type) {
      await page.locator('.history-entry[data-sequence="' + sequence + '"]').waitFor({state: 'attached'});
    }
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const meanings = (word?.data.dictionaries ?? []).flatMap(d => d?.analyses?.flat() ?? [])
      .flatMap(a => a.meanings ?? []).map(m => m.german).filter(Boolean);
    const meaning = meanings.find(text => text.length <= 42 && !text.includes('{'));
    await page.evaluate(decorate, {word, meaning, dice: game.gameKey === 'dice'});
    const image = step + '.png';
    await page.screenshot({path: path(image), animations: 'disabled'});
    const seconds = type === 'game_end' ? 8 : word || type === 'leg_result' ? 6 : 2;
    frames.push({image, seconds, type, sequence});
    if (word) {
      briefing.push([step, word.displayName, word.data.word, word.data.points, ...meanings].join(' | '));
    } else if (type === 'leg_result') {
      briefing.push(step + ' | ' + type + ' | ' + event.data.words.map(item => item.word).join(', '));
    } else {
      briefing.push(step + ' | ' + type);
    }
    console.log(step, type);
  }
  for (const row of game.finalStandings ?? []) briefing.push(row.displayName + ' | ' + row.totalPoints);
  await writeFile(path('schnitt.json'), JSON.stringify(frames, null, 2));
  await writeFile(path('kommentar.txt'), briefing.join('\n'));
}

// Executed only in the recording tab. A replay step already shows the next player.
function decorate({word, meaning, dice}) {
  document.getElementById('videoCaption')?.remove();
  document.querySelectorAll('.video-active').forEach(el => el.classList.remove('video-active'));
  document.body.classList.toggle('video-word', Boolean(word));
  for (const img of document.querySelectorAll('img')) {
    if (img.complete && !img.naturalWidth) img.style.visibility = 'hidden';
  }
  if (!word) return;
  const caption = document.createElement('div');
  caption.id = 'videoCaption';
  const {data, actorId, displayName} = word;
  const points = (data.points > 0 ? '+' : '') + data.points;
  const score = points + (data.points === 1 ? ' Punkt' : ' Punkte');
  caption.textContent = [displayName, data.word, meaning, score].filter(Boolean).join('   ·   ');
  if (caption.textContent.length > 74) caption.style.fontSize = '25px';
  document.body.append(caption);
  for (const row of document.querySelectorAll('#players [data-player-id]')) {
    if (row.dataset.playerId === actorId) row.classList.add('video-active');
  }
  if (!dice) {
    const cells = [...document.querySelectorAll('.board-cell')];
    for (const tile of data.tiles) {
      const cell = cells.find(el => Number(el.dataset.boardRow) === tile.row
        && Number(el.dataset.boardColumn) === tile.column);
      if (!cell) throw Error('Brettfeld fehlt bei Zug ' + word.sequence);
      cell.classList.add('video-active');
    }
    return;
  }
  const grid = document.querySelector('.dice-grid');
  const columns = Number(grid.style.getPropertyValue('--dice-columns'));
  for (const tile of data.tiles) {
    const slot = grid.children[tile.row * columns + tile.column - 1];
    const die = slot?.querySelector('.dice-committed');
    if (!die || (tile.dieId && die.dataset.dieId !== tile.dieId)) {
      throw Error('Würfel fehlt bei Zug ' + word.sequence);
    }
    die.classList.add('video-active');
  }
}

await mkdir(folder);
const script = fileURLToPath(new URL('../test-server.mjs', import.meta.url));
const server = spawn(process.execPath, [script, String(Number(port))], {stdio: ['ignore', 'pipe', 'inherit']});
let browser;
process.once('SIGINT', () => server.kill());
try {
  await startup(server);
  browser = await chromium.launch({channel});
  await capture(browser);
} finally {
  server.kill();
  await browser?.close();
}

// Prepares a game between two NPCs on the local test server and saves it as JSON. See ../docs/test-server.md.
// Usage: node scripts/npc-game.mjs [scrabble|dice|boggle] [turns] [port]
// Writes sessions.json and game.json to the current folder.
// The browser page of the leader has to be open, because the NPCs search for their words there.
import fs from 'node:fs';

const gameKey = process.argv[2] ?? 'scrabble';
const maxTurns = Number(process.argv[3]) || 6;
const base = `http://localhost:${Number(process.argv[4]) || 7072}`;

async function call(method, path, session, input) {
  const response = await fetch(`${base}/api/${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(session ? {authorization: `Bearer ${session.sessionToken}`} : {})
    },
    body: input ? JSON.stringify(input) : undefined
  });
  const data = await response.json();
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${data.error}`);
  return data;
}

// What the page expects in sessionStorage to enter the room without any clicks.
function browserSession({roomCode, participantId, sessionToken, state}) {
  const {profile, role} = state.participants.find(participant => participant.id === participantId);
  return JSON.stringify({roomCode, participantId, sessionToken, profile, role});
}

const suffix = Date.now().toString(36).slice(-4); // Names have to be unique on the server.
const profileOf = name => ({name: `${name} ${suffix}`, language: 'de'});
const leader = await call('POST', 'rooms', null, {profile: profileOf('Regie'), roomName: 'Aufnahme'});
const room = `rooms/${leader.roomCode}`;
if (gameKey !== 'scrabble') await call('POST', `${room}/game`, leader, {gameKey});
const {profiles} = await call('GET', 'npc-catalog');
for (const npc of profiles.filter(profile => profile.abilities?.[gameKey]).slice(0, 2))
  await call('POST', `${room}/npcs`, leader, {catalogId: npc.id, language: 'de'});
const camera = await call('POST', `${room}/participants`, null, {profile: profileOf('Kamera'), role: 'spectator'});

fs.writeFileSync('sessions.json', JSON.stringify({
  leader: browserSession(leader),
  camera: browserSession(camera)
}, null, 2));
console.log(`Raum ${leader.roomCode} bereit, Sitzungen in sessions.json`);
await call('POST', `${room}/start`, leader);

// The leader has to be a player. Passing keeps the game going without adding words.
let state;
do {
  await new Promise(resolve => setTimeout(resolve, 1000));
  state = await call('GET', `${room}/state`, leader);
  if (state.gameStatus !== 'active') break;
  if (state.history.filter(event => ['word', 'leg_result'].includes(event.type)).length >= maxTurns) {
    await call('POST', `${room}/end`, leader);
    break;
  }
  if (state.diceLegFinished) await call('POST', `${room}/next-leg`, leader);
  else if (state.currentTurnParticipantId === leader.participantId)
    await call('POST', `${room}/actions`, leader, {
      gameId: state.gameId,
      diceTurn: state.diceTurn,
      type: 'end_turn',
      payload: {emptyTurn: true}
    });
} while (true);

const game = await call('GET', `${room}/export`, leader);
fs.writeFileSync('game.json', JSON.stringify(game, null, 2));
console.log(`Partie beendet, ${game.events.length} Ereignisse in game.json`);

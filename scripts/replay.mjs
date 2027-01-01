import crypto from 'node:crypto';
import {EVENT_TYPES, buildSteps, createPicture, timeOf} from '../frontend/replay/replay-core.mjs';

// Plays an exported game again on the local test server, so that it can be recorded. See docs/test-server.md.
// The pictures of the room come from replay-core.mjs, which the page uses as well.

const FORMAT_VERSION = 1;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_SPEED = 100;
const CONNECTED_MS = 15000;
const SIGNAL_HOLD_MS = 5000;

class ReplayError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }
}
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isTime = value => typeof value === 'string' && Number.isFinite(timeOf(value));
const invalidGame = () => new ReplayError(400, 'replay_invalid_game');

// Only what the replay needs to run. The page checks files of strangers with check-game.mjs.
function checkGame(game) {
  if (!isObject(game)) throw invalidGame();
  if (game.formatVersion !== FORMAT_VERSION) throw new ReplayError(400, 'replay_unknown_format');
  const {events, participants, rules, startedAt} = game;
  if (!Array.isArray(events) || !events.length || !Array.isArray(participants) || !isObject(rules)) throw invalidGame();
  if (!isTime(startedAt)) throw invalidGame();
  for (const event of events) {
    const isUsable = isObject(event) && EVENT_TYPES.includes(event.type) && Number.isInteger(event.sequence)
      && isObject(event.data) && isTime(event.createdAt)
      && Object.keys(event.reactions ?? {}).every(id => isTime(event.reactionTimes?.[id]));
    if (!isUsable) throw invalidGame();
  }
  const isUsablePerson = person => typeof person?.id === 'string' && typeof person.displayName === 'string'
    && (!person.departed || isTime(person.departedAt));
  if (!participants.every(isUsablePerson)) throw invalidGame();
}

// When each step appears in the replay, in milliseconds at normal speed.
// maxWaitMs shortens long pauses. The schedule sets the time of single steps, the others spread between them.
function planTimes(steps, {maxWaitMs = null, schedule = null}) {
  const times = [0];
  for (let index = 1; index < steps.length; index++) {
    const wait = steps[index].at - steps[index - 1].at;
    times.push(times[index - 1] + (maxWaitMs === null ? wait : Math.min(wait, maxWaitMs)));
  }
  const fixed = fixedTimes(steps, schedule ?? []);
  if (!fixed.length) return times;
  if (fixed[0].index > 0) fixed.unshift({index: 0, time: 0});
  return times.map((time, index) => {
    const from = fixed.findLast(entry => entry.index <= index);
    const to = fixed.find(entry => entry.index >= index);
    if (!to) return from.time + time - times[from.index];
    if (from === to) return to.time;
    const length = times[to.index] - times[from.index];
    const share = length ? (time - times[from.index]) / length : 1;
    return Math.round(from.time + share * (to.time - from.time));
  });
}

function fixedTimes(steps, schedule) {
  const invalid = () => new ReplayError(400, 'replay_invalid_schedule');
  if (!Array.isArray(schedule)) throw invalid();
  const fixed = schedule.map(entry => {
    const index = entry?.step ?? steps.findIndex(step => step.event && step.sequence === entry?.sequence);
    if (!steps[index] || !Number.isFinite(entry.timeMs) || entry.timeMs < 0) throw invalid();
    return {index, time: entry.timeMs};
  }).sort((a, b) => a.index - b.index);
  if (fixed.some((entry, i) => i > 0 && (entry.index === fixed[i - 1].index || entry.time < fixed[i - 1].time)))
    throw invalid();
  if (fixed[0]?.index === 0 && fixed[0].time !== 0) throw invalid();
  return fixed;
}

function checkSettings({maxWaitMs = null, speed = 1, schedule = null, cameraName = 'Kamera'}) {
  if (maxWaitMs !== null && !(Number.isFinite(maxWaitMs) && maxWaitMs >= 0))
    throw new ReplayError(400, 'replay_invalid_wait');
  if (typeof cameraName !== 'string' || !cameraName.trim() || cameraName.trim().length > 20)
    throw new ReplayError(400, 'replay_invalid_camera_name');
  return {maxWaitMs, speed: checkSpeed(speed), schedule, cameraName: cameraName.trim()};
}

function checkSpeed(speed) {
  if (!Number.isFinite(speed) || speed <= 0 || speed > MAX_SPEED) throw new ReplayError(400, 'replay_invalid_speed');
  return speed;
}

// server: the functions of the test server that are needed here.
export function createReplay(server) {
  let replay = null; // Only one at a time.

  const loaded = () => {
    if (!replay) throw new ReplayError(409, 'replay_not_loaded');
    return replay;
  };
  const isConnected = ({camera}) => Date.now() - camera.lastSeen < CONNECTED_MS;

  // The place in the plan, in milliseconds at normal speed.
  function positionOf({state, position, positionSince, speed, times}) {
    if (state !== 'playing') return position;
    return Math.min(position + (Date.now() - positionSince) * speed, times.at(-1));
  }

  function elapsedInStep(target) {
    const {index, times, steps} = target;
    if (index < 0 || index === steps.length - 1) return 0;
    return Math.min(positionOf(target) - times[index], steps[index + 1].at - steps[index].at);
  }

  function show(target, index) {
    const wall = Date.now();
    for (let step = target.index + 1; step <= index; step++) target.shownAt[step] = wall;
    target.index = index;
    const {room, camera} = target;
    Object.assign(room, target.pictureOf(index, Math.max(0, elapsedInStep(target))));
    room.participants.set(camera.id, camera);
    room.version++;
    for (const resolve of target.waiting.splice(0)) resolve();
  }

  // Shows everything that is due and waits for the next step.
  function run(target) {
    clearTimeout(target.timer);
    if (target !== replay || target.state !== 'playing') return;
    const position = positionOf(target);
    const due = target.times.findLastIndex(time => time <= position + 0.5);
    if (due > target.index) show(target, due);
    if (target.index === target.steps.length - 1) {
      target.position = target.times.at(-1);
      target.state = 'finished';
      return;
    }
    const wait = (target.times[target.index + 1] - positionOf(target)) / target.speed;
    target.timer = setTimeout(() => run(target), Math.min(Math.max(1, wait), 60000));
  }

  function setPosition(target, position) {
    target.position = position;
    target.positionSince = Date.now();
  }

  function reset(target, settings) {
    clearTimeout(target.timer);
    const times = planTimes(target.steps, settings); // Fails before anything changes.
    Object.assign(target, {
      times,
      settings,
      speed: settings.speed,
      state: 'ready',
      index: -1,
      startedAt: null,
      shownAt: [],
      seenAt: []
    });
    setPosition(target, 0);
    target.camera.profile = {name: settings.cameraName, language: 'de'};
    show(target, -1);
  }

  function describe(target, index) {
    const step = target.steps[index];
    if (!step) return null;
    const {type, sequence = null, participantId = null, displayName, reaction = null, gameTime} = step;
    const isoTime = value => value === undefined ? null : new Date(value).toISOString();
    const sinceStart = value => value === undefined || target.startedAt === null ? null : value - target.startedAt;
    return {
      step: index,
      type,
      sequence,
      participantId,
      displayName,
      reaction,
      gameTimeMs: gameTime,
      replayTimeMs: target.times[index],
      shownAt: isoTime(target.shownAt[index]),
      shownAtMs: sinceStart(target.shownAt[index]),
      seenAt: isoTime(target.seenAt[index]),
      seenAtMs: sinceStart(target.seenAt[index])
    };
  }

  function status() {
    if (!replay) return {state: 'empty', readyToRecord: false, finished: false};
    const {state, index, steps, times, room, settings, startedAt, speed} = replay;
    const cameraConnected = isConnected(replay);
    const cameraUpToDate = replay.seenVersion === room.version;
    return {
      state,
      readyToRecord: state === 'ready' && cameraConnected && cameraUpToDate,
      finished: state === 'finished',
      cameraConnected,
      cameraUpToDate,
      roomCode: room.code,
      gameKey: room.gameKey,
      gameId: room.gameId,
      step: index,
      stepCount: steps.length,
      current: describe(replay, index),
      next: describe(replay, index + 1),
      gameTimeMs: index < 0 ? 0 : Math.round(steps[index].gameTime + Math.max(0, elapsedInStep(replay))),
      replayTimeMs: Math.round(positionOf(replay)),
      durationMs: times.at(-1),
      speed,
      maxWaitMs: settings.maxWaitMs,
      hasSchedule: Boolean(settings.schedule?.length),
      startedAt: startedAt === null ? null : new Date(startedAt).toISOString()
    };
  }

  // What a browser needs to enter the room without any clicks.
  function cameraAccess({room, camera}) {
    const {roomCode, participantId, sessionToken} = server.session(room, camera);
    return {
      url: server.pageUrl,
      participantId,
      storageKey: 'klingon-session',
      storageValue: JSON.stringify({roomCode, participantId, sessionToken, profile: camera.profile, role: camera.role})
    };
  }

  function rulesOf({rulesCode}) {
    const {refillHand, hintHalfPoints} = server.ruleOptions(rulesCode);
    const {handSize, counts = []} = server.resolveTileSet(rulesCode) ?? {};
    return {refillHand, hintHalfPoints, handSize, tileCount: counts.reduce((sum, [, count]) => sum + count, 0)};
  }

  function load({game, ...input}) {
    checkGame(game);
    if (!['scrabble', 'dice', 'boggle'].includes(game.gameKey)
      || server.gameKeyForRules(game.rules.rulesCode) !== game.gameKey)
      throw invalidGame();
    const settings = checkSettings(input);
    const steps = buildSteps(game);
    const {rulesCode, turnTimeLimitSeconds, totalTimeLimitSeconds, scoreTargetPoints, roundLimit} = game.rules;
    const camera = {
      id: crypto.randomUUID(),
      token: server.token(),
      role: 'spectator',
      lastSeen: 0
    };
    const target = {
      steps,
      camera,
      pictureOf: createPicture(game, steps, rulesOf(game.rules)),
      waiting: [],
      seenVersion: null
    };
    target.room = {
      code: server.code(),
      name: game.roomName || 'Aufzeichnung',
      isPrivate: true,
      playerSlots: 6,
      version: 0,
      lifecycle: 'open',
      gameId: game.gameId ?? crypto.randomUUID(),
      gameKey: game.gameKey,
      gameHistoryStart: 0,
      rulesCode,
      limits: {
        turnTimeLimitSeconds: turnTimeLimitSeconds ?? 0,
        totalTimeLimitSeconds: totalTimeLimitSeconds ?? null,
        scoreTargetPoints: scoreTargetPoints ?? null,
        roundLimit: roundLimit ?? null
      },
      leaderParticipantId: null,
      replay: {
        seen: () => markSeen(target),
        nextVersion: () => nextVersion(target)
      }
    };
    reset(target, settings);
    unload();
    replay = target;
    server.rooms.set(target.room.code, target.room);
    return {...status(), camera: cameraAccess(target)};
  }

  function unload() {
    if (!replay) return;
    clearTimeout(replay.timer);
    server.rooms.delete(replay.room.code);
    for (const resolve of replay.waiting.splice(0)) resolve();
    replay = null;
  }

  // The camera has fetched the current picture.
  function markSeen(target) {
    target.seenVersion = target.room.version;
    const wall = Date.now();
    for (let step = 0; step <= target.index; step++) target.seenAt[step] ??= wall;
  }

  // Holds back the answer until there is something new, so that the camera does not lag behind by up to a second.
  function nextVersion(target) {
    if (target.seenVersion !== target.room.version) return null;
    return new Promise(resolve => {
      target.waiting.push(resolve);
      setTimeout(resolve, SIGNAL_HOLD_MS);
    });
  }

  const commands = {
    load,
    start() {
      const target = loaded();
      if (target.state !== 'ready') throw new ReplayError(409, 'replay_already_started');
      target.state = 'playing';
      target.startedAt = Date.now();
      setPosition(target, 0);
      run(target);
      return status();
    },
    pause() {
      const target = loaded();
      if (target.state !== 'playing') throw new ReplayError(409, 'replay_not_playing');
      setPosition(target, positionOf(target));
      target.state = 'paused';
      clearTimeout(target.timer);
      return status();
    },
    resume() {
      const target = loaded();
      if (target.state !== 'paused') throw new ReplayError(409, 'replay_not_paused');
      setPosition(target, target.position);
      target.state = 'playing';
      show(target, target.index); // The clock on the page has gone on in the meantime.
      run(target);
      return status();
    },
    step() {
      const target = loaded();
      if (!['ready', 'paused'].includes(target.state)) throw new ReplayError(409, 'replay_not_paused');
      target.startedAt ??= Date.now();
      setPosition(target, target.times[target.index + 1]);
      show(target, target.index + 1);
      target.state = target.index === target.steps.length - 1 ? 'finished' : 'paused';
      return status();
    },
    // Settings that are not given stay as they are.
    restart(input) {
      const target = loaded();
      const {game, ...changes} = input;
      reset(target, checkSettings({...target.settings, ...changes}));
      return {...status(), camera: cameraAccess(target)};
    },
    speed({speed}) {
      const target = loaded();
      checkSpeed(speed);
      setPosition(target, positionOf(target));
      target.speed = speed;
      target.settings = {...target.settings, speed};
      run(target);
      return status();
    }
  };

  function timeline() {
    const target = loaded();
    return {...status(), steps: target.steps.map((step, index) => describe(target, index))};
  }

  // Answers /api/replay/... and returns {status, value}.
  return async function handleReplay(req, name) {
    try {
      if (req.method === 'GET' && name === 'status') return {status: 200, value: status()};
      if (req.method === 'GET' && name === 'timeline') return {status: 200, value: timeline()};
      if (req.method !== 'POST' || !Object.hasOwn(commands, name)) throw new ReplayError(404, 'not_found');
      return {status: 200, value: commands[name](await readInput(req))};
    } catch (error) {
      if (!(error instanceof ReplayError)) throw error;
      return {status: error.status, value: {error: error.message}};
    }
  };
}

// A game is much larger than any other request, so it has its own limit.
async function readInput(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_FILE_BYTES) throw new ReplayError(413, 'request_too_large');
    chunks.push(chunk);
  }
  if (!size) return {};
  let input;
  try {
    input = JSON.parse(Buffer.concat(chunks));
  } catch {
    throw new ReplayError(400, 'invalid_request');
  }
  if (!isObject(input)) throw new ReplayError(400, 'invalid_request');
  return input;
}

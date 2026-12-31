import crypto from 'node:crypto';

// Plays an exported game again on the local test server, so that it can be recorded. See docs/test-server.md.
// Nothing is decided anew: every picture is built from the file, as the room looked after a certain step.

const FORMAT_VERSIONS = [1, 2];
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_SPEED = 100;
const CONNECTED_MS = 15000;
const SIGNAL_HOLD_MS = 5000;
const TURN_TYPES = ['word', 'empty_turn', 'timeout'];
const EVENT_TYPES = [...TURN_TYPES, 'starter', 'redeal', 'leg_start', 'leg_result', 'leg_end', 'game_end', 'roll'];

class ReplayError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }
}
const timeOf = value => new Date(value).getTime();
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const invalidGame = () => new ReplayError(400, 'replay_invalid_game');
const isTurn = event => TURN_TYPES.includes(event.type);

// The player an event belongs to, null for the others. The author of a timeout is beq.
function playerOf({type, actorId, data}) {
  if (type === 'timeout') return data.skippedParticipantId ?? null;
  return actorId === 'system-beq' ? null : actorId ?? null;
}

// ----- The course of the game as a list of steps -----

function checkGame(game) {
  if (!isObject(game)) throw invalidGame();
  if (!FORMAT_VERSIONS.includes(game.formatVersion)) throw new ReplayError(400, 'replay_unknown_format');
  const {events, participants, rules} = game;
  if (!Array.isArray(events) || !events.length || !Array.isArray(participants) || !isObject(rules)) throw invalidGame();
  for (const event of events) {
    const isUsable = isObject(event) && EVENT_TYPES.includes(event.type) && Number.isInteger(event.sequence)
      && isObject(event.data) && Number.isFinite(timeOf(event.createdAt));
    if (!isUsable) throw invalidGame();
  }
  if (!participants.every(person => typeof person?.id === 'string' && typeof person.displayName === 'string'))
    throw invalidGame();
}

// Format 1 only has a start that was moved by the pauses between the legs.
function startOf(game) {
  const first = timeOf(game.events[0].createdAt);
  if (!game.startedAt) return first;
  const start = timeOf(game.startedAt) - (game.formatVersion === 1 ? pausesUntil(game.events) : 0);
  return Math.min(start, first);
}

// The clock of the game stands still between two legs.
function pausesUntil(events) {
  let pauses = 0;
  let legEnd = null;
  for (const {type, createdAt} of events) {
    if (type === 'leg_end') legEnd = timeOf(createdAt);
    if (type !== 'leg_start' || legEnd === null) continue;
    pauses += timeOf(createdAt) - legEnd;
    legEnd = null;
  }
  return pauses;
}

// Every step changes the picture: the start, an event, a reaction, a used word help or a player who leaves.
// Steps at the same time are sorted by their order.
function buildSteps(game) {
  const start = startOf(game);
  const steps = [{type: 'game_start', at: start, order: -2}];
  let previous = start;
  game.events.forEach((event, index) => {
    const at = Math.max(previous, timeOf(event.createdAt));
    const {sequence} = event;
    const player = playerOf(event);
    if (event.hintUsedAt) {
      const usedAt = Math.min(at, Math.max(previous, timeOf(event.hintUsedAt)));
      steps.push({type: 'hint_used', at: usedAt, order: index * 4, sequence, participantId: player});
    }
    steps.push({type: event.type, at, order: index * 4 + 1, sequence, participantId: player, event});
    for (const [participantId, reaction] of Object.entries(event.reactions ?? {})) {
      const reactedAt = event.reactionTimes?.[participantId];
      steps.push({
        type: 'reaction',
        at: reactedAt ? Math.max(at, timeOf(reactedAt)) : at,
        order: index * 4 + 2,
        sequence,
        participantId,
        reaction
      });
    }
    previous = at;
  });
  steps.push(...departureSteps(game, steps));
  const names = new Map(game.participants.map(person => [person.id, person.displayName]));
  return steps
    .sort((a, b) => a.at - b.at || a.order - b.order)
    .map((step, index) => ({
      ...step,
      index,
      gameTime: step.at - start,
      displayName: names.get(step.participantId) ?? step.event?.displayName ?? null
    }));
}

// Whoever only left after the game stays in the picture.
function departureSteps(game, steps) {
  const end = steps.find(step => step.type === 'game_end')?.at ?? Infinity;
  return game.participants
    .filter(person => person.departed)
    .map(({id, departedAt}) => {
      const departure = {type: 'departure', participantId: id};
      if (departedAt) return {...departure, at: Math.max(steps[0].at, timeOf(departedAt)), order: -1};
      // Format 1 does not know the time, so the player leaves right after the last own turn.
      const last = steps.findLast(step => step.event && step.participantId === id) ?? steps[0];
      return {...departure, at: last.at, order: last.order < 0 ? -1 : last.order + 2};
    })
    .filter(step => step.at <= end);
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

// ----- The room after a step -----

// The export leaves out the address of a Gravatar, so its owner gets initials instead.
function avatarOf({avatar, displayName}) {
  if (avatar?.type !== 'gravatar') return avatar ?? null;
  return {
    type: 'initials',
    initials: displayName.trim().slice(0, 2),
    font: 'normal',
    background: 'steel',
    initialsColor: '#ffffff'
  };
}

function createPeople(game) {
  const inStandings = new Set((game.finalStandings ?? []).map(player => player.participantId));
  return game.participants.map(person => {
    const {id, displayName, role, departed, color, npc, language} = person;
    return {
      id,
      departed,
      staysAsSpectator: departed && role === 'spectator',
      role: departed || (role === 'player' && (!inStandings.size || inStandings.has(id))) ? 'player' : 'spectator',
      profile: {name: displayName, language: language ?? '', color: color ?? null, avatar: avatarOf(person)},
      lastSeen: Infinity,
      isNpc: Boolean(npc),
      npcCatalogId: npc?.catalogId ?? null,
      npcAbilities: npc ? {[game.gameKey]: npc.difficulty} : null,
      npcLanguage: npc ? language || 'none' : null
    };
  });
}

// The order in the file only has the players who are still there. The others get their place back.
function turnOrder(game, people) {
  const players = new Set(people.filter(person => person.role === 'player').map(person => person.id));
  const order = (game.playerOrder ?? []).filter(id => players.has(id));
  // Boggle has no turns, but its results are in the same order.
  const turns = game.events.flatMap(event => event.type === 'leg_result'
    ? event.data.scores.map(score => score.participantId)
    : isTurn(event) ? [playerOf(event)] : []);
  for (const {id, role} of people) {
    if (role !== 'player' || order.includes(id)) continue;
    const first = turns.indexOf(id);
    const next = first < 0 ? null : turns.slice(first).find(other => order.includes(other));
    order.splice(next ? order.indexOf(next) : order.length, 0, id);
  }
  return order;
}

function createPicture(game, steps, server) {
  const people = createPeople(game);
  const order = turnOrder(game, people);
  const {rulesCode, turnTimeLimitSeconds} = game.rules;
  const options = server.ruleOptions(rulesCode);
  const turnLimitMs = (turnTimeLimitSeconds ?? 0) * 1000;

  // Up to the end of the leg or the game, because the next turn after that belongs to another leg.
  function nextTurnAfter(position) {
    const next = game.events.slice(position).find(event =>
      isTurn(event) || ['leg_end', 'leg_start', 'game_end'].includes(event.type));
    return next && isTurn(next) ? next : null;
  }

  // Who would be next if the game ended before the next turn.
  function successorOf(id, present) {
    const at = order.indexOf(id);
    return [...order.slice(at + 1), ...order.slice(0, at + 1)].find(other => present.has(other)) ?? null;
  }

  // The tiles in the bag, from the number of tiles in each hand.
  function remainingTiles(shown, present) {
    const {handSize, counts} = server.resolveTileSet(rulesCode);
    let bag = counts.reduce((sum, [, count]) => sum + count, 0);
    const hands = new Map(order.map(id => [id, 0]));
    const fill = id => {
      const drawn = Math.min(Math.max(0, handSize - hands.get(id)), bag);
      bag -= drawn;
      hands.set(id, hands.get(id) + drawn);
    };
    order.forEach(fill);
    for (const {type, event, participantId} of shown) {
      if (type === 'departure') hands.delete(participantId);
      if (type === 'redeal') {
        const receivers = order.filter(id => hands.has(id) && present.has(id));
        for (const id of receivers) {
          bag += hands.get(id);
          hands.set(id, 0);
        }
        receivers.forEach(fill);
      }
      if (!TURN_TYPES.includes(type) || !hands.has(participantId)) continue;
      const before = event.hand?.length ?? hands.get(participantId);
      bag -= before - hands.get(participantId);
      hands.set(participantId, before - (event.data.tiles?.length ?? 0));
      if (type === 'word' && options.refillHand) fill(participantId);
    }
    return Math.max(0, bag);
  }

  // The dice of a player: the hand of the next turn in this round, otherwise what the last turn left over.
  function diceState(position, round) {
    const legStart = game.events.slice(0, position).findLastIndex(event => event.type === 'leg_start') + 1;
    const past = game.events.slice(legStart, position).filter(isTurn);
    const rest = game.events.slice(position);
    const legEnd = rest.findIndex(event => ['leg_start', 'game_end'].includes(event.type));
    const coming = rest.slice(0, legEnd < 0 ? undefined : legEnd).filter(isTurn);
    const isLastLeg = rest[legEnd]?.type !== 'leg_start';
    const hands = new Map(order.map(id => {
      const next = coming.find(event => playerOf(event) === id);
      if (next?.data.round === round) return [id, next.hand ?? []];
      const left = !next && isLastLeg && game.remainingHands?.[id];
      if (left) return [id, left];
      const last = past.findLast(event => playerOf(event) === id);
      const played = new Set((last?.data.tiles ?? []).map(tile => tile.id));
      return [id, (last?.hand ?? next?.hand ?? []).filter(die => !played.has(die.id))];
    }));
    const used = past.flatMap(event => event.data.tiles ?? []).map(tile => tile.dieId);
    // Whoever passes before the first word hands the starter die on, so several of the coming hands have it.
    const hasStarterDie = event => event.hand?.some(die => die.dieId === '00');
    const ownerTurn = coming.find(hasStarterDie) ?? past.findLast(hasStarterDie);
    const leftOver = Object.keys(game.remainingHands ?? {}).find(id => hasStarterDie({hand: game.remainingHands[id]}));
    return {
      diceHands: hands,
      diceUsedIds: new Set(used),
      starterDieParticipantId: ownerTurn ? playerOf(ownerTurn) : (isLastLeg && leftOver) || null
    };
  }

  function chatEvent(type, at, data) {
    return {
      sequence: 0,
      type,
      gameKey: game.gameKey,
      gameId: game.gameId,
      actorId: 'system-beq',
      displayName: 'beq',
      createdAt: new Date(at).toISOString(),
      data
    };
  }

  // The fields of the room after the step. Before the start, the step is -1.
  // elapsedMs: how much of the time until the next step has already passed.
  return function pictureOf(index, elapsedMs = 0) {
    const shown = steps.slice(0, index + 1);
    const current = steps[index];
    const entries = new Map();
    const comments = [];
    const participants = new Map(people.map(person => [person.id, {...person}]));
    const departedPlayers = new Map();
    for (const step of shown) {
      const {type, event, participantId} = step;
      if (event) {
        const {hand, reactions, reactionTimes, hintUsedAt, ...entry} = event;
        entries.set(event.sequence, entry);
      }
      if (type === 'reaction') {
        const entry = entries.get(step.sequence);
        entry.reactions = {...entry.reactions, [participantId]: step.reaction};
      }
      if (type === 'departure') {
        const person = participants.get(participantId);
        participants.delete(participantId);
        departedPlayers.set(participantId, person.profile.name);
        if (person.staysAsSpectator) participants.set(participantId, {...person, role: 'spectator'});
      }
      if (type === 'game_start') comments.push(chatEvent(type, step.at, {}));
      if (type === 'hint_used')
        comments.push(chatEvent(type, step.at, {player: step.displayName, halfPoints: options.hintHalfPoints}));
      if (['leg_end', 'game_end'].includes(type)) comments.push(entries.get(event.sequence));
    }
    const history = [...entries.values()];
    const position = history.length;
    const ended = shown.some(step => step.type === 'game_end');
    const gameStatus = ended ? 'ended' : index < 0 ? 'waiting' : 'active';
    const lastLegEvent = history.findLast(event => ['leg_end', 'leg_start'].includes(event.type));
    const legFinished = lastLegEvent?.type === 'leg_end'; // Also stays that way if the game ends in the pause.
    const isRunning = gameStatus === 'active' && !legFinished;
    const players = [...participants.values()].filter(person => person.role === 'player');
    const present = new Set(players.map(person => person.id));
    const next = nextTurnAfter(position);
    const lastTurn = history.findLast(isTurn);
    const nextPlayer = next && present.has(playerOf(next))
      ? playerOf(next)
      : successorOf(lastTurn && playerOf(lastTurn), present);
    const hasLegs = game.gameKey !== 'scrabble';
    const currentTurn = isRunning && game.gameKey !== 'boggle' ? nextPlayer : null;
    const round = next?.data.round ?? lastTurn?.data.round ?? 1;
    const leg = history.findLast(event => event.type === 'leg_start')?.data.leg ?? 1;
    const turnStart = shown.findLast(step =>
      ['game_start', 'starter', 'redeal', 'leg_start', ...TURN_TYPES].includes(step.type));

    // While the clock runs, the page compares it with the present. Otherwise, it uses the time of the last event.
    const pauses = pausesUntil(history);
    const wall = Date.now();
    let startedAt = null;
    if (isRunning) startedAt = wall - (current.gameTime + elapsedMs - pauses);
    else if (gameStatus !== 'waiting') startedAt = steps[0].at + pauses;
    const hasDeadline = isRunning && turnLimitMs > 0 && (currentTurn || game.gameKey === 'boggle');
    const turnDeadline = hasDeadline ? wall + turnStart.at + turnLimitMs - current.at - elapsedMs : null;

    const starter = game.events[0].type === 'starter' ? game.events[0].data : null;
    const room = {
      gameStatus,
      roundStarted: gameStatus !== 'waiting',
      participants,
      departedPlayers,
      playerOrder: order,
      history,
      comments: comments.map((event, at) => ({
        sequence: at + 1,
        displayName: 'beq',
        color: null,
        text: '',
        createdAt: event.createdAt,
        event
      })),
      startedAt,
      turnDeadline,
      currentTurnParticipantId: currentTurn,
      starter: gameStatus === 'waiting' && starter ? {word: starter.word, tiles: starter.tiles} : null,
      finalStandings: ended
        ? history.find(event => event.type === 'game_end').data.standings ?? game.finalStandings
        : null,
      diceLegFinished: legFinished,
      diceLeg: hasLegs && index >= 0 ? leg : null,
      redealSequence: history.findLast(event => event.type === 'redeal')?.sequence ?? null,
      bag: null,
      boggleDice: null,
      boggleEndIds: new Set()
    };
    if (index < 0) return room;
    if (game.gameKey === 'scrabble') {
      room.scrabbleRound = round;
      room.bag = Array(remainingTiles(shown, present)).fill(null);
    } else if (game.gameKey === 'dice') {
      Object.assign(room, diceState(position, round), {diceRound: round, diceTurn: position});
    } else {
      room.boggleDice = game.events
        .find(event => event.type === 'leg_result' && event.data.leg === leg)?.data.dice ?? null;
    }
    return room;
  };
}

// ----- Controlling the replay -----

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
      pictureOf: createPicture(game, steps, server),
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

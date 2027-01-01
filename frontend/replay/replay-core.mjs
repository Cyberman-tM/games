// Turns an exported game back into the pictures of its room. Used by the page (js/replay.js) and by the local
// test server (scripts/replay.mjs). Nothing is decided anew: every picture comes from the file alone.
// Only calculates, so it runs in the browser and in Node.

export const TURN_TYPES = ['word', 'empty_turn', 'timeout'];
export const EVENT_TYPES = [
  ...TURN_TYPES, 'starter', 'redeal', 'leg_start', 'leg_result', 'leg_end', 'game_end', 'roll'
];

export const timeOf = value => new Date(value).getTime();
const isTurn = event => TURN_TYPES.includes(event.type);

// The player an event belongs to, null for the others. The author of a timeout is beq.
function playerOf({type, actorId, data}) {
  if (type === 'timeout') return data.skippedParticipantId ?? null;
  return actorId === 'system-beq' ? null : actorId ?? null;
}

// ----- The course of the game as a list of steps -----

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
export function buildSteps(game) {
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

// What a player holds before the next turn, after the first events of the game.
// Null if the file does not have the hands, because the game was still running.
export function handBeforeTurn(game, position, playerId) {
  const next = game.events.slice(position).find(event => isTurn(event) && playerOf(event) === playerId);
  return (next ? next.hand : game.remainingHands?.[playerId]) ?? null;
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

// rules: {refillHand, hintHalfPoints, handSize, tileCount} from the rules code.
// The last two are the size of a full hand and the number of all tiles. Only Scrabble needs them.
export function createPicture(game, steps, rules) {
  const people = createPeople(game);
  const order = turnOrder(game, people);
  const turnLimitMs = (game.rules.turnTimeLimitSeconds ?? 0) * 1000;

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
    let bag = rules.tileCount;
    const hands = new Map(order.map(id => [id, 0]));
    const fill = id => {
      const drawn = Math.min(Math.max(0, rules.handSize - hands.get(id)), bag);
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
      if (type === 'word' && rules.refillHand) fill(participantId);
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
    // The last one to get it may have had no more turn before the game ended.
    const comingTurn = coming.find(hasStarterDie);
    const lastTurn = past.findLast(hasStarterDie);
    const leftOver = isLastLeg
      && Object.keys(game.remainingHands ?? {}).find(id => hasStarterDie({hand: game.remainingHands[id]}));
    return {
      diceHands: hands,
      diceUsedIds: new Set(used),
      starterDieParticipantId: comingTurn ? playerOf(comingTurn) : leftOver || (lastTurn ? playerOf(lastTurn) : null)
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
        comments.push(chatEvent(type, step.at, {player: step.displayName, halfPoints: rules.hintHalfPoints}));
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

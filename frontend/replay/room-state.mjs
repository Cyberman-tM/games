// Turns a picture of replay-core.mjs into the room state that the page knows from the API, see BACKEND_CONTRACT.md.
// The page needs no server for a replay that way. The test server builds the same state from its own rooms.

const SHOWN_EVENTS = 200; // As many as the API sends.
const SHOWN_COMMENTS = 100;
const NORMAL_DICE = 12;
const STARTER_DIE = '00';

const systemParticipant = {
  id: 'system-beq',
  displayName: 'beq',
  role: 'spectator',
  online: true,
  isLeader: false,
  isSystem: true,
  isNpc: false,
  profile: {name: 'beq', language: '', avatar: {type: 'system', url: 'assets/avatar-beq.png'}},
  totalPoints: 0,
  lastWordPoints: 0
};
const isoTime = value => value === null ? null : new Date(value).toISOString();

// A new leg starts with an empty board.
function boardTilesOf(history) {
  const legStart = history.findLastIndex(event => event.type === 'leg_start') + 1;
  return history.slice(legStart)
    .filter(event => ['word', 'starter'].includes(event.type))
    .flatMap(({type, sequence, data}) => data.tiles.map(tile => ({
      row: tile.row,
      column: tile.column,
      consonant: tile.consonant,
      face: tile.face,
      sequence,
      isStarter: type === 'starter',
      vowel: tile.vowel ?? null,
      dieId: tile.dieId ?? null,
      alternateConsonant: tile.alternateConsonant ?? null
    })));
}

function scoresOf(history) {
  const scores = new Map();
  const add = (id, points, lastWordPoints = points) => scores.set(id, {
    totalPoints: (scores.get(id)?.totalPoints ?? 0) + points,
    lastWordPoints
  });
  for (const {type, actorId, data} of history) {
    if (type === 'word') add(actorId, data.points);
    if (type === 'leg_result') for (const {participantId, points} of data.scores) add(participantId, points);
    if (type !== 'game_end') continue;
    for (const {participantId, leftoverPoints} of data.standings ?? [])
      if (leftoverPoints) add(participantId, leftoverPoints, scores.get(participantId)?.lastWordPoints ?? 0);
  }
  return scores;
}

// Scrabble counts the tiles in the bag, Dice the normal dice that nobody has used or holds.
function remainingTilesOf({bag, diceUsedIds, diceHands, participants}) {
  if (bag) return bag.length;
  if (!diceHands) return null;
  const taken = new Set(diceUsedIds);
  for (const [id, hand] of diceHands)
    if (participants.get(id)?.role === 'player') for (const die of hand) taken.add(die.dieId);
  taken.delete(STARTER_DIE);
  return NORMAL_DICE - taken.size;
}

// room: roomCode, roomName and version, which are not part of the game.
export function roomState(game, picture, room) {
  const {history} = picture;
  const scores = scoresOf(history);
  const pointsOf = id => scores.get(id) ?? {totalPoints: 0, lastWordPoints: 0};
  const people = [...picture.participants.values()];
  const starterDieOwner = picture.participants.has(picture.starterDieParticipantId);
  const {rulesCode, turnTimeLimitSeconds, totalTimeLimitSeconds, scoreTargetPoints, roundLimit} = game.rules;
  return {
    ...room,
    isPrivate: false,
    roomLifecycle: 'open',
    participants: [...people.map(person => ({
      id: person.id,
      displayName: person.profile.name,
      role: person.role,
      online: true,
      isLeader: false,
      isSystem: false,
      isNpc: person.isNpc,
      npcDifficulty: person.npcAbilities?.[game.gameKey] ?? null,
      npcCatalogId: person.npcCatalogId,
      npcLanguage: person.npcLanguage,
      profile: person.profile,
      ...pointsOf(person.id)
    })), systemParticipant],
    departedPlayers: [...picture.departedPlayers]
      .map(([id, displayName]) => ({id, displayName, ...pointsOf(id)})),
    playerOrder: picture.playerOrder.filter(id => picture.participants.get(id)?.role === 'player'),
    gameStatus: picture.gameStatus,
    gameId: game.gameId,
    gameKey: game.gameKey,
    rulesCode,
    nextRules: null,
    turnTimeLimitSeconds: turnTimeLimitSeconds ?? 0,
    totalTimeLimitSeconds: totalTimeLimitSeconds ?? null,
    scoreTargetPoints: scoreTargetPoints ?? null,
    roundLimit: roundLimit ?? null,
    currentTurnParticipantId: picture.currentTurnParticipantId,
    turnDeadline: isoTime(picture.turnDeadline),
    startedAt: isoTime(picture.startedAt),
    boardTiles: boardTilesOf(history),
    starter: picture.starter,
    remainingTiles: remainingTilesOf(picture),
    initialHandShortage: null,
    scrabbleRound: picture.scrabbleRound ?? null,
    redealSequence: picture.redealSequence,
    diceLeg: picture.diceLeg,
    diceLegFinished: picture.diceLegFinished,
    diceRound: picture.diceRound ?? null,
    diceTurn: picture.diceTurn ?? null,
    starterDieParticipantId: starterDieOwner ? picture.starterDieParticipantId : null,
    boggleDice: picture.boggleDice,
    boggleEndIds: null,
    finalStandings: picture.finalStandings ?? null,
    history: history.slice(-SHOWN_EVENTS),
    comments: picture.comments.slice(-SHOWN_COMMENTS)
  };
}

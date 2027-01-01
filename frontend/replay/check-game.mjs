// Checks an exported game before the page shows it, because anybody can change such a file or make one up.
// The result is a new object with the known fields only. Everything else in the file is left behind.
// A single wrong value refuses the whole file, except for pictures: without them, people get their initials.
// This cannot tell whether a game was really played like that, only that showing it does no harm.
// The format is described in BACKEND_CONTRACT.md under "Export".

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
const FORMAT_VERSION = 1;
const MAX_EVENTS = 5000;
const MAX_PEOPLE = 300;
const MAX_TEXT_LENGTH = 500; // As in the API.
const MAX_BOGGLE_LETTERS = 40;
const SYSTEM_ID = 'system-beq';
const EARLIEST_TIME = Date.UTC(2020, 0);
const LATEST_TIME = Date.UTC(2100, 0);

const CONSONANTS = [
  'b', 'ch', 'D', 'gh', 'H', 'j', 'l', 'm', 'n', 'ng', 'p', 'q', 'Q', 'r', 'S', 't', 'tlh', 'v', 'w', 'y', "'"
];
const VOWELS = ['a', 'e', 'I', 'o', 'u'];
const REACTIONS = ['like', 'clap', 'laugh', 'wow', 'think', 'klingon', 'qapla', 'batleth'];
// "ngh" is n and gh, because there is no letter h.
const klingonLetters = /n(?=gh)|tlh|ch|gh|ng|[bDHjlmnpqQrStvwy'aeIou]/g;
const NORMAL_DIE = /^(0[1-9]|1[0-2])$/;
const STARTER_DIE = '00';

// Squares to the left and right of the middle column in every row of the Scrabble board.
const BOARD_MIDDLE = 11;
const BOARD_HALF_WIDTHS = [10, 10, 10, 10, 10, 10, 9, 8, 8, 7, 7, 4];

// code: what the page tells the user. place: where in the file the problem is.
export class GameFileError extends Error {
  constructor(code, place = '') {
    super(code);
    this.place = place;
  }
}
const refuse = place => {throw new GameFileError('replay_invalid_game', place);};

// ----- Building blocks. Each takes a value and its place in the file and returns the checked value. -----

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

const oneOf = values => (value, place) => values.includes(value) ? value : refuse(place);

const integer = (min, max) => (value, place) =>
  Number.isInteger(value) && value >= min && value <= max ? value : refuse(place);

const yesOrNo = oneOf([true, false]);

// Without characters that control the display, for example by turning the direction of the text around.
const unsafeCharacters = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/;
const isPlainText = value => typeof value === 'string' && value.isWellFormed() && !unsafeCharacters.test(value);

// The page shows every text as text. Refusing HTML is a second safeguard.
const text = (maxLength = MAX_TEXT_LENGTH) => (value, place) =>
  isPlainText(value) && value.length <= maxLength && !/<[a-z/!?]/i.test(value) ? value : refuse(place);

const matching = pattern => (value, place) => typeof value === 'string' && pattern.test(value) ? value : refuse(place);

// Ids become keys of objects, so they must not have the name of something that every object has.
const id = (value, place) =>
  typeof value === 'string' && /^[\w-]{1,64}$/.test(value) && !(value in Object.prototype) ? value : refuse(place);

const time = (value, place) => {
  const isIsoTime = typeof value === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]{5,16}(Z|[+-]\d\d:\d\d)$/.test(value);
  const at = isIsoTime ? Date.parse(value) : NaN;
  return at >= EARLIEST_TIME && at <= LATEST_TIME ? new Date(at).toISOString() : refuse(place);
};

const optional = check => (value, place) => value === undefined || value === null ? value : check(value, place);

const list = (check, maxLength, minLength = 0) => (value, place) =>
  Array.isArray(value) && value.length >= minLength && value.length <= maxLength
    ? value.map((item, index) => check(item, `${place}[${index}]`))
    : refuse(place);

// fields: name -> check. Fields that the file has in addition are dropped.
const object = fields => (value, place) => {
  if (!isObject(value)) refuse(place);
  const checked = {};
  for (const [name, check] of Object.entries(fields)) {
    const field = check(Object.hasOwn(value, name) ? value[name] : undefined, `${place}.${name}`);
    if (field !== undefined) checked[name] = field;
  }
  return checked;
};

// An object with ids as keys.
const byId = (check, maxSize) => (value, place) => {
  if (!isObject(value)) refuse(place);
  const entries = Object.entries(value);
  if (entries.length > maxSize) refuse(place);
  return Object.fromEntries(entries.map(([key, item]) => [id(key, place), check(item, `${place}.${key}`)]));
};

function requireUnique(values, place) {
  if (new Set(values).size !== values.length) refuse(place);
}

// ----- People -----

const color = matching(/^#[0-9a-f]{6}$/i);
const language = optional(matching(/^[a-z-]{0,8}$/i));
const name = text(60);

const avatarFields = object({
  type: oneOf(['none', 'initials', 'motif', 'gravatar', 'managed', 'image']),
  initials: optional(text(12)),
  font: optional(oneOf(['normal', 'lexend', 'piqad'])),
  background: optional(matching(/^(steel|crimson|gold|void|military|#[0-9a-f]{6})$/i)),
  initialsColor: optional(color),
  motif: optional(matching(/^[a-z0-9]{1,32}$/)),
  tinted: optional(yesOrNo),
  url: optional(text())
});

// Only the pictures of the NPCs, which belong to the page, and uploaded ones from our own storage.
// Any other address could find out who is watching the game.
function isOwnPicture(url, pictureOrigin) {
  if (/^assets\/avatars\/[a-z0-9_-]+\.(jpg|png|webp)$/.test(url)) return true;
  if (!URL.canParse(url)) return false;
  const {origin, pathname, href} = new URL(url);
  return origin === pictureOrigin && /^\/avatars\/[\w/-]+\.png$/.test(pathname) && href === origin + pathname;
}

const avatar = pictureOrigin => (value, place) => {
  const {url, ...checked} = avatarFields(value, place);
  if (url && isOwnPicture(url, pictureOrigin)) return {...checked, url};
  // Without its picture, such an avatar is shown like a Gravatar, whose address the file does not have either.
  return ['managed', 'image'].includes(checked.type) ? {type: 'gravatar'} : checked;
};

const participant = pictureOrigin => object({
  id,
  displayName: name,
  role: oneOf(['player', 'spectator']),
  departed: yesOrNo,
  departedAt: optional(time),
  color: optional(color),
  avatar: optional(avatar(pictureOrigin)),
  language,
  npc: optional(object({
    catalogId: optional(id),
    difficulty: optional(oneOf(['easy', 'medium', 'strong']))
  }))
});

// ----- Tiles, dice and words -----

const points = integer(-1_000_000, 1_000_000);
const consonant = oneOf(CONSONANTS);
const vowel = oneOf(VOWELS);
const count = integer(1, 100_000);

// Words of a move are shown with a space between them.
const word = matching(/^[A-Za-z' ]{1,500}$/);

const boggleWord = (value, place) => {
  const letters = typeof value === 'string' && value.length <= MAX_BOGGLE_LETTERS * 3
    ? value.match(klingonLetters) ?? []
    : [];
  return letters.length && letters.length <= MAX_BOGGLE_LETTERS && letters.join('') === value ? value : refuse(place);
};

const handTile = {
  scrabble: object({id, consonant}),
  dice: object({
    id,
    consonant,
    vowel: optional(vowel),
    dieId: (value, place) => value === STARTER_DIE ? value : matching(NORMAL_DIE)(value, place),
    alternateConsonant: optional(consonant)
  })
};

const hand = gameKey => (value, place) => {
  const tiles = list(handTile[gameKey], 16)(value, place);
  requireUnique(tiles.map(tile => tile.id), place);
  if (gameKey === 'dice') requireUnique(tiles.map(tile => tile.dieId), place);
  return tiles;
};

const isSquare = {
  scrabble: ({row, column}) => Math.abs(column - BOARD_MIDDLE) <= BOARD_HALF_WIDTHS[row]
    && (row > 0 || Math.abs(column - BOARD_MIDDLE) > 1), // The round stands in the middle of the first row.
  dice: ({row, column}) => row < 7 && column <= 13
};

const isFace = {
  scrabble: tile => tile.face === tile.consonant || VOWELS.includes(tile.face),
  dice: tile => [tile.consonant, tile.vowel, tile.alternateConsonant].includes(tile.face)
};

const boardTile = gameKey => (value, place) => {
  const tile = object({
    row: integer(0, 11),
    column: integer(1, 21),
    face: oneOf([...CONSONANTS, ...VOWELS]),
    consonant,
    id: optional(id)
  })(value, place);
  if (gameKey === 'dice') Object.assign(tile, handTile.dice(value, place));
  return isSquare[gameKey](tile) && isFace[gameKey](tile) ? tile : refuse(place);
};

// ----- Dictionary entries of a move -----

// A wrong address only costs the link.
function wikiUrl(value) {
  if (typeof value !== 'string' || !URL.canParse(value)) return null;
  const {origin, pathname} = new URL(value);
  return origin === 'https://klingon.wiki' ? origin + pathname : null;
}

// A stem or an affix. Affixes are written with a hyphen, for example "yI-" or "-pu'".
const wordPart = matching(/^-?[A-Za-z' ]{1,500}-?$/);

const dictionary = object({
  known: yesOrNo,
  analyses: optional(list(list(object({
    text: wordPart,
    meanings: list(object({
      partOfSpeech: optional(text()),
      english: optional(text()),
      german: optional(text())
    }), 10)
  }), 30), 10)),
  wikiUrlEn: wikiUrl,
  wikiUrlDe: wikiUrl
});

// ----- Events -----

const standings = list(object({
  displayName: name,
  totalPoints: points,
  participantId: optional(id),
  departed: optional(yesOrNo),
  leftoverPoints: optional(points)
}), MAX_PEOPLE);

const reason = optional(matching(/^[a-z_]{1,40}$/));
const turnFields = {round: optional(count), leg: optional(count)};

const boggleDie = object({id: optional(id), consonant, vowel: optional(vowel), dieId: matching(NORMAL_DIE)});

const legResult = (value, place) => {
  const data = object({
    leg: count,
    dice: list(boggleDie, 9, 9),
    scores: list(object({participantId: id, displayName: name, points, words: integer(0, 1000)}), MAX_PEOPLE),
    words: list(object({
      word: boggleWord,
      points,
      valid: yesOrNo,
      players: list(integer(0, MAX_PEOPLE), MAX_PEOPLE)
    }), 5000),
    missed: list(object({word: boggleWord, points}), 50),
    possible: integer(0, 1_000_000)
  })(value, place);
  requireUnique(data.dice.map(die => die.dieId), `${place}.dice`);
  data.words.forEach(({players}, index) => {
    if (players.some(position => position >= data.scores.length)) refuse(`${place}.words[${index}].players`);
  });
  return data;
};

// Type of the event -> its data, for each game.
function eventData(gameKey) {
  const shared = {
    leg_start: object({...turnFields, leg: count, starter: optional(name)}),
    leg_end: object({...turnFields, leg: count, reason}),
    game_end: object({reason, standings: optional(standings)})
  };
  if (gameKey === 'boggle') return {...shared, leg_result: legResult};
  const tiles = list(boardTile(gameKey), 21, 1);
  const turns = {
    word: object({
      ...turnFields,
      word,
      points,
      penalty: optional(points),
      bonus: optional(points),
      hintPenalty: optional(points),
      tiles,
      words: list(object({word, tiles}), 25, 1),
      dictionaries: optional(list(dictionary, 25))
    }),
    empty_turn: object({...turnFields, reason}),
    timeout: object({...turnFields, reason, skippedParticipantId: id, skippedDisplayName: optional(name)}),
    redeal: object({reason})
  };
  return gameKey === 'dice'
    ? {...shared, ...turns}
    : {...turns, game_end: shared.game_end, starter: object({word, points, tiles})};
}

const event = (gameKey, gameId) => {
  const dataOf = eventData(gameKey);
  const eventType = oneOf(Object.keys(dataOf));
  return (value, place) => {
    const type = isObject(value) ? eventType(value.type, `${place}.type`) : refuse(place);
    return {
      ...object({
        sequence: integer(1, Number.MAX_SAFE_INTEGER),
        actorId: optional(id),
        displayName: optional(name),
        createdAt: time,
        data: dataOf[type],
        hand: gameKey === 'boggle' ? () => undefined : optional(hand(gameKey)),
        hintUsedAt: optional(time),
        reactions: optional(byId(oneOf(REACTIONS), MAX_PEOPLE)),
        reactionTimes: optional(byId(time, MAX_PEOPLE))
      })(value, place),
      type,
      gameKey,
      gameId
    };
  };
};

// ----- What has to fit together -----

function checkPeople({participants, playerOrder, events, finalStandings, remainingHands}) {
  const ids = participants.map(person => person.id);
  requireUnique(ids, 'participants');
  if (ids.includes(SYSTEM_ID)) refuse('participants');
  requireUnique(playerOrder, 'playerOrder');
  const known = new Set(ids);
  const requireKnown = (person, place) => {if (!known.has(person)) refuse(place);};
  const checkStandings = (entries, place) => entries?.forEach(({participantId}) => {
    if (participantId) requireKnown(participantId, place);
  });
  playerOrder.forEach(person => requireKnown(person, 'playerOrder'));
  Object.keys(remainingHands ?? {}).forEach(person => requireKnown(person, 'remainingHands'));
  checkStandings(finalStandings, 'finalStandings');
  participants.forEach(({departed, departedAt}, index) => {
    if (departed && !departedAt) refuse(`participants[${index}].departedAt`);
  });
  events.forEach(({type, actorId, data, reactions, reactionTimes}, index) => {
    const place = `events[${index}]`;
    for (const person of Object.keys(reactions ?? {}))
      if (!reactionTimes?.[person]) refuse(`${place}.reactionTimes`);
    if (['word', 'empty_turn'].includes(type)) requireKnown(actorId, `${place}.actorId`);
    if (type === 'timeout') requireKnown(data.skippedParticipantId, `${place}.data`);
    if (type === 'leg_result') data.scores.forEach(score => requireKnown(score.participantId, `${place}.data.scores`));
    checkStandings(data.standings, `${place}.data.standings`);
  });
}

function checkOrder(events) {
  events.forEach(({type, sequence}, index) => {
    const place = `events[${index}]`;
    if (index > 0 && sequence <= events[index - 1].sequence) refuse(`${place}.sequence`);
    if (type === 'starter' && index > 0) refuse(`${place}.type`);
    if (type === 'game_end' && index < events.length - 1) refuse(`${place}.type`);
  });
}

// Plays the moves on an empty board: every tile needs a free square and comes from the hand,
// and the words are the ones that lie there.
function checkMoves(events) {
  const keyOf = ({row, column}) => `${row}:${column}`;
  let board = new Map();
  events.forEach(({type, data, hand: held}, index) => {
    if (type === 'leg_start') board = new Map();
    const place = `events[${index}].data`;
    (data.tiles ?? []).forEach((tile, position) => {
      if (board.has(keyOf(tile))) refuse(`${place}.tiles[${position}]`);
      if (held && !held.some(item => item.id === tile.id && item.consonant === tile.consonant))
        refuse(`${place}.tiles[${position}].id`);
      board.set(keyOf(tile), tile.face);
    });
    if (data.tiles && type === 'word') requireUnique(data.tiles.map(tile => tile.id), `${place}.tiles`);
    if (type !== 'word') return;
    data.words.forEach((formed, position) => {
      const isOnBoard = formed.tiles.every(tile => board.get(keyOf(tile)) === tile.face);
      if (!isOnBoard || formed.tiles.map(tile => tile.face).join('') !== formed.word)
        refuse(`${place}.words[${position}]`);
    });
  });
}

// ----- The file -----

// gameKeyOf: the game that a rules code belongs to, or null if the code is wrong.
// pictureOrigin: where the uploaded pictures are stored.
// Returns the checked game or throws a GameFileError.
export function readGameFile(content, {gameKeyOf, pictureOrigin}) {
  let file;
  try {
    file = JSON.parse(content);
  } catch {
    throw new GameFileError('replay_not_json');
  }
  if (!isObject(file) || !Object.hasOwn(file, 'formatVersion')) refuse('formatVersion');
  if (file.formatVersion !== FORMAT_VERSION) throw new GameFileError('replay_unknown_format');

  const gameKey = oneOf(['scrabble', 'dice', 'boggle'])(file.gameKey, 'gameKey');
  const gameId = optional(id)(file.gameId, 'gameId') ?? 'replay';
  const limit = optional(integer(1, 2_147_483_647));
  const fields = {
    roomName: optional(text(60)),
    startedAt: time,
    rules: object({
      rulesCode: text(20),
      turnTimeLimitSeconds: optional(integer(0, 24 * 60 * 60)),
      totalTimeLimitSeconds: limit,
      scoreTargetPoints: limit,
      roundLimit: limit
    }),
    participants: list(participant(pictureOrigin), MAX_PEOPLE, 1),
    playerOrder: list(id, MAX_PEOPLE),
    events: list(event(gameKey, gameId), MAX_EVENTS, 1),
    finalStandings: optional(standings),
    remainingHands: gameKey === 'boggle' ? () => undefined : optional(byId(hand(gameKey), MAX_PEOPLE))
  };
  const game = {gameKey, gameId};
  for (const [field, check] of Object.entries(fields)) {
    const value = check(Object.hasOwn(file, field) ? file[field] : undefined, field);
    if (value !== undefined) game[field] = value;
  }
  if (gameKeyOf(game.rules.rulesCode) !== gameKey) refuse('rules.rulesCode');
  checkPeople(game);
  checkOrder(game.events);
  checkMoves(game.events);
  return game;
}

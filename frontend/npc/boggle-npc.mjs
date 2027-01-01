import {fitsStem, hasKind, kindsOfForm, wordForms} from './word-forms.mjs';
import {SHARE_OF_BEST, VOWELS, kindsOf, ownWords, readWords, tokenize} from './word-npc.mjs';

const COLUMNS = 3;
// How many words an NPC writes down. shareOfPool: at most this part of the words it is able to find.
const PACE = {
  easy: {wordsPerMinute: 2.5, shareOfPool: 0.3},
  medium: {wordsPerMinute: 4, shareOfPool: 0.45},
  strong: {wordsPerMinute: 7, shareOfPool: 0.6}
};
const EASY_WORD_POINTS = 4; // Everyone sees words up to this value, even if the dice offer nothing better.
const MAX_WORDS = 150; // Even long words then fit into one request.
const PREFERRED_WEIGHT = 3; // Preferred words are found this many times as easily as the others.
const WRONG_WORD_ATTEMPTS = 300;
// The parts of the leg in which words are found. Nobody has a word right at the start.
const FIRST_WORD_AT = 0.05;
const LAST_WORD_AT = 0.95;

export function createBoggleNpc({words}) {
  const lists = readWords(words);
  const {lexicon, stems} = lists;

  // All words the NPC will write down in this leg, each with its time: at is 0 for the start and 1 for the end.
  // The same seed gives the same words, so the plan survives a reload of the page.
  // rules: adjacent, once and derived. points: the points of each consonant.
  function planWords({dice, rules = {}, points = {}, minutes, difficulty = 'easy', preferences = {}, seed}) {
    const random = seededRandom(seed);
    const {wordsPerMinute, shareOfPool} = PACE[difficulty] ?? PACE.easy;
    const worth = letters => letters.reduce((sum, letter) => sum + (points[letter] ?? 0), 0);
    const possible = findWords(dice, rules, preferences)
      .map(word => ({...word, points: worth(word.letters)}));
    const best = possible.reduce((highest, word) => Math.max(highest, word.points), 0);
    // A weak player does not see the valuable words.
    const mostPoints = Math.max(EASY_WORD_POINTS, best * (SHARE_OF_BEST[difficulty] ?? SHARE_OF_BEST.easy));
    const pool = possible.filter(word => word.points <= mostPoints);

    const pace = wordsPerMinute * (0.75 + random() / 2); // Better in some legs than in others.
    const count = Math.min(MAX_WORDS, Math.round(pace * minutes), Math.ceil(pool.length * shareOfPool));
    let wrongCount = 0;
    for (let index = 0; index < count; index++) if (random() < (preferences.wrongWordChance ?? 0)) wrongCount++;

    const found = [
      ...pickWords(pool, count - wrongCount, preferences, random),
      ...inventWords(wrongCount, {dice, rules, preferences, random, isPossible: letters => worth(letters) <= mostPoints})
    ];
    return found
      .map(word => ({word, at: FIRST_WORD_AT + random() * (LAST_WORD_AT - FIRST_WORD_AT)}))
      .sort((a, b) => a.at - b.at);
  }

  // Every word the NPC knows that can be formed with the dice.
  function findWords(dice, rules, preferences) {
    const found = new Map();
    const add = (word, kinds, derived) => {
      if (found.has(word)) return;
      const letters = tokenize(word);
      if (letters?.length >= 2 && fitsDice(letters, dice, rules)) found.set(word, {word, letters, kinds, derived});
    };
    for (const word of ownWords(preferences, lists).keys()) add(word, lexicon.get(word), false);
    if (!rules.derived) return [...found.values()];

    // A longer word only fits if each of its parts does.
    const partFits = new Map([['', true]]);
    const fits = part => {
      if (!partFits.has(part)) {
        const letters = tokenize(part);
        partFits.set(part, Boolean(letters) && fitsDice(letters, dice, rules));
      }
      return partFits.get(part);
    };
    const forms = wordForms(preferences).filter(({prefix, suffix}) => fits(prefix) && fits(suffix));
    for (const stem of forms.length ? [...stems].filter(fits) : []) {
      const kinds = lexicon.get(stem);
      for (const form of forms)
        if (fitsStem(form, stem, kinds)) add(form.prefix + stem + form.suffix, kindsOfForm(form, kinds), true);
    }
    return [...found.values()];
  }

  // Words that look right but do not exist: a word the NPC knows with one wrong letter.
  function inventWords(count, {dice, rules, preferences, random, isPossible}) {
    const known = [...ownWords(preferences, lists).keys()];
    const letters = dice.flatMap(({consonant, vowel}) => vowel ? [consonant, vowel] : [consonant]);
    const invented = new Set();
    for (let attempt = 0; attempt < WRONG_WORD_ATTEMPTS * count && invented.size < count; attempt++) {
      const changed = tokenize(randomItem(known, random));
      if (!changed || changed.length < 2) continue;
      const index = Math.floor(random() * changed.length);
      const similar = letters.filter(letter =>
        letter !== changed[index] && VOWELS.has(letter) === VOWELS.has(changed[index]));
      if (!similar.length) continue;
      changed[index] = randomItem(similar, random);
      const word = changed.join('');
      // Letters can grow together, such as n and gh. Then it would be read as a different word.
      const isReadable = tokenize(word)?.join(' ') === changed.join(' ');
      if (isReadable && !lexicon.has(word) && isPossible(changed) && fitsDice(changed, dice, rules)) invented.add(word);
    }
    return [...invented];
  }

  return {planWords};
}

function pickWords(pool, count, {preferredPartsOfSpeech = [], derivedChance = null}, random) {
  const preferred = kindsOf(preferredPartsOfSpeech);
  // Drawing without putting back: the higher the weight, the closer the number is to 1.
  const ranked = pool
    .map(entry => ({...entry, order: random() ** (hasKind(entry.kinds, preferred) ? 1 / PREFERRED_WEIGHT : 1)}))
    .sort((a, b) => b.order - a.order);
  if (derivedChance === null) return ranked.slice(0, count).map(({word}) => word);

  // Each word is either derived or not. If one kind runs out, the other one fills the gap.
  const derived = ranked.filter(entry => entry.derived);
  const others = ranked.filter(entry => !entry.derived);
  const picked = [];
  while (picked.length < count && derived.length + others.length) {
    const [first, second] = random() < derivedChance ? [derived, others] : [others, derived];
    picked.push((first.shift() ?? second.shift()).word);
  }
  return picked;
}

// Whether the dice can form the word. findBogglePath in js/boggle.js and FitsBoggleDice in the API
// search in the same way.
export function fitsDice(letters, dice, {adjacent = false, once = false} = {}) {
  const tried = new Set();

  // shown: two bits for each die. 0 = not used yet, 1 = consonant, 2 = vowel.
  function place(index, previous, shown) {
    if (index === letters.length) return true;
    const key = `${index}:${previous}:${shown}`;
    if (tried.has(key)) return false;
    tried.add(key);
    return dice.some(({consonant, vowel}, die) => {
      if (die === previous) return false;
      const side = letters[index] === consonant ? 1 : letters[index] === vowel ? 2 : 0;
      const shownSide = (shown >> (die * 2)) & 3;
      if (!side || (shownSide && (once || shownSide !== side))) return false;
      if (adjacent && previous >= 0 && !diceTouch(previous, die)) return false;
      return place(index + 1, die, shown | (side << (die * 2)));
    });
  }

  return place(0, -1, 0);
}

function diceTouch(first, second) {
  const rows = Math.floor(first / COLUMNS) - Math.floor(second / COLUMNS);
  const columns = first % COLUMNS - second % COLUMNS;
  return Math.abs(rows) <= 1 && Math.abs(columns) <= 1;
}

function randomItem(list, random) {return list[Math.floor(random() * list.length)];}

// Math.random cannot be repeated. This is FNV-1a for the text and mulberry32 for the numbers.
function seededRandom(text) {
  let state = 2166136261;
  for (const character of String(text)) state = Math.imul(state ^ character.codePointAt(0), 16777619);
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

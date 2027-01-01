// The words an NPC knows. Crossing words are not limited to them, they only have to exist.

import {hasKind} from './word-forms.mjs';

// The letters the word list uses for each part of speech.
const KINDS_BY_PART = {noun: 'n', verb: 'ti', transitiveVerb: 't'};
// Letters added here, because these nouns have their own plural.
const KINDS_BY_TAG = {being: 'b', body: 'p'};

// words: every word with its kinds, for example {legh: 't', maS: 'nt'}.
// tags: the words of each topic, for example {klcp1: ['legh'], food: ['qagh']}.
export function readWords({words, tags = {}}) {
  const wordsByTag = new Map(Object.entries(tags).map(([tag, list]) => [tag, new Set(list)]));
  const addedKinds = word => Object.entries(KINDS_BY_TAG)
    .filter(([tag]) => wordsByTag.get(tag)?.has(word))
    .map(([, kind]) => kind)
    .join('');
  const lexicon = new Map(Object.entries(words).map(([word, kinds]) => [word, kinds + addedKinds(word)]));
  return {lexicon, wordsByTag};
}

// lists: the result of readWords. npcId: the id of the profile. It decides which words the NPC knows.
// words: the dictionary words it uses. stems: the nouns and verbs it derives other words from.
// isFavorite: whether a word belongs to one of its favorite topics.
// All homographs of a word are known together.
export function ownWords(preferences, {lexicon, wordsByTag}, npcId = '') {
  const {words, vocabularyCoverage = 1, knownTags = [], favoriteTags = []} = preferences;
  const hasTag = (word, tags) => tags.some(tag => wordsByTag.get(tag)?.has(word));
  const known = vocabularyCoverage >= 1
    ? [...lexicon]
    : [...lexicon].filter(([word]) => hasTag(word, knownTags) || rankOf(word, npcId) < vocabularyCoverage);
  const ofKind = kinds => new Map(known.filter(([, wordKinds]) => hasKind(wordKinds, kinds)));
  const stems = ofKind(KINDS_BY_PART.noun + KINDS_BY_PART.verb);
  const chosen = {
    nouns: () => ofKind(KINDS_BY_PART.noun),
    verbs: () => ofKind(KINDS_BY_PART.verb),
    stems: () => stems
  }[words];
  return {words: chosen?.() ?? new Map(known), stems, isFavorite: word => hasTag(word, favoriteTags)};
}

export function kindsOf(partsOfSpeech) {
  return partsOfSpeech.map(part => KINDS_BY_PART[part] ?? '').join('');
}

// A fixed number from 0 to 1 for each word and NPC. With a higher coverage, an NPC keeps all words it knew before.
function rankOf(word, npcId) {
  return seededRandom(`${npcId}:${word}`)();
}

// Math.random cannot be repeated. This is FNV-1a for the text and mulberry32 for the numbers.
export function seededRandom(text) {
  let state = 2166136261;
  for (const character of String(text)) state = Math.imul(state ^ character.codePointAt(0), 16777619);
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

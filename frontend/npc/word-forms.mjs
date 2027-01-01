// The words an NPC can build from a stem with a prefix and suffixes. Which ones it likes is set in its profile.
// The server accepts more: it does not check whether the parts make sense together.

// Each level includes the ones before it.
const LEVELS = ['simple', 'moderate', 'all'];

// Prefixes without an object fit every verb, the others need a transitive one.
// yI- can also stand for an object, but fits every verb.
const VERB_PREFIXES = {
  simple: {withoutObject: ['jI', 'bI', 'ma', 'yI'], withObject: ['vI', 'Da', 'qa']},
  moderate: {withoutObject: ['Su', 'pe'], withObject: ['wI', 'DI', 'bo', 'lu', 'cho', 'mu', 'Du', 'HI']},
  all: {withoutObject: [], withObject: ['nu', 'ju', 'tu', 'che', 'Sa', 'pI', 're', 'lI', 'nI', 'gho', 'tI']}
};

const NOUN_SUFFIXES = {
  simple: ['mey', "pu'", "Du'", 'wIj', 'lIj', "wI'", "lI'", 'Daq'],
  moderate: ['Daj', 'maj', 'raj', "ma'", "ra'", 'chaj', 'vam', 'vetlh', 'vaD', "vo'", "mo'", "'e'", "'a'", 'Hom'],
  all: ['qoq', 'Hey', "na'", 'oy']
};
const VERB_SUFFIXES = {
  simple: ["be'", "qu'", "pu'", 'taH', 'laH', 'choH', 'nIS', "'a'", "wI'"],
  moderate: [
    'moH', "lu'", "'egh", 'chuq', "Ha'", "Qo'", 'qang', "qa'", "ta'", "lI'", "chu'", 'bej', "law'",
    "DI'", 'chugh', "mo'", 'meH', 'bogh', "pa'", 'vIS'
  ],
  all: ['rup', 'beH', 'vIp', 'luH', "la'", "ba'", 'neS', 'jaj', 'ghach']
};

// The order of the suffixes in a word, with at most one of each group.
const NOUN_GROUPS = [
  ["'a'", 'Hom', 'oy'],
  ['mey', "pu'", "Du'"],
  ['qoq', 'Hey', "na'"],
  ['wIj', 'lIj', 'maj', 'raj', "wI'", "lI'", "ma'", "ra'", 'Daj', 'chaj', 'vam', 'vetlh'],
  ['Daq', "vo'", "mo'", 'vaD', "'e'"]
];
const VERB_GROUPS = [
  ["Ha'"],
  ["'egh", 'chuq'],
  ['nIS', 'qang', 'rup', 'beH', 'vIp'],
  ['choH', "qa'"],
  ['moH'],
  ["lu'", 'laH', 'luH', "la'"],
  ["chu'", 'bej', "ba'", "law'"],
  ["pu'", "ta'", 'taH', "lI'"],
  ['neS'],
  ["Qo'"],
  ["DI'", 'chugh', "pa'", 'vIS', "mo'", 'bogh', 'meH', "'a'", 'jaj', "wI'", 'ghach']
];
// Beings, parts of the body and things have different suffixes for the plural and for "my" and "your".
const BEING_SUFFIXES = ["pu'", "wI'", "lI'", "ma'", "ra'"];
const THING_SUFFIXES = ['mey', "Du'", 'wIj', 'lIj', 'maj', 'raj'];
const GROUP_AFTER_HA = 1;
const GROUP_OF_QO = 9;
const ROVERS = ["be'", "qu'"]; // Can follow the stem and every suffix before -Qo'.
const NOMINALIZERS = ["wI'", 'ghach']; // Make a noun, so noun suffixes can follow.

const IMPERATIVE_PREFIXES = ['yI', 'pe', 'HI', 'gho', 'tI'];
const IMPERATIVE_SUFFIXES = ["Ha'", "'egh", 'chuq', 'choH', "qa'", 'moH', "chu'", 'taH', "qu'", "Qo'"];
const PLURAL_PREFIXES = ['ma', 'Su', 'pe'];
const INDEFINITE_SUFFIXES = ["lu'", 'luH', "la'"]; // Nobody in particular does it.
const INDEFINITE_PREFIXES = ['vI', 'Da', 'wI', 'bo', 'lu'];
const ASPECT_SUFFIXES = ["pu'", "ta'", 'taH', "lI'"];

const formsByPreferences = new Map();

export function hasKind(wordKinds, kinds) {
  return [...kinds].some(kind => wordKinds?.includes(kind));
}

// Every combination of a prefix and suffixes that suits the preferences, without the bare stem.
// stemKinds: the kinds of stems it fits (n = noun, b = being, p = part of the body, t = transitive verb,
// i = intransitive verb). excludedKinds: the kinds it does not fit, even if the stem has one of the others.
// kinds: the kinds of the new word, null if it keeps those of its stem.
export function wordForms(preferences = {}) {
  const {words, verbPrefixes, verbSuffixes, nounSuffixes, maxSuffixes = 1} = preferences;
  const key = JSON.stringify([words, verbPrefixes, verbSuffixes, nounSuffixes, maxSuffixes]);
  if (!formsByPreferences.has(key)) {
    const nounEndings = suffixChains(NOUN_GROUPS, upTo(nounSuffixes, NOUN_SUFFIXES), maxSuffixes)
      .filter(ending => !(isForBeings(ending) && isForThings(ending)));
    formsByPreferences.set(key, [
      ...words === 'verbs' ? [] : nounForms(nounEndings),
      ...words === 'nouns' ? [] : verbForms(verbPrefixes, upTo(verbSuffixes, VERB_SUFFIXES), nounEndings, maxSuffixes)
    ]);
  }
  return formsByPreferences.get(key);
}

export function fitsStem({stemKinds, excludedKinds = '', afterConsonant}, stem, kinds) {
  return hasKind(kinds, stemKinds)
    && !hasKind(kinds, excludedKinds)
    && !(afterConsonant && /[aeIou]$/.test(stem));
}

// A verb that is also a noun is only a verb with a prefix.
export function kindsOfForm({stemKinds, kinds}, kindsOfStem) {
  return kinds ?? [...stemKinds].filter(kind => kindsOfStem.includes(kind)).join('');
}

// Returns a function that gives the stem and the kinds of a derived word, or null if the NPC would not build it.
// stems: the stems it knows, each with its kinds.
export function createFormReader(stems, preferences) {
  // Some suffixes exist for nouns and verbs, such as -pu' and -mo'.
  const forms = new Map();
  for (const form of wordForms(preferences)) {
    const key = `${form.prefix}-${form.suffix}`;
    forms.set(key, [...(forms.get(key) ?? []), form]);
  }
  const known = new Map();
  const read = word => {
    for (let start = 0; start < word.length; start++) {
      for (let end = word.length; end > start; end--) {
        const stem = word.slice(start, end);
        const kinds = stems.get(stem);
        const form = kinds && forms.get(`${word.slice(0, start)}-${word.slice(end)}`)
          ?.find(candidate => fitsStem(candidate, stem, kinds));
        if (form) return {stem, kinds: kindsOfForm(form, kinds)};
      }
    }
    return null;
  };
  return word => {
    if (!known.has(word)) known.set(word, read(word));
    return known.get(word);
  };
}

function levelsUpTo(level) {
  return LEVELS.slice(0, LEVELS.indexOf(level) + 1);
}

function upTo(level, suffixes) {
  return new Set(levelsUpTo(level).flatMap(name => suffixes[name]));
}

// All ways to take up to the given number of suffixes in their order, starting with none at all.
function suffixChains(groups, allowed, most) {
  const chains = [];
  function extend(group, chain) {
    chains.push(chain);
    if (chain.length >= most) return;
    for (let next = group; next < groups.length; next++)
      for (const suffix of groups[next]) if (allowed.has(suffix)) extend(next + 1, [...chain, suffix]);
  }
  extend(0, []);
  return chains;
}

function isForBeings(ending) {
  return ending.some(suffix => BEING_SUFFIXES.includes(suffix));
}

function isForThings(ending) {
  return ending.some(suffix => THING_SUFFIXES.includes(suffix));
}

function nounForms(endings) {
  return endings.filter(ending => ending.length).map(ending => ({
    prefix: '',
    suffix: ending.join(''),
    stemKinds: ending.includes("Du'") ? 'p' : isForBeings(ending) ? 'b' : 'n',
    excludedKinds: (isForThings(ending) ? 'b' : '') + (ending.includes('mey') ? 'p' : ''),
    kinds: 'n',
    afterConsonant: ending[0] === 'oy'
  }));
}

function verbForms(prefixLevel, allowedSuffixes, nounEndings, maxSuffixes) {
  const prefixes = [
    {text: '', withObject: false},
    ...levelsUpTo(prefixLevel).flatMap(level => [
      ...VERB_PREFIXES[level].withoutObject.map(text => ({text, withObject: false})),
      ...VERB_PREFIXES[level].withObject.map(text => ({text, withObject: true}))
    ])
  ];
  const forms = [];
  for (const suffixes of verbChains(allowedSuffixes, maxSuffixes)) {
    if (!suffixesAgree(suffixes)) continue;
    const isNoun = NOMINALIZERS.includes(suffixes.at(-1));
    const endings = isNoun
      ? nounEndings.filter(ending =>
        suffixes.length + ending.length <= maxSuffixes && nounAgrees(suffixes.at(-1), ending))
      : [[]];
    for (const prefix of prefixes) {
      if ((!prefix.text && !suffixes.length) || !prefixAgrees(prefix, suffixes, isNoun)) continue;
      // -moH gives every verb an object.
      const causes = suffixes.includes('moH');
      const needsObject = prefix.withObject || suffixes.includes("'egh") || suffixes.includes('chuq');
      for (const ending of endings) {
        forms.push({
          prefix: prefix.text,
          suffix: [...suffixes, ...ending].join(''),
          stemKinds: needsObject && !causes ? 't' : 'ti',
          kinds: isNoun ? 'n' : causes ? 't' : null,
          afterConsonant: false
        });
      }
    }
  }
  return forms;
}

// Like suffixChains, with at most one of -be' and -qu' in between.
function verbChains(allowed, most) {
  const chains = [];
  function extend(group, chain) {
    chains.push(chain);
    if (chain.length >= most) return;
    for (let next = group; next < VERB_GROUPS.length; next++)
      for (const suffix of VERB_GROUPS[next]) if (allowed.has(suffix)) extend(next + 1, [...chain, suffix]);
    if (group > GROUP_OF_QO || chain.some(suffix => ROVERS.includes(suffix))) return;
    for (const rover of ROVERS) if (allowed.has(rover)) extend(Math.max(group, GROUP_AFTER_HA), [...chain, rover]);
  }
  extend(0, []);
  return chains;
}

function suffixesAgree(suffixes) {
  const has = suffix => suffixes.includes(suffix);
  const hasAny = list => list.some(has);
  if (has('vIS') && !has('taH')) return false;
  if (has('jaj') && hasAny(ASPECT_SUFFIXES)) return false;
  if (has("be'") && has("Qo'")) return false;
  if (has('ghach') && suffixes.length === 1) return false;
  return !(hasAny(NOMINALIZERS) && hasAny(INDEFINITE_SUFFIXES));
}

// -wI' makes a being or a thing, -ghach always a thing.
function nounAgrees(nominalizer, ending) {
  return !ending.includes("Du'") && !(nominalizer === 'ghach' && isForBeings(ending));
}

function prefixAgrees({text, withObject}, suffixes, isNoun) {
  if (!text) return true;
  if (isNoun) return false;
  if (IMPERATIVE_PREFIXES.includes(text) && !suffixes.every(suffix => IMPERATIVE_SUFFIXES.includes(suffix)))
    return false;
  if (suffixes.includes("'egh") && withObject) return false;
  if (suffixes.includes('chuq') && !PLURAL_PREFIXES.includes(text)) return false;
  return !suffixes.some(suffix => INDEFINITE_SUFFIXES.includes(suffix)) || INDEFINITE_PREFIXES.includes(text);
}

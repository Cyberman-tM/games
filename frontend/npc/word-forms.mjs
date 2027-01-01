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

// Left out because the word list does not say which nouns are beings or parts of the body:
// -pu', -Du', -wI', -lI', -ma' and -ra'.
const NOUN_SUFFIXES = {
  simple: ['mey', 'wIj', 'lIj', 'Daq'],
  moderate: ['Daj', 'maj', 'raj', 'chaj', 'vam', 'vetlh', 'vaD', "vo'", "mo'", "'e'", "'a'", 'Hom'],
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
  ['mey'],
  ['qoq', 'Hey', "na'"],
  ['wIj', 'lIj', 'maj', 'raj', 'Daj', 'chaj', 'vam', 'vetlh'],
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
// stemKinds: the kinds of stems it fits (n = noun, t = transitive verb, i = intransitive verb).
// kinds: the kinds of the new word, null if it keeps those of its stem.
export function wordForms(preferences = {}) {
  const {words, verbPrefixes, verbSuffixes, nounSuffixes, maxSuffixes = 1} = preferences;
  const key = JSON.stringify([words, verbPrefixes, verbSuffixes, nounSuffixes, maxSuffixes]);
  if (!formsByPreferences.has(key)) {
    const nounEndings = suffixChains(NOUN_GROUPS, upTo(nounSuffixes, NOUN_SUFFIXES), maxSuffixes);
    formsByPreferences.set(key, [
      ...words === 'verbs' ? [] : nounForms(nounEndings),
      ...words === 'nouns' ? [] : verbForms(verbPrefixes, upTo(verbSuffixes, VERB_SUFFIXES), nounEndings, maxSuffixes)
    ]);
  }
  return formsByPreferences.get(key);
}

export function fitsStem({stemKinds, afterConsonant}, stem, kinds) {
  return hasKind(kinds, stemKinds) && !(afterConsonant && /[aeIou]$/.test(stem));
}

// A verb that is also a noun is only a verb with a prefix.
export function kindsOfForm({stemKinds, kinds}, kindsOfStem) {
  return kinds ?? [...stemKinds].filter(kind => kindsOfStem.includes(kind)).join('');
}

// Returns a function that gives the kinds of a derived word, or null if the NPC would not build it.
export function createFormReader(lexicon, preferences) {
  const forms = new Map(wordForms(preferences).map(form => [`${form.prefix}-${form.suffix}`, form]));
  const known = new Map();
  const read = word => {
    for (let start = 0; start < word.length; start++) {
      for (let end = word.length; end > start; end--) {
        const form = forms.get(`${word.slice(0, start)}-${word.slice(end)}`);
        const stem = word.slice(start, end);
        const kinds = form && lexicon.get(stem);
        if (kinds && fitsStem(form, stem, kinds)) return kindsOfForm(form, kinds);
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

function nounForms(endings) {
  return endings.filter(ending => ending.length).map(ending => ({
    prefix: '',
    suffix: ending.join(''),
    stemKinds: 'n',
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
    const endings = isNoun ? nounEndings.filter(({length}) => suffixes.length + length <= maxSuffixes) : [[]];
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

function prefixAgrees({text, withObject}, suffixes, isNoun) {
  if (!text) return true;
  if (isNoun) return false;
  if (IMPERATIVE_PREFIXES.includes(text) && !suffixes.every(suffix => IMPERATIVE_SUFFIXES.includes(suffix))) return false;
  if (suffixes.includes("'egh") && withObject) return false;
  if (suffixes.includes('chuq') && !PLURAL_PREFIXES.includes(text)) return false;
  return !suffixes.some(suffix => INDEFINITE_SUFFIXES.includes(suffix)) || INDEFINITE_PREFIXES.includes(text);
}

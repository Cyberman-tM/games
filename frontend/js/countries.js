// The country field of the profile: accepts names and codes, the profile holds the code.

// Every code for which flagcdn.com has a flag.
const COUNTRY_CODES = `
  AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ
  CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET EU
  FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU
  ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY
  MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ
  OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW
  SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ
  UA UG UM UN US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW
`.trim().split(/\s+/);

// Common names that the browser does not know as the name of a country.
const COUNTRY_ALIASES = {
  AE: ['VAE', 'UAE'],
  BY: ['Weißrussland'],
  CI: ['Elfenbeinküste', 'Ivory Coast'],
  CV: ['Kapverden', 'Cape Verde'],
  CZ: ['Tschechische Republik', 'Czech Republic'],
  GB: [
    'UK', 'Großbritannien', 'Great Britain', 'England', 'Schottland', 'Scotland', 'Wales',
    'Nordirland', 'Northern Ireland'
  ],
  MD: ['Moldau', 'Moldawien'],
  MK: ['Mazedonien', 'Macedonia'],
  MM: ['Myanmar', 'Birma', 'Burma'],
  NL: ['Holland'],
  SZ: ['Swasiland', 'Swaziland'],
  TR: ['Turkey'],
  US: ['USA', 'Vereinigte Staaten von Amerika', 'United States of America'],
  VA: ['Vatikan', 'Vatican']
};

const countryNames = (language, style = 'long') => new Intl.DisplayNames([language], {type: 'region', style});
const countryLabel = code => `${countryNames(document.documentElement.lang).of(code)} (${code})`;

// Case, accents, punctuation and "and" make no difference.
function countryKey(text) {
  return text.toLowerCase().replace(/ß/g, 'ss').normalize('NFD')
    .replace(/\b(und|and)\b/g, '').replace(/[^a-z]/g, '');
}

const spellOutUmlauts = text => text.replace(/[äöü]/gi, letter => ({ä: 'ae', ö: 'oe', ü: 'ue'}[letter.toLowerCase()]));

const countryIndex = buildCountryIndex();

// German and English names always work, whatever the UI language is.
function buildCountryIndex() {
  const index = new Map(COUNTRY_CODES.map(code => [countryKey(code), code]));
  const sources = ['de', 'en'].flatMap(language => [countryNames(language), countryNames(language, 'short')]);
  for (const code of COUNTRY_CODES) {
    const names = [...sources.map(source => source.of(code)), ...(COUNTRY_ALIASES[code] || [])];
    for (const name of names)
      for (const spelling of [name, `${name} (${code})`, spellOutUmlauts(name)]) {
        const key = countryKey(spelling);
        if (!index.has(key)) index.set(key, code);
      }
  }
  return index;
}

// Only exact matches count. A guess could show the flag of another country.
const countryCode = text => countryIndex.get(countryKey(text)) ?? null;

// Shows the recognized country in the field, or a hint if there is none.
function updateCountryField() {
  const field = $('country');
  const code = countryCode(field.value);
  const unknown = !code && Boolean(field.value.trim());
  if (code) field.value = countryLabel(code);
  field.classList.toggle('invalid', unknown);
  field.setAttribute('aria-invalid', String(unknown));
  $('countryHint').textContent = unknown
    ? uiText(
      'Land nicht erkannt. Bitte aus den Vorschlägen wählen oder das Kürzel eingeben, z. B. AT.',
      'Country not recognized. Please choose a suggestion or enter the code, e.g. AT.'
    )
    : '';
}

function clearCountryHint() {
  clearInvalid('country');
  $('countryHint').textContent = '';
}

// The suggestions for the typed text. The browser only shows those that contain it.
function suggestCountries() {
  const language = document.documentElement.lang;
  const names = countryNames(language);
  const labels = COUNTRY_CODES.map(code => `${names.of(code)} (${code})`).sort(new Intl.Collator(language).compare);
  const typed = countryKey($('country').value);
  const typedCode = typed.toUpperCase();
  // "at" is also a part of "Kroatien". The country with this code comes first.
  const exact = COUNTRY_CODES.includes(typedCode) ? [`${names.of(typedCode)} (${typedCode})`] : [];
  const suggestions = new Set([...exact, ...labels, ...otherCountryNames(typed, names)]);
  $('countryList').replaceChildren(...[...suggestions].map(value => {
    const option = document.createElement('option');
    option.value = value;
    return option;
  }));
}

// Names in the other language and common names that begin with the typed text, for example "Austria (AT)".
function otherCountryNames(typed, names) {
  if (typed.length < 2) return [];
  const sources = ['de', 'en'].map(language => countryNames(language));
  return COUNTRY_CODES
    .filter(code => !countryKey(names.of(code)).includes(typed))
    .flatMap(code => [...sources.map(source => source.of(code)), ...(COUNTRY_ALIASES[code] || [])]
      .filter(name => countryKey(name).startsWith(typed))
      .map(name => `${name} (${code})`));
}

function applyCountryLanguage() {
  suggestCountries();
  $('country').placeholder = uiText('z. B. Österreich oder AT', 'e.g. Austria or AT');
  updateCountryField();
}

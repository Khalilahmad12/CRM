import fs from 'node:fs';
import { createRequire } from 'node:module';
import { collapseWhitespace, normalizeKey } from '../utils/normalize.js';

const require = createRequire(import.meta.url);
const countriesJsonPath = require.resolve('world-countries/countries.json');
const rawCountries = JSON.parse(fs.readFileSync(countriesJsonPath, 'utf8'));

/**
 * Explicit calling-code overrides for territories where world-countries
 * encodes multiple sub-area suffixes or non-standard prefixes.
 */
const CALLING_CODE_OVERRIDES = Object.freeze({
  US: '1',
  CA: '1',
  PR: '1',
  DO: '1',
  RU: '7',
  KZ: '7',
  SH: '290',
  EH: '212',
  VA: '379',
});

/**
 * Common aliases so fuzzy/manual country names resolve cleanly to ISO2 & calling code.
 */
const COUNTRY_NAME_ALIASES = Object.freeze({
  usa: 'US',
  'u-s-a': 'US',
  'u-s': 'US',
  'united-states-of-america': 'US',
  uk: 'GB',
  'u-k': 'GB',
  'great-britain': 'GB',
  england: 'GB',
  uae: 'AE',
  'u-a-e': 'AE',
  ksa: 'SA',
  'south-korea': 'KR',
  'korea-republic-of': 'KR',
  'north-korea': 'KP',
  'czech-republic': 'CZ',
  turkiye: 'TR',
  'russian-federation': 'RU',
  vietnam: 'VN',
  'viet-nam': 'VN',
  pak: 'PK',
  ind: 'IN',
});

function extractCallingCodeDigits(entry) {
  const iso2 = String(entry.cca2 || '').toUpperCase();
  if (CALLING_CODE_OVERRIDES[iso2]) {
    return CALLING_CODE_OVERRIDES[iso2];
  }
  const root = String(entry.idd?.root || '').replace(/[^\d]/g, '');
  if (!root) return '';
  const suffixes = Array.isArray(entry.idd?.suffixes) ? entry.idd.suffixes : [];
  if (root === '1' || root === '7') {
    return root;
  }
  if (suffixes.length === 1) {
    const suffixDigits = String(suffixes[0] || '').replace(/[^\d]/g, '');
    return `${root}${suffixDigits}`;
  }
  return root;
}

const catalogList = rawCountries
  .map((entry) => {
    const iso2 = String(entry.cca2 || '').trim().toUpperCase();
    const name = collapseWhitespace(entry.name?.common || '');
    const officialName = collapseWhitespace(entry.name?.official || '');
    const callingCodeDigits = extractCallingCodeDigits(entry);
    if (!iso2 || !name || !callingCodeDigits) return null;

    const callingCode = `+${callingCodeDigits}`;
    const altSpellings = Array.isArray(entry.altSpellings) ? entry.altSpellings : [];
    const searchTokens = [
      name,
      officialName,
      iso2,
      callingCode,
      callingCodeDigits,
      ...altSpellings,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    return Object.freeze({
      name,
      officialName,
      iso2,
      callingCode,
      callingCodeDigits,
      label: `${name} (${callingCode})`,
      normalizedName: normalizeKey(name),
      searchText: searchTokens,
    });
  })
  .filter(Boolean)
  .sort((a, b) => a.name.localeCompare(b.name));

export const ALL_COUNTRIES = Object.freeze(catalogList);

const BY_ISO2 = new Map();
const BY_NORMALIZED_NAME = new Map();

for (const item of ALL_COUNTRIES) {
  BY_ISO2.set(item.iso2, item);
  BY_NORMALIZED_NAME.set(item.normalizedName, item);
  BY_NORMALIZED_NAME.set(normalizeKey(item.officialName), item);
}

/**
 * Looks up a canonical country record by ISO 3166-1 alpha-2 code or country name.
 */
export function findCountryInCatalog({ name = '', iso2 = '' } = {}) {
  const cleanIso = String(iso2 || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
  if (cleanIso && BY_ISO2.has(cleanIso)) {
    return BY_ISO2.get(cleanIso);
  }

  const rawName = collapseWhitespace(name);
  if (!rawName) return null;

  // Handle labels like "Pakistan (+92)" gracefully
  const stripped = rawName.replace(/\(\s*\+?\d+\s*\)\s*$/, '').trim();
  const key = normalizeKey(stripped);
  if (BY_NORMALIZED_NAME.has(key)) {
    return BY_NORMALIZED_NAME.get(key);
  }
  const aliasIso = COUNTRY_NAME_ALIASES[key];
  if (aliasIso && BY_ISO2.has(aliasIso)) {
    return BY_ISO2.get(aliasIso);
  }
  // Check if a 2-letter ISO code was passed inside name
  if (stripped.length === 2 && BY_ISO2.has(stripped.toUpperCase())) {
    return BY_ISO2.get(stripped.toUpperCase());
  }
  return null;
}

/**
 * Returns calling code digits (e.g. "92", "91", "971", "1") used as the
 * prefix and persistent sequence key for Google Maps Lead Serial Numbers.
 */
export function resolveCountryMetadata({ country = '', countryName = '', countryISO2 = '' } = {}) {
  const match = findCountryInCatalog({
    name: country || countryName,
    iso2: countryISO2,
  });
  if (match) {
    return {
      countryName: match.name,
      countryISO2: match.iso2,
      callingCode: match.callingCode,
      callingCodeDigits: match.callingCodeDigits,
    };
  }
  return {
    countryName: collapseWhitespace(country || countryName),
    countryISO2: String(countryISO2 || '').trim().toUpperCase().slice(0, 2),
    callingCode: '',
    callingCodeDigits: '',
  };
}

/**
 * Filters the canonical country catalog for API search queries.
 */
export function searchCountryCatalog(search = '') {
  const query = collapseWhitespace(search).toLowerCase();
  const cleaned = query.replace(/^\+/, '');
  if (!query) {
    return ALL_COUNTRIES.map(({ name, iso2, callingCode, callingCodeDigits, label }) => ({
      name,
      iso2,
      callingCode,
      callingCodeDigits,
      label,
    }));
  }

  return ALL_COUNTRIES.filter(
    (c) =>
      c.searchText.includes(query) ||
      (cleaned && c.callingCodeDigits.startsWith(cleaned)) ||
      c.iso2.toLowerCase() === query
  ).map(({ name, iso2, callingCode, callingCodeDigits, label }) => ({
    name,
    iso2,
    callingCode,
    callingCodeDigits,
    label,
  }));
}

const SMALL_WORDS = new Set(['and', 'of', 'the', 'for', 'in', 'on', 'at', 'to', 'by']);

const ACRONYMS = new Set([
  'usa',
  'uk',
  'uae',
  'ksa',
  'eu',
  'b2b',
  'b2c',
  'it',
  'ai',
  'hr',
  'crm',
  'erp',
  'seo',
  'pr',
  'llc',
  'fmcg',
  'sme',
]);

const SPECIAL_CASING = Object.freeze({
  saas: 'SaaS',
  paas: 'PaaS',
  iaas: 'IaaS',
  ecommerce: 'eCommerce',
  'e-commerce': 'E-Commerce',
});

export function collapseWhitespace(value) {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Produces a canonical comparison key used to prevent duplicate countries,
 * categories, or emails regardless of casing, accents, or extra punctuation.
 */
export function normalizeKey(value) {
  return collapseWhitespace(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Preserves clean human-readable display names while fixing accidental
 * all-lowercase or irregular whitespace input.
 */
export function formatDisplayName(value) {
  const cleaned = collapseWhitespace(value);
  if (!cleaned) return '';

  const isUniformCase =
    cleaned === cleaned.toLowerCase() || cleaned === cleaned.toUpperCase();

  if (!isUniformCase) {
    return cleaned;
  }

  return cleaned
    .split(' ')
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (SPECIAL_CASING[lower]) return SPECIAL_CASING[lower];
      if (ACRONYMS.has(lower)) return lower.toUpperCase();
      if (index > 0 && SMALL_WORDS.has(lower)) return lower;
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

export function normalizeEmail(value) {
  const cleaned = collapseWhitespace(value).toLowerCase();
  return cleaned;
}

export function normalizePhone(value) {
  return collapseWhitespace(value).replace(/[^\d+]/g, '');
}

export function normalizeCountryCode(value) {
  const cleaned = String(value ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
  return cleaned.length === 2 || cleaned.length === 3 ? cleaned : '';
}

export function sanitizeCsvCell(value) {
  const str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Normalizes a URL for duplicate detection (strips protocol, leading www.,
 * trailing slashes, hash fragments, and common tracking query parameters).
 */
export function normalizeUrlForComparison(value) {
  const cleaned = collapseWhitespace(value);
  if (!cleaned) return '';
  try {
    const parsed = new URL(/^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = parsed.pathname.replace(/\/+$/, '').toLowerCase();

    const keptParams = [];
    for (const [key, val] of parsed.searchParams.entries()) {
      const lowerKey = key.toLowerCase();
      if (
        lowerKey.startsWith('utm_') ||
        lowerKey === 'fbclid' ||
        lowerKey === 'gclid' ||
        lowerKey === 'ref' ||
        lowerKey === 'source'
      ) {
        continue;
      }
      keptParams.push(`${lowerKey}=${val.toLowerCase()}`);
    }
    keptParams.sort();
    const query = keptParams.length > 0 ? `?${keptParams.join('&')}` : '';
    return `${host}${path}${query}`;
  } catch {
    return cleaned
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .replace(/\/+$/, '');
  }
}

/**
 * Extracts normalized hostname (without www.) for website duplicate matching.
 */
export function normalizeWebsiteKey(value) {
  const cleaned = collapseWhitespace(value);
  if (!cleaned) return '';
  try {
    const parsed = new URL(/^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = parsed.pathname.replace(/\/+$/, '').toLowerCase();
    // Keep meaningful path for social/subpath sites; otherwise host is sufficient
    if (path && path !== '/') {
      return `${host}${path}`;
    }
    return host;
  } catch {
    return '';
  }
}

/**
 * Extracts strictly numeric phone digits for robust duplicate comparison
 * across formatting differences like spaces, hyphens, parentheses, or dots.
 */
export function normalizePhoneDigits(value) {
  return String(value ?? '').replace(/\D+/g, '');
}

const BUSINESS_SUFFIXES = new Set([
  'llc',
  'l-l-c',
  'inc',
  'incorporated',
  'ltd',
  'limited',
  'corp',
  'corporation',
  'co',
  'company',
  'pvt',
  'private',
  'plc',
  'llp',
  'gmbh',
  'sarl',
  'fzco',
  'fze',
  'group',
  'holdings',
  'enterprises',
  'enterprise',
  'services',
  'service',
  'solutions',
  'solution',
  'clinic',
  'clinics',
  'salon',
  'salons',
  'spa',
  'center',
  'centre',
  'studio',
  'agency',
  'consultancy',
  'consulting',
  'store',
  'shop',
  'restaurant',
  'cafe',
  'hospital',
  'dental',
  'medical',
  'the',
]);

/**
 * Normalizes a business name for exact comparison (case-insensitive, punctuation-free,
 * accent-stripped, single-spaced).
 */
export function normalizeBusinessNameExact(value) {
  return collapseWhitespace(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Strips common legal/industry suffixes for fuzzy/core duplicate matching
 * (e.g. "Glow Dental Clinic LLC" -> "glow").
 * Falls back to full exact normalized name if stripping removes all tokens.
 */
export function normalizeBusinessNameCore(value) {
  const exact = normalizeBusinessNameExact(value);
  if (!exact) return '';
  const tokens = exact.split(' ').filter(Boolean);
  const stripped = tokens.filter((token) => !BUSINESS_SUFFIXES.has(token));
  return stripped.length > 0 ? stripped.join(' ') : exact;
}

export function normalizeCityKey(value) {
  return collapseWhitespace(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function levenshteinDistance(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const prev = new Array(n + 1);
  const curr = new Array(n + 1);
  for (let j = 0; j <= n; j += 1) prev[j] = j;
  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    const chA = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j += 1) {
      const cost = chA === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j += 1) prev[j] = curr[j];
  }
  return prev[n];
}

/**
 * Computes a combined string similarity score in [0, 1] using normalized
 * Levenshtein similarity and token Jaccard overlap so minor spelling typos
 * and word-order variations are caught reliably.
 */
export function stringSimilarity(rawA, rawB) {
  const a = collapseWhitespace(rawA).toLowerCase();
  const b = collapseWhitespace(rawB).toLowerCase();
  if (!a || !b) return 0;
  if (a === b) return 1;

  const maxLen = Math.max(a.length, b.length);
  const editRatio = maxLen > 0 ? 1 - levenshteinDistance(a, b) / maxLen : 0;

  const tokensA = new Set(a.split(' ').filter(Boolean));
  const tokensB = new Set(b.split(' ').filter(Boolean));
  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection += 1;
  }
  const union = tokensA.size + tokensB.size - intersection;
  const jaccard = union > 0 ? intersection / union : 0;

  return Math.max(editRatio, jaccard);
}

/**
 * Extracts normalized website domain (strips protocol, www., path, query, hash).
 */
export function extractDomainKey(value) {
  const cleaned = collapseWhitespace(value);
  if (!cleaned) return '';
  try {
    const parsed = new URL(/^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    return host.includes('.') ? host : '';
  } catch {
    const fallback = cleaned
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .split(/[/?#]/)[0]
      .trim();
    return fallback.includes('.') ? fallback : '';
  }
}

/**
 * Extracts a normalized Google Maps Place ID if supplied directly or inside a Maps URL.
 */
export function extractGoogleMapsPlaceId(rawPlaceId = '', rawUrl = '') {
  const direct = collapseWhitespace(rawPlaceId);
  if (direct) return direct.toLowerCase();

  const url = collapseWhitespace(rawUrl);
  if (!url) return '';
  try {
    const parsed = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    const queryPlaceId =
      parsed.searchParams.get('query_place_id') ||
      parsed.searchParams.get('place_id') ||
      parsed.searchParams.get('placeid');
    if (queryPlaceId) return queryPlaceId.trim().toLowerCase();

    const cid = parsed.searchParams.get('cid');
    if (cid) return `cid:${cid.trim().toLowerCase()}`;

    const dataMatch = url.match(/!1s(0x[a-f0-9]+:0x[a-f0-9]+|ChIJ[A-Za-z0-9_-]+)/i);
    if (dataMatch && dataMatch[1]) return dataMatch[1].toLowerCase();
  } catch {
    const match = url.match(/place_id=([^&\s]+)/i);
    if (match && match[1]) return decodeURIComponent(match[1]).toLowerCase();
  }
  return '';
}

/**
 * Normalizes a Google Maps listing URL for strong duplicate matching by removing
 * tracking parameters and trailing slashes while preserving place/cid/path identity.
 */
export function normalizeGoogleMapsUrl(value) {
  const cleaned = collapseWhitespace(value);
  if (!cleaned) return '';
  try {
    const parsed = new URL(/^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = parsed.pathname.replace(/\/+$/, '').toLowerCase();
    const importantParams = [];
    for (const key of ['q', 'query', 'query_place_id', 'place_id', 'cid', 'ftid']) {
      const val = parsed.searchParams.get(key);
      if (val) importantParams.push(`${key}=${val.trim().toLowerCase()}`);
    }
    importantParams.sort();
    const query = importantParams.length > 0 ? `?${importantParams.join('&')}` : '';
    return `${host}${path}${query}`;
  } catch {
    return normalizeUrlForComparison(cleaned);
  }
}


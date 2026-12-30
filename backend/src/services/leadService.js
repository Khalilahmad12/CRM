import { getStorageRepository } from './storage/index.js';
import { generateId } from '../utils/idGenerator.js';
import {
  collapseWhitespace,
  extractDomainKey,
  extractGoogleMapsPlaceId,
  normalizeBusinessNameCore,
  normalizeBusinessNameExact,
  normalizeCityKey,
  normalizeEmail,
  normalizeGoogleMapsUrl,
  normalizeKey,
  normalizePhone,
  normalizePhoneDigits,
  normalizeUrlForComparison,
  normalizeWebsiteKey,
  stringSimilarity,
} from '../utils/normalize.js';
import {
  DEFAULT_LEAD_SOURCES,
  PRIORITY_RANK,
  SOURCE_PLATFORMS,
  canonicalizePriority,
  canonicalizeStatus,
} from '../config/constants.js';
import { resolveCountryMetadata } from '../config/countryCatalog.js';
import { runExclusive } from '../utils/fileQueue.js';
import { allocateLeadSerialNumber } from './serialNumberService.js';
import { ensureCountryExists } from './countryService.js';
import { ensureCategoryExists } from './categoryService.js';
import {
  completeOpenAutoFollowupsForLead,
  createFollowup,
  deleteFollowupsByLeadId,
  extractDateOnly,
  getOpenAutoFollowupsForLead,
} from './followupService.js';
import {
  AUTO_FOLLOWUP_SOURCE,
  addDaysToIso,
  buildInitialContactTracking,
  computeContactTrackingState,
  getFollowupIntervalDays,
  getLocalDateString,
  getPersistedMessageCount,
  getStageKey,
  getStageLabel,
  normalizeContactStatusFilter,
  parseSentAtTimestamp,
} from './contactTrackingService.js';
import { logActivity } from './activityLogService.js';

function createAppError(message, statusCode = 400, code = 'VALIDATION_ERROR', details) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  if (details !== undefined) error.details = details;
  return error;
}

function inferSourcePlatform(lead) {
  if (lead.sourcePlatform) return lead.sourcePlatform;
  const src = String(lead.source || '').trim().toLowerCase();
  if (src === 'google maps' || src === 'google_maps') return SOURCE_PLATFORMS.GOOGLE_MAPS;
  if (src === 'facebook') return SOURCE_PLATFORMS.FACEBOOK;
  if (src === 'linkedin') return SOURCE_PLATFORMS.LINKEDIN;
  if (src === 'instagram') return SOURCE_PLATFORMS.INSTAGRAM;
  if (src === 'google search') return SOURCE_PLATFORMS.GOOGLE_SEARCH;
  if (src === 'website') return SOURCE_PLATFORMS.WEBSITE;
  if (src === 'import') return SOURCE_PLATFORMS.IMPORT;
  return SOURCE_PLATFORMS.MANUAL;
}

function hydrateLead(lead, countriesById, categoriesById) {
  const country = lead.countryId ? countriesById.get(lead.countryId) : null;
  const category = lead.categoryId ? categoriesById.get(lead.categoryId) : null;
  const businessName = lead.businessName || lead.companyName || '';
  const contactPerson = lead.contactPerson || lead.contactName || '';
  const status = canonicalizeStatus(lead.status, 'New Lead') || 'New Lead';
  const priority = canonicalizePriority(lead.priority, 'Medium') || 'Medium';
  const sourcePlatform = inferSourcePlatform(lead);

  return {
    ...lead,
    serialNumber: lead.serialNumber || '',
    businessName,
    companyName: businessName, // backwards compatibility for Phase 1 consumers
    contactPerson,
    contactName: contactPerson,
    contactPosition: lead.contactPosition || '',
    decisionMaker: lead.decisionMaker || '',
    decisionMakerContact: lead.decisionMakerContact || '',
    description: lead.description || '',
    state: lead.state || '',
    city: lead.city || '',
    address: lead.address || '',
    website: lead.website || '',
    facebookUrl: lead.facebookUrl || '',
    instagramUrl: lead.instagramUrl || '',
    linkedinUrl: lead.linkedinUrl || '',
    email: lead.email || '',
    phone: lead.phone || '',
    whatsapp: lead.whatsapp || '',
    countryName: country ? country.name : lead.countryName || '',
    countryISO2: lead.countryISO2 || country?.code || '',
    callingCode: lead.callingCode || country?.callingCode || '',
    categoryName: category ? category.name : lead.categoryName || '',
    status,
    priority,
    source: lead.source || 'Manual',
    sourcePlatform,
    sourceUrl: lead.sourceUrl || '',
    assignedTo: lead.assignedTo || '',
    dateFound: extractDateOnly(lead.dateFound),
    firstContactDate: extractDateOnly(lead.firstContactDate),
    lastContactDate: extractDateOnly(lead.lastContactDate),
    nextFollowupDate: extractDateOnly(lead.nextFollowupDate),
    nextAction: lead.nextAction || '',
    notes: lead.notes || '',
    websiteAnalysis:
      lead.websiteAnalysis && typeof lead.websiteAnalysis === 'object'
        ? lead.websiteAnalysis
        : {},
    identifiedProblems: Array.isArray(lead.identifiedProblems)
      ? lead.identifiedProblems
      : [],
    potentialServices: Array.isArray(lead.potentialServices)
      ? lead.potentialServices
      : [],
    opportunity:
      lead.opportunity && typeof lead.opportunity === 'object' ? lead.opportunity : {},
    platformData:
      lead.platformData && typeof lead.platformData === 'object' ? lead.platformData : {},
    contactHistory: Array.isArray(lead.contactHistory) ? lead.contactHistory : [],
    contactTracking: computeContactTrackingState(lead),
  };
}

function compareLeads(a, b, sortBy, sortDir) {
  const direction = sortDir === 'asc' ? 1 : -1;
  switch (sortBy) {
    case 'serialNumber':
      return String(a.serialNumber || '').localeCompare(String(b.serialNumber || ''), undefined, {
        numeric: true,
      }) * direction;
    case 'businessName':
      return a.businessName.localeCompare(b.businessName) * direction;
    case 'status':
      return a.status.localeCompare(b.status) * direction;
    case 'priority':
      return ((PRIORITY_RANK[a.priority] || 0) - (PRIORITY_RANK[b.priority] || 0)) * direction;
    case 'nextFollowupDate': {
      const av = a.nextFollowupDate || '9999-12-31';
      const bv = b.nextFollowupDate || '9999-12-31';
      return av.localeCompare(bv) * direction;
    }
    case 'updatedAt':
      return (
        (new Date(a.updatedAt || 0).getTime() - new Date(b.updatedAt || 0).getTime()) *
        direction
      );
    case 'createdAt':
    default:
      return (
        (new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()) *
        direction
      );
  }
}

export async function listLeads({
  search = '',
  countryId = '',
  categoryId = '',
  status = '',
  contactStatus = '',
  priority = '',
  source = '',
  sourcePlatform = '',
  followupDate = '',
  createdFrom = '',
  createdTo = '',
  sortBy = 'createdAt',
  sortDir = 'desc',
  page = 1,
  limit = 10,
} = {}) {
  const storage = getStorageRepository();
  const [leads, countries, categories] = await Promise.all([
    storage.list('leads'),
    storage.list('countries'),
    storage.list('categories'),
  ]);

  const countriesById = new Map(countries.map((c) => [c.id, c]));
  const categoriesById = new Map(categories.map((c) => [c.id, c]));

  const hydrated = leads.map((lead) => hydrateLead(lead, countriesById, categoriesById));

  // Build live list of available lead sources for filter dropdowns
  const sourceSet = new Set(DEFAULT_LEAD_SOURCES);
  for (const lead of hydrated) {
    if (lead.source) sourceSet.add(lead.source);
  }

  const query = collapseWhitespace(search).toLowerCase();
  const normalizedStatusFilter = status ? canonicalizeStatus(status, null) || status : '';
  const normalizedPriorityFilter = priority
    ? canonicalizePriority(priority, null) || priority
    : '';
  const normalizedSourceFilter = collapseWhitespace(source).toLowerCase();
  const normalizedPlatformFilter = collapseWhitespace(sourcePlatform).toLowerCase();

  const normalizedContactStatusFilter = normalizeContactStatusFilter(contactStatus);

  const filtered = hydrated
    .filter((lead) => {
      if (countryId && lead.countryId !== countryId) return false;
      if (categoryId && lead.categoryId !== categoryId) return false;
      if (normalizedStatusFilter && lead.status !== normalizedStatusFilter) return false;
      if (
        normalizedContactStatusFilter &&
        lead.contactTracking?.status !== normalizedContactStatusFilter
      ) {
        return false;
      }
      if (normalizedPriorityFilter && lead.priority !== normalizedPriorityFilter) return false;
      if (
        normalizedSourceFilter &&
        lead.source.toLowerCase() !== normalizedSourceFilter
      ) {
        return false;
      }
      if (
        normalizedPlatformFilter &&
        lead.sourcePlatform.toLowerCase() !== normalizedPlatformFilter
      ) {
        return false;
      }
      if (followupDate && lead.nextFollowupDate !== followupDate) return false;

      const createdDate = extractDateOnly(lead.createdAt);
      if (createdFrom && createdDate && createdDate < createdFrom) return false;
      if (createdTo && createdDate && createdDate > createdTo) return false;

      if (!query) return true;
      return [
        lead.serialNumber,
        lead.businessName,
        lead.email,
        lead.phone,
        lead.whatsapp,
        lead.website,
        lead.sourceUrl,
        lead.city,
        lead.state,
        lead.contactPerson,
        lead.decisionMaker,
        lead.countryName,
        lead.countryISO2,
        lead.callingCode,
        lead.categoryName,
        lead.source,
        lead.assignedTo,
      ]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(query));
    })
    .sort((a, b) => compareLeads(a, b, sortBy, sortDir));

  const total = filtered.length;
  const sources = Array.from(sourceSet).sort((a, b) => a.localeCompare(b));

  if (String(limit).toLowerCase() === 'all') {
    return {
      data: filtered,
      total,
      page: 1,
      limit: total || 1,
      totalPages: 1,
      sources,
    };
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 100);
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));
  const safePage = Math.min(Math.max(Number(page) || 1, 1), totalPages);
  const offset = (safePage - 1) * safeLimit;
  const paged = filtered.slice(offset, offset + safeLimit);

  return {
    data: paged,
    total,
    page: safePage,
    limit: safeLimit,
    totalPages,
    sources,
  };
}

export async function getLeadById(id) {
  const storage = getStorageRepository();
  const lead = await storage.getById('leads', id);
  if (!lead) return null;

  const [country, category] = await Promise.all([
    lead.countryId ? storage.getById('countries', lead.countryId) : null,
    lead.categoryId ? storage.getById('categories', lead.categoryId) : null,
  ]);

  const countriesById = new Map(country ? [[country.id, country]] : []);
  const categoriesById = new Map(category ? [[category.id, category]] : []);
  const hydrated = hydrateLead(lead, countriesById, categoriesById);

  return {
    ...hydrated,
    contactHistory: [...hydrated.contactHistory].sort((a, b) => {
      const dateDiff = (b.contactDate || '').localeCompare(a.contactDate || '');
      if (dateDiff !== 0) return dateDiff;
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    }),
  };
}

/**
 * Checks for existing leads matching source URL, business name, website,
 * phone/WhatsApp, Facebook URL, or email. Returns all matches with the
 * exact fields that triggered each match.
 */
export async function findDuplicateLeads({
  sourceUrl = '',
  businessName = '',
  companyName = '',
  website = '',
  phone = '',
  whatsapp = '',
  email = '',
  facebookUrl = '',
  excludeId = '',
} = {}) {
  const storage = getStorageRepository();
  const [leads, countries] = await Promise.all([
    storage.list('leads'),
    storage.list('countries'),
  ]);
  const countriesById = new Map(countries.map((c) => [c.id, c]));

  const normSourceUrl = normalizeUrlForComparison(sourceUrl);
  const normFbUrl = normalizeUrlForComparison(facebookUrl);
  const normWebsite = normalizeWebsiteKey(website);
  const normEmail = normalizeEmail(email);
  const normPhone = normalizePhone(phone);
  const normWhatsapp = normalizePhone(whatsapp);
  const normBusiness = normalizeKey(businessName || companyName);

  const matches = [];

  for (const lead of leads) {
    if (excludeId && lead.id === excludeId) continue;

    const matchedFields = [];
    const leadSourceUrl = normalizeUrlForComparison(
      lead.sourceUrl || lead.platformData?.listingUrl || lead.platformData?.pageUrl || ''
    );
    const leadFbUrl = normalizeUrlForComparison(
      lead.facebookUrl || lead.platformData?.pageUrl || ''
    );
    const leadWebsite = normalizeWebsiteKey(lead.website);
    const leadEmail = normalizeEmail(lead.email);
    const leadPhone = normalizePhone(lead.phone);
    const leadWhatsapp = normalizePhone(lead.whatsapp);
    const leadBusiness = normalizeKey(lead.businessName || lead.companyName);

    if (
      normSourceUrl &&
      ((leadSourceUrl && leadSourceUrl === normSourceUrl) ||
        (leadFbUrl && leadFbUrl === normSourceUrl))
    ) {
      matchedFields.push('Source URL');
    } else if (
      normFbUrl &&
      ((leadFbUrl && leadFbUrl === normFbUrl) ||
        (leadSourceUrl && leadSourceUrl === normFbUrl))
    ) {
      matchedFields.push('Facebook Page URL');
    }

    if (normBusiness && leadBusiness && leadBusiness === normBusiness) {
      matchedFields.push('Business Name');
    }

    if (normWebsite && leadWebsite && leadWebsite === normWebsite) {
      matchedFields.push('Website');
    }

    if (normPhone && normPhone.length >= 7) {
      if ((leadPhone && leadPhone === normPhone) || (leadWhatsapp && leadWhatsapp === normPhone)) {
        matchedFields.push('Phone Number');
      }
    } else if (normWhatsapp && normWhatsapp.length >= 7) {
      if (
        (leadWhatsapp && leadWhatsapp === normWhatsapp) ||
        (leadPhone && leadPhone === normWhatsapp)
      ) {
        matchedFields.push('WhatsApp Number');
      }
    }

    if (normEmail && leadEmail && leadEmail === normEmail) {
      matchedFields.push('Email');
    }

    if (matchedFields.length > 0) {
      const country = lead.countryId ? countriesById.get(lead.countryId) : null;
      matches.push({
        id: lead.id,
        businessName: lead.businessName || lead.companyName || '',
        source: lead.source || 'Manual',
        sourcePlatform: inferSourcePlatform(lead),
        sourceUrl: lead.sourceUrl || lead.platformData?.listingUrl || lead.platformData?.pageUrl || '',
        countryName: country ? country.name : lead.countryName || '',
        city: lead.city || '',
        phone: lead.phone || '',
        email: lead.email || '',
        website: lead.website || '',
        status: canonicalizeStatus(lead.status, 'New Lead') || 'New Lead',
        matchedFields,
        createdAt: lead.createdAt || '',
      });
    }
  }

  return matches;
}

function formatMatchSummary(lead, countriesById, { matchCategory, confidence, matchingReasons, similarityScore }) {
  const country = lead.countryId ? countriesById.get(lead.countryId) : null;
  return {
    id: lead.id,
    serialNumber: lead.serialNumber || '',
    businessName: lead.businessName || lead.companyName || '',
    countryName: country ? country.name : lead.countryName || '',
    countryISO2: lead.countryISO2 || country?.code || '',
    callingCode: lead.callingCode || country?.callingCode || '',
    city: lead.city || '',
    status: canonicalizeStatus(lead.status, 'New Lead') || 'New Lead',
    priority: canonicalizePriority(lead.priority, 'Medium') || 'Medium',
    website: lead.website || '',
    phone: lead.phone || '',
    email: lead.email || '',
    source: lead.source || 'Manual',
    sourcePlatform: inferSourcePlatform(lead),
    sourceUrl: lead.sourceUrl || lead.platformData?.listingUrl || lead.platformData?.pageUrl || '',
    googleMapsUrl:
      lead.platformData?.listingUrl ||
      (inferSourcePlatform(lead) === SOURCE_PLATFORMS.GOOGLE_MAPS ? lead.sourceUrl || '' : ''),
    googleMapsPlaceId: lead.platformData?.placeId || '',
    createdAt: lead.createdAt || '',
    lastContactDate: extractDateOnly(lead.lastContactDate),
    matchCategory,
    confidence,
    similarityScore: similarityScore !== undefined ? Number(similarityScore.toFixed(2)) : null,
    matchingReasons,
    matchedFields: matchingReasons, // backward compatibility
  };
}

function getCanonicalLeadCountry(lead, countriesById) {
  const linked = lead.countryId ? countriesById.get(lead.countryId) : null;
  const resolved = resolveCountryMetadata({
    countryName: lead.countryName || linked?.name || '',
    countryISO2: lead.countryISO2 || linked?.code || '',
  });
  return {
    iso2: resolved.countryISO2,
    normalizedName: normalizeKey(resolved.countryName || lead.countryName || linked?.name || ''),
  };
}

function isSameCountry(a, b) {
  if (a.iso2 && b.iso2) return a.iso2 === b.iso2;
  if (a.normalizedName && b.normalizedName) return a.normalizedName === b.normalizedName;
  return false;
}

/**
 * Google Maps duplicate detection engine (searches across ALL saved leads regardless
 * of source platform so cross-source duplicates are also caught).
 *
 * Strong matches (exactMatch, high confidence):
 * - Normalized business name + same city + same country
 * - Normalized phone number (digits match)
 * - Normalized website domain
 * - Google Maps Place ID
 * - Normalized Google Maps URL
 *
 * Possible matches (possibleMatches, medium confidence):
 * - Similar/fuzzy business name in the SAME city AND country (minor typos,
 *   casing/punctuation/spacing variations, stripped common legal/industry suffixes).
 * - Same business name in a DIFFERENT city or country is NOT treated as an exact match.
 */
export async function checkLeadDuplicates(
  {
    businessName = '',
    companyName = '',
    country = '',
    countryName = '',
    countryISO2 = '',
    city = '',
    phone = '',
    website = '',
    googleMapsPlaceId = '',
    googleMapsUrl = '',
    sourceUrl = '',
    excludeLeadId = '',
    excludeId = '',
  } = {},
  { logCheck = false } = {}
) {
  const storage = getStorageRepository();
  const [leads, countries] = await Promise.all([
    storage.list('leads'),
    storage.list('countries'),
  ]);
  const countriesById = new Map(countries.map((c) => [c.id, c]));

  const inputNameRaw = collapseWhitespace(businessName || companyName);
  const inputNameExact = normalizeBusinessNameExact(inputNameRaw);
  const inputNameCore = normalizeBusinessNameCore(inputNameRaw);
  const inputCityKey = normalizeCityKey(city);
  const inputCountryMeta = resolveCountryMetadata({
    country: country || countryName,
    countryISO2,
  });
  const inputCountryKey = {
    iso2: inputCountryMeta.countryISO2,
    normalizedName: normalizeKey(inputCountryMeta.countryName || country || countryName),
  };

  const inputPhoneDigits = normalizePhoneDigits(phone);
  const inputDomain = extractDomainKey(website);
  const inputMapsUrlRaw = googleMapsUrl || sourceUrl || '';
  const inputMapsUrl = normalizeGoogleMapsUrl(inputMapsUrlRaw);
  const inputPlaceId = extractGoogleMapsPlaceId(googleMapsPlaceId, inputMapsUrlRaw);
  const skipId = excludeLeadId || excludeId || '';

  const exactMatch = [];
  const possibleMatches = [];
  const allReasons = new Set();

  for (const lead of leads) {
    if (skipId && lead.id === skipId) continue;

    const strongReasons = [];
    const possibleReasons = [];
    let bestSimilarity = null;

    const leadNameRaw = lead.businessName || lead.companyName || '';
    const leadNameExact = normalizeBusinessNameExact(leadNameRaw);
    const leadNameCore = normalizeBusinessNameCore(leadNameRaw);
    const leadCityKey = normalizeCityKey(lead.city);
    const leadCountryKey = getCanonicalLeadCountry(lead, countriesById);

    const sameCountry = isSameCountry(inputCountryKey, leadCountryKey);
    const sameCity = Boolean(inputCityKey && leadCityKey && inputCityKey === leadCityKey);
    const sameLocation = sameCountry && sameCity;

    // 1. Strong: normalized Business Name + City + Country
    if (inputNameExact && leadNameExact && inputNameExact === leadNameExact && sameLocation) {
      strongReasons.push('Exact Business Name, City & Country');
    }

    // 2. Strong: normalized Phone (digits comparison)
    if (inputPhoneDigits.length >= 7) {
      const leadPhoneDigits = normalizePhoneDigits(lead.phone);
      const leadWaDigits = normalizePhoneDigits(lead.whatsapp);
      if (
        (leadPhoneDigits && leadPhoneDigits === inputPhoneDigits) ||
        (leadWaDigits && leadWaDigits === inputPhoneDigits)
      ) {
        strongReasons.push('Phone Number');
      }
    }

    // 3. Strong: normalized Website Domain
    if (inputDomain) {
      const leadDomain = extractDomainKey(lead.website);
      if (leadDomain && leadDomain === inputDomain) {
        strongReasons.push('Website Domain');
      }
    }

    // 4. Strong: Google Maps Place ID
    const leadMapsUrlRaw = lead.platformData?.listingUrl || lead.sourceUrl || '';
    const leadPlaceId = extractGoogleMapsPlaceId(lead.platformData?.placeId, leadMapsUrlRaw);
    if (inputPlaceId && leadPlaceId && inputPlaceId === leadPlaceId) {
      strongReasons.push('Google Maps Place ID');
    }

    // 5. Strong: normalized Google Maps Listing URL
    if (inputMapsUrl) {
      const leadMapsUrl = normalizeGoogleMapsUrl(leadMapsUrlRaw);
      if (leadMapsUrl && leadMapsUrl === inputMapsUrl) {
        strongReasons.push('Google Maps URL');
      }
    }

    // 6. Possible: similar business name strictly within SAME city & country
    if (strongReasons.length === 0 && sameLocation && inputNameExact && leadNameExact) {
      if (inputNameCore && leadNameCore && inputNameCore === leadNameCore) {
        possibleReasons.push('Similar Business Name (same city & country)');
        bestSimilarity = 0.92;
      } else {
        const exactSim = stringSimilarity(inputNameExact, leadNameExact);
        const coreSim =
          inputNameCore && leadNameCore ? stringSimilarity(inputNameCore, leadNameCore) : 0;
        const score = Math.max(exactSim, coreSim);
        // Substring check for short/multi-word brand variants in the same city & country
        const containsMatch =
          inputNameCore.length >= 4 &&
          leadNameCore.length >= 4 &&
          (inputNameCore.includes(leadNameCore) || leadNameCore.includes(inputNameCore));
        if (score >= 0.72 || containsMatch) {
          possibleReasons.push(
            containsMatch && score < 0.72
              ? 'Matching Business Brand Name (same city & country)'
              : 'Similar Business Name Spelling (same city & country)'
          );
          bestSimilarity = Math.max(score, containsMatch ? 0.78 : score);
        }
      }
    }

    if (strongReasons.length > 0) {
      strongReasons.forEach((r) => allReasons.add(r));
      exactMatch.push(
        formatMatchSummary(lead, countriesById, {
          matchCategory: 'exact',
          confidence: 'high',
          matchingReasons: strongReasons,
          similarityScore: 1,
        })
      );
    } else if (possibleReasons.length > 0) {
      possibleReasons.forEach((r) => allReasons.add(r));
      possibleMatches.push(
        formatMatchSummary(lead, countriesById, {
          matchCategory: 'possible',
          confidence: 'medium',
          matchingReasons: possibleReasons,
          similarityScore: bestSimilarity,
        })
      );
    }
  }

  possibleMatches.sort((a, b) => (b.similarityScore || 0) - (a.similarityScore || 0));

  const duplicateFound = exactMatch.length > 0 || possibleMatches.length > 0;
  const matchingReasons = Array.from(allReasons);

  if (logCheck) {
    const querySummary = [
      inputNameRaw || 'Unknown',
      collapseWhitespace(city),
      inputCountryMeta.countryName || countryISO2,
    ]
      .filter(Boolean)
      .join(', ');

    await logActivity({
      action: 'lead.duplicate_check_performed',
      entityType: 'lead',
      entityId: 'google_maps_precheck',
      summary: `Duplicate check performed for "${querySummary}" (${exactMatch.length} exact, ${possibleMatches.length} possible).`,
      metadata: {
        sourcePlatform: SOURCE_PLATFORMS.GOOGLE_MAPS,
        countryISO2: inputCountryMeta.countryISO2,
        exactCount: exactMatch.length,
        possibleCount: possibleMatches.length,
      },
    });

    if (exactMatch.length > 0) {
      await logActivity({
        action: 'lead.exact_duplicate_detected',
        entityType: 'lead',
        entityId: exactMatch[0].id,
        summary: `Exact duplicate detected for "${inputNameRaw}" matching ${exactMatch
          .map((m) => m.serialNumber || m.businessName)
          .join(', ')}.`,
        metadata: {
          reasons: matchingReasons,
          matchedLeadIds: exactMatch.map((m) => m.id),
          matchedSerials: exactMatch.map((m) => m.serialNumber).filter(Boolean),
        },
      });
    } else if (possibleMatches.length > 0) {
      await logActivity({
        action: 'lead.possible_duplicate_detected',
        entityType: 'lead',
        entityId: possibleMatches[0].id,
        summary: `Possible duplicate(s) detected for "${inputNameRaw}" (${possibleMatches.length} match${possibleMatches.length === 1 ? '' : 'es'}).`,
        metadata: {
          reasons: matchingReasons,
          matchedLeadIds: possibleMatches.map((m) => m.id),
          matchedSerials: possibleMatches.map((m) => m.serialNumber).filter(Boolean),
        },
      });
    }
  }

  return {
    duplicateFound,
    exactMatch,
    possibleMatches,
    matchingReasons,
    // Compatibility fields for existing callers
    hasDuplicates: duplicateFound,
    count: exactMatch.length + possibleMatches.length,
    duplicates: [...exactMatch, ...possibleMatches],
  };
}

export async function findDuplicateLead(criteria) {
  const matches = await findDuplicateLeads(criteria);
  return matches[0] || null;
}

/**
 * Core lead creation pipeline shared by UI forms, Data Entry modules
 * (Google Maps, Facebook, etc.), and Excel/CSV/PDF imports.
 * Automatically checks and registers country and business category safely.
 * For Google Maps leads: enforces backend duplicate re-check, atomic unique
 * Lead Serial Number assignment, and duplicate override activity logging.
 */
export async function createLead(
  payload,
  { source = 'Manual', allowDuplicate = false, duplicateOverrideReason = '' } = {}
) {
  const storage = getStorageRepository();
  const businessName = collapseWhitespace(payload.businessName || payload.companyName);
  const sourcePlatform = payload.sourcePlatform || inferSourcePlatform(payload);
  const isGoogleMaps = sourcePlatform === SOURCE_PLATFORMS.GOOGLE_MAPS;

  const executeCreation = async () => {
    let overrideMatches = null;

    if (isGoogleMaps) {
      const checkResult = await checkLeadDuplicates(
        {
          businessName,
          country: payload.country,
          countryISO2: payload.countryISO2,
          city: payload.city,
          phone: payload.phone,
          website: payload.website,
          googleMapsPlaceId: payload.platformData?.placeId || payload.googleMapsPlaceId || '',
          googleMapsUrl: payload.platformData?.listingUrl || payload.sourceUrl || '',
          sourceUrl: payload.sourceUrl || '',
        },
        { logCheck: false }
      );

      if (checkResult.duplicateFound) {
        if (!allowDuplicate) {
          const primary = checkResult.exactMatch[0] || checkResult.possibleMatches[0];
          const label = checkResult.exactMatch.length > 0 ? 'Exact duplicate' : 'Possible duplicate';
          await logActivity({
            action:
              checkResult.exactMatch.length > 0
                ? 'lead.exact_duplicate_detected'
                : 'lead.possible_duplicate_detected',
            entityType: 'lead',
            entityId: primary.id,
            summary: `Save blocked (${label.toLowerCase()}) for "${businessName}" matching "${primary.businessName}"${primary.serialNumber ? ` [${primary.serialNumber}]` : ''}.`,
            metadata: {
              sourcePlatform: SOURCE_PLATFORMS.GOOGLE_MAPS,
              reasons: checkResult.matchingReasons,
              matchedLeadIds: [...checkResult.exactMatch, ...checkResult.possibleMatches].map((m) => m.id),
            },
          });

          throw createAppError(
            `${label} lead found: "${primary.businessName}"${primary.serialNumber ? ` (${primary.serialNumber})` : ''} — matched ${primary.matchingReasons.join(', ')}.`,
            409,
            'DUPLICATE_LEAD',
            {
              duplicateFound: true,
              exactMatch: checkResult.exactMatch,
              possibleMatches: checkResult.possibleMatches,
              matchingReasons: checkResult.matchingReasons,
              duplicates: [...checkResult.exactMatch, ...checkResult.possibleMatches],
            }
          );
        }
        overrideMatches = checkResult;
      }
    } else if (!allowDuplicate) {
      const duplicates = await findDuplicateLeads({
        sourceUrl: payload.sourceUrl,
        businessName,
        website: payload.website,
        phone: payload.phone,
        whatsapp: payload.whatsapp,
        email: payload.email,
        facebookUrl: payload.facebookUrl,
      });
      if (duplicates.length > 0) {
        const primary = duplicates[0];
        throw createAppError(
          `Possible duplicate lead found: "${primary.businessName}" (matched ${primary.matchedFields.join(', ')}).`,
          409,
          'DUPLICATE_LEAD',
          { duplicates }
        );
      }
    }

    const countryMeta = resolveCountryMetadata({
      country: payload.country,
      countryISO2: payload.countryISO2,
    });
    const canonicalCountryInput = countryMeta.countryName || payload.country;

    const [countryResult, categoryResult] = await Promise.all([
      canonicalCountryInput
        ? ensureCountryExists(canonicalCountryInput, {
            code: countryMeta.countryISO2,
            callingCode: countryMeta.callingCode,
            source: 'auto',
          })
        : Promise.resolve({ country: null, created: false }),
      payload.category
        ? ensureCategoryExists(payload.category, { source: 'auto' })
        : Promise.resolve({ category: null, created: false }),
    ]);

    // Assign backend-only unique Lead Serial Number strictly when creation is accepted
    let serialAssignment = null;
    if (isGoogleMaps) {
      serialAssignment = await allocateLeadSerialNumber({
        country: canonicalCountryInput,
        countryISO2: countryMeta.countryISO2,
      });
    }

    const now = new Date().toISOString();
    const resolvedSource = collapseWhitespace(
      payload.source ||
        (sourcePlatform === SOURCE_PLATFORMS.GOOGLE_MAPS
          ? 'Google Maps'
          : sourcePlatform === SOURCE_PLATFORMS.FACEBOOK
            ? 'Facebook'
            : source || 'Manual')
    );

    const leadRecord = {
      id: generateId('lead'),
      serialNumber: serialAssignment ? serialAssignment.serialNumber : '',
      businessName,
      companyName: businessName,
      countryId: countryResult.country ? countryResult.country.id : null,
      countryName:
        serialAssignment?.countryName ||
        (countryResult.country ? countryResult.country.name : countryMeta.countryName || ''),
      countryISO2:
        serialAssignment?.countryISO2 ||
        countryMeta.countryISO2 ||
        countryResult.country?.code ||
        '',
      callingCode:
        serialAssignment?.callingCode ||
        countryMeta.callingCode ||
        countryResult.country?.callingCode ||
        '',
      categoryId: categoryResult.category ? categoryResult.category.id : null,
      categoryName: categoryResult.category ? categoryResult.category.name : '',
      state: collapseWhitespace(payload.state),
      city: collapseWhitespace(payload.city),
      address: collapseWhitespace(payload.address),
      description: collapseWhitespace(payload.description),
      website: collapseWhitespace(payload.website),
      facebookUrl: collapseWhitespace(payload.facebookUrl),
      instagramUrl: collapseWhitespace(payload.instagramUrl),
      linkedinUrl: collapseWhitespace(payload.linkedinUrl),
      email: normalizeEmail(payload.email),
      phone: collapseWhitespace(payload.phone),
      whatsapp: collapseWhitespace(payload.whatsapp),
      contactPerson: collapseWhitespace(payload.contactPerson || payload.contactName),
      contactPosition: collapseWhitespace(payload.contactPosition),
      decisionMaker: collapseWhitespace(payload.decisionMaker),
      decisionMakerContact: collapseWhitespace(payload.decisionMakerContact),
      source: resolvedSource,
      sourcePlatform,
      sourceUrl: collapseWhitespace(payload.sourceUrl),
      status: canonicalizeStatus(payload.status, 'New Lead') || 'New Lead',
      priority: canonicalizePriority(payload.priority, 'Medium') || 'Medium',
      assignedTo: collapseWhitespace(payload.assignedTo),
      dateFound: extractDateOnly(payload.dateFound) || now.slice(0, 10),
      firstContactDate: extractDateOnly(payload.firstContactDate),
      lastContactDate: extractDateOnly(payload.lastContactDate || payload.firstContactDate),
      nextFollowupDate: extractDateOnly(payload.nextFollowupDate),
      nextAction: collapseWhitespace(payload.nextAction),
      notes: collapseWhitespace(payload.notes),
      websiteAnalysis:
        payload.websiteAnalysis && typeof payload.websiteAnalysis === 'object'
          ? payload.websiteAnalysis
          : {},
      identifiedProblems: Array.isArray(payload.identifiedProblems)
        ? payload.identifiedProblems
        : [],
      potentialServices: Array.isArray(payload.potentialServices)
        ? payload.potentialServices
        : [],
      opportunity:
        payload.opportunity && typeof payload.opportunity === 'object'
          ? payload.opportunity
          : {},
      platformData:
        payload.platformData && typeof payload.platformData === 'object'
          ? payload.platformData
          : {},
      contactHistory: [],
      contactTracking: buildInitialContactTracking(),
      importBatchId: payload.importBatchId || null,
      createdAt: now,
      updatedAt: now,
    };

    await storage.create('leads', leadRecord);

    // Sync initial follow-up date into followups.json so Follow-ups stays unified
    if (leadRecord.nextFollowupDate) {
      await createFollowup({
        leadId: leadRecord.id,
        dueDate: leadRecord.nextFollowupDate,
        channel: sourcePlatform === SOURCE_PLATFORMS.FACEBOOK ? 'Messenger' : 'Phone',
        note:
          leadRecord.nextAction ||
          `Initial follow-up scheduled from ${leadRecord.source} entry.`,
        source: 'lead',
      });
    }

    if (overrideMatches) {
      const matchedRefs = [...overrideMatches.exactMatch, ...overrideMatches.possibleMatches]
        .map((m) => `${m.businessName}${m.serialNumber ? ` (${m.serialNumber})` : ''}`)
        .join(', ');
      await logActivity({
        action: 'lead.duplicate_override_created',
        entityType: 'lead',
        entityId: leadRecord.id,
        summary: `User continued despite duplicate warning and created "${leadRecord.businessName}"${
          leadRecord.serialNumber ? ` [${leadRecord.serialNumber}]` : ''
        }. Matched: ${matchedRefs}.${
          duplicateOverrideReason ? ` Reason: ${collapseWhitespace(duplicateOverrideReason)}` : ''
        }`,
        metadata: {
          serialNumber: leadRecord.serialNumber,
          duplicateOverrideReason: collapseWhitespace(duplicateOverrideReason),
          matchedLeadIds: [...overrideMatches.exactMatch, ...overrideMatches.possibleMatches].map(
            (m) => m.id
          ),
          matchedSerials: [...overrideMatches.exactMatch, ...overrideMatches.possibleMatches]
            .map((m) => m.serialNumber)
            .filter(Boolean),
          reasons: overrideMatches.matchingReasons,
        },
      });
    }

    await logActivity({
      action: source === 'import' ? 'lead.imported' : 'lead.created',
      entityType: 'lead',
      entityId: leadRecord.id,
      summary: `Added lead "${leadRecord.businessName}"${
        leadRecord.serialNumber ? ` [${leadRecord.serialNumber}]` : ''
      } via ${leadRecord.source}${
        [leadRecord.countryName, leadRecord.categoryName].filter(Boolean).length
          ? ` (${[leadRecord.countryName, leadRecord.categoryName].filter(Boolean).join(' · ')})`
          : ''
      }.`,
      metadata: {
        serialNumber: leadRecord.serialNumber || null,
        countryISO2: leadRecord.countryISO2 || null,
        callingCode: leadRecord.callingCode || null,
        sourcePlatform: leadRecord.sourcePlatform,
        countryAutoCreated: countryResult.created,
        categoryAutoCreated: categoryResult.created,
      },
    });

    return {
      lead: leadRecord,
      autoCreated: {
        country: countryResult.created ? countryResult.country : null,
        category: categoryResult.created ? categoryResult.category : null,
      },
    };
  };

  // Serialize Google Maps creations to eliminate race conditions between duplicate check,
  // serial number assignment, and write under concurrent submissions.
  return isGoogleMaps
    ? runExclusive('__leads_google_maps_create__', executeCreation)
    : executeCreation();
}

export async function updateLead(id, payload) {
  const storage = getStorageRepository();
  const existing = await storage.getById('leads', id);
  if (!existing) {
    throw createAppError('Lead not found.', 404, 'LEAD_NOT_FOUND');
  }

  let countryId = existing.countryId;
  let countryName = existing.countryName;
  let autoCountry = null;

  if (payload.country !== undefined) {
    if (collapseWhitespace(payload.country)) {
      const result = await ensureCountryExists(payload.country, {
        code: payload.countryISO2 || '',
        source: 'auto',
      });
      countryId = result.country.id;
      countryName = result.country.name;
      autoCountry = result.created ? result.country : null;
    } else {
      countryId = null;
      countryName = '';
    }
  }

  let categoryId = existing.categoryId;
  let categoryName = existing.categoryName;
  let autoCategory = null;

  if (payload.category !== undefined) {
    if (collapseWhitespace(payload.category)) {
      const result = await ensureCategoryExists(payload.category, { source: 'auto' });
      categoryId = result.category.id;
      categoryName = result.category.name;
      autoCategory = result.created ? result.category : null;
    } else {
      categoryId = null;
      categoryName = '';
    }
  }

  const nextStatus =
    payload.status !== undefined
      ? canonicalizeStatus(payload.status, existing.status || 'New Lead')
      : canonicalizeStatus(existing.status, 'New Lead');
  const nextPriority =
    payload.priority !== undefined
      ? canonicalizePriority(payload.priority, existing.priority || 'Medium')
      : canonicalizePriority(existing.priority, 'Medium');

  const updated = await storage.update('leads', id, (current) => {
    const nextBusinessName =
      payload.businessName !== undefined
        ? collapseWhitespace(payload.businessName)
        : current.businessName || current.companyName || '';
    const nextContactPerson =
      payload.contactPerson !== undefined
        ? collapseWhitespace(payload.contactPerson)
        : current.contactPerson || current.contactName || '';

    return {
      ...current,
      // Lead Serial Number is strictly immutable after creation
      serialNumber: current.serialNumber || '',
      businessName: nextBusinessName,
      companyName: nextBusinessName,
      contactPerson: nextContactPerson,
      contactName: nextContactPerson,
      contactPosition:
        payload.contactPosition !== undefined
          ? collapseWhitespace(payload.contactPosition)
          : current.contactPosition || '',
      decisionMaker:
        payload.decisionMaker !== undefined
          ? collapseWhitespace(payload.decisionMaker)
          : current.decisionMaker || '',
      decisionMakerContact:
        payload.decisionMakerContact !== undefined
          ? collapseWhitespace(payload.decisionMakerContact)
          : current.decisionMakerContact || '',
      description:
        payload.description !== undefined
          ? collapseWhitespace(payload.description)
          : current.description || '',
      state:
        payload.state !== undefined
          ? collapseWhitespace(payload.state)
          : current.state || '',
      city:
        payload.city !== undefined
          ? collapseWhitespace(payload.city)
          : current.city || '',
      address:
        payload.address !== undefined
          ? collapseWhitespace(payload.address)
          : current.address || '',
      website:
        payload.website !== undefined
          ? collapseWhitespace(payload.website)
          : current.website || '',
      facebookUrl:
        payload.facebookUrl !== undefined
          ? collapseWhitespace(payload.facebookUrl)
          : current.facebookUrl || '',
      instagramUrl:
        payload.instagramUrl !== undefined
          ? collapseWhitespace(payload.instagramUrl)
          : current.instagramUrl || '',
      linkedinUrl:
        payload.linkedinUrl !== undefined
          ? collapseWhitespace(payload.linkedinUrl)
          : current.linkedinUrl || '',
      email:
        payload.email !== undefined
          ? normalizeEmail(payload.email)
          : current.email || '',
      phone:
        payload.phone !== undefined
          ? collapseWhitespace(payload.phone)
          : current.phone || '',
      whatsapp:
        payload.whatsapp !== undefined
          ? collapseWhitespace(payload.whatsapp)
          : current.whatsapp || '',
      countryId,
      countryName,
      categoryId,
      categoryName,
      status: nextStatus,
      priority: nextPriority,
      source:
        payload.source !== undefined
          ? collapseWhitespace(payload.source)
          : current.source || 'Manual',
      sourcePlatform:
        payload.sourcePlatform !== undefined
          ? payload.sourcePlatform
          : inferSourcePlatform(current),
      sourceUrl:
        payload.sourceUrl !== undefined
          ? collapseWhitespace(payload.sourceUrl)
          : current.sourceUrl || '',
      assignedTo:
        payload.assignedTo !== undefined
          ? collapseWhitespace(payload.assignedTo)
          : current.assignedTo || '',
      dateFound:
        payload.dateFound !== undefined
          ? extractDateOnly(payload.dateFound)
          : extractDateOnly(current.dateFound),
      firstContactDate:
        payload.firstContactDate !== undefined
          ? extractDateOnly(payload.firstContactDate)
          : extractDateOnly(current.firstContactDate),
      lastContactDate:
        payload.lastContactDate !== undefined
          ? extractDateOnly(payload.lastContactDate)
          : extractDateOnly(current.lastContactDate),
      nextFollowupDate:
        payload.nextFollowupDate !== undefined
          ? extractDateOnly(payload.nextFollowupDate)
          : extractDateOnly(current.nextFollowupDate),
      nextAction:
        payload.nextAction !== undefined
          ? collapseWhitespace(payload.nextAction)
          : current.nextAction || '',
      notes:
        payload.notes !== undefined
          ? collapseWhitespace(payload.notes)
          : current.notes || '',
      websiteAnalysis:
        payload.websiteAnalysis !== undefined
          ? { ...(current.websiteAnalysis || {}), ...payload.websiteAnalysis }
          : current.websiteAnalysis || {},
      identifiedProblems:
        payload.identifiedProblems !== undefined
          ? payload.identifiedProblems
          : Array.isArray(current.identifiedProblems)
            ? current.identifiedProblems
            : [],
      potentialServices:
        payload.potentialServices !== undefined
          ? payload.potentialServices
          : Array.isArray(current.potentialServices)
            ? current.potentialServices
            : [],
      opportunity:
        payload.opportunity !== undefined
          ? { ...(current.opportunity || {}), ...payload.opportunity }
          : current.opportunity || {},
      platformData:
        payload.platformData !== undefined
          ? { ...(current.platformData || {}), ...payload.platformData }
          : current.platformData || {},
      updatedAt: new Date().toISOString(),
    };
  });

  // Update cached leadBusinessName on existing follow-ups when renamed
  const previousName = existing.businessName || existing.companyName || '';
  if (updated.businessName !== previousName) {
    const followups = await storage.list('followups', (f) => f.leadId === id);
    for (const f of followups) {
      await storage.update('followups', f.id, (current) => ({
        ...current,
        leadBusinessName: updated.businessName,
        leadCompanyName: updated.businessName,
      }));
    }
  }

  const changedSummary =
    payload.status !== undefined && Object.keys(payload).length === 1
      ? `Changed status of "${updated.businessName}" to ${updated.status}.`
      : payload.priority !== undefined && Object.keys(payload).length === 1
        ? `Changed priority of "${updated.businessName}" to ${updated.priority}.`
        : `Updated lead "${updated.businessName}".`;

  await logActivity({
    action: 'lead.updated',
    entityType: 'lead',
    entityId: id,
    summary: changedSummary,
  });

  return {
    lead: updated,
    autoCreated: {
      country: autoCountry,
      category: autoCategory,
    },
  };
}

export async function addContactHistoryEntry(leadId, entryData) {
  return runExclusive(`lead-contact-${leadId}`, async () => {
    const storage = getStorageRepository();
    const existing = await storage.getById('leads', leadId);
    if (!existing) {
      throw createAppError('Lead not found.', 404, 'LEAD_NOT_FOUND');
    }

    const nowDate = new Date();
    const now = nowDate.toISOString();
    const isSent = entryData.isSent === true || entryData.markedAsSent === true;
    const isDealCancelled = existing.contactTracking?.dealCancelled === true;
    const isTrackingActive = existing.contactTracking?.active !== false && !isDealCancelled;
    const sentAtIso = isSent
      ? parseSentAtTimestamp(entryData.sentAt, entryData.contactDate, nowDate)
      : entryData.sentAt || '';
    const entryContactDate =
      extractDateOnly(entryData.contactDate) ||
      (sentAtIso ? getLocalDateString(new Date(sentAtIso)) : getLocalDateString(nowDate));

    const summaryText = collapseWhitespace(
      entryData.outcome || entryData.messageSummary || entryData.messageContent
    );
    const channel = entryData.channel || entryData.method;

    let entry;
    let scheduledNextFollowupAt = '';
    let scheduledNextFollowupDate = '';
    let messageNumber = null;
    let stage = '';
    let stageLabel = '';
    let intervalDays = null;

    if (isSent) {
      const currentCount = getPersistedMessageCount(existing);
      messageNumber = currentCount + 1;
      intervalDays = getFollowupIntervalDays(messageNumber);
      stage = getStageKey(messageNumber);
      stageLabel = getStageLabel(messageNumber);

      if (isTrackingActive && intervalDays) {
        scheduledNextFollowupAt = addDaysToIso(sentAtIso, intervalDays);
        scheduledNextFollowupDate = scheduledNextFollowupAt
          ? getLocalDateString(new Date(scheduledNextFollowupAt))
          : '';
      }

      entry = {
        id: generateId('contactHistory'),
        contactDate: entryContactDate,
        sentAt: sentAtIso,
        method: channel,
        channel,
        outcome: summaryText,
        messageSummary: summaryText,
        messageContent: summaryText,
        notes: collapseWhitespace(entryData.notes),
        isSent: true,
        markedAsSent: true,
        messageNumber,
        stage,
        intervalDays,
        nextFollowupDate: scheduledNextFollowupDate,
        nextFollowupAt: scheduledNextFollowupAt || null,
        createdAt: now,
      };
    } else {
      entry = {
        id: generateId('contactHistory'),
        contactDate: entryContactDate,
        sentAt: sentAtIso || null,
        method: channel,
        channel,
        outcome: summaryText,
        messageSummary: summaryText,
        messageContent: summaryText,
        notes: collapseWhitespace(entryData.notes),
        isSent: false,
        markedAsSent: false,
        messageNumber: null,
        stage: '',
        intervalDays: null,
        nextFollowupDate: extractDateOnly(entryData.nextFollowupDate),
        nextFollowupAt: null,
        createdAt: now,
      };
    }

    await storage.update('leads', leadId, (current) => {
      const history = Array.isArray(current.contactHistory) ? current.contactHistory : [];
      const currentLast = extractDateOnly(current.lastContactDate);
      const nextLast =
        !currentLast || entry.contactDate >= currentLast ? entry.contactDate : currentLast;
      const currentFirst = extractDateOnly(current.firstContactDate);
      const nextFirst =
        !currentFirst || entry.contactDate < currentFirst ? entry.contactDate : currentFirst;

      if (isSent) {
        const prevTracking =
          current.contactTracking && typeof current.contactTracking === 'object'
            ? current.contactTracking
            : buildInitialContactTracking();
        const activeNow = prevTracking.active !== false;
        const cancelledNow = prevTracking.dealCancelled === true;
        const trackingOperational = activeNow && !cancelledNow;
        const nextTracking = {
          ...prevTracking,
          active: activeNow,
          dealCancelled: cancelledNow,
          status: cancelledNow
            ? 'DEAL CANCELLED'
            : activeNow
              ? 'CONTACTED'
              : 'INACTIVE',
          messageCount: messageNumber,
          stage,
          stageLabel,
          intervalDays,
          lastMessageAt: sentAtIso,
          lastMessageDate: entryContactDate,
          nextFollowupAt: trackingOperational ? scheduledNextFollowupAt || null : null,
          nextFollowupDate: trackingOperational ? scheduledNextFollowupDate : '',
        };

        return {
          ...current,
          firstContactDate: nextFirst,
          lastContactDate: nextLast,
          nextFollowupDate: trackingOperational
            ? scheduledNextFollowupDate
            : extractDateOnly(current.nextFollowupDate),
          contactTracking: nextTracking,
          contactHistory: [entry, ...history],
          updatedAt: now,
        };
      }

      const manualNextFollowup =
        entry.nextFollowupDate || extractDateOnly(current.nextFollowupDate);

      return {
        ...current,
        lastContactDate: nextLast,
        nextFollowupDate: manualNextFollowup,
        contactHistory: [entry, ...history],
        updatedAt: now,
      };
    });

    let createdFollowup = null;
    if (isSent && isTrackingActive && scheduledNextFollowupDate) {
      // Prevent duplicate automatic follow-ups: close any previous open auto reminder first
      await completeOpenAutoFollowupsForLead(leadId, 'superseded_by_sent_message');
      createdFollowup = await createFollowup({
        leadId,
        dueDate: scheduledNextFollowupDate,
        dueAt: scheduledNextFollowupAt,
        channel: entry.channel,
        note: `Auto Follow-up after Message #${messageNumber} (+${intervalDays}d): ${entry.outcome}${entry.notes ? ` — ${entry.notes}` : ''}`,
        source: AUTO_FOLLOWUP_SOURCE,
        autoTracking: true,
        messageNumber,
        stage,
        syncLeadNextDate: false,
      });
    } else if (!isSent && entry.nextFollowupDate) {
      createdFollowup = await createFollowup({
        leadId,
        dueDate: entry.nextFollowupDate,
        channel: entry.method,
        note: `${entry.outcome}${entry.notes ? ` — ${entry.notes}` : ''}`,
        source: 'contact-history',
        syncLeadNextDate: false,
      });
    }

    const hydratedLead = await getLeadById(leadId);

    await logActivity({
      action: isSent ? 'lead.message_sent_recorded' : 'lead.contact_logged',
      entityType: 'lead',
      entityId: leadId,
      summary: isSent
        ? `Recorded sent Message #${messageNumber} via ${entry.channel} for "${hydratedLead.businessName}"${
            isTrackingActive && scheduledNextFollowupDate
              ? ` (next follow-up: ${scheduledNextFollowupDate}, +${intervalDays}d)`
              : isDealCancelled
                ? ' (deal cancelled — no reminder scheduled)'
                : ' (lead inactive — no reminder scheduled)'
          }.`
        : `Logged ${entry.method} contact with "${hydratedLead.businessName}": ${entry.outcome}.`,
    });

    return { entry, lead: hydratedLead, followup: createdFollowup };
  });
}

export async function updateLeadContactTracking(
  leadId,
  { action, active, reason = '' } = {}
) {
  return runExclusive(`lead-contact-${leadId}`, async () => {
    const storage = getStorageRepository();
    const existing = await storage.getById('leads', leadId);
    if (!existing) {
      throw createAppError('Lead not found.', 404, 'LEAD_NOT_FOUND');
    }

    const nowDate = new Date();
    const now = nowDate.toISOString();
    const today = getLocalDateString(nowDate);
    const resolvedAction = action || (active === false ? 'inactive' : 'reactivate');
    const messageCount = getPersistedMessageCount(existing);
    const stage = getStageKey(messageCount);
    const stageLabel = getStageLabel(messageCount);
    const intervalDays = getFollowupIntervalDays(messageCount);

    let scheduledFollowup = null;
    let nextFollowupAt = null;
    let nextFollowupDate = '';

    // 1. Mark INACTIVE (independent of Deal Cancel)
    if (resolvedAction === 'inactive') {
      await storage.update('leads', leadId, (current) => {
        const prevTracking =
          current.contactTracking && typeof current.contactTracking === 'object'
            ? current.contactTracking
            : buildInitialContactTracking();
        const isCancelled = prevTracking.dealCancelled === true;
        return {
          ...current,
          contactTracking: {
            ...prevTracking,
            active: false,
            status: isCancelled ? 'DEAL CANCELLED' : 'INACTIVE',
            messageCount,
            stage,
            stageLabel,
            intervalDays,
            deactivatedAt: now,
          },
          updatedAt: now,
        };
      });

      const hydratedLead = await getLeadById(leadId);
      await logActivity({
        action: 'lead.contact_tracking_deactivated',
        entityType: 'lead',
        entityId: leadId,
        summary: `Marked contact tracking INACTIVE for "${hydratedLead.businessName}". Automatic reminders paused; history preserved.`,
      });
      return { lead: hydratedLead, followup: null };
    }

    // 2. DEAL CANCEL (independent of sales status Won/Lost and Inactive)
    if (resolvedAction === 'cancel_deal') {
      const cleanReason = collapseWhitespace(reason).slice(0, 500);
      await storage.update('leads', leadId, (current) => {
        const prevTracking =
          current.contactTracking && typeof current.contactTracking === 'object'
            ? current.contactTracking
            : buildInitialContactTracking();
        return {
          ...current,
          contactTracking: {
            ...prevTracking,
            dealCancelled: true,
            cancelledAt: now,
            cancellationReason: cleanReason,
            status: 'DEAL CANCELLED',
            messageCount,
            stage,
            stageLabel,
            intervalDays,
          },
          updatedAt: now,
        };
      });

      const hydratedLead = await getLeadById(leadId);
      await logActivity({
        action: 'lead.deal_cancelled',
        entityType: 'lead',
        entityId: leadId,
        summary: `Deal cancelled for "${hydratedLead.businessName}"${
          cleanReason ? ` — Reason: ${cleanReason}` : ''
        }. Automatic reminders stopped; lead and contact history preserved.`,
      });
      return { lead: hydratedLead, followup: null };
    }

    // 3. Reactivation (`reactivate` for Inactive only, `reactivate_deal` for Deal Cancel -> Active)
    const isDealReactivation = resolvedAction === 'reactivate_deal';
    const remainsCancelled =
      !isDealReactivation && existing.contactTracking?.dealCancelled === true;

    if (!remainsCancelled && messageCount >= 1) {
      const openAuto = await getOpenAutoFollowupsForLead(leadId);
      const futureOpen = openAuto.find((item) => extractDateOnly(item.dueDate) > today);

      if (futureOpen) {
        await completeOpenAutoFollowupsForLead(
          leadId,
          'deduplicated_on_reactivation',
          futureOpen.id
        );
        nextFollowupDate = extractDateOnly(futureOpen.dueDate);
        nextFollowupAt = futureOpen.dueAt || null;
        scheduledFollowup = futureOpen;
      } else {
        await completeOpenAutoFollowupsForLead(
          leadId,
          isDealReactivation
            ? 'restarted_on_deal_reactivation'
            : 'restarted_on_reactivation'
        );
        nextFollowupAt = addDaysToIso(now, intervalDays);
        nextFollowupDate = nextFollowupAt
          ? getLocalDateString(new Date(nextFollowupAt))
          : '';
        if (nextFollowupDate) {
          const lastEntry = (existing.contactHistory || []).find((e) => e && e.isSent);
          scheduledFollowup = await createFollowup({
            leadId,
            dueDate: nextFollowupDate,
            dueAt: nextFollowupAt,
            channel: lastEntry?.channel || lastEntry?.method || 'WhatsApp',
            note: `${
              isDealReactivation ? 'Deal reactivated' : 'Reactivated'
            } auto follow-up after Message #${messageCount} (+${intervalDays}d restart rule).`,
            source: AUTO_FOLLOWUP_SOURCE,
            autoTracking: true,
            messageNumber: messageCount,
            stage,
            syncLeadNextDate: false,
          });
        }
      }
    }

    await storage.update('leads', leadId, (current) => {
      const prevTracking =
        current.contactTracking && typeof current.contactTracking === 'object'
          ? current.contactTracking
          : buildInitialContactTracking();
      return {
        ...current,
        nextFollowupDate: remainsCancelled
          ? extractDateOnly(current.nextFollowupDate)
          : messageCount >= 1
            ? nextFollowupDate
            : '',
        contactTracking: {
          ...prevTracking,
          active: true,
          dealCancelled: remainsCancelled,
          cancelledAt: isDealReactivation ? null : prevTracking.cancelledAt || null,
          cancellationReason: isDealReactivation
            ? ''
            : prevTracking.cancellationReason || '',
          status: remainsCancelled
            ? 'DEAL CANCELLED'
            : messageCount >= 1
              ? 'CONTACTED'
              : 'NO CONTACT',
          messageCount,
          stage,
          stageLabel,
          intervalDays,
          nextFollowupAt: remainsCancelled
            ? prevTracking.nextFollowupAt || null
            : messageCount >= 1
              ? nextFollowupAt
              : null,
          nextFollowupDate: remainsCancelled
            ? prevTracking.nextFollowupDate || ''
            : messageCount >= 1
              ? nextFollowupDate
              : '',
          reactivatedAt: now,
        },
        updatedAt: now,
      };
    });

    const hydratedLead = await getLeadById(leadId);
    await logActivity({
      action: isDealReactivation
        ? 'lead.deal_reactivated'
        : 'lead.contact_tracking_reactivated',
      entityType: 'lead',
      entityId: leadId,
      summary: isDealReactivation
        ? `Deal reactivated for "${hydratedLead.businessName}"${
            nextFollowupDate
              ? ` (next follow-up: ${nextFollowupDate})`
              : ' (NO CONTACT — awaiting first sent message)'
          }.`
        : remainsCancelled
          ? `Set active flag on cancelled lead "${hydratedLead.businessName}". Deal remains CANCELLED until deal reactivation.`
          : `Reactivated contact tracking for "${hydratedLead.businessName}"${
              nextFollowupDate
                ? ` (next follow-up: ${nextFollowupDate})`
                : ' (NO CONTACT — awaiting first sent message)'
            }.`,
    });
    return { lead: hydratedLead, followup: scheduledFollowup };
  });
}

export async function setLeadContactTrackingActive(leadId, active) {
  return updateLeadContactTracking(leadId, {
    action: active ? 'reactivate' : 'inactive',
    active: Boolean(active),
  });
}

export async function deleteContactHistoryEntry(leadId, entryId) {
  const storage = getStorageRepository();
  const existing = await storage.getById('leads', leadId);
  if (!existing) {
    throw createAppError('Lead not found.', 404, 'LEAD_NOT_FOUND');
  }

  const history = Array.isArray(existing.contactHistory) ? existing.contactHistory : [];
  if (!history.some((item) => item.id === entryId)) {
    throw createAppError('Contact history entry not found.', 404, 'HISTORY_NOT_FOUND');
  }

  const updated = await storage.update('leads', leadId, (current) => ({
    ...current,
    contactHistory: (current.contactHistory || []).filter((item) => item.id !== entryId),
    updatedAt: new Date().toISOString(),
  }));

  return updated;
}

export async function deleteLead(id) {
  const storage = getStorageRepository();
  const removed = await storage.remove('leads', id);
  if (!removed) {
    throw createAppError('Lead not found.', 404, 'LEAD_NOT_FOUND');
  }

  const removedFollowups = await deleteFollowupsByLeadId(id);

  await logActivity({
    action: 'lead.deleted',
    entityType: 'lead',
    entityId: id,
    summary: `Deleted lead "${removed.businessName || removed.companyName}"${removedFollowups ? ` and ${removedFollowups} linked follow-up(s)` : ''}.`,
  });

  return { lead: removed, removedFollowups };
}

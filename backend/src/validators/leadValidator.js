import {
  ALLOWED_SOURCE_PLATFORMS,
  CONTACT_METHODS,
  FB_CONTENT_QUALITIES,
  FB_ENGAGEMENT_LEVELS,
  FB_PAGE_ACTIVITIES,
  FB_POSTING_FREQUENCIES,
  LEAD_PRIORITIES,
  LEAD_STATUSES,
  MAP_BUSINESS_STATUSES,
  OPPORTUNITY_LEVELS,
  SEO_CONDITIONS,
  SOCIAL_PRESENCE_LEVELS,
  SOURCE_PLATFORMS,
  SPEED_CONDITIONS,
  WEBSITE_QUALITIES,
  WEBSITE_STATUSES,
  YES_NO_UNKNOWN,
  canonicalizeContactMethod,
  canonicalizePriority,
  canonicalizeStatus,
} from '../config/constants.js';
import { collapseWhitespace, normalizeEmail } from '../utils/normalize.js';

export const ALLOWED_LEAD_STATUSES = LEAD_STATUSES;
export const ALLOWED_LEAD_PRIORITIES = LEAD_PRIORITIES;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isSafeHttpUrl(url) {
  if (!url) return true;
  try {
    const parsed = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return parsed.hostname.includes('.') || parsed.hostname === 'localhost';
  } catch {
    return false;
  }
}

function normalizeUrlField(raw) {
  const cleaned = collapseWhitespace(raw);
  if (!cleaned) return '';
  if (!isSafeHttpUrl(cleaned)) return null;
  if (/^https?:\/\//i.test(cleaned)) return cleaned;
  return `https://${cleaned}`;
}

function normalizeDateField(raw) {
  const cleaned = collapseWhitespace(raw);
  if (!cleaned) return '';
  if (DATE_PATTERN.test(cleaned)) return cleaned;
  const parsed = new Date(cleaned);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

function normalizeEnumOption(value, allowedList) {
  const cleaned = collapseWhitespace(value);
  if (!cleaned) return '';
  const match = allowedList.find((item) => item.toLowerCase() === cleaned.toLowerCase());
  return match || null;
}

function normalizeOptionalNumber(raw, { min = 0, max = 1e12, label = 'Value' } = {}) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { ok: true, value: null };
  }
  const num = Number(String(raw).replace(/,/g, '').trim());
  if (!Number.isFinite(num)) {
    return { ok: false, error: `${label} must be a valid number.` };
  }
  if (num < min || num > max) {
    return { ok: false, error: `${label} must be between ${min} and ${max}.` };
  }
  return { ok: true, value: num };
}

function normalizeStringArray(raw, { maxItems = 25, maxLen = 100 } = {}) {
  if (raw === undefined || raw === null) return { ok: true, value: [] };
  if (!Array.isArray(raw)) {
    return { ok: false, error: 'Expected a list of values.' };
  }
  const seen = new Set();
  const result = [];
  for (const item of raw) {
    const cleaned = collapseWhitespace(item).slice(0, maxLen);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
    if (result.length >= maxItems) break;
  }
  return { ok: true, value: result };
}

function validateWebsiteAnalysis(raw, errors) {
  if (raw === null || raw === undefined) return undefined;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    errors.push('Website analysis must be an object.');
    return undefined;
  }
  const out = {};

  const enumChecks = [
    ['websiteStatus', WEBSITE_STATUSES, 'Website status'],
    ['websiteQuality', WEBSITE_QUALITIES, 'Website quality'],
    ['mobileFriendly', YES_NO_UNKNOWN, 'Mobile friendly'],
    ['seoCondition', SEO_CONDITIONS, 'SEO condition'],
    ['websiteSpeed', SPEED_CONDITIONS, 'Website speed'],
    ['googleBusinessProfile', YES_NO_UNKNOWN, 'Google Business Profile'],
    ['socialMediaPresence', SOCIAL_PRESENCE_LEVELS, 'Social media presence'],
    ['onlineBooking', YES_NO_UNKNOWN, 'Online booking'],
    ['whatsappButton', YES_NO_UNKNOWN, 'WhatsApp button'],
  ];

  for (const [key, allowed, label] of enumChecks) {
    if (raw[key] !== undefined) {
      const normalized = normalizeEnumOption(raw[key], allowed);
      if (normalized === null) {
        errors.push(`${label} must be one of: ${allowed.join(', ')}.`);
      } else {
        out[key] = normalized;
      }
    }
  }

  return out;
}

function validateOpportunity(raw, errors) {
  if (raw === null || raw === undefined) return undefined;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    errors.push('Opportunity details must be an object.');
    return undefined;
  }
  const out = {};

  if (raw.opportunityLevel !== undefined) {
    const val = normalizeEnumOption(raw.opportunityLevel, OPPORTUNITY_LEVELS);
    if (val === null) {
      errors.push(`Opportunity level must be one of: ${OPPORTUNITY_LEVELS.join(', ')}.`);
    } else {
      out.opportunityLevel = val;
    }
  }

  if (raw.leadFit !== undefined) {
    const val = normalizeEnumOption(raw.leadFit, OPPORTUNITY_LEVELS);
    if (val === null) {
      errors.push(`Lead fit must be one of: ${OPPORTUNITY_LEVELS.join(', ')}.`);
    } else {
      out.leadFit = val;
    }
  }

  if (raw.suggestedSolution !== undefined) {
    out.suggestedSolution = collapseWhitespace(raw.suggestedSolution).slice(0, 1000);
  }

  if (raw.estimatedDealValue !== undefined) {
    const parsed = normalizeOptionalNumber(raw.estimatedDealValue, {
      min: 0,
      max: 100000000,
      label: 'Estimated deal value',
    });
    if (!parsed.ok) {
      errors.push(parsed.error);
    } else {
      out.estimatedDealValue = parsed.value;
    }
  }

  if (raw.researchNotes !== undefined) {
    out.researchNotes = collapseWhitespace(raw.researchNotes).slice(0, 2000);
  }

  return out;
}

function validatePlatformData(raw, sourcePlatform, errors) {
  if (raw === null || raw === undefined) return undefined;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    errors.push('Platform data must be an object.');
    return undefined;
  }
  const out = {};

  // Google Maps research fields
  if (raw.placeId !== undefined) {
    out.placeId = collapseWhitespace(raw.placeId).slice(0, 200);
  }
  if (raw.listingUrl !== undefined) {
    const url = normalizeUrlField(raw.listingUrl);
    if (url === null) {
      errors.push('Google Maps listing URL must be a valid http or https URL.');
    } else {
      out.listingUrl = url;
    }
  }
  if (raw.rating !== undefined) {
    const parsed = normalizeOptionalNumber(raw.rating, {
      min: 0,
      max: 5,
      label: 'Business rating',
    });
    if (!parsed.ok) errors.push(parsed.error);
    else out.rating = parsed.value;
  }
  if (raw.totalReviews !== undefined) {
    const parsed = normalizeOptionalNumber(raw.totalReviews, {
      min: 0,
      max: 100000000,
      label: 'Total reviews',
    });
    if (!parsed.ok) errors.push(parsed.error);
    else out.totalReviews = parsed.value !== null ? Math.round(parsed.value) : null;
  }
  if (raw.openingHours !== undefined) {
    out.openingHours = collapseWhitespace(raw.openingHours).slice(0, 300);
  }
  if (raw.businessStatus !== undefined) {
    const val = normalizeEnumOption(raw.businessStatus, MAP_BUSINESS_STATUSES);
    if (val === null) {
      errors.push(`Business status must be one of: ${MAP_BUSINESS_STATUSES.join(', ')}.`);
    } else {
      out.businessStatus = val;
    }
  }

  // Facebook research fields
  if (raw.pageUrl !== undefined) {
    const url = normalizeUrlField(raw.pageUrl);
    if (url === null) {
      errors.push('Facebook page URL must be a valid http or https URL.');
    } else {
      out.pageUrl = url;
    }
  }
  if (raw.username !== undefined) {
    out.username = collapseWhitespace(raw.username).slice(0, 120);
  }
  if (raw.pageCategory !== undefined) {
    out.pageCategory = collapseWhitespace(raw.pageCategory).slice(0, 120);
  }
  if (raw.followers !== undefined) {
    const parsed = normalizeOptionalNumber(raw.followers, {
      min: 0,
      max: 1000000000,
      label: 'Page followers / likes',
    });
    if (!parsed.ok) errors.push(parsed.error);
    else out.followers = parsed.value !== null ? Math.round(parsed.value) : null;
  }
  if (raw.pageRating !== undefined) {
    const parsed = normalizeOptionalNumber(raw.pageRating, {
      min: 0,
      max: 5,
      label: 'Page rating',
    });
    if (!parsed.ok) errors.push(parsed.error);
    else out.pageRating = parsed.value;
  }
  if (raw.lastPageActivityDate !== undefined) {
    const d = normalizeDateField(raw.lastPageActivityDate);
    if (d === null) errors.push('Last page activity date must be a valid date.');
    else out.lastPageActivityDate = d;
  }
  if (raw.messengerAvailable !== undefined) {
    const val = normalizeEnumOption(raw.messengerAvailable, YES_NO_UNKNOWN);
    if (val === null) {
      errors.push(`Messenger available must be one of: ${YES_NO_UNKNOWN.join(', ')}.`);
    } else {
      out.messengerAvailable = val;
    }
  }
  if (raw.decisionMakerProfileUrl !== undefined) {
    const url = normalizeUrlField(raw.decisionMakerProfileUrl);
    if (url === null) {
      errors.push('Decision maker profile URL must be a valid http or https URL.');
    } else {
      out.decisionMakerProfileUrl = url;
    }
  }
  if (raw.pageActivity !== undefined) {
    const val = normalizeEnumOption(raw.pageActivity, FB_PAGE_ACTIVITIES);
    if (val === null) {
      errors.push(`Page activity must be one of: ${FB_PAGE_ACTIVITIES.join(', ')}.`);
    } else {
      out.pageActivity = val;
    }
  }
  if (raw.lastPostDate !== undefined) {
    const d = normalizeDateField(raw.lastPostDate);
    if (d === null) errors.push('Last post date must be a valid date.');
    else out.lastPostDate = d;
  }
  if (raw.postingFrequency !== undefined) {
    const val = normalizeEnumOption(raw.postingFrequency, FB_POSTING_FREQUENCIES);
    if (val === null) {
      errors.push(`Posting frequency must be one of: ${FB_POSTING_FREQUENCIES.join(', ')}.`);
    } else {
      out.postingFrequency = val;
    }
  }
  if (raw.contentQuality !== undefined) {
    const val = normalizeEnumOption(raw.contentQuality, FB_CONTENT_QUALITIES);
    if (val === null) {
      errors.push(`Content quality must be one of: ${FB_CONTENT_QUALITIES.join(', ')}.`);
    } else {
      out.contentQuality = val;
    }
  }
  if (raw.customerEngagement !== undefined) {
    const val = normalizeEnumOption(raw.customerEngagement, FB_ENGAGEMENT_LEVELS);
    if (val === null) {
      errors.push(`Customer engagement must be one of: ${FB_ENGAGEMENT_LEVELS.join(', ')}.`);
    } else {
      out.customerEngagement = val;
    }
  }

  // Keep only non-undefined keys cleanly
  if (sourcePlatform === SOURCE_PLATFORMS.GOOGLE_MAPS && !out.listingUrl && raw.listingUrl) {
    out.listingUrl = normalizeUrlField(raw.listingUrl) || '';
  }
  if (sourcePlatform === SOURCE_PLATFORMS.FACEBOOK && !out.pageUrl && raw.pageUrl) {
    out.pageUrl = normalizeUrlField(raw.pageUrl) || '';
  }

  return out;
}

export function validateLeadInput(raw = {}, { partial = false } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      valid: false,
      errors: ['Request payload must be a JSON object.'],
      data: {},
    };
  }

  const errors = [];
  const data = {};

  // Source Platform
  let sourcePlatform = '';
  if (!partial || raw.sourcePlatform !== undefined) {
    const cleanedPlatform = collapseWhitespace(raw.sourcePlatform).toLowerCase();
    if (!cleanedPlatform) {
      sourcePlatform = SOURCE_PLATFORMS.MANUAL;
      data.sourcePlatform = sourcePlatform;
    } else if (!ALLOWED_SOURCE_PLATFORMS.includes(cleanedPlatform)) {
      errors.push(`Source platform must be one of: ${ALLOWED_SOURCE_PLATFORMS.join(', ')}.`);
    } else {
      sourcePlatform = cleanedPlatform;
      data.sourcePlatform = sourcePlatform;
    }
  }

  // Source URL
  if (!partial || raw.sourceUrl !== undefined) {
    const normalized = normalizeUrlField(raw.sourceUrl);
    if (normalized === null) {
      errors.push('Source URL must be a valid http or https URL.');
    } else {
      data.sourceUrl = normalized;
    }
  }

  // Accept both businessName (Phase 2) and companyName (Phase 1 compatibility)
  const hasBusinessName =
    raw.businessName !== undefined || raw.companyName !== undefined;
  if (!partial || hasBusinessName) {
    const businessName = collapseWhitespace(
      raw.businessName !== undefined ? raw.businessName : raw.companyName
    );
    if (!businessName) {
      errors.push('Business name is required.');
    } else if (businessName.length > 160) {
      errors.push('Business name must be 160 characters or fewer.');
    } else {
      data.businessName = businessName;
    }
  }

  const hasContactPerson =
    raw.contactPerson !== undefined || raw.contactName !== undefined;
  if (!partial || hasContactPerson) {
    const contactPerson = collapseWhitespace(
      raw.contactPerson !== undefined ? raw.contactPerson : raw.contactName
    );
    if (contactPerson.length > 120) {
      errors.push('Contact person must be 120 characters or fewer.');
    } else {
      data.contactPerson = contactPerson;
    }
  }

  if (!partial || raw.contactPosition !== undefined) {
    data.contactPosition = collapseWhitespace(raw.contactPosition).slice(0, 120);
  }

  if (!partial || raw.decisionMaker !== undefined) {
    data.decisionMaker = collapseWhitespace(raw.decisionMaker).slice(0, 120);
  }

  if (!partial || raw.decisionMakerContact !== undefined) {
    data.decisionMakerContact = collapseWhitespace(raw.decisionMakerContact).slice(0, 160);
  }

  if (!partial || raw.description !== undefined) {
    data.description = collapseWhitespace(raw.description).slice(0, 2000);
  }

  if (!partial || raw.email !== undefined) {
    const email = normalizeEmail(raw.email);
    if (email && !EMAIL_PATTERN.test(email)) {
      errors.push('Business email format is invalid.');
    } else {
      data.email = email;
    }
  }

  if (!partial || raw.phone !== undefined) {
    const phone = collapseWhitespace(raw.phone);
    if (phone.length > 40) {
      errors.push('Phone number must be 40 characters or fewer.');
    } else {
      data.phone = phone;
    }
  }

  if (!partial || raw.whatsapp !== undefined) {
    const whatsapp = collapseWhitespace(raw.whatsapp);
    if (whatsapp.length > 40) {
      errors.push('WhatsApp number must be 40 characters or fewer.');
    } else {
      data.whatsapp = whatsapp;
    }
  }

  if (!partial || raw.country !== undefined) {
    const country = collapseWhitespace(raw.country);
    if (country.length > 80) {
      errors.push('Country name must be 80 characters or fewer.');
    } else {
      data.country = country;
    }
  }

  if (raw.countryISO2 !== undefined) {
    data.countryISO2 = String(raw.countryISO2 || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z]/g, '')
      .slice(0, 2);
  }

  if (!partial || raw.category !== undefined) {
    const category = collapseWhitespace(raw.category);
    if (category.length > 100) {
      errors.push('Business category must be 100 characters or fewer.');
    } else {
      data.category = category;
    }
  }

  if (!partial || raw.state !== undefined) {
    data.state = collapseWhitespace(raw.state).slice(0, 80);
  }

  if (!partial || raw.city !== undefined) {
    data.city = collapseWhitespace(raw.city).slice(0, 80);
  }

  if (!partial || raw.address !== undefined) {
    data.address = collapseWhitespace(raw.address).slice(0, 300);
  }

  if (!partial || raw.website !== undefined) {
    const website = normalizeUrlField(raw.website);
    if (website === null) {
      errors.push('Website must be a valid http or https URL.');
    } else {
      data.website = website;
    }
  }

  if (!partial || raw.facebookUrl !== undefined) {
    const fb = normalizeUrlField(raw.facebookUrl);
    if (fb === null) {
      errors.push('Facebook page URL must be a valid http or https URL.');
    } else {
      data.facebookUrl = fb;
    }
  }

  if (!partial || raw.instagramUrl !== undefined) {
    const ig = normalizeUrlField(raw.instagramUrl);
    if (ig === null) {
      errors.push('Instagram URL must be a valid http or https URL.');
    } else {
      data.instagramUrl = ig;
    }
  }

  if (!partial || raw.linkedinUrl !== undefined) {
    const li = normalizeUrlField(raw.linkedinUrl);
    if (li === null) {
      errors.push('LinkedIn URL must be a valid http or https URL.');
    } else {
      data.linkedinUrl = li;
    }
  }

  if (!partial || raw.status !== undefined) {
    const canonical = canonicalizeStatus(raw.status, 'New Lead');
    if (!canonical) {
      errors.push(`Status must be one of: ${LEAD_STATUSES.join(', ')}.`);
    } else {
      data.status = canonical;
    }
  }

  if (!partial || raw.priority !== undefined) {
    const canonical = canonicalizePriority(raw.priority, 'Medium');
    if (!canonical) {
      errors.push(`Priority must be one of: ${LEAD_PRIORITIES.join(', ')}.`);
    } else {
      data.priority = canonical;
    }
  }

  if (!partial || raw.source !== undefined) {
    const fallbackSource =
      sourcePlatform === SOURCE_PLATFORMS.GOOGLE_MAPS
        ? 'Google Maps'
        : sourcePlatform === SOURCE_PLATFORMS.FACEBOOK
          ? 'Facebook'
          : 'Manual';
    data.source = collapseWhitespace(raw.source || fallbackSource).slice(0, 60);
  }

  if (!partial || raw.assignedTo !== undefined) {
    data.assignedTo = collapseWhitespace(raw.assignedTo).slice(0, 120);
  }

  if (!partial || raw.dateFound !== undefined) {
    const normalized = normalizeDateField(raw.dateFound);
    if (normalized === null) {
      errors.push('Date found must be a valid date.');
    } else {
      data.dateFound = normalized;
    }
  }

  if (!partial || raw.firstContactDate !== undefined) {
    const normalized = normalizeDateField(raw.firstContactDate);
    if (normalized === null) {
      errors.push('First contact date must be a valid date.');
    } else {
      data.firstContactDate = normalized;
    }
  }

  if (!partial || raw.lastContactDate !== undefined) {
    const normalized = normalizeDateField(raw.lastContactDate);
    if (normalized === null) {
      errors.push('Last contact date must be a valid date.');
    } else {
      data.lastContactDate = normalized;
    }
  }

  if (!partial || raw.nextFollowupDate !== undefined) {
    const normalized = normalizeDateField(raw.nextFollowupDate);
    if (normalized === null) {
      errors.push('Next follow-up date must be a valid date.');
    } else {
      data.nextFollowupDate = normalized;
    }
  }

  if (!partial || raw.nextAction !== undefined) {
    data.nextAction = collapseWhitespace(raw.nextAction).slice(0, 240);
  }

  if (!partial || raw.notes !== undefined) {
    data.notes = collapseWhitespace(raw.notes).slice(0, 2000);
  }

  // Structured Data Entry fields
  if (!partial || raw.websiteAnalysis !== undefined) {
    const wa = validateWebsiteAnalysis(raw.websiteAnalysis, errors);
    if (wa !== undefined) data.websiteAnalysis = wa;
    else if (!partial) data.websiteAnalysis = {};
  }

  if (!partial || raw.identifiedProblems !== undefined) {
    const parsed = normalizeStringArray(raw.identifiedProblems, {
      maxItems: 20,
      maxLen: 100,
    });
    if (!parsed.ok) errors.push(`Identified problems: ${parsed.error}`);
    else data.identifiedProblems = parsed.value;
  }

  if (!partial || raw.potentialServices !== undefined) {
    const parsed = normalizeStringArray(raw.potentialServices, {
      maxItems: 20,
      maxLen: 100,
    });
    if (!parsed.ok) errors.push(`Potential services: ${parsed.error}`);
    else data.potentialServices = parsed.value;
  }

  if (!partial || raw.opportunity !== undefined) {
    const opp = validateOpportunity(raw.opportunity, errors);
    if (opp !== undefined) data.opportunity = opp;
    else if (!partial) data.opportunity = {};
  }

  if (!partial || raw.platformData !== undefined) {
    const pData = validatePlatformData(raw.platformData, sourcePlatform, errors);
    if (pData !== undefined) data.platformData = pData;
    else if (!partial) data.platformData = {};
  }

  // Platform-specific required field enforcement (create mode)
  if (!partial && sourcePlatform === SOURCE_PLATFORMS.GOOGLE_MAPS) {
    if (!data.country) {
      errors.push('Country is required for Google Maps leads.');
    }
    if (!data.category) {
      errors.push('Business category is required for Google Maps leads.');
    }
    if (!data.city) {
      errors.push('City is required for Google Maps leads.');
    }
    const mapsUrl = data.sourceUrl || data.platformData?.listingUrl || '';
    if (!mapsUrl) {
      errors.push('Google Maps listing URL is required.');
    } else if (!data.sourceUrl) {
      data.sourceUrl = mapsUrl;
    }
  }

  if (!partial && sourcePlatform === SOURCE_PLATFORMS.FACEBOOK) {
    if (!data.country) {
      errors.push('Country is required for Facebook leads.');
    }
    const fbPageUrl =
      data.sourceUrl || data.platformData?.pageUrl || data.facebookUrl || '';
    if (!fbPageUrl) {
      errors.push('Facebook page URL is required.');
    } else {
      if (!data.sourceUrl) data.sourceUrl = fbPageUrl;
      if (!data.facebookUrl) data.facebookUrl = fbPageUrl;
    }
  }

  // Keep sourceUrl & facebookUrl synchronized when facebookUrl provided on FB lead
  if (
    !partial &&
    sourcePlatform === SOURCE_PLATFORMS.GOOGLE_MAPS &&
    data.sourceUrl &&
    data.platformData &&
    !data.platformData.listingUrl
  ) {
    data.platformData.listingUrl = data.sourceUrl;
  }

  if (
    !partial &&
    sourcePlatform === SOURCE_PLATFORMS.FACEBOOK &&
    data.sourceUrl &&
    data.platformData &&
    !data.platformData.pageUrl
  ) {
    data.platformData.pageUrl = data.sourceUrl;
  }

  return {
    valid: errors.length === 0,
    errors,
    data,
  };
}

export function validateDuplicateCheckInput(raw = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, errors: ['Payload must be a JSON object.'], data: {} };
  }
  return {
    valid: true,
    errors: [],
    data: {
      sourceUrl: collapseWhitespace(raw.sourceUrl),
      googleMapsUrl: collapseWhitespace(raw.googleMapsUrl),
      googleMapsPlaceId: collapseWhitespace(raw.googleMapsPlaceId || raw.placeId),
      businessName: collapseWhitespace(raw.businessName || raw.companyName),
      country: collapseWhitespace(raw.country || raw.countryName),
      countryISO2: String(raw.countryISO2 || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z]/g, '')
        .slice(0, 2),
      city: collapseWhitespace(raw.city),
      website: collapseWhitespace(raw.website),
      phone: collapseWhitespace(raw.phone),
      whatsapp: collapseWhitespace(raw.whatsapp),
      email: normalizeEmail(raw.email),
      facebookUrl: collapseWhitespace(raw.facebookUrl),
      excludeLeadId: collapseWhitespace(raw.excludeLeadId || raw.excludeId),
      excludeId: collapseWhitespace(raw.excludeId || raw.excludeLeadId),
    },
  };
}

export function validateContactHistoryInput(raw = {}) {
  const errors = [];
  const data = {};

  const isSent = raw.isSent === true || raw.markedAsSent === true;
  data.isSent = isSent;

  let parsedSentAt = '';
  if (raw.sentAt !== undefined && String(raw.sentAt).trim() !== '') {
    const parsed = new Date(String(raw.sentAt).trim());
    if (Number.isNaN(parsed.getTime())) {
      errors.push('Date and time sent must be a valid date/time.');
    } else {
      parsedSentAt = parsed.toISOString();
    }
  }
  data.sentAt = parsedSentAt;

  const fallbackDate = parsedSentAt
    ? parsedSentAt.slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const contactDate = normalizeDateField(raw.contactDate || fallbackDate);
  if (!contactDate) {
    errors.push('Contact date is required and must be a valid date.');
  } else {
    data.contactDate = contactDate;
  }

  const method = canonicalizeContactMethod(raw.method || raw.channel);
  if (!method) {
    errors.push(`Contact channel must be one of: ${CONTACT_METHODS.join(', ')}.`);
  } else {
    data.method = method;
    data.channel = method;
  }

  const outcome = collapseWhitespace(
    raw.outcome || raw.messageSummary || raw.messageContent
  );
  if (!outcome) {
    errors.push('Message content or summary is required.');
  } else if (outcome.length > 500) {
    errors.push('Message content or summary must be 500 characters or fewer.');
  } else {
    data.outcome = outcome;
    data.messageSummary = outcome;
    data.messageContent = outcome;
  }

  data.notes = collapseWhitespace(raw.notes).slice(0, 1500);

  if (raw.nextFollowupDate !== undefined && String(raw.nextFollowupDate).trim() !== '') {
    const nextDate = normalizeDateField(raw.nextFollowupDate);
    if (nextDate === null) {
      errors.push('Next follow-up date must be a valid date.');
    } else {
      data.nextFollowupDate = nextDate;
    }
  } else {
    data.nextFollowupDate = '';
  }

  return {
    valid: errors.length === 0,
    errors,
    data,
  };
}

const ALLOWED_TRACKING_ACTIONS = new Set([
  'inactive',
  'cancel_deal',
  'reactivate',
  'reactivate_deal',
]);

export function validateContactTrackingToggleInput(raw = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      valid: false,
      errors: ['Payload must be a JSON object with an "action" or "active" field.'],
      data: {},
    };
  }

  const data = {};

  if (raw.action !== undefined) {
    const action = String(raw.action || '').trim().toLowerCase();
    if (!ALLOWED_TRACKING_ACTIONS.has(action)) {
      return {
        valid: false,
        errors: [
          `Field "action" must be one of: ${Array.from(ALLOWED_TRACKING_ACTIONS).join(', ')}.`,
        ],
        data: {},
      };
    }
    data.action = action;
    if (action === 'cancel_deal') {
      const reason = collapseWhitespace(raw.reason ?? raw.cancellationReason ?? '');
      if (reason.length > 500) {
        return {
          valid: false,
          errors: ['Cancellation reason must be 500 characters or fewer.'],
          data: {},
        };
      }
      data.reason = reason;
    }
    return { valid: true, errors: [], data };
  }

  if (typeof raw.active !== 'boolean') {
    return {
      valid: false,
      errors: ['Provide either "action" or boolean "active".'],
      data: {},
    };
  }

  data.active = raw.active;
  data.action = raw.active ? 'reactivate' : 'inactive';
  if (typeof raw.dealCancelled === 'boolean') {
    data.dealCancelled = raw.dealCancelled;
    if (raw.dealCancelled === false && raw.active === true) {
      data.action = 'reactivate_deal';
    }
  }
  return {
    valid: true,
    errors: [],
    data,
  };
}

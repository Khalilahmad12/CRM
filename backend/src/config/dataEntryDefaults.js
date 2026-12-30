import { collapseWhitespace } from '../utils/normalize.js';

export const DATA_ENTRY_SETTINGS_VERSION = 1;

export const PROTECTED_IDENTITY_FIELDS = Object.freeze(['sourcePlatform', 'source']);

export const PROTECTED_REQUIRED_BY_PLATFORM = Object.freeze({
  google_maps: Object.freeze(['businessName', 'country', 'category', 'city', 'sourceUrl']),
  facebook: Object.freeze(['businessName', 'country', 'sourceUrl']),
  default: Object.freeze(['businessName', 'country']),
});

export function getProtectedRequiredFields(platformId) {
  return (
    PROTECTED_REQUIRED_BY_PLATFORM[platformId] || PROTECTED_REQUIRED_BY_PLATFORM.default
  );
}

export const FUTURE_PLATFORM_TEMPLATES = Object.freeze([
  {
    templateKey: 'linkedin',
    id: 'linkedin',
    name: 'LinkedIn Data Entry',
    shortName: 'LinkedIn',
    description: 'Manual research from LinkedIn company and decision maker profiles',
    leadSource: 'LinkedIn',
    icon: 'linkedin',
  },
  {
    templateKey: 'instagram',
    id: 'instagram',
    name: 'Instagram Data Entry',
    shortName: 'Instagram',
    description: 'Manual research from Instagram business accounts',
    leadSource: 'Instagram',
    icon: 'instagram',
  },
  {
    templateKey: 'google_search',
    id: 'google_search',
    name: 'Google Search Data Entry',
    shortName: 'Google Search',
    description: 'Manual research from Google organic search results',
    leadSource: 'Google Search',
    icon: 'search',
  },
  {
    templateKey: 'website',
    id: 'website',
    name: 'Website Data Entry',
    shortName: 'Website',
    description: 'Manual research gathered directly from company websites',
    leadSource: 'Website',
    icon: 'globe',
  },
  {
    templateKey: 'manual',
    id: 'manual',
    name: 'Manual Entry',
    shortName: 'Manual',
    description: 'General-purpose manual lead capture form',
    leadSource: 'Manual',
    icon: 'file',
  },
]);

function makeField(overrides) {
  return {
    key: overrides.key,
    sectionId: overrides.sectionId,
    label: overrides.label,
    type: overrides.type || 'text',
    placeholder: overrides.placeholder || '',
    helpText: overrides.helpText || '',
    visible: overrides.visible !== undefined ? Boolean(overrides.visible) : true,
    required: overrides.required !== undefined ? Boolean(overrides.required) : false,
    order: overrides.order,
    defaultValue: overrides.defaultValue !== undefined ? overrides.defaultValue : '',
    protectedRequired: Boolean(overrides.protectedRequired),
    protectedVisible: Boolean(overrides.protectedVisible),
    supportsDefault: Boolean(overrides.supportsDefault),
  };
}

function buildGoogleMapsPlatform() {
  return {
    id: 'google_maps',
    name: 'Map Data Entry',
    shortName: 'Google Maps',
    description: 'Manual research from Google Maps listings',
    icon: 'map_pin',
    enabled: true,
    showInDropdown: true,
    order: 1,
    isBuiltIn: true,
    isImplemented: true,
    defaults: {
      sourcePlatform: 'google_maps',
      leadSource: 'Google Maps',
      status: 'New Lead',
      priority: 'Medium',
      dateFoundMode: 'today',
    },
    sections: [
      {
        id: 'business',
        label: 'Business Information',
        description: 'Core listing details from Google Maps',
        visible: true,
        order: 1,
        protectedVisible: true,
      },
      {
        id: 'contact',
        label: 'Contact Information',
        description: 'Phone, WhatsApp, email, website, social profiles, and decision maker',
        visible: true,
        order: 2,
        protectedVisible: false,
      },
      {
        id: 'analysis',
        label: 'Website Analysis',
        description: 'Audit website quality, SEO, speed, booking, and social signals',
        visible: true,
        order: 3,
        protectedVisible: false,
      },
      {
        id: 'opportunity',
        label: 'Business Opportunity',
        description: 'Identified gaps, matching AKorix services, and estimated value',
        visible: true,
        order: 4,
        protectedVisible: false,
      },
      {
        id: 'management',
        label: 'Lead Management',
        description: 'Pipeline defaults, ownership, and follow-up schedule',
        visible: true,
        order: 5,
        protectedVisible: false,
      },
      {
        id: 'notes',
        label: 'Notes',
        description: 'Internal CRM notes for the outreach team',
        visible: true,
        order: 6,
        protectedVisible: false,
      },
    ],
    fields: [
      // Business Information
      makeField({ key: 'businessName', sectionId: 'business', label: 'Business Name', type: 'text', placeholder: 'e.g. Harbor Dental Clinic', visible: true, required: true, order: 1, protectedRequired: true, protectedVisible: true }),
      makeField({ key: 'category', sectionId: 'business', label: 'Business Category', type: 'text', placeholder: 'Select or type category', visible: true, required: true, order: 2, protectedRequired: true, protectedVisible: true }),
      makeField({ key: 'country', sectionId: 'business', label: 'Country', type: 'text', placeholder: 'Select or type country', visible: true, required: true, order: 3, protectedRequired: true, protectedVisible: true }),
      makeField({ key: 'state', sectionId: 'business', label: 'State / Province', type: 'text', placeholder: 'e.g. Ontario, Texas, Punjab', order: 4 }),
      makeField({ key: 'city', sectionId: 'business', label: 'City', type: 'text', placeholder: 'e.g. Toronto', visible: true, required: true, order: 5, protectedRequired: true, protectedVisible: true }),
      makeField({ key: 'address', sectionId: 'business', label: 'Complete Address', type: 'text', placeholder: 'Street address, suite, postal code', order: 6 }),
      makeField({ key: 'sourceUrl', sectionId: 'business', label: 'Google Maps Listing URL', type: 'url', placeholder: 'https://maps.google.com/...', visible: true, required: true, order: 7, protectedRequired: true, protectedVisible: true }),
      makeField({ key: 'placeId', sectionId: 'business', label: 'Google Maps Place ID', type: 'text', placeholder: 'ChIJ...', order: 8 }),
      makeField({ key: 'businessStatus', sectionId: 'business', label: 'Business Status', type: 'select', defaultValue: 'Operational', supportsDefault: true, order: 9 }),
      makeField({ key: 'rating', sectionId: 'business', label: 'Business Rating (0–5)', type: 'number', placeholder: 'e.g. 4.6', order: 10 }),
      makeField({ key: 'totalReviews', sectionId: 'business', label: 'Total Reviews', type: 'number', placeholder: 'e.g. 142', order: 11 }),
      makeField({ key: 'openingHours', sectionId: 'business', label: 'Business Opening Hours', type: 'text', placeholder: 'e.g. Mon–Fri 9:00 AM – 6:00 PM', order: 12 }),
      makeField({ key: 'description', sectionId: 'business', label: 'Business Description', type: 'textarea', placeholder: 'Short overview of services, specialties, or listing summary...', order: 13 }),

      // Contact Information
      makeField({ key: 'phone', sectionId: 'contact', label: 'Business Phone', type: 'tel', placeholder: '+1 555 010 9821', order: 1 }),
      makeField({ key: 'whatsapp', sectionId: 'contact', label: 'WhatsApp Number', type: 'tel', placeholder: '+1 555 010 9821', order: 2 }),
      makeField({ key: 'email', sectionId: 'contact', label: 'Business Email', type: 'email', placeholder: 'info@business.com', order: 3 }),
      makeField({ key: 'website', sectionId: 'contact', label: 'Website URL', type: 'url', placeholder: 'https://business.com', order: 4 }),
      makeField({ key: 'facebookUrl', sectionId: 'contact', label: 'Facebook Page URL', type: 'url', placeholder: 'https://facebook.com/...', order: 5 }),
      makeField({ key: 'instagramUrl', sectionId: 'contact', label: 'Instagram URL', type: 'url', placeholder: 'https://instagram.com/...', order: 6 }),
      makeField({ key: 'linkedinUrl', sectionId: 'contact', label: 'LinkedIn URL', type: 'url', placeholder: 'https://linkedin.com/company/...', order: 7 }),
      makeField({ key: 'contactPerson', sectionId: 'contact', label: 'Contact Person Name', type: 'text', placeholder: 'Full name', order: 8 }),
      makeField({ key: 'contactPosition', sectionId: 'contact', label: 'Contact Person Position', type: 'text', placeholder: 'e.g. Clinic Manager', order: 9 }),
      makeField({ key: 'decisionMaker', sectionId: 'contact', label: 'Decision Maker Name', type: 'text', placeholder: 'Owner / Director', order: 10 }),
      makeField({ key: 'decisionMakerContact', sectionId: 'contact', label: 'Decision Maker Contact', type: 'text', placeholder: 'Direct phone, email, or LinkedIn', order: 11 }),

      // Website Analysis
      makeField({ key: 'websiteStatus', sectionId: 'analysis', label: 'Website Status', type: 'select', defaultValue: 'Unknown', supportsDefault: true, order: 1 }),
      makeField({ key: 'websiteQuality', sectionId: 'analysis', label: 'Website Quality', type: 'select', defaultValue: 'Unknown', supportsDefault: true, order: 2 }),
      makeField({ key: 'mobileFriendly', sectionId: 'analysis', label: 'Mobile Friendly', type: 'select', defaultValue: 'Unknown', supportsDefault: true, order: 3 }),
      makeField({ key: 'seoCondition', sectionId: 'analysis', label: 'SEO Condition', type: 'select', defaultValue: 'Unknown', supportsDefault: true, order: 4 }),
      makeField({ key: 'websiteSpeed', sectionId: 'analysis', label: 'Website Speed', type: 'select', defaultValue: 'Not Checked', supportsDefault: true, order: 5 }),
      makeField({ key: 'googleBusinessProfile', sectionId: 'analysis', label: 'Google Business Profile', type: 'select', defaultValue: 'Yes', supportsDefault: true, order: 6 }),
      makeField({ key: 'socialMediaPresence', sectionId: 'analysis', label: 'Social Media Presence', type: 'select', defaultValue: 'Unknown', supportsDefault: true, order: 7 }),
      makeField({ key: 'onlineBooking', sectionId: 'analysis', label: 'Online Booking', type: 'select', defaultValue: 'Unknown', supportsDefault: true, order: 8 }),
      makeField({ key: 'whatsappButton', sectionId: 'analysis', label: 'WhatsApp Button', type: 'select', defaultValue: 'Unknown', supportsDefault: true, order: 9 }),

      // Business Opportunity
      makeField({ key: 'identifiedProblems', sectionId: 'opportunity', label: 'Identified Problems', type: 'multiselect', order: 1 }),
      makeField({ key: 'potentialServices', sectionId: 'opportunity', label: 'Potential AKorix Services', type: 'multiselect', order: 2 }),
      makeField({ key: 'opportunityLevel', sectionId: 'opportunity', label: 'Opportunity Level', type: 'select', defaultValue: 'Medium', supportsDefault: true, order: 3 }),
      makeField({ key: 'leadFit', sectionId: 'opportunity', label: 'Lead Fit', type: 'select', defaultValue: 'Medium', supportsDefault: true, order: 4 }),
      makeField({ key: 'estimatedDealValue', sectionId: 'opportunity', label: 'Estimated Deal Value', type: 'number', placeholder: 'e.g. 2500', order: 5 }),
      makeField({ key: 'suggestedSolution', sectionId: 'opportunity', label: 'Suggested Solution', type: 'textarea', placeholder: 'e.g. Responsive WordPress website with online booking and local SEO setup', order: 6 }),
      makeField({ key: 'researchNotes', sectionId: 'opportunity', label: 'Research Notes', type: 'textarea', placeholder: 'Observations from Google reviews, competitors, or website audit...', order: 7 }),

      // Lead Management
      makeField({ key: 'status', sectionId: 'management', label: 'Lead Status', type: 'select', defaultValue: 'New Lead', supportsDefault: true, order: 1 }),
      makeField({ key: 'priority', sectionId: 'management', label: 'Priority', type: 'select', defaultValue: 'Medium', supportsDefault: true, order: 2 }),
      makeField({ key: 'assignedTo', sectionId: 'management', label: 'Assigned To', type: 'text', placeholder: 'Team member name', supportsDefault: true, order: 3 }),
      makeField({ key: 'dateFound', sectionId: 'management', label: 'Date Found', type: 'date', order: 4 }),
      makeField({ key: 'firstContactDate', sectionId: 'management', label: 'First Contact Date', type: 'date', order: 5 }),
      makeField({ key: 'nextFollowupDate', sectionId: 'management', label: 'Next Follow-up Date', type: 'date', order: 6 }),
      makeField({ key: 'nextAction', sectionId: 'management', label: 'Next Action', type: 'text', placeholder: 'e.g. Call owner and offer free website audit', order: 7 }),

      // Notes
      makeField({ key: 'notes', sectionId: 'notes', label: 'Notes', type: 'textarea', placeholder: 'Internal CRM notes for outreach team...', order: 1 }),
    ],
  };
}

function buildFacebookPlatform() {
  return {
    id: 'facebook',
    name: 'Facebook Data Entry',
    shortName: 'Facebook',
    description: 'Manual research from Facebook business pages',
    icon: 'share',
    enabled: true,
    showInDropdown: true,
    order: 2,
    isBuiltIn: true,
    isImplemented: true,
    defaults: {
      sourcePlatform: 'facebook',
      leadSource: 'Facebook',
      status: 'New Lead',
      priority: 'Medium',
      dateFoundMode: 'today',
    },
    sections: [
      {
        id: 'business',
        label: 'Business Information',
        description: 'Facebook page identity, audience metrics, and location',
        visible: true,
        order: 1,
        protectedVisible: true,
      },
      {
        id: 'contact',
        label: 'Contact Information',
        description: 'Direct channels, Messenger availability, and decision maker',
        visible: true,
        order: 2,
        protectedVisible: false,
      },
      {
        id: 'analysis',
        label: 'Website Analysis',
        description: 'Page activity, posting consistency, content quality, and website status',
        visible: true,
        order: 3,
        protectedVisible: false,
      },
      {
        id: 'opportunity',
        label: 'Business Opportunity',
        description: 'Identified problems, recommended AKorix services, and pitch direction',
        visible: true,
        order: 4,
        protectedVisible: false,
      },
      {
        id: 'management',
        label: 'Lead Management',
        description: 'Pipeline defaults, ownership, and follow-up schedule',
        visible: true,
        order: 5,
        protectedVisible: false,
      },
      {
        id: 'notes',
        label: 'Notes',
        description: 'Internal CRM notes for the outreach team',
        visible: true,
        order: 6,
        protectedVisible: false,
      },
    ],
    fields: [
      // Business / Facebook Page Information
      makeField({ key: 'businessName', sectionId: 'business', label: 'Business / Page Name', type: 'text', placeholder: 'e.g. Velvet Bakehouse', visible: true, required: true, order: 1, protectedRequired: true, protectedVisible: true }),
      makeField({ key: 'sourceUrl', sectionId: 'business', label: 'Facebook Page URL', type: 'url', placeholder: 'https://www.facebook.com/yourpage', visible: true, required: true, order: 2, protectedRequired: true, protectedVisible: true }),
      makeField({ key: 'username', sectionId: 'business', label: 'Facebook Username', type: 'text', placeholder: '@velvetbakehouse', order: 3 }),
      makeField({ key: 'pageCategory', sectionId: 'business', label: 'Page Category', type: 'text', placeholder: 'Select or type category', order: 4 }),
      makeField({ key: 'country', sectionId: 'business', label: 'Country', type: 'text', placeholder: 'Select or type country', visible: true, required: true, order: 5, protectedRequired: true, protectedVisible: true }),
      makeField({ key: 'city', sectionId: 'business', label: 'City', type: 'text', placeholder: 'e.g. London', order: 6 }),
      makeField({ key: 'followers', sectionId: 'business', label: 'Page Followers / Likes', type: 'number', placeholder: 'e.g. 4200', order: 7 }),
      makeField({ key: 'pageRating', sectionId: 'business', label: 'Page Rating (0–5)', type: 'number', placeholder: 'e.g. 4.8', order: 8 }),
      makeField({ key: 'lastPageActivityDate', sectionId: 'business', label: 'Last Page Activity Date', type: 'date', order: 9 }),
      makeField({ key: 'description', sectionId: 'business', label: 'Business Description', type: 'textarea', placeholder: 'Summary from the Facebook About section...', order: 10 }),

      // Contact Information
      makeField({ key: 'email', sectionId: 'contact', label: 'Business Email', type: 'email', placeholder: 'hello@business.com', order: 1 }),
      makeField({ key: 'phone', sectionId: 'contact', label: 'Phone Number', type: 'tel', placeholder: '+44 20 7946 0958', order: 2 }),
      makeField({ key: 'whatsapp', sectionId: 'contact', label: 'WhatsApp Number', type: 'tel', placeholder: '+44 7700 900077', order: 3 }),
      makeField({ key: 'website', sectionId: 'contact', label: 'Website URL', type: 'url', placeholder: 'https://business.com', order: 4 }),
      makeField({ key: 'messengerAvailable', sectionId: 'contact', label: 'Messenger Available', type: 'select', defaultValue: 'Unknown', supportsDefault: true, order: 5 }),
      makeField({ key: 'contactPerson', sectionId: 'contact', label: 'Contact Person', type: 'text', placeholder: 'Full name', order: 6 }),
      makeField({ key: 'contactPosition', sectionId: 'contact', label: 'Contact Person Position', type: 'text', placeholder: 'e.g. Page Admin, Marketing Lead', order: 7 }),
      makeField({ key: 'decisionMaker', sectionId: 'contact', label: 'Decision Maker Name', type: 'text', placeholder: 'Owner / Founder', order: 8 }),
      makeField({ key: 'decisionMakerProfileUrl', sectionId: 'contact', label: 'Decision Maker Profile URL', type: 'url', placeholder: 'https://facebook.com/... or LinkedIn profile', order: 9 }),

      // Facebook Business & Website Analysis
      makeField({ key: 'pageActivity', sectionId: 'analysis', label: 'Page Activity', type: 'select', defaultValue: 'Unknown', supportsDefault: true, order: 1 }),
      makeField({ key: 'lastPostDate', sectionId: 'analysis', label: 'Last Post Date', type: 'date', order: 2 }),
      makeField({ key: 'postingFrequency', sectionId: 'analysis', label: 'Posting Frequency', type: 'select', defaultValue: 'Unknown', supportsDefault: true, order: 3 }),
      makeField({ key: 'contentQuality', sectionId: 'analysis', label: 'Content Quality', type: 'select', defaultValue: 'Average', supportsDefault: true, order: 4 }),
      makeField({ key: 'websiteStatus', sectionId: 'analysis', label: 'Website Status', type: 'select', defaultValue: 'Unknown', supportsDefault: true, order: 5 }),
      makeField({ key: 'socialMediaPresence', sectionId: 'analysis', label: 'Social Media Presence', type: 'select', defaultValue: 'Average', supportsDefault: true, order: 6 }),
      makeField({ key: 'customerEngagement', sectionId: 'analysis', label: 'Customer Engagement', type: 'select', defaultValue: 'Unknown', supportsDefault: true, order: 7 }),
      makeField({ key: 'opportunityLevel', sectionId: 'analysis', label: 'Business Opportunity', type: 'select', defaultValue: 'Medium', supportsDefault: true, order: 8 }),

      // Business Opportunity
      makeField({ key: 'identifiedProblems', sectionId: 'opportunity', label: 'Identified Problems', type: 'multiselect', order: 1 }),
      makeField({ key: 'potentialServices', sectionId: 'opportunity', label: 'Potential AKorix Services', type: 'multiselect', order: 2 }),
      makeField({ key: 'leadFit', sectionId: 'opportunity', label: 'Lead Fit', type: 'select', defaultValue: 'Medium', supportsDefault: true, order: 3 }),
      makeField({ key: 'estimatedDealValue', sectionId: 'opportunity', label: 'Estimated Deal Value', type: 'number', placeholder: 'e.g. 1800', order: 4 }),
      makeField({ key: 'suggestedSolution', sectionId: 'opportunity', label: 'Suggested Solution', type: 'textarea', placeholder: 'e.g. E-commerce storefront integrated with Messenger & WhatsApp orders', order: 5 }),
      makeField({ key: 'researchNotes', sectionId: 'opportunity', label: 'Research Notes', type: 'textarea', placeholder: 'Observations from comments, ad activity, or recent promotions...', order: 6 }),

      // Lead Management
      makeField({ key: 'status', sectionId: 'management', label: 'Lead Status', type: 'select', defaultValue: 'New Lead', supportsDefault: true, order: 1 }),
      makeField({ key: 'priority', sectionId: 'management', label: 'Priority', type: 'select', defaultValue: 'Medium', supportsDefault: true, order: 2 }),
      makeField({ key: 'assignedTo', sectionId: 'management', label: 'Assigned To', type: 'text', placeholder: 'Team member name', supportsDefault: true, order: 3 }),
      makeField({ key: 'dateFound', sectionId: 'management', label: 'Date Found', type: 'date', order: 4 }),
      makeField({ key: 'firstContactDate', sectionId: 'management', label: 'First Contact Date', type: 'date', order: 5 }),
      makeField({ key: 'nextFollowupDate', sectionId: 'management', label: 'Next Follow-up Date', type: 'date', order: 6 }),
      makeField({ key: 'nextAction', sectionId: 'management', label: 'Next Action', type: 'text', placeholder: 'e.g. Send Messenger intro with portfolio link', order: 7 }),

      // Notes
      makeField({ key: 'notes', sectionId: 'notes', label: 'Notes', type: 'textarea', placeholder: 'Internal CRM notes for outreach team...', order: 1 }),
    ],
  };
}

export function createPlatformFromTemplate({
  id,
  name,
  shortName,
  description = '',
  leadSource = '',
  icon = 'file',
  order = 10,
  enabled = false,
  showInDropdown = false,
}) {
  const safeId = collapseWhitespace(id)
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const safeName = collapseWhitespace(name) || safeId;
  const safeShort = collapseWhitespace(shortName) || safeName.replace(/\s*data entry$/i, '');
  const safeSource = collapseWhitespace(leadSource) || safeShort;

  return {
    id: safeId,
    name: safeName,
    shortName: safeShort,
    description: collapseWhitespace(description) || `Manual research from ${safeShort}`,
    icon: collapseWhitespace(icon) || 'file',
    enabled: Boolean(enabled),
    showInDropdown: Boolean(showInDropdown),
    order: Number.isFinite(Number(order)) ? Number(order) : 10,
    isBuiltIn: false,
    isImplemented: false,
    defaults: {
      sourcePlatform: safeId,
      leadSource: safeSource,
      status: 'New Lead',
      priority: 'Medium',
      dateFoundMode: 'today',
    },
    sections: [
      { id: 'business', label: 'Business Information', description: 'Core listing details', visible: true, order: 1, protectedVisible: true },
      { id: 'contact', label: 'Contact Information', description: 'Phone, email, website, and contacts', visible: true, order: 2, protectedVisible: false },
      { id: 'analysis', label: 'Website Analysis', description: 'Online presence evaluation', visible: true, order: 3, protectedVisible: false },
      { id: 'opportunity', label: 'Business Opportunity', description: 'Problems, services, and estimated value', visible: true, order: 4, protectedVisible: false },
      { id: 'management', label: 'Lead Management', description: 'Pipeline status, priority, and follow-up', visible: true, order: 5, protectedVisible: false },
      { id: 'notes', label: 'Notes', description: 'Internal CRM notes', visible: true, order: 6, protectedVisible: false },
    ],
    fields: [
      makeField({ key: 'businessName', sectionId: 'business', label: 'Business Name', type: 'text', placeholder: 'Business name', visible: true, required: true, order: 1, protectedRequired: true, protectedVisible: true }),
      makeField({ key: 'country', sectionId: 'business', label: 'Country', type: 'text', placeholder: 'Select or type country', visible: true, required: true, order: 2, protectedRequired: true, protectedVisible: true }),
      makeField({ key: 'city', sectionId: 'business', label: 'City', type: 'text', placeholder: 'City', order: 3 }),
      makeField({ key: 'category', sectionId: 'business', label: 'Business Category', type: 'text', placeholder: 'Category', order: 4 }),
      makeField({ key: 'sourceUrl', sectionId: 'business', label: `${safeShort} URL`, type: 'url', placeholder: 'https://...', order: 5 }),
      makeField({ key: 'phone', sectionId: 'contact', label: 'Phone Number', type: 'tel', order: 1 }),
      makeField({ key: 'email', sectionId: 'contact', label: 'Business Email', type: 'email', order: 2 }),
      makeField({ key: 'website', sectionId: 'contact', label: 'Website URL', type: 'url', order: 3 }),
      makeField({ key: 'status', sectionId: 'management', label: 'Lead Status', type: 'select', defaultValue: 'New Lead', supportsDefault: true, order: 1 }),
      makeField({ key: 'priority', sectionId: 'management', label: 'Priority', type: 'select', defaultValue: 'Medium', supportsDefault: true, order: 2 }),
      makeField({ key: 'notes', sectionId: 'notes', label: 'Notes', type: 'textarea', order: 1 }),
    ],
  };
}

export function createDefaultDataEntrySettings() {
  return {
    schemaVersion: DATA_ENTRY_SETTINGS_VERSION,
    updatedAt: new Date().toISOString(),
    platforms: [buildGoogleMapsPlatform(), buildFacebookPlatform()],
  };
}

export function getDefaultPlatformById(platformId) {
  if (platformId === 'google_maps') return buildGoogleMapsPlatform();
  if (platformId === 'facebook') return buildFacebookPlatform();
  return null;
}

/**
 * Ensures loaded Data Entry settings always preserve built-in platforms,
 * valid section/field ordering, immutable keys, and protected validations.
 */
export function normalizeDataEntrySettings(raw) {
  const defaults = createDefaultDataEntrySettings();
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.platforms)) {
    return { settings: defaults, recovered: true };
  }

  let recovered = false;
  const seenIds = new Set();
  const normalizedPlatforms = [];

  for (const item of raw.platforms) {
    if (!item || typeof item !== 'object' || !item.id) {
      recovered = true;
      continue;
    }
    const id = String(item.id).trim().toLowerCase();
    if (!/^[a-z0-9_]+$/.test(id) || seenIds.has(id)) {
      recovered = true;
      continue;
    }
    seenIds.add(id);

    const builtIn = getDefaultPlatformById(id);
    const protectedRequired = new Set(getProtectedRequiredFields(id));

    const baseSections = builtIn ? builtIn.sections : Array.isArray(item.sections) ? item.sections : [];
    const incomingSectionsMap = new Map(
      (Array.isArray(item.sections) ? item.sections : [])
        .filter((s) => s && typeof s === 'object' && s.id)
        .map((s) => [s.id, s])
    );

    const sections = baseSections
      .map((sec, idx) => {
        const inc = incomingSectionsMap.get(sec.id) || {};
        const protectedVisible = Boolean(sec.protectedVisible);
        return {
          id: sec.id,
          label: collapseWhitespace(inc.label || sec.label).slice(0, 80) || sec.label,
          description: collapseWhitespace(
            inc.description !== undefined ? inc.description : sec.description || ''
          ).slice(0, 200),
          visible: protectedVisible ? true : inc.visible !== undefined ? Boolean(inc.visible) : Boolean(sec.visible),
          order: Number.isFinite(Number(inc.order)) ? Number(inc.order) : sec.order || idx + 1,
          protectedVisible,
        };
      })
      .sort((a, b) => a.order - b.order)
      .map((sec, idx) => ({ ...sec, order: idx + 1 }));

    const baseFields = builtIn ? builtIn.fields : Array.isArray(item.fields) ? item.fields : [];
    const incomingFieldsMap = new Map(
      (Array.isArray(item.fields) ? item.fields : [])
        .filter((f) => f && typeof f === 'object' && f.key)
        .map((f) => [f.key, f])
    );

    const fields = baseFields
      .map((fld, idx) => {
        const inc = incomingFieldsMap.get(fld.key) || {};
        const isProtectedReq = protectedRequired.has(fld.key) || Boolean(fld.protectedRequired);
        const isProtectedVis = isProtectedReq || Boolean(fld.protectedVisible);
        return {
          key: fld.key,
          sectionId: fld.sectionId,
          label: collapseWhitespace(inc.label || fld.label).slice(0, 100) || fld.label,
          type: fld.type || 'text',
          placeholder: collapseWhitespace(
            inc.placeholder !== undefined ? inc.placeholder : fld.placeholder || ''
          ).slice(0, 160),
          helpText: collapseWhitespace(
            inc.helpText !== undefined ? inc.helpText : fld.helpText || ''
          ).slice(0, 240),
          visible: isProtectedVis ? true : inc.visible !== undefined ? Boolean(inc.visible) : Boolean(fld.visible),
          required: isProtectedReq ? true : inc.required !== undefined ? Boolean(inc.required) : Boolean(fld.required),
          order: Number.isFinite(Number(inc.order)) ? Number(inc.order) : fld.order || idx + 1,
          defaultValue:
            inc.defaultValue !== undefined
              ? String(inc.defaultValue ?? '').slice(0, 120)
              : fld.defaultValue ?? '',
          protectedRequired: isProtectedReq,
          protectedVisible: isProtectedVis,
          supportsDefault: Boolean(fld.supportsDefault),
        };
      })
      .sort((a, b) =>
        a.sectionId === b.sectionId ? a.order - b.order : a.sectionId.localeCompare(b.sectionId)
      );

    // Re-number orders sequentially within each section
    const sectionCounters = new Map();
    const reorderedFields = fields.map((f) => {
      const nextOrd = (sectionCounters.get(f.sectionId) || 0) + 1;
      sectionCounters.set(f.sectionId, nextOrd);
      return { ...f, order: nextOrd };
    });

    const resolvedDefaults = builtIn
      ? {
          ...builtIn.defaults,
          ...(item.defaults && typeof item.defaults === 'object' ? item.defaults : {}),
          // Always lock platform identity
          sourcePlatform: builtIn.defaults.sourcePlatform,
          leadSource: builtIn.defaults.leadSource,
        }
      : {
          sourcePlatform: id,
          leadSource:
            collapseWhitespace(item.defaults?.leadSource || item.shortName || item.name).slice(
              0,
              60
            ) || id,
          status: collapseWhitespace(item.defaults?.status || 'New Lead') || 'New Lead',
          priority: collapseWhitespace(item.defaults?.priority || 'Medium') || 'Medium',
          dateFoundMode: item.defaults?.dateFoundMode === 'empty' ? 'empty' : 'today',
        };

    normalizedPlatforms.push({
      id,
      name: collapseWhitespace(item.name || builtIn?.name || id).slice(0, 80),
      shortName: collapseWhitespace(item.shortName || builtIn?.shortName || id).slice(0, 40),
      description: collapseWhitespace(
        item.description !== undefined ? item.description : builtIn?.description || ''
      ).slice(0, 200),
      icon: collapseWhitespace(item.icon || builtIn?.icon || 'file').slice(0, 32),
      enabled: item.enabled !== undefined ? Boolean(item.enabled) : Boolean(builtIn?.enabled),
      showInDropdown:
        item.showInDropdown !== undefined
          ? Boolean(item.showInDropdown)
          : Boolean(builtIn?.showInDropdown),
      order: Number.isFinite(Number(item.order)) ? Number(item.order) : builtIn?.order || 99,
      isBuiltIn: Boolean(builtIn),
      isImplemented: Boolean(builtIn),
      defaults: resolvedDefaults,
      sections,
      fields: reorderedFields,
    });
  }

  // Ensure built-in platforms are always present even if removed in a malformed file
  for (const builtIn of defaults.platforms) {
    if (!seenIds.has(builtIn.id)) {
      normalizedPlatforms.push(builtIn);
      recovered = true;
    }
  }

  normalizedPlatforms.sort((a, b) => a.order - b.order);
  const reorderedPlatforms = normalizedPlatforms.map((p, idx) => ({
    ...p,
    order: idx + 1,
  }));

  return {
    settings: {
      schemaVersion: DATA_ENTRY_SETTINGS_VERSION,
      updatedAt: raw.updatedAt || new Date().toISOString(),
      platforms: reorderedPlatforms,
    },
    recovered,
  };
}

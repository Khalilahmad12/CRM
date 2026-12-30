export const LEAD_STATUSES = Object.freeze([
  'New Lead',
  'Not Contacted',
  'Contacted',
  'No Response',
  'Follow-up Required',
  'Interested',
  'Meeting Scheduled',
  'Proposal Sent',
  'Negotiation',
  'Won',
  'Lost',
  'Not Interested',
]);

export const LEAD_PRIORITIES = Object.freeze(['Low', 'Medium', 'High', 'Urgent']);

export const CONTACT_METHODS = Object.freeze([
  'WhatsApp',
  'Email',
  'LinkedIn',
  'Facebook',
  'Phone',
  'Messenger',
  'Meeting',
  'Other',
]);

export const DEFAULT_LEAD_SOURCES = Object.freeze([
  'Google Maps',
  'Facebook',
  'Website',
  'Referral',
  'Cold Outreach',
  'LinkedIn',
  'Social Media',
  'WhatsApp',
  'Email Campaign',
  'Event',
  'Import',
  'Manual',
  'Other',
]);

export const SOURCE_PLATFORMS = Object.freeze({
  GOOGLE_MAPS: 'google_maps',
  FACEBOOK: 'facebook',
  LINKEDIN: 'linkedin',
  INSTAGRAM: 'instagram',
  GOOGLE_SEARCH: 'google_search',
  WEBSITE: 'website',
  MANUAL: 'manual',
  IMPORT: 'import',
});

export const SOURCE_PLATFORM_LABELS = Object.freeze({
  google_maps: 'Google Maps',
  facebook: 'Facebook',
  linkedin: 'LinkedIn',
  instagram: 'Instagram',
  google_search: 'Google Search',
  website: 'Website',
  manual: 'Manual',
  import: 'Import',
});

export const ALLOWED_SOURCE_PLATFORMS = Object.freeze(Object.values(SOURCE_PLATFORMS));

export const WEBSITE_STATUSES = Object.freeze([
  'No Website',
  'Active',
  'Broken',
  'Unknown',
]);

export const WEBSITE_QUALITIES = Object.freeze([
  'Poor',
  'Average',
  'Good',
  'Excellent',
  'Unknown',
]);

export const YES_NO_UNKNOWN = Object.freeze(['Yes', 'No', 'Unknown']);

export const SEO_CONDITIONS = Object.freeze(['Poor', 'Average', 'Good', 'Unknown']);

export const SPEED_CONDITIONS = Object.freeze([
  'Poor',
  'Average',
  'Good',
  'Not Checked',
]);

export const SOCIAL_PRESENCE_LEVELS = Object.freeze([
  'Strong',
  'Average',
  'Weak',
  'None',
  'Unknown',
]);

export const OPPORTUNITY_LEVELS = Object.freeze(['High', 'Medium', 'Low']);

export const FB_PAGE_ACTIVITIES = Object.freeze(['Active', 'Inactive', 'Unknown']);

export const FB_POSTING_FREQUENCIES = Object.freeze([
  'Daily',
  'Weekly',
  'Monthly',
  'Rarely',
  'Unknown',
]);

export const FB_CONTENT_QUALITIES = Object.freeze(['Poor', 'Average', 'Good']);

export const FB_ENGAGEMENT_LEVELS = Object.freeze([
  'Low',
  'Medium',
  'High',
  'Unknown',
]);

export const MAP_BUSINESS_STATUSES = Object.freeze([
  'Operational',
  'Temporarily Closed',
  'Permanently Closed',
  'Unknown',
]);

export const MAP_IDENTIFIED_PROBLEMS = Object.freeze([
  'No Website',
  'Poor Website Design',
  'Website Not Mobile Friendly',
  'Poor SEO',
  'Low Google Visibility',
  'No Online Booking',
  'No WhatsApp Integration',
  'Poor Social Media Presence',
  'Slow Website',
  'Other',
]);

export const FB_IDENTIFIED_PROBLEMS = Object.freeze([
  'No Website',
  'Poor Website Design',
  'No E-commerce Website',
  'Poor SEO',
  'Inactive Social Media',
  'Poor Social Media Content',
  'No Online Booking',
  'No WhatsApp Integration',
  'Other',
]);

export const AKORIX_SERVICES = Object.freeze([
  'Custom Web Development',
  'WordPress Development',
  'E-commerce Development',
  'SEO',
  'Digital Marketing',
  'Graphics Designing',
  'Mobile App Development',
  'Business Growth Solutions',
]);

export const FOLLOWUP_STATUSES = Object.freeze(['pending', 'completed', 'cancelled']);

const STATUS_ALIASES = Object.freeze({
  new: 'New Lead',
  'new lead': 'New Lead',
  'not contacted': 'Not Contacted',
  contacted: 'Contacted',
  'no response': 'No Response',
  'follow-up required': 'Follow-up Required',
  'followup required': 'Follow-up Required',
  interested: 'Interested',
  qualified: 'Interested',
  'meeting scheduled': 'Meeting Scheduled',
  'proposal sent': 'Proposal Sent',
  proposal: 'Proposal Sent',
  negotiation: 'Negotiation',
  won: 'Won',
  lost: 'Lost',
  'not interested': 'Not Interested',
});

const PRIORITY_ALIASES = Object.freeze({
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
});

const METHOD_ALIASES = Object.freeze({
  email: 'Email',
  phone: 'Phone',
  call: 'Phone',
  whatsapp: 'WhatsApp',
  facebook: 'Facebook',
  fb: 'Facebook',
  messenger: 'Messenger',
  linkedin: 'LinkedIn',
  meeting: 'Meeting',
  other: 'Other',
});

export function canonicalizeStatus(value, fallback = 'New Lead') {
  if (value === undefined || value === null || String(value).trim() === '') {
    return fallback;
  }
  const key = String(value).trim().toLowerCase().replace(/\s+/g, ' ');
  return STATUS_ALIASES[key] || null;
}

export function canonicalizePriority(value, fallback = 'Medium') {
  if (value === undefined || value === null || String(value).trim() === '') {
    return fallback;
  }
  const key = String(value).trim().toLowerCase();
  return PRIORITY_ALIASES[key] || null;
}

export function canonicalizeContactMethod(value) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return null;
  }
  const key = String(value).trim().toLowerCase();
  return METHOD_ALIASES[key] || null;
}

export const PRIORITY_RANK = Object.freeze({
  Urgent: 4,
  High: 3,
  Medium: 2,
  Low: 1,
});

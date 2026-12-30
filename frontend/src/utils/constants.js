export const LEAD_STATUSES = [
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
];

export const LEAD_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];

export const CONTACT_METHODS = [
  'WhatsApp',
  'Email',
  'LinkedIn',
  'Facebook',
  'Phone',
  'Messenger',
  'Meeting',
  'Other',
];

export const CONTACT_TRACKING_STATUSES = [
  'NO CONTACT',
  'CONTACTED',
  'PENDING',
  'INACTIVE',
  'DEAL CANCELLED',
];

export const LEAD_SOURCES = [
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
];

export const SOURCE_PLATFORM_LABELS = {
  google_maps: 'Google Maps',
  facebook: 'Facebook',
  linkedin: 'LinkedIn',
  instagram: 'Instagram',
  google_search: 'Google Search',
  website: 'Website',
  manual: 'Manual',
  import: 'Import',
};

export const WEBSITE_STATUSES = ['No Website', 'Active', 'Broken', 'Unknown'];

export const WEBSITE_QUALITIES = [
  'Poor',
  'Average',
  'Good',
  'Excellent',
  'Unknown',
];

export const YES_NO_UNKNOWN = ['Yes', 'No', 'Unknown'];

export const SEO_CONDITIONS = ['Poor', 'Average', 'Good', 'Unknown'];

export const SPEED_CONDITIONS = ['Poor', 'Average', 'Good', 'Not Checked'];

export const SOCIAL_PRESENCE_LEVELS = [
  'Strong',
  'Average',
  'Weak',
  'None',
  'Unknown',
];

export const OPPORTUNITY_LEVELS = ['High', 'Medium', 'Low'];

export const FB_PAGE_ACTIVITIES = ['Active', 'Inactive', 'Unknown'];

export const FB_POSTING_FREQUENCIES = [
  'Daily',
  'Weekly',
  'Monthly',
  'Rarely',
  'Unknown',
];

export const FB_CONTENT_QUALITIES = ['Poor', 'Average', 'Good'];

export const FB_ENGAGEMENT_LEVELS = ['Low', 'Medium', 'High', 'Unknown'];

export const MAP_BUSINESS_STATUSES = [
  'Operational',
  'Temporarily Closed',
  'Permanently Closed',
  'Unknown',
];

export const MAP_IDENTIFIED_PROBLEMS = [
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
];

export const FB_IDENTIFIED_PROBLEMS = [
  'No Website',
  'Poor Website Design',
  'No E-commerce Website',
  'Poor SEO',
  'Inactive Social Media',
  'Poor Social Media Content',
  'No Online Booking',
  'No WhatsApp Integration',
  'Other',
];

export const AKORIX_SERVICES = [
  'Custom Web Development',
  'WordPress Development',
  'E-commerce Development',
  'SEO',
  'Digital Marketing',
  'Graphics Designing',
  'Mobile App Development',
  'Business Growth Solutions',
];

export function getStatusTextClass(status) {
  switch (status) {
    case 'Won':
      return 'text-emerald-700';
    case 'Lost':
    case 'Not Interested':
      return 'text-rose-700';
    case 'Interested':
    case 'Meeting Scheduled':
    case 'Proposal Sent':
    case 'Negotiation':
      return 'text-amber-700';
    case 'Follow-up Required':
      return 'text-orange-700';
    case 'No Response':
      return 'text-zinc-500';
    default:
      return 'text-zinc-700';
  }
}

export function getPriorityTextClass(priority) {
  switch (priority) {
    case 'Urgent':
      return 'text-rose-700 font-semibold';
    case 'High':
      return 'text-amber-700 font-medium';
    case 'Medium':
      return 'text-zinc-700';
    case 'Low':
      return 'text-zinc-500';
    default:
      return 'text-zinc-600';
  }
}

export function getStatusBarColor(status) {
  switch (status) {
    case 'Won':
      return '#15803d';
    case 'Lost':
    case 'Not Interested':
      return '#be123c';
    case 'Interested':
    case 'Meeting Scheduled':
    case 'Proposal Sent':
    case 'Negotiation':
      return '#fe9a00';
    case 'Follow-up Required':
      return '#c2410c';
    case 'Contacted':
    case 'New Lead':
      return '#3f3f46';
    default:
      return '#a1a1aa';
  }
}

export function getSafeWebsiteUrl(value) {
  const cleaned = String(value || '').trim();
  if (!cleaned) return '';
  try {
    const parsed = new URL(/^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.href;
  } catch {
    return '';
  }
}

export function getWhatsAppHref(number) {
  const digits = String(number || '').replace(/[^\d]/g, '');
  return digits.length >= 7 ? `https://wa.me/${digits}` : '';
}

export function formatShortDate(dateString) {
  if (!dateString) return '—';
  const match = String(dateString).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return d.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }
  const parsed = new Date(dateString);
  if (Number.isNaN(parsed.getTime())) return String(dateString);
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function getTodayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalDateTimeInputValue(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day}T${h}:${min}`;
}

export function getNextFollowupIntervalDays(currentMessageCount) {
  const nextNumber = (Number(currentMessageCount) || 0) + 1;
  if (nextNumber === 1) return 2;
  if (nextNumber === 2) return 3;
  return 5;
}

export function formatDaysRemaining(daysRemaining, status) {
  if (status === 'DEAL CANCELLED') return 'Cancelled';
  if (status === 'INACTIVE') return 'Paused';
  if (status === 'NO CONTACT') return 'No reminder yet';
  if (daysRemaining === null || daysRemaining === undefined) return '—';
  if (daysRemaining === 0) return 'Due today';
  if (daysRemaining < 0) {
    const abs = Math.abs(daysRemaining);
    return `${abs} ${abs === 1 ? 'day' : 'days'} overdue`;
  }
  return `In ${daysRemaining} ${daysRemaining === 1 ? 'day' : 'days'}`;
}

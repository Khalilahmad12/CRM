import DynamicDataEntryForm from '../components/DynamicDataEntryForm.jsx';
import {
  AKORIX_SERVICES,
  FB_CONTENT_QUALITIES,
  FB_ENGAGEMENT_LEVELS,
  FB_IDENTIFIED_PROBLEMS,
  FB_PAGE_ACTIVITIES,
  FB_POSTING_FREQUENCIES,
  LEAD_PRIORITIES,
  LEAD_STATUSES,
  OPPORTUNITY_LEVELS,
  SOCIAL_PRESENCE_LEVELS,
  WEBSITE_STATUSES,
  YES_NO_UNKNOWN,
  getTodayIsoDate,
} from '../utils/constants.js';

const FB_FALLBACK_SECTIONS = [
  { id: 'business', label: 'Business Information', description: 'Facebook page identity, audience metrics, and location', visible: true, order: 1, protectedVisible: true },
  { id: 'contact', label: 'Contact Information', description: 'Direct channels, Messenger availability, and decision maker', visible: true, order: 2 },
  { id: 'analysis', label: 'Website Analysis', description: 'Page activity, posting consistency, content quality, and website status', visible: true, order: 3 },
  { id: 'opportunity', label: 'Business Opportunity', description: 'Identified problems, recommended AKorix services, and pitch direction', visible: true, order: 4 },
  { id: 'management', label: 'Lead Management', description: 'Pipeline defaults, ownership, and follow-up schedule', visible: true, order: 5 },
  { id: 'notes', label: 'Notes', description: 'Internal CRM notes for the outreach team', visible: true, order: 6 },
];

const FB_FALLBACK_FIELDS = [
  { key: 'businessName', sectionId: 'business', label: 'Business / Page Name', type: 'text', span: 2, placeholder: 'e.g. Velvet Bakehouse', required: true, protectedRequired: true, order: 1 },
  { key: 'sourceUrl', sectionId: 'business', label: 'Facebook Page URL', type: 'url', span: 2, placeholder: 'https://www.facebook.com/yourpage', required: true, protectedRequired: true, order: 2 },
  { key: 'username', sectionId: 'business', label: 'Facebook Username', type: 'text', placeholder: '@velvetbakehouse', order: 3 },
  { key: 'pageCategory', sectionId: 'business', label: 'Page Category', type: 'text', datalist: 'categories', placeholder: 'Select or type category', order: 4 },
  { key: 'country', sectionId: 'business', label: 'Country', type: 'text', datalist: 'countries', placeholder: 'Select or type country', required: true, protectedRequired: true, order: 5 },
  { key: 'city', sectionId: 'business', label: 'City', type: 'text', placeholder: 'e.g. London', order: 6 },
  { key: 'followers', sectionId: 'business', label: 'Page Followers / Likes', type: 'number', min: 0, step: '1', placeholder: 'e.g. 4200', order: 7 },
  { key: 'pageRating', sectionId: 'business', label: 'Page Rating (0–5)', type: 'number', min: 0, max: 5, step: '0.1', placeholder: 'e.g. 4.8', order: 8 },
  { key: 'lastPageActivityDate', sectionId: 'business', label: 'Last Page Activity Date', type: 'date', order: 9 },
  { key: 'description', sectionId: 'business', label: 'Business Description', type: 'textarea', span: 2, rows: 3, placeholder: 'Summary from the Facebook About section...', order: 10 },

  { key: 'email', sectionId: 'contact', label: 'Business Email', type: 'email', placeholder: 'hello@business.com', order: 1 },
  { key: 'phone', sectionId: 'contact', label: 'Phone Number', type: 'tel', placeholder: '+44 20 7946 0958', order: 2 },
  { key: 'whatsapp', sectionId: 'contact', label: 'WhatsApp Number', type: 'tel', placeholder: '+44 7700 900077', order: 3 },
  { key: 'website', sectionId: 'contact', label: 'Website URL', type: 'url', placeholder: 'https://business.com', order: 4 },
  { key: 'messengerAvailable', sectionId: 'contact', label: 'Messenger Available', type: 'select', options: YES_NO_UNKNOWN, defaultValue: 'Unknown', order: 5 },
  { key: 'contactPerson', sectionId: 'contact', label: 'Contact Person', type: 'text', placeholder: 'Full name', order: 6 },
  { key: 'contactPosition', sectionId: 'contact', label: 'Contact Person Position', type: 'text', placeholder: 'e.g. Page Admin, Marketing Lead', order: 7 },
  { key: 'decisionMaker', sectionId: 'contact', label: 'Decision Maker Name', type: 'text', placeholder: 'Owner / Founder', order: 8 },
  { key: 'decisionMakerProfileUrl', sectionId: 'contact', label: 'Decision Maker Profile URL', type: 'url', span: 2, placeholder: 'https://facebook.com/... or LinkedIn profile', order: 9 },

  { key: 'pageActivity', sectionId: 'analysis', label: 'Page Activity', type: 'select', options: FB_PAGE_ACTIVITIES, defaultValue: 'Unknown', order: 1 },
  { key: 'lastPostDate', sectionId: 'analysis', label: 'Last Post Date', type: 'date', order: 2 },
  { key: 'postingFrequency', sectionId: 'analysis', label: 'Posting Frequency', type: 'select', options: FB_POSTING_FREQUENCIES, defaultValue: 'Unknown', order: 3 },
  { key: 'contentQuality', sectionId: 'analysis', label: 'Content Quality', type: 'select', options: FB_CONTENT_QUALITIES, defaultValue: 'Average', order: 4 },
  { key: 'websiteStatus', sectionId: 'analysis', label: 'Website Status', type: 'select', options: WEBSITE_STATUSES, defaultValue: 'Unknown', order: 5 },
  { key: 'socialMediaPresence', sectionId: 'analysis', label: 'Social Media Presence', type: 'select', options: SOCIAL_PRESENCE_LEVELS, defaultValue: 'Average', order: 6 },
  { key: 'customerEngagement', sectionId: 'analysis', label: 'Customer Engagement', type: 'select', options: FB_ENGAGEMENT_LEVELS, defaultValue: 'Unknown', order: 7 },
  { key: 'opportunityLevel', sectionId: 'analysis', label: 'Business Opportunity', type: 'select', options: OPPORTUNITY_LEVELS, defaultValue: 'Medium', order: 8 },

  { key: 'identifiedProblems', sectionId: 'opportunity', label: 'Identified Problems', type: 'multiselect', options: FB_IDENTIFIED_PROBLEMS, span: 2, order: 1 },
  { key: 'potentialServices', sectionId: 'opportunity', label: 'Potential AKorix Services', type: 'multiselect', options: AKORIX_SERVICES, span: 2, order: 2 },
  { key: 'leadFit', sectionId: 'opportunity', label: 'Lead Fit', type: 'select', options: OPPORTUNITY_LEVELS, defaultValue: 'Medium', order: 3 },
  { key: 'estimatedDealValue', sectionId: 'opportunity', label: 'Estimated Deal Value', type: 'number', min: 0, step: 'any', placeholder: 'e.g. 1800', order: 4 },
  { key: 'suggestedSolution', sectionId: 'opportunity', label: 'Suggested Solution', type: 'textarea', span: 2, rows: 2, placeholder: 'e.g. E-commerce storefront integrated with Messenger & WhatsApp orders', order: 5 },
  { key: 'researchNotes', sectionId: 'opportunity', label: 'Research Notes', type: 'textarea', span: 2, rows: 3, placeholder: 'Observations from comments, ad activity, or recent promotions...', order: 6 },

  { key: 'status', sectionId: 'management', label: 'Lead Status', type: 'select', options: LEAD_STATUSES, defaultValue: 'New Lead', order: 1 },
  { key: 'priority', sectionId: 'management', label: 'Priority', type: 'select', options: LEAD_PRIORITIES, defaultValue: 'Medium', order: 2 },
  { key: 'assignedTo', sectionId: 'management', label: 'Assigned To', type: 'text', placeholder: 'Team member name', order: 3 },
  { key: 'dateFound', sectionId: 'management', label: 'Date Found', type: 'date', order: 4 },
  { key: 'firstContactDate', sectionId: 'management', label: 'First Contact Date', type: 'date', order: 5 },
  { key: 'nextFollowupDate', sectionId: 'management', label: 'Next Follow-up Date', type: 'date', order: 6 },
  { key: 'nextAction', sectionId: 'management', label: 'Next Action', type: 'text', span: 2, placeholder: 'e.g. Send Messenger intro with portfolio link', order: 7 },

  { key: 'notes', sectionId: 'notes', label: 'Notes', type: 'textarea', span: 2, rows: 3, placeholder: 'Internal CRM notes for outreach team...', order: 1 },
];

function createBaseFacebookForm() {
  return {
    businessName: '',
    sourceUrl: '',
    username: '',
    pageCategory: '',
    country: '',
    city: '',
    description: '',
    followers: '',
    pageRating: '',
    lastPageActivityDate: '',
    email: '',
    phone: '',
    whatsapp: '',
    website: '',
    messengerAvailable: 'Unknown',
    contactPerson: '',
    contactPosition: '',
    decisionMaker: '',
    decisionMakerProfileUrl: '',
    pageActivity: 'Unknown',
    lastPostDate: '',
    postingFrequency: 'Unknown',
    contentQuality: 'Average',
    websiteStatus: 'Unknown',
    socialMediaPresence: 'Average',
    customerEngagement: 'Unknown',
    opportunityLevel: 'Medium',
    identifiedProblems: [],
    potentialServices: [],
    suggestedSolution: '',
    leadFit: 'Medium',
    estimatedDealValue: '',
    researchNotes: '',
    status: 'New Lead',
    priority: 'Medium',
    assignedTo: '',
    dateFound: getTodayIsoDate(),
    firstContactDate: '',
    nextFollowupDate: '',
    nextAction: '',
    notes: '',
  };
}

function buildFacebookPayload(form, allowDuplicate) {
  return {
    sourcePlatform: 'facebook',
    source: 'Facebook',
    sourceUrl: form.sourceUrl.trim(),
    facebookUrl: form.sourceUrl.trim(),
    businessName: form.businessName.trim(),
    category: form.pageCategory.trim(),
    country: form.country.trim(),
    city: form.city.trim(),
    description: form.description.trim(),
    email: form.email.trim(),
    phone: form.phone.trim(),
    whatsapp: form.whatsapp.trim(),
    website: form.website.trim(),
    contactPerson: form.contactPerson.trim(),
    contactPosition: form.contactPosition.trim(),
    decisionMaker: form.decisionMaker.trim(),
    websiteAnalysis: {
      websiteStatus: form.websiteStatus,
      socialMediaPresence: form.socialMediaPresence,
    },
    identifiedProblems: form.identifiedProblems,
    potentialServices: form.potentialServices,
    opportunity: {
      opportunityLevel: form.opportunityLevel,
      leadFit: form.leadFit,
      suggestedSolution: form.suggestedSolution.trim(),
      estimatedDealValue:
        form.estimatedDealValue === '' ? null : Number(form.estimatedDealValue),
      researchNotes: form.researchNotes.trim(),
    },
    platformData: {
      pageUrl: form.sourceUrl.trim(),
      username: form.username.trim(),
      pageCategory: form.pageCategory.trim(),
      followers: form.followers === '' ? null : Number(form.followers),
      pageRating: form.pageRating === '' ? null : Number(form.pageRating),
      lastPageActivityDate: form.lastPageActivityDate,
      messengerAvailable: form.messengerAvailable,
      decisionMakerProfileUrl: form.decisionMakerProfileUrl.trim(),
      pageActivity: form.pageActivity,
      lastPostDate: form.lastPostDate,
      postingFrequency: form.postingFrequency,
      contentQuality: form.contentQuality,
      customerEngagement: form.customerEngagement,
    },
    status: form.status,
    priority: form.priority,
    assignedTo: form.assignedTo.trim(),
    dateFound: form.dateFound,
    firstContactDate: form.firstContactDate,
    nextFollowupDate: form.nextFollowupDate,
    nextAction: form.nextAction.trim(),
    notes: form.notes.trim(),
    allowDuplicate,
  };
}

export default function FacebookDataEntryPage({
  countries = [],
  categories = [],
  platformConfig = null,
  onSaved,
  onCancel,
}) {
  return (
    <DynamicDataEntryForm
      platformId="facebook"
      leadSource="Facebook"
      subtitle="Manually record business research collected from Facebook pages. Display settings sync from Data Entry Settings."
      fallbackSections={FB_FALLBACK_SECTIONS}
      fallbackFields={FB_FALLBACK_FIELDS}
      createBaseForm={createBaseFacebookForm}
      buildPayload={buildFacebookPayload}
      countries={countries}
      categories={categories}
      platformConfig={platformConfig}
      onSaved={onSaved}
      onCancel={onCancel}
    />
  );
}

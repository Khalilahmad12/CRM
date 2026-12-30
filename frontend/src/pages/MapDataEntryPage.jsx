import { useEffect, useState } from 'react';
import DynamicDataEntryForm from '../components/DynamicDataEntryForm.jsx';
import { countriesApi } from '../services/api.js';
import {
  AKORIX_SERVICES,
  LEAD_PRIORITIES,
  LEAD_STATUSES,
  MAP_BUSINESS_STATUSES,
  MAP_IDENTIFIED_PROBLEMS,
  OPPORTUNITY_LEVELS,
  SEO_CONDITIONS,
  SOCIAL_PRESENCE_LEVELS,
  SPEED_CONDITIONS,
  WEBSITE_QUALITIES,
  WEBSITE_STATUSES,
  YES_NO_UNKNOWN,
  getTodayIsoDate,
} from '../utils/constants.js';

const MAP_FALLBACK_SECTIONS = [
  { id: 'business', label: 'Business Information', description: 'Core listing details from Google Maps', visible: true, order: 1, protectedVisible: true },
  { id: 'contact', label: 'Contact Information', description: 'Phone, WhatsApp, email, website, social profiles, and decision maker', visible: true, order: 2 },
  { id: 'analysis', label: 'Website Analysis', description: 'Audit website quality, SEO, speed, booking, and social signals', visible: true, order: 3 },
  { id: 'opportunity', label: 'Business Opportunity', description: 'Identified gaps, matching AKorix services, and estimated value', visible: true, order: 4 },
  { id: 'management', label: 'Lead Management', description: 'Pipeline defaults, ownership, and follow-up schedule', visible: true, order: 5 },
  { id: 'notes', label: 'Notes', description: 'Internal CRM notes for the outreach team', visible: true, order: 6 },
];

const MAP_FALLBACK_FIELDS = [
  { key: 'businessName', sectionId: 'business', label: 'Business Name', type: 'text', placeholder: 'e.g. Harbor Dental Clinic', span: 2, required: true, protectedRequired: true, order: 1 },
  { key: 'category', sectionId: 'business', label: 'Business Category', type: 'text', datalist: 'categories', placeholder: 'Select or type category', required: true, protectedRequired: true, order: 2 },
  { key: 'country', sectionId: 'business', label: 'Country', type: 'text', datalist: 'countries', placeholder: 'Select or type country', required: true, protectedRequired: true, order: 3 },
  { key: 'state', sectionId: 'business', label: 'State / Province', type: 'text', placeholder: 'e.g. Ontario, Texas, Punjab', order: 4 },
  { key: 'city', sectionId: 'business', label: 'City', type: 'text', placeholder: 'e.g. Toronto', required: true, protectedRequired: true, order: 5 },
  { key: 'address', sectionId: 'business', label: 'Complete Address', type: 'text', span: 2, placeholder: 'Street address, suite, postal code', order: 6 },
  { key: 'sourceUrl', sectionId: 'business', label: 'Google Maps Listing URL', type: 'url', span: 2, placeholder: 'https://maps.google.com/...', required: true, protectedRequired: true, order: 7 },
  { key: 'placeId', sectionId: 'business', label: 'Google Maps Place ID', type: 'text', placeholder: 'ChIJ...', order: 8 },
  { key: 'businessStatus', sectionId: 'business', label: 'Business Status', type: 'select', options: MAP_BUSINESS_STATUSES, defaultValue: 'Operational', order: 9 },
  { key: 'rating', sectionId: 'business', label: 'Business Rating (0–5)', type: 'number', min: 0, max: 5, step: '0.1', placeholder: 'e.g. 4.6', order: 10 },
  { key: 'totalReviews', sectionId: 'business', label: 'Total Reviews', type: 'number', min: 0, step: '1', placeholder: 'e.g. 142', order: 11 },
  { key: 'openingHours', sectionId: 'business', label: 'Business Opening Hours', type: 'text', span: 2, placeholder: 'e.g. Mon–Fri 9:00 AM – 6:00 PM', order: 12 },
  { key: 'description', sectionId: 'business', label: 'Business Description', type: 'textarea', span: 2, rows: 3, placeholder: 'Short overview of services, specialties, or listing summary...', order: 13 },

  { key: 'phone', sectionId: 'contact', label: 'Business Phone', type: 'tel', placeholder: '+1 555 010 9821', order: 1 },
  { key: 'whatsapp', sectionId: 'contact', label: 'WhatsApp Number', type: 'tel', placeholder: '+1 555 010 9821', order: 2 },
  { key: 'email', sectionId: 'contact', label: 'Business Email', type: 'email', placeholder: 'info@business.com', order: 3 },
  { key: 'website', sectionId: 'contact', label: 'Website URL', type: 'url', placeholder: 'https://business.com', order: 4 },
  { key: 'facebookUrl', sectionId: 'contact', label: 'Facebook Page URL', type: 'url', placeholder: 'https://facebook.com/...', order: 5 },
  { key: 'instagramUrl', sectionId: 'contact', label: 'Instagram URL', type: 'url', placeholder: 'https://instagram.com/...', order: 6 },
  { key: 'linkedinUrl', sectionId: 'contact', label: 'LinkedIn URL', type: 'url', span: 2, placeholder: 'https://linkedin.com/company/...', order: 7 },
  { key: 'contactPerson', sectionId: 'contact', label: 'Contact Person Name', type: 'text', placeholder: 'Full name', order: 8 },
  { key: 'contactPosition', sectionId: 'contact', label: 'Contact Person Position', type: 'text', placeholder: 'e.g. Clinic Manager', order: 9 },
  { key: 'decisionMaker', sectionId: 'contact', label: 'Decision Maker Name', type: 'text', placeholder: 'Owner / Director', order: 10 },
  { key: 'decisionMakerContact', sectionId: 'contact', label: 'Decision Maker Contact', type: 'text', placeholder: 'Direct phone, email, or LinkedIn', order: 11 },

  { key: 'websiteStatus', sectionId: 'analysis', label: 'Website Status', type: 'select', options: WEBSITE_STATUSES, defaultValue: 'Unknown', order: 1 },
  { key: 'websiteQuality', sectionId: 'analysis', label: 'Website Quality', type: 'select', options: WEBSITE_QUALITIES, defaultValue: 'Unknown', order: 2 },
  { key: 'mobileFriendly', sectionId: 'analysis', label: 'Mobile Friendly', type: 'select', options: YES_NO_UNKNOWN, defaultValue: 'Unknown', order: 3 },
  { key: 'seoCondition', sectionId: 'analysis', label: 'SEO Condition', type: 'select', options: SEO_CONDITIONS, defaultValue: 'Unknown', order: 4 },
  { key: 'websiteSpeed', sectionId: 'analysis', label: 'Website Speed', type: 'select', options: SPEED_CONDITIONS, defaultValue: 'Not Checked', order: 5 },
  { key: 'googleBusinessProfile', sectionId: 'analysis', label: 'Google Business Profile', type: 'select', options: YES_NO_UNKNOWN, defaultValue: 'Yes', order: 6 },
  { key: 'socialMediaPresence', sectionId: 'analysis', label: 'Social Media Presence', type: 'select', options: SOCIAL_PRESENCE_LEVELS, defaultValue: 'Unknown', order: 7 },
  { key: 'onlineBooking', sectionId: 'analysis', label: 'Online Booking', type: 'select', options: YES_NO_UNKNOWN, defaultValue: 'Unknown', order: 8 },
  { key: 'whatsappButton', sectionId: 'analysis', label: 'WhatsApp Button', type: 'select', options: YES_NO_UNKNOWN, defaultValue: 'Unknown', order: 9 },

  { key: 'identifiedProblems', sectionId: 'opportunity', label: 'Identified Problems', type: 'multiselect', options: MAP_IDENTIFIED_PROBLEMS, span: 2, order: 1 },
  { key: 'potentialServices', sectionId: 'opportunity', label: 'Potential AKorix Services', type: 'multiselect', options: AKORIX_SERVICES, span: 2, order: 2 },
  { key: 'opportunityLevel', sectionId: 'opportunity', label: 'Opportunity Level', type: 'select', options: OPPORTUNITY_LEVELS, defaultValue: 'Medium', order: 3 },
  { key: 'leadFit', sectionId: 'opportunity', label: 'Lead Fit', type: 'select', options: OPPORTUNITY_LEVELS, defaultValue: 'Medium', order: 4 },
  { key: 'estimatedDealValue', sectionId: 'opportunity', label: 'Estimated Deal Value', type: 'number', min: 0, step: 'any', placeholder: 'e.g. 2500', order: 5 },
  { key: 'suggestedSolution', sectionId: 'opportunity', label: 'Suggested Solution', type: 'textarea', span: 2, rows: 2, placeholder: 'e.g. Responsive WordPress website with online booking and local SEO setup', order: 6 },
  { key: 'researchNotes', sectionId: 'opportunity', label: 'Research Notes', type: 'textarea', span: 2, rows: 3, placeholder: 'Observations from Google reviews, competitors, or website audit...', order: 7 },

  { key: 'status', sectionId: 'management', label: 'Lead Status', type: 'select', options: LEAD_STATUSES, defaultValue: 'New Lead', order: 1 },
  { key: 'priority', sectionId: 'management', label: 'Priority', type: 'select', options: LEAD_PRIORITIES, defaultValue: 'Medium', order: 2 },
  { key: 'assignedTo', sectionId: 'management', label: 'Assigned To', type: 'text', placeholder: 'Team member name', order: 3 },
  { key: 'dateFound', sectionId: 'management', label: 'Date Found', type: 'date', order: 4 },
  { key: 'firstContactDate', sectionId: 'management', label: 'First Contact Date', type: 'date', order: 5 },
  { key: 'nextFollowupDate', sectionId: 'management', label: 'Next Follow-up Date', type: 'date', order: 6 },
  { key: 'nextAction', sectionId: 'management', label: 'Next Action', type: 'text', span: 2, placeholder: 'e.g. Call owner and offer free website audit', order: 7 },

  { key: 'notes', sectionId: 'notes', label: 'Notes', type: 'textarea', span: 2, rows: 3, placeholder: 'Internal CRM notes for outreach team...', order: 1 },
];

function createBaseMapForm() {
  return {
    businessName: '',
    category: '',
    country: '',
    countryISO2: '',
    callingCode: '',
    state: '',
    city: '',
    address: '',
    sourceUrl: '',
    placeId: '',
    description: '',
    rating: '',
    totalReviews: '',
    openingHours: '',
    businessStatus: 'Operational',
    phone: '',
    whatsapp: '',
    email: '',
    website: '',
    facebookUrl: '',
    instagramUrl: '',
    linkedinUrl: '',
    contactPerson: '',
    contactPosition: '',
    decisionMaker: '',
    decisionMakerContact: '',
    websiteStatus: 'Unknown',
    websiteQuality: 'Unknown',
    mobileFriendly: 'Unknown',
    seoCondition: 'Unknown',
    websiteSpeed: 'Not Checked',
    googleBusinessProfile: 'Yes',
    socialMediaPresence: 'Unknown',
    onlineBooking: 'Unknown',
    whatsappButton: 'Unknown',
    identifiedProblems: [],
    potentialServices: [],
    opportunityLevel: 'Medium',
    leadFit: 'Medium',
    suggestedSolution: '',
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

function buildMapPayload(form, allowDuplicate) {
  return {
    sourcePlatform: 'google_maps',
    source: 'Google Maps',
    sourceUrl: form.sourceUrl.trim(),
    businessName: form.businessName.trim(),
    category: form.category.trim(),
    country: form.country.trim(),
    countryISO2: String(form.countryISO2 || '').trim().toUpperCase(),
    state: form.state.trim(),
    city: form.city.trim(),
    address: form.address.trim(),
    description: form.description.trim(),
    phone: form.phone.trim(),
    whatsapp: form.whatsapp.trim(),
    email: form.email.trim(),
    website: form.website.trim(),
    facebookUrl: form.facebookUrl.trim(),
    instagramUrl: form.instagramUrl.trim(),
    linkedinUrl: form.linkedinUrl.trim(),
    contactPerson: form.contactPerson.trim(),
    contactPosition: form.contactPosition.trim(),
    decisionMaker: form.decisionMaker.trim(),
    decisionMakerContact: form.decisionMakerContact.trim(),
    websiteAnalysis: {
      websiteStatus: form.websiteStatus,
      websiteQuality: form.websiteQuality,
      mobileFriendly: form.mobileFriendly,
      seoCondition: form.seoCondition,
      websiteSpeed: form.websiteSpeed,
      googleBusinessProfile: form.googleBusinessProfile,
      socialMediaPresence: form.socialMediaPresence,
      onlineBooking: form.onlineBooking,
      whatsappButton: form.whatsappButton,
    },
    identifiedProblems: form.identifiedProblems,
    potentialServices: form.potentialServices,
    opportunity: {
      opportunityLevel: form.opportunityLevel,
      leadFit: form.leadFit,
      suggestedSolution: form.suggestedSolution.trim(),
      estimatedDealValue: form.estimatedDealValue === '' ? null : Number(form.estimatedDealValue),
      researchNotes: form.researchNotes.trim(),
    },
    platformData: {
      listingUrl: form.sourceUrl.trim(),
      placeId: form.placeId.trim(),
      rating: form.rating === '' ? null : Number(form.rating),
      totalReviews: form.totalReviews === '' ? null : Number(form.totalReviews),
      openingHours: form.openingHours.trim(),
      businessStatus: form.businessStatus,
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

export default function MapDataEntryPage({
  countries = [],
  categories = [],
  platformConfig = null,
  onViewExistingLead,
  onUseExistingLead,
  onSaved,
  onCancel,
}) {
  const [countryCatalog, setCountryCatalog] = useState([]);

  useEffect(() => {
    let active = true;
    countriesApi
      .getCatalog()
      .then((res) => {
        if (active && Array.isArray(res?.data)) {
          setCountryCatalog(res.data);
        }
      })
      .catch(() => {
        // Fallback silently if offline; user can retry once backend is available
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <DynamicDataEntryForm
      platformId="google_maps"
      leadSource="Google Maps"
      subtitle="Search and record Google Maps businesses with automatic pre-entry duplicate checking and unique country calling-code serial numbers."
      fallbackSections={MAP_FALLBACK_SECTIONS}
      fallbackFields={MAP_FALLBACK_FIELDS}
      createBaseForm={createBaseMapForm}
      buildPayload={buildMapPayload}
      countries={countries}
      categories={categories}
      countryCatalog={countryCatalog}
      platformConfig={platformConfig}
      googleMapsMode
      onViewExistingLead={onViewExistingLead}
      onUseExistingLead={onUseExistingLead}
      onSaved={onSaved}
      onCancel={onCancel}
    />
  );
}

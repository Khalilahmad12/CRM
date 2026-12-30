import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  FileDown,
  Loader2,
  Mail,
  Pencil,
  Phone,
  Trash2,
} from 'lucide-react';
import {
  followupsApi,
  getApiErrorMessage,
  leadsApi,
  resolveApiErrorMessage,
} from '../services/api.js';
import {
  CONTACT_METHODS,
  LEAD_PRIORITIES,
  LEAD_STATUSES,
  SOURCE_PLATFORM_LABELS,
  formatDaysRemaining,
  formatShortDate,
  getLocalDateTimeInputValue,
  getNextFollowupIntervalDays,
  getPriorityTextClass,
  getSafeWebsiteUrl,
  getStatusTextClass,
  getTodayIsoDate,
  getWhatsAppHref,
} from '../utils/constants.js';
import { formatDateTime } from '../utils/format.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import ContactTrackingBadge from '../components/ContactTrackingBadge.jsx';

const createEmptyHistory = () => ({
  contactDate: getTodayIsoDate(),
  sentAt: getLocalDateTimeInputValue(),
  method: 'WhatsApp',
  outcome: '',
  notes: '',
  nextFollowupDate: '',
  isSent: false,
});

export default function LeadDetailsPage({
  leadId,
  refreshKey = 0,
  onBack,
  onEdit,
  onDeleted,
  onDataChanged,
}) {
  const [lead, setLead] = useState(null);
  const [followups, setFollowups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [historyForm, setHistoryForm] = useState(createEmptyHistory);
  const [savingHistory, setSavingHistory] = useState(false);
  const [togglingTracking, setTogglingTracking] = useState(false);
  const [showCancelDeal, setShowCancelDeal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [showDeleteLead, setShowDeleteLead] = useState(false);
  const [deletingLead, setDeletingLead] = useState(false);
  const [copiedSerial, setCopiedSerial] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const handleExportPdf = async () => {
    if (exportingPdf || !lead) return;
    setExportingPdf(true);
    setFeedback(null);
    try {
      const res = await leadsApi.exportPdf(lead.id);
      setFeedback({
        type: 'success',
        text: `PDF report downloaded: ${res.filename}`,
      });
    } catch (err) {
      const msg = await resolveApiErrorMessage(err);
      setFeedback({ type: 'error', text: msg });
    } finally {
      setExportingPdf(false);
    }
  };

  const handleCopySerial = async () => {
    if (!lead?.serialNumber) return;
    try {
      await navigator.clipboard.writeText(lead.serialNumber);
      setCopiedSerial(true);
      setTimeout(() => setCopiedSerial(false), 1800);
    } catch {
      // Clipboard API unavailable — ignore silently
    }
  };

  const loadLead = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [leadRes, fupRes] = await Promise.all([
        leadsApi.get(leadId),
        followupsApi.list({ leadId }),
      ]);
      setLead(leadRes.data);
      setFollowups(fupRes.data || []);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [leadId]);

  useEffect(() => {
    loadLead();
  }, [loadLead, refreshKey]);

  const handleLeadPatch = async (patch) => {
    setFeedback(null);
    try {
      const res = await leadsApi.update(leadId, patch);
      setLead((prev) => ({ ...prev, ...res.data }));
      onDataChanged?.();
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    }
  };

  const handleAddHistory = async (event) => {
    event.preventDefault();
    setSavingHistory(true);
    setFeedback(null);
    try {
      const sentAtIso = historyForm.sentAt
        ? new Date(historyForm.sentAt).toISOString()
        : '';
      const contactDate = historyForm.sentAt
        ? historyForm.sentAt.slice(0, 10)
        : historyForm.contactDate || getTodayIsoDate();

      const payload = {
        contactDate,
        sentAt: sentAtIso,
        method: historyForm.method,
        channel: historyForm.method,
        outcome: historyForm.outcome,
        messageSummary: historyForm.outcome,
        messageContent: historyForm.outcome,
        notes: historyForm.notes,
        isSent: Boolean(historyForm.isSent),
        markedAsSent: Boolean(historyForm.isSent),
        nextFollowupDate: historyForm.isSent ? '' : historyForm.nextFollowupDate,
      };

      const res = await leadsApi.addHistory(leadId, payload);
      setHistoryForm(createEmptyHistory());

      if (historyForm.isSent) {
        const msgNum = res.data?.messageNumber;
        const nextDate = res.followup?.dueDate || res.data?.nextFollowupDate;
        const trackingStatus = res.lead?.contactTracking?.status;
        setFeedback({
          type: 'success',
          text: nextDate
            ? `Message #${msgNum} saved as sent. Next follow-up automatically scheduled for ${formatShortDate(nextDate)}.`
            : trackingStatus === 'DEAL CANCELLED'
              ? `Message #${msgNum} saved in history. Deal is cancelled, so no reminder was scheduled.`
              : `Message #${msgNum} saved in history. Lead is inactive, so no reminder was scheduled.`,
        });
      } else {
        setFeedback({
          type: 'success',
          text: historyForm.nextFollowupDate
            ? 'Contact note logged and manual follow-up scheduled.'
            : 'Contact history entry saved.',
        });
      }

      await loadLead();
      onDataChanged?.();
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setSavingHistory(false);
    }
  };

  const handleToggleContactTracking = async () => {
    if (!lead || togglingTracking) return;
    setTogglingTracking(true);
    setFeedback(null);
    const currentlyActive = lead.contactTracking?.active !== false;
    const nextAction = currentlyActive ? 'inactive' : 'reactivate';
    try {
      const res = await leadsApi.updateContactTracking(leadId, {
        action: nextAction,
        active: !currentlyActive,
      });
      setLead(res.data);
      setFeedback({
        type: 'success',
        text: currentlyActive
          ? 'Lead marked INACTIVE. Automatic follow-up scheduling paused and history preserved.'
          : res.followup?.dueDate
            ? `Lead reactivated. Next follow-up scheduled for ${formatShortDate(res.followup.dueDate)}.`
            : 'Lead reactivated. Contact tracking resumed without duplicating reminders.',
      });
      await loadLead();
      onDataChanged?.();
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setTogglingTracking(false);
    }
  };

  const handleConfirmCancelDeal = async () => {
    if (!lead || togglingTracking) return;
    setTogglingTracking(true);
    setFeedback(null);
    try {
      const res = await leadsApi.updateContactTracking(leadId, {
        action: 'cancel_deal',
        reason: cancelReason.trim(),
      });
      setLead(res.data);
      setShowCancelDeal(false);
      setCancelReason('');
      setFeedback({
        type: 'success',
        text: 'Deal marked CANCELLED. Automatic follow-up reminders stopped and all history preserved.',
      });
      await loadLead();
      onDataChanged?.();
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setTogglingTracking(false);
    }
  };

  const handleReactivateDeal = async () => {
    if (!lead || togglingTracking) return;
    setTogglingTracking(true);
    setFeedback(null);
    try {
      const res = await leadsApi.updateContactTracking(leadId, {
        action: 'reactivate_deal',
        active: true,
        dealCancelled: false,
      });
      setLead(res.data);
      setFeedback({
        type: 'success',
        text: res.followup?.dueDate
          ? `Deal reactivated. Next follow-up scheduled for ${formatShortDate(res.followup.dueDate)}.`
          : 'Deal reactivated. Contact tracking resumed safely without duplicating reminders.',
      });
      await loadLead();
      onDataChanged?.();
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    } finally {
      setTogglingTracking(false);
    }
  };

  const handleDeleteHistory = async (entryId) => {
    setFeedback(null);
    try {
      await leadsApi.deleteHistory(leadId, entryId);
      await loadLead();
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    }
  };

  const handleToggleFollowup = async (item) => {
    try {
      const nextStatus = item.status === 'completed' ? 'pending' : 'completed';
      await followupsApi.update(item.id, { status: nextStatus });
      await loadLead();
      onDataChanged?.();
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
    }
  };

  const handleConfirmDeleteLead = async () => {
    setDeletingLead(true);
    try {
      await leadsApi.remove(leadId);
      onDataChanged?.();
      onDeleted?.();
    } catch (err) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err) });
      setShowDeleteLead(false);
    } finally {
      setDeletingLead(false);
    }
  };

  if (loading && !lead) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-10 w-36 bg-zinc-200 rounded-lg" />
        <div className="h-44 bg-zinc-200 rounded-xl" />
        <div className="h-64 bg-zinc-200 rounded-xl" />
      </div>
    );
  }

  if (error || !lead) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-700 hover:text-zinc-950"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Leads</span>
        </button>
        <div className="p-6 bg-white border border-zinc-200 rounded-xl text-sm text-rose-700">
          {error || 'Lead not found.'}
        </div>
      </div>
    );
  }

  const safeWebsite = getSafeWebsiteUrl(lead.website);
  const safeSourceUrl = getSafeWebsiteUrl(lead.sourceUrl);
  const safeFacebookUrl = getSafeWebsiteUrl(lead.facebookUrl || lead.platformData?.pageUrl);
  const safeInstagramUrl = getSafeWebsiteUrl(lead.instagramUrl);
  const safeLinkedinUrl = getSafeWebsiteUrl(lead.linkedinUrl);
  const safeDmProfileUrl = getSafeWebsiteUrl(lead.platformData?.decisionMakerProfileUrl);
  const whatsappHref = getWhatsAppHref(lead.whatsapp);
  const history = lead.contactHistory || [];
  const platformLabel =
    SOURCE_PLATFORM_LABELS[lead.sourcePlatform] || lead.source || 'Manual';
  const wa = lead.websiteAnalysis || {};
  const opp = lead.opportunity || {};
  const pData = lead.platformData || {};
  const problems = Array.isArray(lead.identifiedProblems) ? lead.identifiedProblems : [];
  const services = Array.isArray(lead.potentialServices) ? lead.potentialServices : [];
  const tracking = lead.contactTracking || {
    status: 'NO CONTACT',
    active: true,
    dealCancelled: false,
    cancelledAt: null,
    cancellationReason: '',
    messageCount: 0,
    stageLabel: 'No Contact',
    nextFollowupDate: '',
    lastMessageAt: null,
    daysRemaining: null,
  };
  const isDealCancelled = tracking.dealCancelled === true;
  const isTrackingOperational = tracking.active !== false && !isDealCancelled;
  const nextMessageNumber = (tracking.messageCount || 0) + 1;
  const nextIntervalDays = getNextFollowupIntervalDays(tracking.messageCount || 0);

  const analysisRows = [
    ['Website Status', wa.websiteStatus],
    ['Website Quality', wa.websiteQuality],
    ['Mobile Friendly', wa.mobileFriendly],
    ['SEO Condition', wa.seoCondition],
    ['Website Speed', wa.websiteSpeed],
    ['Google Business Profile', wa.googleBusinessProfile],
    ['Social Media Presence', wa.socialMediaPresence],
    ['Online Booking', wa.onlineBooking],
    ['WhatsApp Button', wa.whatsappButton],
    ['Page Activity', pData.pageActivity],
    ['Posting Frequency', pData.postingFrequency],
    ['Content Quality', pData.contentQuality],
    ['Customer Engagement', pData.customerEngagement],
    ['Messenger Available', pData.messengerAvailable],
    ['Last Post Date', pData.lastPostDate ? formatShortDate(pData.lastPostDate) : ''],
    [
      'Last Page Activity',
      pData.lastPageActivityDate ? formatShortDate(pData.lastPageActivityDate) : '',
    ],
  ].filter(([, val]) => Boolean(val));

  const platformRows = [
    ['Place ID', pData.placeId],
    ['Business Status', pData.businessStatus],
    ['Rating', pData.rating !== null && pData.rating !== undefined ? `${pData.rating} / 5` : ''],
    [
      'Total Reviews',
      pData.totalReviews !== null && pData.totalReviews !== undefined
        ? String(pData.totalReviews)
        : '',
    ],
    ['Opening Hours', pData.openingHours],
    ['Facebook Username', pData.username],
    ['Page Category', pData.pageCategory],
    [
      'Followers / Likes',
      pData.followers !== null && pData.followers !== undefined
        ? Number(pData.followers).toLocaleString()
        : '',
    ],
    [
      'Page Rating',
      pData.pageRating !== null && pData.pageRating !== undefined
        ? `${pData.pageRating} / 5`
        : '',
    ],
  ].filter(([, val]) => Boolean(val));

  const hasOpportunity =
    problems.length > 0 ||
    services.length > 0 ||
    opp.opportunityLevel ||
    opp.leadFit ||
    opp.suggestedSolution ||
    (opp.estimatedDealValue !== null && opp.estimatedDealValue !== undefined) ||
    opp.researchNotes;

  return (
    <div className="space-y-6">
      {/* Top action bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 min-h-[40px] text-sm font-medium text-zinc-700 hover:text-zinc-950 self-start"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Leads</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exportingPdf}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg bg-[#FE9A00] text-zinc-950 text-sm font-semibold hover:bg-[#E58A00] disabled:opacity-60 transition-colors"
          >
            {exportingPdf ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Generating PDF...</span>
              </>
            ) : (
              <>
                <FileDown className="w-4 h-4" />
                <span>Export PDF</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => onEdit(lead)}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg border border-zinc-300 bg-white text-sm font-medium text-zinc-800 hover:bg-zinc-50"
          >
            <Pencil className="w-4 h-4" />
            <span>Edit</span>
          </button>
          <button
            type="button"
            onClick={() => setShowDeleteLead(true)}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg border border-rose-200 bg-white text-sm font-medium text-rose-700 hover:bg-rose-50"
          >
            <Trash2 className="w-4 h-4" />
            <span>Delete</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`px-4 py-3 rounded-lg border text-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Primary Summary Card */}
      <section className="bg-white border border-zinc-200 rounded-xl p-5 space-y-5">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-display text-2xl font-bold text-zinc-900">
                {lead.businessName}
              </h2>
              {lead.serialNumber && (
                <button
                  type="button"
                  onClick={handleCopySerial}
                  title="Copy Lead Serial Number"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-900 text-white text-xs font-mono font-semibold hover:bg-zinc-800 transition-colors"
                >
                  <span className="tabular-nums">{lead.serialNumber}</span>
                  {copiedSerial ? (
                    <Check className="w-3.5 h-3.5 text-[#FE9A00]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-zinc-300" />
                  )}
                </button>
              )}
            </div>
            <p className="text-sm text-zinc-500">
              {[lead.categoryName, lead.countryName, lead.city, lead.source]
                .filter(Boolean)
                .join(' · ') || 'No metadata assigned'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 shrink-0">
            <label className="space-y-1 text-xs text-zinc-500">
              <span>Status</span>
              <select
                value={lead.status}
                onChange={(e) => handleLeadPatch({ status: e.target.value })}
                className={`block w-full min-h-[40px] px-3 rounded-lg border border-zinc-300 bg-white text-xs font-medium ${getStatusTextClass(
                  lead.status
                )}`}
              >
                {LEAD_STATUSES.map((st) => (
                  <option key={st} value={st} className="text-zinc-900">
                    {st}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs text-zinc-500">
              <span>Priority</span>
              <select
                value={lead.priority}
                onChange={(e) => handleLeadPatch({ priority: e.target.value })}
                className={`block w-full min-h-[40px] px-3 rounded-lg border border-zinc-300 bg-white text-xs ${getPriorityTextClass(
                  lead.priority
                )}`}
              >
                {LEAD_PRIORITIES.map((p) => (
                  <option key={p} value={p} className="text-zinc-900">
                    {p}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* Quick contact links */}
        <div className="flex flex-wrap gap-2 pt-3 border-t border-zinc-100">
          {lead.phone && (
            <a
              href={`tel:${lead.phone.replace(/[^\d+]/g, '')}`}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg border border-zinc-300 bg-white text-xs font-medium text-zinc-800 hover:bg-zinc-50"
            >
              <Phone className="w-3.5 h-3.5" />
              <span className="tabular-nums">{lead.phone}</span>
            </a>
          )}
          {lead.email && (
            <a
              href={`mailto:${lead.email}`}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg border border-zinc-300 bg-white text-xs font-medium text-zinc-800 hover:bg-zinc-50"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>{lead.email}</span>
            </a>
          )}
          {whatsappHref && (
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
            >
              <span>WhatsApp</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          {safeWebsite && (
            <a
              href={safeWebsite}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg border border-zinc-300 bg-white text-xs font-medium text-zinc-800 hover:bg-zinc-50"
            >
              <span>Website</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          {safeSourceUrl && (
            <a
              href={safeSourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg border border-[#FE9A00] bg-[#FFF6E5] text-xs font-medium text-zinc-950 hover:bg-[#FEECC8]"
            >
              <span>{platformLabel} Listing</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          {safeFacebookUrl && safeFacebookUrl !== safeSourceUrl && (
            <a
              href={safeFacebookUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg border border-zinc-300 bg-white text-xs font-medium text-zinc-800 hover:bg-zinc-50"
            >
              <span>Facebook</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          {safeInstagramUrl && (
            <a
              href={safeInstagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg border border-zinc-300 bg-white text-xs font-medium text-zinc-800 hover:bg-zinc-50"
            >
              <span>Instagram</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          {safeLinkedinUrl && (
            <a
              href={safeLinkedinUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg border border-zinc-300 bg-white text-xs font-medium text-zinc-800 hover:bg-zinc-50"
            >
              <span>LinkedIn</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>

        {/* Automatic Contact & Follow-up Tracking Bar */}
        <div className="pt-3.5 border-t border-zinc-200 space-y-2.5">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
              <ContactTrackingBadge status={tracking.status} />
              <span className="text-zinc-600 tabular-nums">
                Messages:{' '}
                <strong className="text-zinc-900 font-semibold">
                  {tracking.messageCount || 0}
                </strong>
              </span>
              <span className="text-zinc-600">
                Stage:{' '}
                <strong className="text-zinc-900 font-medium">
                  {tracking.stageLabel || 'No Contact'}
                </strong>
              </span>
              <span className="text-zinc-600 tabular-nums">
                Last sent:{' '}
                <strong className="text-zinc-900 font-medium">
                  {tracking.lastMessageAt ? formatDateTime(tracking.lastMessageAt) : '—'}
                </strong>
              </span>
              <span className="text-zinc-600 tabular-nums">
                Next follow-up:{' '}
                <strong className="text-zinc-900 font-medium">
                  {isDealCancelled
                    ? 'Cancelled'
                    : tracking.status === 'INACTIVE'
                      ? 'Paused'
                      : tracking.nextFollowupDate
                        ? `${formatShortDate(tracking.nextFollowupDate)} (${formatDaysRemaining(
                            tracking.daysRemaining,
                            tracking.status
                          )})`
                        : '—'}
                </strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0 self-start lg:self-auto">
              {isDealCancelled ? (
                <button
                  type="button"
                  disabled={togglingTracking}
                  onClick={handleReactivateDeal}
                  className="inline-flex items-center justify-center min-h-[34px] px-3 rounded-lg border border-emerald-600 bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors whitespace-nowrap disabled:opacity-60"
                >
                  {togglingTracking ? 'Updating...' : 'Reactivate Deal'}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={togglingTracking}
                    onClick={handleToggleContactTracking}
                    className={`inline-flex items-center justify-center min-h-[34px] px-3 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60 ${
                      tracking.active !== false
                        ? 'border-zinc-300 bg-zinc-100 text-zinc-800 hover:bg-zinc-200'
                        : 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700'
                    }`}
                  >
                    {togglingTracking
                      ? 'Updating...'
                      : tracking.active !== false
                        ? 'Mark Inactive'
                        : 'Reactivate'}
                  </button>
                  <button
                    type="button"
                    disabled={togglingTracking}
                    onClick={() => {
                      setCancelReason('');
                      setShowCancelDeal(true);
                    }}
                    className="inline-flex items-center justify-center min-h-[34px] px-3 rounded-lg border border-rose-300 bg-rose-50 text-rose-800 text-xs font-semibold hover:bg-rose-100 transition-colors whitespace-nowrap disabled:opacity-60"
                  >
                    Deal Cancel
                  </button>
                </>
              )}
            </div>
          </div>

          {isDealCancelled && (
            <div className="px-3.5 py-2.5 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
              <div className="space-y-0.5 min-w-0">
                <p className="font-semibold">
                  Deal cancelled
                  {tracking.cancelledAt
                    ? ` on ${formatDateTime(tracking.cancelledAt)}`
                    : ''}
                </p>
                {tracking.cancellationReason && (
                  <p className="text-rose-800 break-words">
                    Reason: {tracking.cancellationReason}
                  </p>
                )}
              </div>
              <span className="text-[11px] text-rose-700 whitespace-nowrap">
                Separate from sales status ({lead.status})
              </span>
            </div>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Left: Complete Information */}
        <section className="space-y-6">
          <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-4">
            <h3 className="font-display text-base font-semibold text-zinc-900">
              Business & Contact Details
            </h3>
            <dl className="space-y-3 text-sm">
              {[
                ['Lead Serial #', lead.serialNumber],
                ['Contact Person', lead.contactPerson],
                ['Position', lead.contactPosition],
                ['Decision Maker', lead.decisionMaker],
                ['Decision Maker Contact', lead.decisionMakerContact],
                ['Phone', lead.phone],
                ['WhatsApp', lead.whatsapp],
                ['Business Email', lead.email],
                ['Website', lead.website],
                ['Country', lead.countryName],
                ['Country ISO2', lead.countryISO2],
                ['Calling Code', lead.callingCode],
                ['State / Province', lead.state],
                ['City', lead.city],
                ['Address', lead.address],
                ['Lead Source', lead.source],
                ['Assigned To', lead.assignedTo],
                ['Date Found', lead.dateFound ? formatShortDate(lead.dateFound) : ''],
                ['First Contact', lead.firstContactDate ? formatShortDate(lead.firstContactDate) : ''],
                ['Last Contact', formatShortDate(lead.lastContactDate)],
                ['Next Follow-up', formatShortDate(lead.nextFollowupDate)],
                ['Next Action', lead.nextAction],
                ['Created', formatDateTime(lead.createdAt)],
                ['Updated', formatDateTime(lead.updatedAt)],
              ]
                .filter(
                  ([label, value]) =>
                    Boolean(value) ||
                    ['Contact Person', 'Phone', 'Business Email', 'Country', 'Lead Source'].includes(
                      label
                    )
                )
                .map(([label, value]) => (
                  <div key={label} className="grid grid-cols-5 gap-2">
                    <dt className="col-span-2 text-xs text-zinc-500">{label}</dt>
                    <dd className="col-span-3 text-zinc-900 text-xs sm:text-sm break-words">
                      {value || '—'}
                    </dd>
                  </div>
                ))}
              {safeDmProfileUrl && (
                <div className="grid grid-cols-5 gap-2">
                  <dt className="col-span-2 text-xs text-zinc-500">DM Profile</dt>
                  <dd className="col-span-3 text-xs sm:text-sm">
                    <a
                      href={safeDmProfileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#CC7A00] hover:underline"
                    >
                      <span>Open profile</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </dd>
                </div>
              )}
            </dl>
          </div>

          {lead.description && (
            <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-2">
              <h3 className="font-display text-base font-semibold text-zinc-900">
                Business Description
              </h3>
              <p className="text-sm text-zinc-700 leading-relaxed whitespace-pre-wrap">
                {lead.description}
              </p>
            </div>
          )}

          {platformRows.length > 0 && (
            <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-3">
              <h3 className="font-display text-base font-semibold text-zinc-900">
                {platformLabel} Listing Data
              </h3>
              <dl className="space-y-2.5 text-sm">
                {platformRows.map(([label, value]) => (
                  <div key={label} className="grid grid-cols-5 gap-2">
                    <dt className="col-span-2 text-xs text-zinc-500">{label}</dt>
                    <dd className="col-span-3 text-zinc-900 text-xs sm:text-sm break-words">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {analysisRows.length > 0 && (
            <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-3">
              <h3 className="font-display text-base font-semibold text-zinc-900">
                Online Presence & Audit
              </h3>
              <dl className="space-y-2.5 text-sm">
                {analysisRows.map(([label, value]) => (
                  <div key={label} className="grid grid-cols-5 gap-2">
                    <dt className="col-span-2 text-xs text-zinc-500">{label}</dt>
                    <dd className="col-span-3 text-zinc-900 text-xs sm:text-sm break-words">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {hasOpportunity && (
            <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-3.5">
              <h3 className="font-display text-base font-semibold text-zinc-900">
                Business Opportunity
              </h3>
              <dl className="space-y-2.5 text-sm">
                {opp.opportunityLevel && (
                  <div className="grid grid-cols-5 gap-2">
                    <dt className="col-span-2 text-xs text-zinc-500">Opportunity</dt>
                    <dd className="col-span-3 text-zinc-900 font-medium text-xs sm:text-sm">
                      {opp.opportunityLevel}
                    </dd>
                  </div>
                )}
                {opp.leadFit && (
                  <div className="grid grid-cols-5 gap-2">
                    <dt className="col-span-2 text-xs text-zinc-500">Lead Fit</dt>
                    <dd className="col-span-3 text-zinc-900 text-xs sm:text-sm">{opp.leadFit}</dd>
                  </div>
                )}
                {opp.estimatedDealValue !== null && opp.estimatedDealValue !== undefined && (
                  <div className="grid grid-cols-5 gap-2">
                    <dt className="col-span-2 text-xs text-zinc-500">Est. Deal Value</dt>
                    <dd className="col-span-3 text-zinc-900 tabular-nums text-xs sm:text-sm">
                      {Number(opp.estimatedDealValue).toLocaleString()}
                    </dd>
                  </div>
                )}
              </dl>
              {problems.length > 0 && (
                <div className="pt-2 border-t border-zinc-100 space-y-1">
                  <p className="text-xs font-medium text-zinc-500">Identified Problems</p>
                  <p className="text-xs sm:text-sm text-zinc-800">{problems.join(' · ')}</p>
                </div>
              )}
              {services.length > 0 && (
                <div className="pt-2 border-t border-zinc-100 space-y-1">
                  <p className="text-xs font-medium text-zinc-500">Potential AKorix Services</p>
                  <p className="text-xs sm:text-sm text-zinc-800">{services.join(' · ')}</p>
                </div>
              )}
              {opp.suggestedSolution && (
                <div className="pt-2 border-t border-zinc-100 space-y-1">
                  <p className="text-xs font-medium text-zinc-500">Suggested Solution</p>
                  <p className="text-xs sm:text-sm text-zinc-800 whitespace-pre-wrap">
                    {opp.suggestedSolution}
                  </p>
                </div>
              )}
              {opp.researchNotes && (
                <div className="pt-2 border-t border-zinc-100 space-y-1">
                  <p className="text-xs font-medium text-zinc-500">Research Notes</p>
                  <p className="text-xs sm:text-sm text-zinc-700 whitespace-pre-wrap">
                    {opp.researchNotes}
                  </p>
                </div>
              )}
            </div>
          )}

          {lead.notes && (
            <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-2">
              <h3 className="font-display text-base font-semibold text-zinc-900">Notes</h3>
              <p className="text-sm text-zinc-700 leading-relaxed whitespace-pre-wrap">
                {lead.notes}
              </p>
            </div>
          )}

          <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-zinc-200">
              <h3 className="font-display text-base font-semibold text-zinc-900">
                Linked Follow-ups ({followups.length})
              </h3>
            </div>
            {followups.length === 0 ? (
              <p className="p-5 text-sm text-zinc-500">
                No follow-ups linked to this lead yet.
              </p>
            ) : (
              <div className="divide-y divide-zinc-200">
                {followups.map((item) => (
                  <div
                    key={item.id}
                    className="px-5 py-3 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p
                        className={`text-sm ${
                          item.status === 'completed'
                            ? 'line-through text-zinc-400'
                            : 'text-zinc-900'
                        }`}
                      >
                        {formatShortDate(item.dueDate)} · {item.channel}
                      </p>
                      {item.note && (
                        <p className="text-xs text-zinc-500 break-words">{item.note}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleFollowup(item)}
                      aria-label={
                        item.status === 'completed' ? 'Reopen follow-up' : 'Complete follow-up'
                      }
                      className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border shrink-0 ${
                        item.status === 'completed'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-zinc-300 bg-white text-zinc-500 hover:bg-zinc-50'
                      }`}
                    >
                      <Check className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right: Contact History Timeline & Add Entry */}
        <section className="lg:col-span-2 space-y-6">
          <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-semibold text-zinc-900">
                  Record Sent Message / Contact History
                </h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Automatic follow-up schedule: 1st msg (+2d) → 2nd msg (+3d) → 3rd+ msg (+5d).
                </p>
              </div>
              <ContactTrackingBadge status={tracking.status} size="xs" />
            </div>

            <form onSubmit={handleAddHistory} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="sm:col-span-2 flex items-start gap-2.5 p-3 rounded-lg border border-zinc-200 bg-zinc-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={historyForm.isSent}
                  onChange={(e) =>
                    setHistoryForm((prev) => ({
                      ...prev,
                      isSent: e.target.checked,
                    }))
                  }
                  className="mt-0.5 w-4 h-4 rounded border-zinc-300 accent-[#FE9A00] shrink-0"
                />
                <div className="text-xs space-y-0.5">
                  <span className="font-semibold text-zinc-900 block">
                    Mark this message as sent
                  </span>
                  <span className="text-zinc-600 block">
                    {historyForm.isSent
                      ? isTrackingOperational
                        ? `Will record Message #${nextMessageNumber} as sent and schedule the next follow-up +${nextIntervalDays} days from the sent date/time.`
                        : isDealCancelled
                          ? `Will record Message #${nextMessageNumber} in history. Deal is CANCELLED, so no automatic reminder will be created.`
                          : `Will record Message #${nextMessageNumber} in history. Lead is INACTIVE, so no automatic reminder will be created.`
                      : 'Leave unchecked to log an internal note or contact attempt without advancing the automatic 2→3→5 day sequence.'}
                  </span>
                </div>
              </label>

              <label className="space-y-1 text-sm">
                <span className="font-medium text-zinc-700">
                  {historyForm.isSent ? 'Date & Time Sent *' : 'Contact Date & Time *'}
                </span>
                <input
                  type="datetime-local"
                  required
                  value={historyForm.sentAt}
                  onChange={(e) =>
                    setHistoryForm((prev) => ({
                      ...prev,
                      sentAt: e.target.value,
                      contactDate: e.target.value ? e.target.value.slice(0, 10) : prev.contactDate,
                    }))
                  }
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-300 bg-white text-zinc-900"
                />
              </label>

              <label className="space-y-1 text-sm">
                <span className="font-medium text-zinc-700">Contact Channel *</span>
                <select
                  value={historyForm.method}
                  onChange={(e) =>
                    setHistoryForm((prev) => ({ ...prev, method: e.target.value }))
                  }
                  className="w-full min-h-[44px] px-3 rounded-lg border border-zinc-300 bg-white text-zinc-900"
                >
                  {CONTACT_METHODS.map((method) => (
                    <option key={method} value={method}>
                      {method}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-sm sm:col-span-2">
                <span className="font-medium text-zinc-700">
                  Message Content / Summary *
                </span>
                <input
                  type="text"
                  required
                  maxLength={500}
                  value={historyForm.outcome}
                  onChange={(e) =>
                    setHistoryForm((prev) => ({ ...prev, outcome: e.target.value }))
                  }
                  placeholder="e.g. Sent intro proposal offering custom website redesign"
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400"
                />
              </label>

              <label className="space-y-1 text-sm sm:col-span-2">
                <span className="font-medium text-zinc-700">Optional Notes</span>
                <textarea
                  rows={2}
                  value={historyForm.notes}
                  onChange={(e) =>
                    setHistoryForm((prev) => ({ ...prev, notes: e.target.value }))
                  }
                  placeholder="Key details or reminders for next touchpoint..."
                  className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-300 bg-white text-zinc-900 placeholder:text-zinc-400"
                />
              </label>

              {!historyForm.isSent ? (
                <label className="space-y-1 text-sm">
                  <span className="font-medium text-zinc-700">
                    Manual Next Follow-up Date
                  </span>
                  <input
                    type="date"
                    value={historyForm.nextFollowupDate}
                    onChange={(e) =>
                      setHistoryForm((prev) => ({
                        ...prev,
                        nextFollowupDate: e.target.value,
                      }))
                    }
                    className="w-full min-h-[44px] px-3.5 rounded-lg border border-zinc-300 bg-white text-zinc-900"
                  />
                </label>
              ) : (
                <div className="flex items-center px-3.5 py-2 rounded-lg bg-zinc-50 border border-zinc-200 text-xs text-zinc-700">
                  {isTrackingOperational ? (
                    <span>
                      Auto-schedule: <strong>+{nextIntervalDays} days</strong> after sent
                      date/time
                    </span>
                  ) : isDealCancelled ? (
                    <span>Deal is CANCELLED — reminder paused</span>
                  ) : (
                    <span>Lead is INACTIVE — reminder paused</span>
                  )}
                </div>
              )}

              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={savingHistory}
                  className="w-full min-h-[44px] px-5 rounded-lg bg-[#FE9A00] text-zinc-950 text-sm font-semibold hover:bg-[#E58A00] disabled:opacity-60 transition-colors"
                >
                  {savingHistory
                    ? 'Saving...'
                    : historyForm.isSent
                      ? `Save Message #${nextMessageNumber} as Sent`
                      : 'Add Contact Entry'}
                </button>
              </div>
            </form>
          </div>

          <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-zinc-200 flex items-baseline justify-between gap-2">
              <h3 className="font-display text-base font-semibold text-zinc-900">
                Contact History Timeline
              </h3>
              <span className="text-xs text-zinc-500 tabular-nums">
                {history.length} {history.length === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            {history.length === 0 ? (
              <p className="p-6 text-sm text-zinc-500">
                No contact history logged yet. Record your first call, email, or message above.
              </p>
            ) : (
              <div className="divide-y divide-zinc-200">
                {history.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-4 sm:p-5 flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {entry.isSent && (
                          <span className="inline-flex items-center h-5 px-2 rounded border border-emerald-700 bg-emerald-600 text-white text-[10px] font-bold uppercase tracking-wide whitespace-nowrap">
                            {entry.messageNumber ? `Msg #${entry.messageNumber} · Sent` : 'Sent'}
                          </span>
                        )}
                        <p className="text-sm font-semibold text-zinc-900">
                          {entry.messageSummary || entry.outcome}
                        </p>
                      </div>
                      <p className="text-xs text-zinc-500 tabular-nums">
                        {entry.sentAt
                          ? formatDateTime(entry.sentAt)
                          : formatShortDate(entry.contactDate)}{' '}
                        · {entry.channel || entry.method}
                        {entry.intervalDays ? ` · +${entry.intervalDays}d cycle` : ''}
                        {entry.nextFollowupDate
                          ? ` · Next follow-up: ${formatShortDate(entry.nextFollowupDate)}`
                          : ''}
                      </p>
                      {entry.notes && (
                        <p className="text-sm text-zinc-700 leading-relaxed pt-0.5 whitespace-pre-wrap">
                          {entry.notes}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteHistory(entry.id)}
                      aria-label="Delete contact entry"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-400 hover:bg-rose-50 hover:text-rose-700 shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={showCancelDeal}
        title="Cancel Deal"
        message={`Mark the deal for "${lead.businessName}" as CANCELLED? Automatic follow-up scheduling will stop and pending reminders will be removed from active reminder lists. The lead and all contact history will be preserved and can be reactivated later.`}
        confirmLabel="Confirm Deal Cancel"
        cancelLabel="Keep Active"
        busy={togglingTracking}
        danger={true}
        onConfirm={handleConfirmCancelDeal}
        onCancel={() => {
          if (!togglingTracking) setShowCancelDeal(false);
        }}
      >
        <label className="block space-y-1 text-sm">
          <span className="font-medium text-zinc-700">
            Cancellation Reason <span className="text-zinc-400 font-normal">(optional)</span>
          </span>
          <textarea
            rows={3}
            maxLength={500}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="e.g. Budget frozen until next quarter, chose in-house team..."
            className="w-full px-3 py-2 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-900 placeholder:text-zinc-400"
          />
        </label>
      </ConfirmDialog>

      <ConfirmDialog
        open={showDeleteLead}
        title="Delete Lead"
        message={`Permanently delete "${lead.businessName}" and any linked follow-ups? This cannot be undone.`}
        busy={deletingLead}
        onConfirm={handleConfirmDeleteLead}
        onCancel={() => setShowDeleteLead(false)}
      />
    </div>
  );
}

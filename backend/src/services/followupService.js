import { getStorageRepository } from './storage/index.js';
import { generateId } from '../utils/idGenerator.js';
import { collapseWhitespace } from '../utils/normalize.js';
import {
  FOLLOWUP_STATUSES,
  canonicalizeContactMethod,
} from '../config/constants.js';
import { logActivity } from './activityLogService.js';
import {
  AUTO_FOLLOWUP_SOURCE,
  computeContactTrackingState,
  getLocalDateString,
} from './contactTrackingService.js';

function createAppError(message, statusCode = 400, code = 'VALIDATION_ERROR') {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

export function getTodayDateString() {
  return getLocalDateString(new Date());
}

export function extractDateOnly(value) {
  const str = String(value || '').trim();
  if (!str) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toISOString().slice(0, 10);
}

export function classifyFollowupBucket(followup, today = getTodayDateString()) {
  if (followup.status === 'completed') return 'completed';
  if (followup.status === 'cancelled') return 'cancelled';
  const due = extractDateOnly(followup.dueDate);
  if (!due) return 'upcoming';
  if (due < today) return 'overdue';
  if (due === today) return 'today';
  return 'upcoming';
}

function hydrateFollowup(item, leadsById, today, now) {
  const lead = leadsById.get(item.leadId) || null;
  const dueDate = extractDateOnly(item.dueDate);
  const tracking = lead ? computeContactTrackingState(lead, now) : null;
  const isAutoTracking =
    item.autoTracking === true || item.source === AUTO_FOLLOWUP_SOURCE;

  return {
    ...item,
    dueDate,
    dueAt: item.dueAt || null,
    channel: item.channel || 'Phone',
    bucket: classifyFollowupBucket(item, today),
    autoTracking: isAutoTracking,
    messageNumber:
      typeof item.messageNumber === 'number' ? item.messageNumber : null,
    stage: item.stage || '',
    leadBusinessName: lead
      ? lead.businessName || lead.companyName || item.leadCompanyName || ''
      : item.leadBusinessName || item.leadCompanyName || 'Deleted Lead',
    leadContactPerson: lead ? lead.contactPerson || lead.contactName || '' : '',
    leadPhone: lead ? lead.phone || '' : '',
    leadWhatsapp: lead ? lead.whatsapp || '' : '',
    leadStatus: lead ? lead.status || '' : '',
    leadPriority: lead ? lead.priority || 'Medium' : 'Medium',
    leadContactTrackingActive: tracking ? tracking.active : true,
    leadContactTrackingDealCancelled: tracking ? tracking.dealCancelled : false,
    leadContactTrackingPaused: tracking ? tracking.isPaused : false,
    leadContactTrackingStatus: tracking ? tracking.status : 'NO CONTACT',
    leadCancelledAt: tracking ? tracking.cancelledAt : null,
    leadCancellationReason: tracking ? tracking.cancellationReason : '',
    leadMessageCount: tracking ? tracking.messageCount : 0,
    leadDaysRemaining: tracking ? tracking.daysRemaining : null,
    leadTrackingStageLabel: tracking ? tracking.stageLabel : '',
    leadExists: Boolean(lead),
  };
}

export async function listFollowups({
  leadId = '',
  bucket = '',
  status = '',
  dueDate = '',
  dateFrom = '',
  dateTo = '',
  search = '',
  includeInactive = false,
} = {}) {
  const storage = getStorageRepository();
  const [records, leads] = await Promise.all([
    storage.list('followups'),
    storage.list('leads'),
  ]);

  const leadsById = new Map(leads.map((l) => [l.id, l]));
  const now = new Date();
  const today = getLocalDateString(now);

  const hydratedAll = records
    .filter((item) => (!leadId ? true : item.leadId === leadId))
    .map((item) => hydrateFollowup(item, leadsById, today, now));

  const isPendingInactive = (item) =>
    item.leadExists &&
    item.leadContactTrackingActive === false &&
    item.leadContactTrackingDealCancelled !== true &&
    item.status === 'pending';

  const isPendingCancelled = (item) =>
    item.leadExists &&
    item.leadContactTrackingDealCancelled === true &&
    item.status === 'pending';

  const isPendingPaused = (item) => isPendingInactive(item) || isPendingCancelled(item);

  const inactiveExcluded = hydratedAll.filter(isPendingInactive).length;
  const cancelledExcluded = hydratedAll.filter(isPendingCancelled).length;
  const pausedExcluded = inactiveExcluded + cancelledExcluded;

  const activeScoped = leadId
    ? hydratedAll
    : hydratedAll.filter((item) => !isPendingPaused(item));

  const counts = {
    all: activeScoped.length,
    today: activeScoped.filter((f) => f.bucket === 'today').length,
    overdue: activeScoped.filter((f) => f.bucket === 'overdue').length,
    upcoming: activeScoped.filter((f) => f.bucket === 'upcoming').length,
    completed: activeScoped.filter((f) => f.bucket === 'completed').length,
    inactiveExcluded,
    cancelledExcluded,
    pausedExcluded,
  };

  const query = collapseWhitespace(search).toLowerCase();
  const showInactive =
    Boolean(leadId) ||
    includeInactive === true ||
    String(includeInactive).toLowerCase() === 'true';

  const listSource = showInactive ? hydratedAll : activeScoped;

  const filtered = listSource
    .filter((item) => {
      if (bucket && bucket !== 'all' && item.bucket !== bucket) return false;
      if (status && item.status !== status) return false;
      if (dueDate && item.dueDate !== dueDate) return false;
      if (dateFrom && item.dueDate && item.dueDate < dateFrom) return false;
      if (dateTo && item.dueDate && item.dueDate > dateTo) return false;
      if (!query) return true;
      return [
        item.leadBusinessName,
        item.leadContactPerson,
        item.channel,
        item.note,
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(query));
    })
    .sort((a, b) => {
      if (a.status === 'completed' && b.status !== 'completed') return 1;
      if (a.status !== 'completed' && b.status === 'completed') return -1;
      if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
        return a.dueDate.localeCompare(b.dueDate);
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  return { items: filtered, counts };
}

export async function getOpenAutoFollowupsForLead(leadId) {
  const storage = getStorageRepository();
  const linked = await storage.list(
    'followups',
    (item) =>
      item.leadId === leadId &&
      item.status === 'pending' &&
      (item.autoTracking === true || item.source === AUTO_FOLLOWUP_SOURCE)
  );
  return linked.sort((a, b) =>
    String(a.dueDate || '').localeCompare(String(b.dueDate || ''))
  );
}

export async function completeOpenAutoFollowupsForLead(
  leadId,
  reason = 'superseded_by_sent_message',
  keepId = ''
) {
  const storage = getStorageRepository();
  const open = await getOpenAutoFollowupsForLead(leadId);
  const now = new Date().toISOString();
  let completedCount = 0;

  for (const item of open) {
    if (keepId && item.id === keepId) continue;
    await storage.update('followups', item.id, (current) => ({
      ...current,
      status: 'completed',
      completedAt: current.completedAt || now,
      completionReason: reason,
      updatedAt: now,
    }));
    completedCount += 1;
  }

  return completedCount;
}

export async function createFollowup({
  leadId,
  dueDate,
  dueAt = null,
  note = '',
  channel = 'Phone',
  source = 'manual',
  autoTracking = false,
  messageNumber = null,
  stage = '',
  syncLeadNextDate = true,
}) {
  const storage = getStorageRepository();
  const lead = await storage.getById('leads', leadId);
  if (!lead) {
    throw createAppError('Linked lead not found.', 404, 'LEAD_NOT_FOUND');
  }

  const normalizedDueDate = extractDateOnly(dueDate) || getTodayDateString();
  const normalizedChannel = canonicalizeContactMethod(channel) || collapseWhitespace(channel) || 'Phone';
  const businessName = lead.businessName || lead.companyName || '';
  const now = new Date().toISOString();

  const record = {
    id: generateId('followup'),
    leadId,
    leadBusinessName: businessName,
    leadCompanyName: businessName,
    channel: normalizedChannel,
    dueDate: normalizedDueDate,
    dueAt: dueAt || null,
    status: 'pending',
    note: collapseWhitespace(note).slice(0, 1000),
    source,
    autoTracking: Boolean(autoTracking || source === AUTO_FOLLOWUP_SOURCE),
    messageNumber: typeof messageNumber === 'number' ? messageNumber : null,
    stage: stage || '',
    completedAt: null,
    completionReason: null,
    createdAt: now,
    updatedAt: now,
  };

  await storage.create('followups', record);

  // Keep the lead's nextFollowupDate synchronized for manual follow-ups
  if (
    syncLeadNextDate &&
    (!lead.nextFollowupDate || normalizedDueDate <= lead.nextFollowupDate)
  ) {
    await storage.update('leads', leadId, (current) => ({
      ...current,
      nextFollowupDate: normalizedDueDate,
      updatedAt: now,
    }));
  }

  await logActivity({
    action: 'followup.created',
    entityType: 'followup',
    entityId: record.id,
    summary: `Scheduled ${normalizedChannel} follow-up for "${businessName}" on ${normalizedDueDate}.`,
  });

  return record;
}

export async function updateFollowup(id, patch = {}) {
  const storage = getStorageRepository();

  if (patch.status !== undefined && !FOLLOWUP_STATUSES.includes(patch.status)) {
    throw createAppError(
      `Follow-up status must be one of: ${FOLLOWUP_STATUSES.join(', ')}.`,
      400,
      'INVALID_STATUS'
    );
  }

  const now = new Date().toISOString();
  const updated = await storage.update('followups', id, (current) => {
    const nextStatus = patch.status !== undefined ? patch.status : current.status;
    return {
      ...current,
      status: nextStatus,
      dueDate:
        patch.dueDate !== undefined
          ? extractDateOnly(patch.dueDate) || current.dueDate
          : current.dueDate,
      channel:
        patch.channel !== undefined
          ? canonicalizeContactMethod(patch.channel) ||
            collapseWhitespace(patch.channel) ||
            current.channel
          : current.channel,
      note:
        patch.note !== undefined
          ? collapseWhitespace(patch.note).slice(0, 1000)
          : current.note,
      completedAt:
        nextStatus === 'completed'
          ? current.completedAt || now
          : nextStatus === 'pending'
            ? null
            : current.completedAt,
      updatedAt: now,
    };
  });

  if (!updated) {
    throw createAppError('Follow-up not found.', 404, 'FOLLOWUP_NOT_FOUND');
  }

  await logActivity({
    action: updated.status === 'completed' ? 'followup.completed' : 'followup.updated',
    entityType: 'followup',
    entityId: id,
    summary:
      updated.status === 'completed'
        ? `Completed follow-up for "${updated.leadBusinessName || updated.leadCompanyName}".`
        : `Updated follow-up for "${updated.leadBusinessName || updated.leadCompanyName}".`,
  });

  return updated;
}

export async function deleteFollowup(id) {
  const storage = getStorageRepository();
  const removed = await storage.remove('followups', id);
  if (!removed) {
    throw createAppError('Follow-up not found.', 404, 'FOLLOWUP_NOT_FOUND');
  }

  await logActivity({
    action: 'followup.deleted',
    entityType: 'followup',
    entityId: id,
    summary: `Deleted follow-up for "${removed.leadBusinessName || removed.leadCompanyName}".`,
  });

  return removed;
}

export async function deleteFollowupsByLeadId(leadId) {
  const storage = getStorageRepository();
  const linked = await storage.list('followups', (item) => item.leadId === leadId);
  for (const item of linked) {
    await storage.remove('followups', item.id);
  }
  return linked.length;
}

/**
 * Pure contact tracking & automatic follow-up schedule engine.
 *
 * Schedule sequence (only advances when a message is explicitly marked as sent):
 *   0 sent messages  -> NO CONTACT (red), no reminder date
 *   1st sent message -> CONTACTED (green), next follow-up +2 days
 *   2nd sent message -> CONTACTED (green), next follow-up +3 days
 *   3rd sent message -> CONTACTED (green), next follow-up +5 days
 *   4th+ sent msg    -> CONTACTED (green), next follow-up +5 days (recurring)
 *
 * When the scheduled follow-up date/time arrives or passes while active,
 * status automatically resolves to PENDING (yellow).
 * When a lead is marked INACTIVE, status resolves to INACTIVE (neutral gray),
 * automatic scheduling pauses, and pending reminders are excluded from active
 * follow-up views while all historical records are preserved.
 */

export const CONTACT_TRACKING_STATUSES = Object.freeze({
  NO_CONTACT: 'NO CONTACT',
  CONTACTED: 'CONTACTED',
  PENDING: 'PENDING',
  INACTIVE: 'INACTIVE',
  DEAL_CANCELLED: 'DEAL CANCELLED',
});

export const AUTO_FOLLOWUP_SOURCE = 'auto_contact_sequence';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function getLocalDateString(input = new Date()) {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function extractDateOnlySafe(value) {
  const str = String(value || '').trim();
  if (!str) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return '';
  return getLocalDateString(parsed);
}

export function getFollowupIntervalDays(messageCount) {
  const count = Number(messageCount) || 0;
  if (count <= 0) return null;
  if (count === 1) return 2;
  if (count === 2) return 3;
  return 5;
}

export function getNextFollowupIntervalDays(currentMessageCount) {
  return getFollowupIntervalDays((Number(currentMessageCount) || 0) + 1);
}

export function getStageKey(messageCount) {
  const count = Number(messageCount) || 0;
  if (count <= 0) return 'no_contact';
  if (count === 1) return 'message_1_2d';
  if (count === 2) return 'message_2_3d';
  if (count === 3) return 'message_3_5d';
  return 'recurring_5d';
}

export function getStageLabel(messageCount) {
  const count = Number(messageCount) || 0;
  if (count <= 0) return 'No Contact';
  if (count === 1) return '1st Message (+2 days)';
  if (count === 2) return '2nd Message (+3 days)';
  if (count === 3) return '3rd Message (+5 days)';
  return `Message #${count} (+5 days recurring)`;
}

export function addDaysToIso(isoString, days) {
  const base = isoString ? new Date(isoString) : new Date();
  if (Number.isNaN(base.getTime())) return '';
  return new Date(base.getTime() + days * MS_PER_DAY).toISOString();
}

export function parseSentAtTimestamp(sentAt, contactDate, now = new Date()) {
  const rawSent = String(sentAt || '').trim();
  if (rawSent) {
    const parsed = new Date(rawSent);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }

  const dateOnly = extractDateOnlySafe(contactDate);
  if (dateOnly) {
    const [y, m, d] = dateOnly.split('-').map(Number);
    const localDate = new Date(
      y,
      m - 1,
      d,
      now.getHours(),
      now.getMinutes(),
      now.getSeconds(),
      now.getMilliseconds()
    );
    if (!Number.isNaN(localDate.getTime())) {
      return localDate.toISOString();
    }
  }

  return now.toISOString();
}

export function buildInitialContactTracking() {
  return {
    status: CONTACT_TRACKING_STATUSES.NO_CONTACT,
    active: true,
    messageCount: 0,
    stage: 'no_contact',
    stageLabel: 'No Contact',
    intervalDays: null,
    lastMessageAt: null,
    lastMessageDate: '',
    nextFollowupAt: null,
    nextFollowupDate: '',
    deactivatedAt: null,
    reactivatedAt: null,
    dealCancelled: false,
    cancelledAt: null,
    cancellationReason: '',
  };
}

export function getPersistedMessageCount(lead) {
  const raw = lead?.contactTracking;
  if (raw && typeof raw.messageCount === 'number' && Number.isFinite(raw.messageCount)) {
    return Math.max(0, Math.floor(raw.messageCount));
  }
  const history = Array.isArray(lead?.contactHistory) ? lead.contactHistory : [];
  return history.filter((entry) => entry && entry.isSent === true).length;
}

export function normalizeContactStatusFilter(value) {
  const raw = String(value || '')
    .trim()
    .toUpperCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');
  if (raw === 'NO CONTACT' || raw === 'NOCONTACT') return CONTACT_TRACKING_STATUSES.NO_CONTACT;
  if (raw === 'CONTACTED') return CONTACT_TRACKING_STATUSES.CONTACTED;
  if (raw === 'PENDING') return CONTACT_TRACKING_STATUSES.PENDING;
  if (raw === 'INACTIVE') return CONTACT_TRACKING_STATUSES.INACTIVE;
  if (
    raw === 'DEAL CANCELLED' ||
    raw === 'DEAL CANCELED' ||
    raw === 'CANCELLED' ||
    raw === 'CANCELED'
  ) {
    return CONTACT_TRACKING_STATUSES.DEAL_CANCELLED;
  }
  return '';
}

/**
 * Computes the live contact tracking state for any lead (including legacy leads)
 * without mutating stored data.
 */
export function computeContactTrackingState(lead, now = new Date()) {
  const raw =
    lead?.contactTracking && typeof lead.contactTracking === 'object'
      ? lead.contactTracking
      : {};

  const active = raw.active !== false;
  const dealCancelled = raw.dealCancelled === true;
  const cancelledAt = raw.cancelledAt || null;
  const cancellationReason = String(raw.cancellationReason || '').trim();
  const isPaused = !active || dealCancelled;
  const messageCount = getPersistedMessageCount(lead);
  const stage = getStageKey(messageCount);
  const stageLabel = getStageLabel(messageCount);
  const intervalDays = getFollowupIntervalDays(messageCount);
  const nextIntervalDays = getNextFollowupIntervalDays(messageCount);

  const lastMessageAt = raw.lastMessageAt || null;
  const lastMessageDate =
    extractDateOnlySafe(raw.lastMessageDate) ||
    (lastMessageAt ? extractDateOnlySafe(lastMessageAt) : '');

  const nextFollowupAt = raw.nextFollowupAt || null;
  const nextFollowupDate =
    extractDateOnlySafe(raw.nextFollowupDate) ||
    (nextFollowupAt ? extractDateOnlySafe(nextFollowupAt) : '');

  let status = CONTACT_TRACKING_STATUSES.NO_CONTACT;
  let isDue = false;
  let isOverdue = false;
  let daysRemaining = null;

  if (dealCancelled) {
    status = CONTACT_TRACKING_STATUSES.DEAL_CANCELLED;
  } else if (!active) {
    status = CONTACT_TRACKING_STATUSES.INACTIVE;
  } else if (messageCount <= 0) {
    status = CONTACT_TRACKING_STATUSES.NO_CONTACT;
  } else if (nextFollowupAt || nextFollowupDate) {
    const nowMs = now.getTime();
    const todayStr = getLocalDateString(now);

    let dueMs;
    if (nextFollowupAt) {
      const parsedDue = new Date(nextFollowupAt);
      dueMs = Number.isNaN(parsedDue.getTime()) ? NaN : parsedDue.getTime();
    } else {
      const [y, m, d] = nextFollowupDate.split('-').map(Number);
      dueMs = new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
    }

    const dueDateStr =
      nextFollowupDate || (!Number.isNaN(dueMs) ? getLocalDateString(new Date(dueMs)) : '');

    if (!Number.isNaN(dueMs)) {
      const diffMs = dueMs - nowMs;
      const diffDays = Math.ceil(diffMs / MS_PER_DAY);

      if (nowMs >= dueMs || (dueDateStr && todayStr >= dueDateStr)) {
        status = CONTACT_TRACKING_STATUSES.PENDING;
        isDue = true;
        isOverdue = Boolean(dueDateStr && todayStr > dueDateStr) || diffMs <= -MS_PER_DAY;
        daysRemaining = dueDateStr === todayStr ? 0 : Math.min(0, diffDays);
      } else {
        status = CONTACT_TRACKING_STATUSES.CONTACTED;
        isDue = false;
        isOverdue = false;
        daysRemaining = Math.max(1, diffDays);
      }
    } else {
      status = CONTACT_TRACKING_STATUSES.CONTACTED;
    }
  } else {
    status = CONTACT_TRACKING_STATUSES.CONTACTED;
  }

  return {
    status,
    active,
    dealCancelled,
    isPaused,
    cancelledAt,
    cancellationReason,
    messageCount,
    stage,
    stageLabel,
    intervalDays,
    nextIntervalDays,
    lastMessageAt,
    lastMessageDate,
    nextFollowupAt: messageCount > 0 ? nextFollowupAt : null,
    nextFollowupDate: messageCount > 0 ? nextFollowupDate : '',
    daysRemaining,
    isDue,
    isOverdue,
    deactivatedAt: raw.deactivatedAt || null,
    reactivatedAt: raw.reactivatedAt || null,
  };
}

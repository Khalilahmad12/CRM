import crypto from 'node:crypto';

const PREFIX_MAP = Object.freeze({
  lead: 'lead',
  country: 'ctry',
  category: 'cat',
  followup: 'fup',
  contactHistory: 'hist',
  user: 'usr',
  activityLog: 'log',
  batch: 'imp',
});

export function generateId(entityType = 'rec') {
  const prefix = PREFIX_MAP[entityType] || 'rec';
  return `${prefix}_${crypto.randomUUID()}`;
}

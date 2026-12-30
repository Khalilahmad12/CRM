import { getStorageRepository } from './storage/index.js';
import { generateId } from '../utils/idGenerator.js';

export async function logActivity({
  action,
  entityType,
  entityId = null,
  summary,
  metadata = {},
}) {
  const storage = getStorageRepository();
  const entry = {
    id: generateId('activityLog'),
    action: String(action || 'unknown'),
    entityType: String(entityType || 'system'),
    entityId,
    summary: String(summary || ''),
    metadata: metadata && typeof metadata === 'object' ? metadata : {},
    createdAt: new Date().toISOString(),
  };

  return storage.create('activityLogs', entry);
}

export async function listActivityLogs({ limit = 50, entityType = '' } = {}) {
  const storage = getStorageRepository();
  const normalizedType = String(entityType || '').trim();
  const records = await storage.list(
    'activityLogs',
    normalizedType ? (item) => item.entityType === normalizedType : null
  );

  return records
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, Math.min(Math.max(Number(limit) || 50, 1), 200));
}

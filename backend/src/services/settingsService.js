import { getStorageRepository } from './storage/index.js';
import { logActivity } from './activityLogService.js';

const ALLOWED_KEYS = new Set([
  'companyName',
  'applicationName',
  'defaultLeadStatus',
  'defaultCurrency',
  'autoRegisterCountries',
  'autoRegisterCategories',
  'duplicateCheckFields',
  'importMaxRows',
]);

export async function getSettings() {
  const storage = getStorageRepository();
  return storage.getSettings();
}

export async function updateSettings(patch) {
  const filtered = {};
  for (const [key, value] of Object.entries(patch || {})) {
    if (ALLOWED_KEYS.has(key)) {
      filtered[key] = value;
    }
  }

  const storage = getStorageRepository();
  const updated = await storage.updateSettings(filtered);

  await logActivity({
    action: 'settings.updated',
    entityType: 'settings',
    entityId: 'settings',
    summary: `Updated workspace settings (${Object.keys(filtered).join(', ') || 'no changes'}).`,
  });

  return updated;
}

import {
  FUTURE_PLATFORM_TEMPLATES,
  createDefaultDataEntrySettings,
  createPlatformFromTemplate,
  getDefaultPlatformById,
  normalizeDataEntrySettings,
} from '../config/dataEntryDefaults.js';
import { getStorageRepository } from './storage/index.js';
import { logActivity } from './activityLogService.js';

function createAppError(message, statusCode = 400, code = 'VALIDATION_ERROR') {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

export async function getDataEntrySettings() {
  const storage = getStorageRepository();
  const { raw, recoveredFromFileError } = await storage.readDataEntrySettingsRaw();

  if (recoveredFromFileError || !raw) {
    const defaults = createDefaultDataEntrySettings();
    await storage.writeDataEntrySettings(defaults);
    return {
      ...defaults,
      recovered: true,
      templates: FUTURE_PLATFORM_TEMPLATES,
    };
  }

  const { settings, recovered } = normalizeDataEntrySettings(raw);
  if (recovered) {
    await storage.writeDataEntrySettings(settings);
  }

  return {
    ...settings,
    recovered,
    templates: FUTURE_PLATFORM_TEMPLATES,
  };
}

export async function getPlatformConfig(platformId) {
  const settings = await getDataEntrySettings();
  const platform = settings.platforms.find((p) => p.id === platformId) || null;
  if (!platform) {
    throw createAppError(`Platform "${platformId}" not found.`, 404, 'PLATFORM_NOT_FOUND');
  }
  return platform;
}

export async function addPlatformConfig(input) {
  const storage = getStorageRepository();
  const current = await getDataEntrySettings();
  const nextOrder = current.platforms.length + 1;

  const newPlatform = createPlatformFromTemplate({
    ...input,
    order: nextOrder,
  });

  if (current.platforms.some((p) => p.id === newPlatform.id)) {
    throw createAppError(
      `A platform with ID "${newPlatform.id}" already exists.`,
      409,
      'DUPLICATE_PLATFORM_ID'
    );
  }

  const updatedSettings = {
    schemaVersion: current.schemaVersion,
    updatedAt: new Date().toISOString(),
    platforms: [...current.platforms, newPlatform].map((p, idx) => ({
      ...p,
      order: idx + 1,
    })),
  };

  await storage.writeDataEntrySettings(updatedSettings);

  await logActivity({
    action: 'data_entry_settings.platform_added',
    entityType: 'settings',
    entityId: newPlatform.id,
    summary: `Added Data Entry platform configuration "${newPlatform.name}".`,
  });

  return {
    platform: newPlatform,
    settings: { ...updatedSettings, templates: FUTURE_PLATFORM_TEMPLATES },
  };
}

export async function updatePlatformConfig(platformId, patch) {
  const storage = getStorageRepository();
  const current = await getDataEntrySettings();
  const idx = current.platforms.findIndex((p) => p.id === platformId);
  if (idx === -1) {
    throw createAppError(`Platform "${platformId}" not found.`, 404, 'PLATFORM_NOT_FOUND');
  }

  const existing = current.platforms[idx];
  const updatedPlatform = {
    ...existing,
    ...patch,
    id: existing.id, // immutable
    isBuiltIn: existing.isBuiltIn,
    isImplemented: existing.isImplemented,
    defaults: patch.defaults || existing.defaults,
    sections: patch.sections || existing.sections,
    fields: patch.fields || existing.fields,
  };

  const nextPlatforms = [...current.platforms];
  nextPlatforms[idx] = updatedPlatform;
  nextPlatforms.sort((a, b) => a.order - b.order);
  const reordered = nextPlatforms.map((p, i) => ({ ...p, order: i + 1 }));

  const updatedSettings = {
    schemaVersion: current.schemaVersion,
    updatedAt: new Date().toISOString(),
    platforms: reordered,
  };

  await storage.writeDataEntrySettings(updatedSettings);

  await logActivity({
    action: 'data_entry_settings.platform_updated',
    entityType: 'settings',
    entityId: platformId,
    summary: `Updated Data Entry settings for "${updatedPlatform.name}".`,
  });

  return {
    platform: reordered.find((p) => p.id === platformId),
    settings: { ...updatedSettings, templates: FUTURE_PLATFORM_TEMPLATES },
  };
}

export async function setPlatformEnabled(platformId, enabled) {
  return updatePlatformConfig(platformId, { enabled: Boolean(enabled) });
}

export async function updatePlatformFieldConfig(platformId, fieldKey, patch) {
  const current = await getDataEntrySettings();
  const platform = current.platforms.find((p) => p.id === platformId);
  if (!platform) {
    throw createAppError(`Platform "${platformId}" not found.`, 404, 'PLATFORM_NOT_FOUND');
  }
  const fieldIdx = platform.fields.findIndex((f) => f.key === fieldKey);
  if (fieldIdx === -1) {
    throw createAppError(
      `Field "${fieldKey}" not found on platform "${platformId}".`,
      404,
      'FIELD_NOT_FOUND'
    );
  }

  const nextFields = [...platform.fields];
  const updatedField = {
    ...nextFields[fieldIdx],
    ...patch,
    key: nextFields[fieldIdx].key, // immutable
  };
  nextFields[fieldIdx] = updatedField;

  // Re-normalize order within same section, honoring explicit requested order
  const secId = updatedField.sectionId;
  const otherFields = nextFields.filter((f) => f.sectionId !== secId);
  const secFields = nextFields
    .filter((f) => f.sectionId === secId && f.key !== fieldKey)
    .sort((a, b) => a.order - b.order);

  if (patch.order !== undefined) {
    const insertIdx = Math.min(Math.max(Number(patch.order) - 1, 0), secFields.length);
    secFields.splice(insertIdx, 0, updatedField);
  } else {
    const origIdx = Math.min(Math.max(updatedField.order - 1, 0), secFields.length);
    secFields.splice(origIdx, 0, updatedField);
  }

  const reindexed = secFields.map((f, idx) => ({ ...f, order: idx + 1 }));
  return updatePlatformConfig(platformId, { fields: [...otherFields, ...reindexed] });
}

export async function reorderPlatforms(orderedIds) {
  const storage = getStorageRepository();
  const current = await getDataEntrySettings();
  const byId = new Map(current.platforms.map((p) => [p.id, p]));
  const reordered = orderedIds
    .map((id, idx) => {
      const p = byId.get(id);
      return p ? { ...p, order: idx + 1 } : null;
    })
    .filter(Boolean);

  const updatedSettings = {
    schemaVersion: current.schemaVersion,
    updatedAt: new Date().toISOString(),
    platforms: reordered,
  };

  await storage.writeDataEntrySettings(updatedSettings);

  await logActivity({
    action: 'data_entry_settings.platforms_reordered',
    entityType: 'settings',
    entityId: 'data-entry-settings',
    summary: `Reordered Data Entry platforms: ${reordered.map((p) => p.shortName).join(', ')}.`,
  });

  return { ...updatedSettings, templates: FUTURE_PLATFORM_TEMPLATES };
}

export async function restoreDefaultDataEntrySettings(platformId = '') {
  const storage = getStorageRepository();

  if (platformId) {
    const defaultPlatform = getDefaultPlatformById(platformId);
    if (!defaultPlatform) {
      throw createAppError(
        `No built-in defaults exist for platform "${platformId}".`,
        404,
        'PLATFORM_DEFAULT_NOT_FOUND'
      );
    }
    const current = await getDataEntrySettings();
    const existing = current.platforms.find((p) => p.id === platformId);
    const nextPlatforms = current.platforms.map((p) =>
      p.id === platformId
        ? { ...defaultPlatform, order: existing ? existing.order : defaultPlatform.order }
        : p
    );
    const updatedSettings = {
      schemaVersion: current.schemaVersion,
      updatedAt: new Date().toISOString(),
      platforms: nextPlatforms,
    };
    await storage.writeDataEntrySettings(updatedSettings);
    await logActivity({
      action: 'data_entry_settings.restored',
      entityType: 'settings',
      entityId: platformId,
      summary: `Restored default Data Entry configuration for "${defaultPlatform.name}".`,
    });
    return { ...updatedSettings, templates: FUTURE_PLATFORM_TEMPLATES };
  }

  const defaults = createDefaultDataEntrySettings();
  await storage.writeDataEntrySettings(defaults);

  await logActivity({
    action: 'data_entry_settings.restored',
    entityType: 'settings',
    entityId: 'data-entry-settings',
    summary: 'Restored all Data Entry settings to defaults.',
  });

  return { ...defaults, templates: FUTURE_PLATFORM_TEMPLATES };
}

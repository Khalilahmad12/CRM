import {
  addPlatformConfig,
  getDataEntrySettings,
  getPlatformConfig,
  reorderPlatforms,
  restoreDefaultDataEntrySettings,
  setPlatformEnabled,
  updatePlatformConfig,
  updatePlatformFieldConfig,
} from '../services/dataEntrySettingsService.js';
import {
  validateCreatePlatformInput,
  validatePlatformUpdateInput,
  validateReorderInput,
  validateSingleFieldUpdate,
} from '../validators/dataEntrySettingsValidator.js';

export async function handleGetAllDataEntrySettings(_req, res, next) {
  try {
    const settings = await getDataEntrySettings();
    return res.json({ ok: true, data: settings });
  } catch (error) {
    return next(error);
  }
}

export async function handleGetPlatformConfig(req, res, next) {
  try {
    const platform = await getPlatformConfig(req.params.platformId);
    return res.json({ ok: true, data: platform });
  } catch (error) {
    return next(error);
  }
}

export async function handleAddPlatformConfig(req, res, next) {
  try {
    const current = await getDataEntrySettings();
    const existingIds = new Set(current.platforms.map((p) => p.id));
    const validation = validateCreatePlatformInput(req.body, existingIds);

    if (!validation.valid) {
      return res.status(validation.code === 'DUPLICATE_PLATFORM_ID' ? 409 : 400).json({
        ok: false,
        error: {
          code: validation.code || 'VALIDATION_ERROR',
          message: validation.errors.join(' '),
          details: validation.errors,
        },
      });
    }

    const result = await addPlatformConfig(validation.data);
    return res.status(201).json({
      ok: true,
      data: result.platform,
      settings: result.settings,
    });
  } catch (error) {
    return next(error);
  }
}

export async function handleUpdatePlatformConfig(req, res, next) {
  try {
    const existing = await getPlatformConfig(req.params.platformId);
    const validation = validatePlatformUpdateInput(req.body, existing);
    if (!validation.valid) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: validation.errors.join(' '),
          details: validation.errors,
        },
      });
    }

    const result = await updatePlatformConfig(req.params.platformId, validation.data);
    return res.json({
      ok: true,
      data: result.platform,
      settings: result.settings,
    });
  } catch (error) {
    return next(error);
  }
}

export async function handleTogglePlatformStatus(req, res, next) {
  try {
    if (typeof req.body?.enabled !== 'boolean') {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Expected boolean "enabled" property.',
        },
      });
    }
    const result = await setPlatformEnabled(req.params.platformId, req.body.enabled);
    return res.json({
      ok: true,
      data: result.platform,
      settings: result.settings,
    });
  } catch (error) {
    return next(error);
  }
}

export async function handleUpdatePlatformFieldConfig(req, res, next) {
  try {
    const existingPlatform = await getPlatformConfig(req.params.platformId);
    const existingField = existingPlatform.fields.find(
      (f) => f.key === req.params.fieldKey
    );
    if (!existingField) {
      return res.status(404).json({
        ok: false,
        error: {
          code: 'FIELD_NOT_FOUND',
          message: `Field "${req.params.fieldKey}" not found on platform "${req.params.platformId}".`,
        },
      });
    }

    const validation = validateSingleFieldUpdate(
      req.body,
      existingField,
      req.params.platformId
    );
    if (!validation.valid) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: validation.errors.join(' '),
          details: validation.errors,
        },
      });
    }

    const result = await updatePlatformFieldConfig(
      req.params.platformId,
      req.params.fieldKey,
      validation.data
    );
    return res.json({
      ok: true,
      data: result.platform,
      settings: result.settings,
    });
  } catch (error) {
    return next(error);
  }
}

export async function handleReorderPlatforms(req, res, next) {
  try {
    const current = await getDataEntrySettings();
    const validation = validateReorderInput(req.body, current.platforms);
    if (!validation.valid) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: validation.errors.join(' '),
          details: validation.errors,
        },
      });
    }

    const updated = await reorderPlatforms(validation.data);
    return res.json({ ok: true, data: updated });
  } catch (error) {
    return next(error);
  }
}

export async function handleRestoreDefaults(req, res, next) {
  try {
    const platformId =
      typeof req.body?.platformId === 'string' ? req.body.platformId.trim() : '';
    const settings = await restoreDefaultDataEntrySettings(platformId);
    return res.json({ ok: true, data: settings });
  } catch (error) {
    return next(error);
  }
}

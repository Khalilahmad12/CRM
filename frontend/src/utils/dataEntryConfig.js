import { getTodayIsoDate } from './constants.js';

/**
 * Resolves live section and field configuration from backend Data Entry settings
 * with safe fallback so forms never break if a configuration is missing or malformed.
 */
export function getPlatformSettings(dataEntrySettings, platformId) {
  const list = Array.isArray(dataEntrySettings?.platforms)
    ? dataEntrySettings.platforms
    : [];
  return list.find((p) => p && p.id === platformId) || null;
}

export function buildConfigLookup(platformConfig, fallbackSections, fallbackFields) {
  const sectionsMap = new Map();
  const rawSections =
    Array.isArray(platformConfig?.sections) && platformConfig.sections.length > 0
      ? platformConfig.sections
      : fallbackSections;

  const orderedSections = [...rawSections]
    .filter((s) => s && s.id)
    .sort((a, b) => (Number(a.order) || 99) - (Number(b.order) || 99));

  for (const sec of orderedSections) {
    sectionsMap.set(sec.id, sec);
  }
  // Ensure every fallback section exists in lookup
  for (const fb of fallbackSections) {
    if (!sectionsMap.has(fb.id)) {
      sectionsMap.set(fb.id, fb);
      orderedSections.push(fb);
    }
  }

  const fieldsMap = new Map();
  const rawFields =
    Array.isArray(platformConfig?.fields) && platformConfig.fields.length > 0
      ? platformConfig.fields
      : fallbackFields;

  for (const fld of rawFields) {
    if (fld && fld.key) {
      fieldsMap.set(fld.key, fld);
    }
  }
  for (const fb of fallbackFields) {
    if (!fieldsMap.has(fb.key)) {
      fieldsMap.set(fb.key, fb);
    }
  }

  const getSection = (sectionId, fallback) => {
    const cfg = sectionsMap.get(sectionId) || fallback || {};
    return {
      id: sectionId,
      label: cfg.label || fallback?.label || sectionId,
      description:
        cfg.description !== undefined ? cfg.description : fallback?.description || '',
      visible: cfg.protectedVisible ? true : cfg.visible !== false,
      order: Number(cfg.order) || fallback?.order || 99,
    };
  };

  const getField = (key, fallback) => {
    const cfg = fieldsMap.get(key) || fallback || {};
    const isProtectedReq = Boolean(fallback?.protectedRequired || cfg.protectedRequired);
    return {
      key,
      sectionId: cfg.sectionId || fallback?.sectionId || 'business',
      label: cfg.label || fallback?.label || key,
      placeholder:
        cfg.placeholder !== undefined ? cfg.placeholder : fallback?.placeholder || '',
      helpText: cfg.helpText !== undefined ? cfg.helpText : fallback?.helpText || '',
      visible: isProtectedReq ? true : cfg.visible !== false,
      required: isProtectedReq ? true : Boolean(cfg.required),
      order: Number(cfg.order) || fallback?.order || 99,
      defaultValue:
        cfg.defaultValue !== undefined ? cfg.defaultValue : fallback?.defaultValue || '',
      protectedRequired: isProtectedReq,
    };
  };

  const getOrderedVisibleFields = (sectionId, fieldKeys) => {
    return fieldKeys
      .map((item) => getField(item.key, item))
      .filter((f) => f.visible)
      .sort((a, b) => a.order - b.order);
  };

  return {
    orderedSections,
    getSection,
    getField,
    getOrderedVisibleFields,
    defaults: platformConfig?.defaults || {},
  };
}

export function applyPlatformDefaults(baseForm, platformConfig) {
  const next = { ...baseForm };
  const defaults = platformConfig?.defaults || {};

  if (defaults.status) next.status = defaults.status;
  if (defaults.priority) next.priority = defaults.priority;
  if (defaults.dateFoundMode === 'empty') {
    next.dateFound = '';
  } else {
    next.dateFound = getTodayIsoDate();
  }

  const fields = Array.isArray(platformConfig?.fields) ? platformConfig.fields : [];
  for (const fld of fields) {
    if (
      fld &&
      fld.supportsDefault &&
      fld.defaultValue !== undefined &&
      fld.defaultValue !== '' &&
      Object.prototype.hasOwnProperty.call(next, fld.key)
    ) {
      next[fld.key] = fld.defaultValue;
    }
  }

  return next;
}

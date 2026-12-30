import {
  LEAD_PRIORITIES,
  LEAD_STATUSES,
  canonicalizePriority,
  canonicalizeStatus,
} from '../config/constants.js';
import {
  getProtectedRequiredFields,
} from '../config/dataEntryDefaults.js';
import { collapseWhitespace } from '../utils/normalize.js';

const PLATFORM_ID_PATTERN = /^[a-z][a-z0-9_]{1,39}$/;

export function validateCreatePlatformInput(raw = {}, existingIds = new Set()) {
  const errors = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, errors: ['Payload must be a JSON object.'], data: {} };
  }

  const rawId = collapseWhitespace(raw.id || raw.templateKey)
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');

  if (!rawId || !PLATFORM_ID_PATTERN.test(rawId)) {
    errors.push(
      'Platform ID must be 2–40 lowercase letters, numbers, or underscores starting with a letter.'
    );
  } else if (existingIds.has(rawId)) {
    errors.push(`A platform with ID "${rawId}" already exists.`);
  }

  const name = collapseWhitespace(raw.name);
  if (!name) {
    errors.push('Platform display name is required.');
  } else if (name.length > 80) {
    errors.push('Platform display name must be 80 characters or fewer.');
  }

  const shortName = collapseWhitespace(raw.shortName || name.replace(/\s*data entry$/i, '')).slice(
    0,
    40
  );
  const description = collapseWhitespace(raw.description).slice(0, 200);
  const leadSource = collapseWhitespace(raw.leadSource || shortName).slice(0, 60);
  const icon = collapseWhitespace(raw.icon || 'file').slice(0, 32);

  return {
    valid: errors.length === 0,
    errors,
    code: existingIds.has(rawId) ? 'DUPLICATE_PLATFORM_ID' : 'VALIDATION_ERROR',
    data: {
      id: rawId,
      name,
      shortName,
      description,
      leadSource,
      icon,
      enabled: raw.enabled !== undefined ? Boolean(raw.enabled) : false,
      showInDropdown:
        raw.showInDropdown !== undefined ? Boolean(raw.showInDropdown) : false,
      order: Number.isFinite(Number(raw.order)) ? Number(raw.order) : 99,
    },
  };
}

export function validatePlatformUpdateInput(raw = {}, existingPlatform) {
  const errors = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, errors: ['Payload must be a JSON object.'], data: {} };
  }

  const data = {};

  if (raw.name !== undefined) {
    const name = collapseWhitespace(raw.name);
    if (!name) {
      errors.push('Platform display name cannot be empty.');
    } else if (name.length > 80) {
      errors.push('Platform display name must be 80 characters or fewer.');
    } else {
      data.name = name;
    }
  }

  if (raw.shortName !== undefined) {
    data.shortName = collapseWhitespace(raw.shortName).slice(0, 40) || existingPlatform.shortName;
  }

  if (raw.description !== undefined) {
    data.description = collapseWhitespace(raw.description).slice(0, 200);
  }

  if (raw.enabled !== undefined) {
    data.enabled = Boolean(raw.enabled);
  }

  if (raw.showInDropdown !== undefined) {
    data.showInDropdown = Boolean(raw.showInDropdown);
  }

  if (raw.order !== undefined) {
    const ord = Number(raw.order);
    if (!Number.isFinite(ord) || ord < 1 || ord > 1000) {
      errors.push('Navigation order must be a positive number.');
    } else {
      data.order = Math.round(ord);
    }
  }

  if (raw.defaults !== undefined) {
    if (!raw.defaults || typeof raw.defaults !== 'object' || Array.isArray(raw.defaults)) {
      errors.push('Defaults must be an object.');
    } else {
      const nextDefaults = { ...existingPlatform.defaults };
      if (raw.defaults.status !== undefined) {
        const canonical = canonicalizeStatus(raw.defaults.status, null);
        if (!canonical) {
          errors.push(`Default lead status must be one of: ${LEAD_STATUSES.join(', ')}.`);
        } else {
          nextDefaults.status = canonical;
        }
      }
      if (raw.defaults.priority !== undefined) {
        const canonical = canonicalizePriority(raw.defaults.priority, null);
        if (!canonical) {
          errors.push(`Default priority must be one of: ${LEAD_PRIORITIES.join(', ')}.`);
        } else {
          nextDefaults.priority = canonical;
        }
      }
      if (raw.defaults.dateFoundMode !== undefined) {
        nextDefaults.dateFoundMode =
          raw.defaults.dateFoundMode === 'empty' ? 'empty' : 'today';
      }
      // Built-in platform identity cannot be overridden
      if (existingPlatform.isBuiltIn) {
        nextDefaults.sourcePlatform = existingPlatform.defaults.sourcePlatform;
        nextDefaults.leadSource = existingPlatform.defaults.leadSource;
      } else if (raw.defaults.leadSource !== undefined) {
        const src = collapseWhitespace(raw.defaults.leadSource).slice(0, 60);
        if (src) nextDefaults.leadSource = src;
      }
      data.defaults = nextDefaults;
    }
  }

  if (raw.sections !== undefined) {
    if (!Array.isArray(raw.sections)) {
      errors.push('Sections must be an array.');
    } else {
      const existingById = new Map(existingPlatform.sections.map((s) => [s.id, s]));
      const incomingById = new Map();
      for (const sec of raw.sections) {
        if (!sec || typeof sec !== 'object' || !existingById.has(sec.id)) continue;
        incomingById.set(sec.id, sec);
      }

      data.sections = existingPlatform.sections.map((sec) => {
        const inc = incomingById.get(sec.id);
        if (!inc) return sec;
        const label = collapseWhitespace(inc.label || sec.label).slice(0, 80);
        if (!label) {
          errors.push(`Section "${sec.id}" label cannot be empty.`);
        }
        return {
          ...sec,
          label: label || sec.label,
          description:
            inc.description !== undefined
              ? collapseWhitespace(inc.description).slice(0, 200)
              : sec.description,
          visible: sec.protectedVisible
            ? true
            : inc.visible !== undefined
              ? Boolean(inc.visible)
              : sec.visible,
          order: Number.isFinite(Number(inc.order)) ? Math.max(1, Math.round(Number(inc.order))) : sec.order,
        };
      });
      data.sections.sort((a, b) => a.order - b.order);
      data.sections = data.sections.map((s, idx) => ({ ...s, order: idx + 1 }));
    }
  }

  if (raw.fields !== undefined) {
    if (!Array.isArray(raw.fields)) {
      errors.push('Fields must be an array.');
    } else {
      const protectedSet = new Set(getProtectedRequiredFields(existingPlatform.id));
      const existingByKey = new Map(existingPlatform.fields.map((f) => [f.key, f]));
      const incomingByKey = new Map();
      for (const fld of raw.fields) {
        if (!fld || typeof fld !== 'object' || !existingByKey.has(fld.key)) continue;
        incomingByKey.set(fld.key, fld);
      }

      data.fields = existingPlatform.fields.map((fld) => {
        const inc = incomingByKey.get(fld.key);
        if (!inc) return fld;
        const isProtected = protectedSet.has(fld.key) || fld.protectedRequired;
        const label = collapseWhitespace(inc.label || fld.label).slice(0, 100);
        if (!label) {
          errors.push(`Field "${fld.key}" label cannot be empty.`);
        }
        if (isProtected && inc.visible === false) {
          errors.push(`Core field "${fld.label}" cannot be hidden.`);
        }
        if (isProtected && inc.required === false) {
          errors.push(`Core field "${fld.label}" must remain required.`);
        }
        return {
          ...fld,
          label: label || fld.label,
          placeholder:
            inc.placeholder !== undefined
              ? collapseWhitespace(inc.placeholder).slice(0, 160)
              : fld.placeholder,
          helpText:
            inc.helpText !== undefined
              ? collapseWhitespace(inc.helpText).slice(0, 240)
              : fld.helpText,
          visible: isProtected
            ? true
            : inc.visible !== undefined
              ? Boolean(inc.visible)
              : fld.visible,
          required: isProtected
            ? true
            : inc.required !== undefined
              ? Boolean(inc.required)
              : fld.required,
          order: Number.isFinite(Number(inc.order))
            ? Math.max(1, Math.round(Number(inc.order)))
            : fld.order,
          defaultValue:
            fld.supportsDefault && inc.defaultValue !== undefined
              ? String(inc.defaultValue ?? '').slice(0, 120)
              : fld.defaultValue,
        };
      });

      // Keep sequential order per section
      const groups = new Map();
      for (const f of data.fields) {
        if (!groups.has(f.sectionId)) groups.set(f.sectionId, []);
        groups.get(f.sectionId).push(f);
      }
      const normalizedFields = [];
      for (const list of groups.values()) {
        list.sort((a, b) => a.order - b.order);
        list.forEach((item, idx) => normalizedFields.push({ ...item, order: idx + 1 }));
      }
      data.fields = normalizedFields;
    }
  }

  return { valid: errors.length === 0, errors, data };
}

export function validateSingleFieldUpdate(raw = {}, existingField, platformId) {
  const errors = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, errors: ['Payload must be a JSON object.'], data: {} };
  }
  const protectedSet = new Set(getProtectedRequiredFields(platformId));
  const isProtected = protectedSet.has(existingField.key) || existingField.protectedRequired;
  const data = {};

  if (raw.label !== undefined) {
    const label = collapseWhitespace(raw.label).slice(0, 100);
    if (!label) errors.push('Field display label cannot be empty.');
    else data.label = label;
  }
  if (raw.placeholder !== undefined) {
    data.placeholder = collapseWhitespace(raw.placeholder).slice(0, 160);
  }
  if (raw.helpText !== undefined) {
    data.helpText = collapseWhitespace(raw.helpText).slice(0, 240);
  }
  if (raw.visible !== undefined) {
    if (isProtected && raw.visible === false) {
      errors.push(`Core field "${existingField.label}" cannot be hidden.`);
    } else {
      data.visible = Boolean(raw.visible);
    }
  }
  if (raw.required !== undefined) {
    if (isProtected && raw.required === false) {
      errors.push(`Core field "${existingField.label}" must remain required.`);
    } else {
      data.required = Boolean(raw.required);
    }
  }
  if (raw.order !== undefined) {
    const ord = Number(raw.order);
    if (!Number.isFinite(ord) || ord < 1 || ord > 500) {
      errors.push('Field order must be a positive number.');
    } else {
      data.order = Math.round(ord);
    }
  }
  if (existingField.supportsDefault && raw.defaultValue !== undefined) {
    data.defaultValue = String(raw.defaultValue ?? '').slice(0, 120);
  }

  return { valid: errors.length === 0, errors, data };
}

export function validateReorderInput(raw = {}, existingPlatforms = []) {
  if (!raw || !Array.isArray(raw.order)) {
    return { valid: false, errors: ['Expected "order" array of platform IDs.'], data: [] };
  }
  const existingIds = new Set(existingPlatforms.map((p) => p.id));
  const cleaned = raw.order
    .map((id) => String(id || '').trim().toLowerCase())
    .filter((id) => existingIds.has(id));
  const unique = Array.from(new Set(cleaned));
  if (unique.length === 0) {
    return { valid: false, errors: ['No valid platform IDs provided.'], data: [] };
  }
  // Append any omitted platforms in their existing relative order
  for (const p of existingPlatforms) {
    if (!unique.includes(p.id)) unique.push(p.id);
  }
  return { valid: true, errors: [], data: unique };
}

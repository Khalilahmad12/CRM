import { collapseWhitespace, normalizeCountryCode } from '../utils/normalize.js';

export function validateCountryInput(raw = {}, { partial = false } = {}) {
  const errors = [];
  const data = {};

  if (!partial || raw.name !== undefined) {
    const name = collapseWhitespace(raw.name);
    if (!name) {
      errors.push('Country name is required.');
    } else if (name.length > 80) {
      errors.push('Country name must be 80 characters or fewer.');
    } else {
      data.name = name;
    }
  }

  if (raw.code !== undefined) {
    const code = normalizeCountryCode(raw.code);
    if (raw.code && !code) {
      errors.push('Country code must be 2 or 3 letters (for example: US, PK, UAE).');
    } else {
      data.code = code;
    }
  }

  return { valid: errors.length === 0, errors, data };
}

export function validateCategoryInput(raw = {}, { partial = false } = {}) {
  const errors = [];
  const data = {};

  if (!partial || raw.name !== undefined) {
    const name = collapseWhitespace(raw.name);
    if (!name) {
      errors.push('Category name is required.');
    } else if (name.length > 100) {
      errors.push('Category name must be 100 characters or fewer.');
    } else {
      data.name = name;
    }
  }

  if (raw.description !== undefined) {
    data.description = collapseWhitespace(raw.description).slice(0, 240);
  }

  return { valid: errors.length === 0, errors, data };
}

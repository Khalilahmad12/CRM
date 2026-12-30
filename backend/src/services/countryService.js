import { getStorageRepository } from './storage/index.js';
import { generateId } from '../utils/idGenerator.js';
import {
  collapseWhitespace,
  formatDisplayName,
  normalizeCountryCode,
  normalizeKey,
} from '../utils/normalize.js';
import { logActivity } from './activityLogService.js';
import { findCountryInCatalog } from '../config/countryCatalog.js';

function createAppError(message, statusCode = 400, code = 'VALIDATION_ERROR') {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

export async function listCountries({ search = '' } = {}) {
  const storage = getStorageRepository();
  const [countries, leads] = await Promise.all([
    storage.list('countries'),
    storage.list('leads'),
  ]);

  const usageMap = new Map();
  for (const lead of leads) {
    if (lead.countryId) {
      usageMap.set(lead.countryId, (usageMap.get(lead.countryId) || 0) + 1);
    }
  }

  const query = collapseWhitespace(search).toLowerCase();

  return countries
    .map((country) => ({
      ...country,
      leadCount: usageMap.get(country.id) || 0,
    }))
    .filter((country) => {
      if (!query) return true;
      return (
        country.name.toLowerCase().includes(query) ||
        (country.code && country.code.toLowerCase().includes(query))
      );
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function getCountryById(id) {
  const storage = getStorageRepository();
  return storage.getById('countries', id);
}

/**
 * Atomically checks countries.json using a normalized key and registers
 * the country if missing. Guarantees zero duplicates under concurrency.
 */
export async function ensureCountryExists(
  rawName,
  { code = '', callingCode = '', source = 'auto' } = {}
) {
  const catalogMatch = findCountryInCatalog({ name: rawName, iso2: code });
  const displayName = catalogMatch ? catalogMatch.name : formatDisplayName(rawName);
  const normalizedName = normalizeKey(displayName);
  const resolvedCode = normalizeCountryCode(code || catalogMatch?.iso2 || '');
  const resolvedCallingCode = callingCode || catalogMatch?.callingCode || '';

  if (!normalizedName) {
    return { country: null, created: false };
  }

  const storage = getStorageRepository();
  const { record: country, created } = await storage.findOrCreate(
    'countries',
    (item) => item.normalizedName === normalizedName,
    () => {
      const now = new Date().toISOString();
      return {
        id: generateId('country'),
        name: displayName,
        normalizedName,
        code: resolvedCode,
        callingCode: resolvedCallingCode,
        source: source === 'manual' ? 'manual' : 'auto',
        createdAt: now,
        updatedAt: now,
      };
    }
  );

  if (created) {
    await logActivity({
      action: source === 'manual' ? 'country.created' : 'country.auto_registered',
      entityType: 'country',
      entityId: country.id,
      summary:
        source === 'manual'
          ? `Added country "${country.name}".`
          : `Auto-registered country "${country.name}" from lead entry.`,
      metadata: { normalizedName: country.normalizedName, source: country.source },
    });
  }

  return { country, created };
}

export async function createCountry({ name, code = '' }) {
  const displayName = formatDisplayName(name);
  const normalizedName = normalizeKey(displayName);
  if (!normalizedName) {
    throw createAppError('Country name is required.', 400, 'INVALID_COUNTRY');
  }

  const storage = getStorageRepository();
  const existing = await storage.findOne(
    'countries',
    (item) => item.normalizedName === normalizedName
  );

  if (existing) {
    throw createAppError(
      `Country "${existing.name}" already exists.`,
      409,
      'DUPLICATE_COUNTRY'
    );
  }

  const result = await ensureCountryExists(displayName, { code, source: 'manual' });
  return result.country;
}

export async function updateCountry(id, { name, code }) {
  const storage = getStorageRepository();
  const existing = await storage.getById('countries', id);
  if (!existing) {
    throw createAppError('Country not found.', 404, 'COUNTRY_NOT_FOUND');
  }

  const nextName = name !== undefined ? formatDisplayName(name) : existing.name;
  const nextNormalized = normalizeKey(nextName);
  if (!nextNormalized) {
    throw createAppError('Country name cannot be empty.', 400, 'INVALID_COUNTRY');
  }

  const conflict = await storage.findOne(
    'countries',
    (item) => item.id !== id && item.normalizedName === nextNormalized
  );
  if (conflict) {
    throw createAppError(
      `Another country named "${conflict.name}" already exists.`,
      409,
      'DUPLICATE_COUNTRY'
    );
  }

  const updated = await storage.update('countries', id, (current) => ({
    ...current,
    name: nextName,
    normalizedName: nextNormalized,
    code: code !== undefined ? normalizeCountryCode(code) : current.code,
    updatedAt: new Date().toISOString(),
  }));

  // Keep denormalized countryName in leads synchronized
  if (nextName !== existing.name) {
    const linkedLeads = await storage.list('leads', (lead) => lead.countryId === id);
    for (const lead of linkedLeads) {
      await storage.update('leads', lead.id, (current) => ({
        ...current,
        countryName: nextName,
        updatedAt: new Date().toISOString(),
      }));
    }
  }

  await logActivity({
    action: 'country.updated',
    entityType: 'country',
    entityId: id,
    summary: `Updated country "${updated.name}".`,
  });

  return updated;
}

export async function deleteCountry(id, { reassignTo = '' } = {}) {
  const storage = getStorageRepository();
  const existing = await storage.getById('countries', id);
  if (!existing) {
    throw createAppError('Country not found.', 404, 'COUNTRY_NOT_FOUND');
  }

  const linkedLeads = await storage.list('leads', (lead) => lead.countryId === id);
  if (linkedLeads.length > 0) {
    if (!reassignTo) {
      throw createAppError(
        `Cannot delete "${existing.name}" because ${linkedLeads.length} lead(s) use it. Choose a replacement country first.`,
        409,
        'COUNTRY_IN_USE'
      );
    }

    if (reassignTo === id) {
      throw createAppError(
        'Replacement country must be different from the country being deleted.',
        400,
        'INVALID_REASSIGNMENT'
      );
    }

    const target = await storage.getById('countries', reassignTo);
    if (!target) {
      throw createAppError('Replacement country not found.', 404, 'COUNTRY_NOT_FOUND');
    }

    const now = new Date().toISOString();
    for (const lead of linkedLeads) {
      await storage.update('leads', lead.id, (current) => ({
        ...current,
        countryId: target.id,
        countryName: target.name,
        updatedAt: now,
      }));
    }

    await logActivity({
      action: 'country.reassigned',
      entityType: 'country',
      entityId: target.id,
      summary: `Reassigned ${linkedLeads.length} lead(s) from "${existing.name}" to "${target.name}".`,
    });
  }

  await storage.remove('countries', id);
  await logActivity({
    action: 'country.deleted',
    entityType: 'country',
    entityId: id,
    summary: `Deleted country "${existing.name}".`,
  });

  return { removed: existing, reassignedCount: linkedLeads.length };
}

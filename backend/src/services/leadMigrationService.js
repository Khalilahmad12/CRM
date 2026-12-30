import { getStorageRepository } from './storage/index.js';
import { resolveCountryMetadata } from '../config/countryCatalog.js';
import { parseSerialNumber, syncSequenceFloorsFromLeads } from './serialNumberService.js';
import { logActivity } from './activityLogService.js';

function isGoogleMapsLead(lead) {
  if (!lead) return false;
  const platform = String(lead.sourcePlatform || '').trim().toLowerCase();
  if (platform === 'google_maps') return true;
  const source = String(lead.source || '').trim().toLowerCase();
  return source === 'google maps' || source === 'google_maps';
}

/**
 * Safely and idempotently migrates existing Google Maps leads that lack a
 * Lead Serial Number.
 * - Creates a timestamped JSON backup in backend/data/backups/ BEFORE any edits.
 * - Processes candidates in deterministic createdAt ascending order (tie-break by id).
 * - Preserves all existing IDs, contact history, notes, fields, and timestamps.
 * - Updates persistent serial sequence counters so future saves never collide.
 * - Skips leads that already carry a valid serialNumber (safe to run repeatedly).
 */
export async function migrateGoogleMapsLeadSerials({ dryRun = false } = {}) {
  const storage = getStorageRepository();
  const [leads, countries] = await Promise.all([
    storage.list('leads'),
    storage.list('countries'),
  ]);
  const countriesById = new Map(countries.map((c) => [c.id, c]));

  // Keep sequence floors aligned with any already-serialized leads
  if (!dryRun) {
    await syncSequenceFloorsFromLeads();
  }

  const candidates = leads
    .filter((lead) => isGoogleMapsLead(lead) && !parseSerialNumber(lead.serialNumber))
    .sort((a, b) => {
      const timeA = new Date(a.createdAt || 0).getTime();
      const timeB = new Date(b.createdAt || 0).getTime();
      if (timeA !== timeB) return timeA - timeB;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });

  if (candidates.length === 0) {
    return {
      migratedCount: 0,
      skippedCount: 0,
      backupFile: null,
      assignments: [],
      skipped: [],
    };
  }

  let backup = null;
  if (!dryRun) {
    backup = await storage.backupCollection('leads', 'pre-serial-migration');
  }

  const assignments = [];
  const skipped = [];

  for (const lead of candidates) {
    const linkedCountry = lead.countryId ? countriesById.get(lead.countryId) : null;
    const countryName = lead.countryName || linkedCountry?.name || '';
    const countryISO2 = lead.countryISO2 || linkedCountry?.code || '';
    const meta = resolveCountryMetadata({ countryName, countryISO2 });

    if (!meta.callingCodeDigits) {
      skipped.push({
        id: lead.id,
        businessName: lead.businessName || lead.companyName || '',
        reason: `Unresolved country calling code for "${countryName || countryISO2 || 'empty'}"`,
      });
      continue;
    }

    if (dryRun) {
      assignments.push({
        id: lead.id,
        businessName: lead.businessName || lead.companyName || '',
        countryName: meta.countryName,
        countryISO2: meta.countryISO2,
        callingCode: meta.callingCode,
        serialNumber: `${meta.callingCodeDigits}-<pending>`,
      });
      continue;
    }

    const currentMax = leads.reduce((max, item) => {
      const parsed = parseSerialNumber(item.serialNumber);
      if (parsed && parsed.prefix === meta.callingCodeDigits && parsed.number > max) {
        return parsed.number;
      }
      return max;
    }, 0);

    const allocation = await storage.allocateSerialNumber(meta.callingCodeDigits, currentMax);
    const updatedLead = await storage.update('leads', lead.id, (current) => ({
      ...current,
      serialNumber: current.serialNumber || allocation.serialNumber,
      countryName: current.countryName || meta.countryName,
      countryISO2: current.countryISO2 || meta.countryISO2,
      callingCode: current.callingCode || meta.callingCode,
    }));

    // Track locally so subsequent iterations compute accurate floor
    lead.serialNumber = updatedLead.serialNumber;

    assignments.push({
      id: lead.id,
      businessName: updatedLead.businessName || updatedLead.companyName || '',
      countryName: updatedLead.countryName,
      countryISO2: updatedLead.countryISO2,
      callingCode: updatedLead.callingCode,
      serialNumber: updatedLead.serialNumber,
    });
  }

  if (!dryRun && assignments.length > 0) {
    await logActivity({
      action: 'lead.serial_migration',
      entityType: 'system',
      entityId: 'google_maps_serial_migration',
      summary: `Migrated ${assignments.length} existing Google Maps lead(s) to unique Lead Serial Numbers${skipped.length ? ` (${skipped.length} skipped)` : ''}.`,
      metadata: {
        backupFile: backup?.relativePath || null,
        migratedCount: assignments.length,
        skippedCount: skipped.length,
      },
    });
  }

  return {
    migratedCount: assignments.length,
    skippedCount: skipped.length,
    backupFile: backup?.relativePath || null,
    assignments,
    skipped,
  };
}

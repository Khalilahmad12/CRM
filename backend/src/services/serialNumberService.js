import { getStorageRepository } from './storage/index.js';
import { resolveCountryMetadata } from '../config/countryCatalog.js';

const SERIAL_PATTERN = /^(\d+)-(\d+)$/;

/**
 * Parses a serial number like "92-14" into { prefix: "92", number: 14 }.
 */
export function parseSerialNumber(serialNumber) {
  const match = String(serialNumber || '')
    .trim()
    .match(SERIAL_PATTERN);
  if (!match) return null;
  return {
    prefix: match[1],
    number: Number(match[2]),
  };
}

/**
 * Scans all existing leads to compute the highest numeric sequence already
 * used for a given calling code prefix, guaranteeing no collision even if
 * serial-sequences.json were ever out of sync.
 */
function computeMaxUsedSequence(leads, callingCodeDigits) {
  let maxSeq = 0;
  for (const lead of leads) {
    const parsed = parseSerialNumber(lead.serialNumber);
    if (parsed && parsed.prefix === callingCodeDigits && parsed.number > maxSeq) {
      maxSeq = parsed.number;
    }
  }
  return maxSeq;
}

/**
 * Backend-only atomic allocation of a unique Lead Serial Number formatted as
 * "<callingCodeDigits>-<sequence>" (e.g. "92-1", "91-1", "971-1", "1-1").
 * Sequences are shared across countries with the same calling code (e.g. US/CA +1)
 * and are never reused after lead deletion.
 */
export async function allocateLeadSerialNumber({ country = '', countryName = '', countryISO2 = '' }) {
  const meta = resolveCountryMetadata({ country, countryName, countryISO2 });
  if (!meta.callingCodeDigits) {
    const error = new Error(
      `Unable to resolve an international calling code for country "${country || countryName || countryISO2}". Please select a valid country from the list.`
    );
    error.statusCode = 400;
    error.code = 'INVALID_COUNTRY_CALLING_CODE';
    throw error;
  }

  const storage = getStorageRepository();
  const leads = await storage.list('leads');
  const minFloor = computeMaxUsedSequence(leads, meta.callingCodeDigits);
  const allocation = await storage.allocateSerialNumber(meta.callingCodeDigits, minFloor);

  return {
    serialNumber: allocation.serialNumber,
    sequenceNumber: allocation.sequence,
    callingCode: meta.callingCode,
    callingCodeDigits: meta.callingCodeDigits,
    countryISO2: meta.countryISO2,
    countryName: meta.countryName,
  };
}

/**
 * Synchronizes sequence counters upward from existing leads without ever
 * decreasing a stored counter (preserving deleted-serial non-reuse).
 */
export async function syncSequenceFloorsFromLeads() {
  const storage = getStorageRepository();
  const leads = await storage.list('leads');
  const maxByPrefix = new Map();

  for (const lead of leads) {
    const parsed = parseSerialNumber(lead.serialNumber);
    if (!parsed) continue;
    const prev = maxByPrefix.get(parsed.prefix) || 0;
    if (parsed.number > prev) {
      maxByPrefix.set(parsed.prefix, parsed.number);
    }
  }

  for (const [prefix, maxVal] of maxByPrefix.entries()) {
    await storage.setSerialSequenceAtLeast(prefix, maxVal);
  }
  return Object.fromEntries(maxByPrefix);
}

export async function getSerialSequencesSnapshot() {
  const storage = getStorageRepository();
  return storage.getSerialSequences();
}

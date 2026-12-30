import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { COLLECTION_FILES, DATA_ROOT, BACKEND_ROOT } from '../src/config/paths.js';
import { config } from '../src/config/env.js';
import {
  buildDatabaseObjectKey,
  checkB2BucketAccess,
  getB2Object,
  headB2Object,
  putB2Object,
  sanitizeB2ErrorMessage,
} from '../src/config/b2.js';
import { B2_COLLECTION_FILES } from '../src/services/storage/b2StorageService.js';
import { parseSerialNumber } from '../src/services/serialNumberService.js';
import { createJsonDataBackup } from './backupJsonData.js';

const args = new Set(process.argv.slice(2));
const DRY_RUN = args.has('--dry-run');
const SKIP_BACKUP = args.has('--skip-backup');
const OVERWRITE_EXISTING = args.has('--overwrite-existing');

async function readJsonFile(relativePath) {
  const fullPath = path.join(DATA_ROOT, relativePath);
  try {
    const raw = await fs.readFile(fullPath, 'utf8');
    if (!raw.trim()) return { exists: true, parsed: null };
    return { exists: true, parsed: JSON.parse(raw) };
  } catch (error) {
    if (error.code === 'ENOENT') return { exists: false, parsed: null };
    throw new Error(`Invalid JSON in ${relativePath}: ${error.message}`);
  }
}

function buildNormalizedEnvelope(collectionKey, parsed) {
  const now = new Date().toISOString();
  if (collectionKey === 'settings') {
    const data = parsed?.data && typeof parsed.data === 'object' ? { ...parsed.data } : {};
    data.storageDriver = 'b2';
    return {
      meta: {
        collection: 'settings',
        schemaVersion: 1,
        storageEngine: 'backblaze-b2',
        version: 1,
        updatedAt: data.updatedAt || now,
      },
      data,
    };
  }
  if (collectionKey === 'dataEntrySettings') {
    const data = parsed?.data && typeof parsed.data === 'object' ? parsed.data : null;
    return {
      meta: {
        collection: 'dataEntrySettings',
        schemaVersion: 1,
        storageEngine: 'backblaze-b2',
        version: 1,
        updatedAt: data?.updatedAt || now,
      },
      data,
    };
  }
  if (collectionKey === 'security') {
    const data = parsed?.data?.hash ? parsed.data : null;
    return {
      meta: {
        collection: 'security',
        schemaVersion: 1,
        storageEngine: 'backblaze-b2',
        version: 1,
        updatedAt: data?.updatedAt || now,
      },
      data,
    };
  }
  if (collectionKey === 'serialSequences') {
    const sequences =
      parsed?.sequences && typeof parsed.sequences === 'object' && !Array.isArray(parsed.sequences)
        ? { ...parsed.sequences }
        : {};
    return {
      meta: {
        collection: 'serialSequences',
        schemaVersion: 1,
        storageEngine: 'backblaze-b2',
        version: 1,
        updatedAt: parsed?.meta?.updatedAt || now,
      },
      sequences,
    };
  }
  const records = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.records)
      ? parsed.records
      : [];
  return {
    meta: {
      collection: collectionKey,
      schemaVersion: 1,
      storageEngine: 'backblaze-b2',
      version: 1,
      updatedAt: parsed?.meta?.updatedAt || now,
    },
    records,
  };
}

function countItems(collectionKey, envelope) {
  if (collectionKey === 'settings') return Object.keys(envelope.data || {}).length;
  if (collectionKey === 'dataEntrySettings') {
    return Array.isArray(envelope.data?.platforms) ? envelope.data.platforms.length : 0;
  }
  if (collectionKey === 'serialSequences') return Object.keys(envelope.sequences || {}).length;
  if (collectionKey === 'security') return envelope.data?.hash ? 1 : 0;
  return Array.isArray(envelope.records) ? envelope.records.length : 0;
}

function validateIntegrity(envelopes) {
  const issues = [];
  const leads = envelopes.leads.records || [];
  const followups = envelopes.followups.records || [];
  const leadIds = new Set();
  const seenSerials = new Set();

  for (const lead of leads) {
    if (!lead?.id) {
      issues.push('Lead record missing "id".');
      continue;
    }
    if (leadIds.has(lead.id)) {
      issues.push(`Duplicate lead ID: ${lead.id}`);
    }
    leadIds.add(lead.id);
    const serial = typeof lead.serialNumber === 'string' ? lead.serialNumber.trim() : '';
    if (serial) {
      if (seenSerials.has(serial)) {
        issues.push(`Duplicate lead serialNumber: ${serial}`);
      }
      seenSerials.add(serial);
    }
  }

  let orphanFollowups = 0;
  for (const fu of followups) {
    if (!fu?.id) issues.push('Follow-up record missing "id".');
    if (fu?.leadId && !leadIds.has(fu.leadId)) orphanFollowups += 1;
  }

  // Ensure serial sequence floors cover highest serial number across existing leads
  const seq = envelopes.serialSequences.sequences;
  for (const lead of leads) {
    const parsed = parseSerialNumber(lead?.serialNumber);
    if (parsed && parsed.number > (Number(seq[parsed.prefix]) || 0)) {
      seq[parsed.prefix] = parsed.number;
    }
  }

  return {
    issues,
    orphanFollowups,
    leadsWithSerial: seenSerials.size,
    leadsWithHistory: leads.filter((l) => Array.isArray(l.contactHistory) && l.contactHistory.length > 0)
      .length,
    leadsInactive: leads.filter((l) => l.contactTracking?.active === false).length,
    leadsCancelled: leads.filter((l) => l.contactTracking?.dealCancelled === true).length,
  };
}

async function runMigration() {
  console.log(
    `[Migrate B2] Reading local JSON CRM data from backend/data (${DRY_RUN ? 'DRY RUN — no uploads' : 'LIVE B2 UPLOAD'})...`
  );

  const envelopes = {};
  for (const collectionKey of Object.keys(B2_COLLECTION_FILES)) {
    const relPath = COLLECTION_FILES[collectionKey];
    const source = relPath ? await readJsonFile(relPath) : { exists: false, parsed: null };
    envelopes[collectionKey] = buildNormalizedEnvelope(collectionKey, source.parsed);
  }

  const integrity = validateIntegrity(envelopes);
  console.log('\n=== Source JSON Inventory ===');
  for (const [key, fileName] of Object.entries(B2_COLLECTION_FILES)) {
    const count = countItems(key, envelopes[key]);
    const label = key === 'security' ? (count ? 'initialized (hash redacted)' : 'not initialized') : `${count}`;
    console.log(`  - ${key.padEnd(20)} -> ${config.b2.prefix}/database/${fileName.padEnd(26)} (${label})`);
  }
  console.log(
    `  * Leads detail: ${integrity.leadsWithSerial} with serial, ${integrity.leadsWithHistory} with history, ${integrity.leadsInactive} inactive, ${integrity.leadsCancelled} deal cancelled; ${integrity.orphanFollowups} orphan follow-ups`
  );

  if (integrity.issues.length > 0) {
    console.error('\n[Migrate B2] Integrity errors found:');
    for (const issue of integrity.issues) console.error(`  ! ${issue}`);
    process.exit(1);
  }

  if (DRY_RUN) {
    console.log('\n[Migrate B2] Dry run complete. No files were uploaded or modified.');
    return;
  }

  if (!config.b2.configured) {
    throw new Error(
      'Backblaze B2 credentials are missing. Set B2_ENDPOINT, B2_REGION, B2_BUCKET_NAME, B2_KEY_ID, and B2_APPLICATION_KEY in backend/.env first.'
    );
  }

  const access = await checkB2BucketAccess();
  if (!access.connected) {
    throw new Error(`Cannot access Backblaze B2 bucket "${config.b2.bucketName}": ${access.error}`);
  }

  if (!SKIP_BACKUP) {
    const { backupDir, manifest } = await createJsonDataBackup('pre-b2-migration');
    console.log(
      `\n[Migrate B2] Local safety backup created at ${path.relative(BACKEND_ROOT, backupDir)} (${manifest.fileCount} files).`
    );
  }

  console.log('\n=== Uploading & Verifying in Backblaze B2 ===');
  for (const [key, fileName] of Object.entries(B2_COLLECTION_FILES)) {
    const objectKey = buildDatabaseObjectKey(fileName);
    const existing = await headB2Object(objectKey);

    if (existing.exists && !OVERWRITE_EXISTING) {
      console.log(`  - ${key.padEnd(20)} SKIPPED (already exists in B2; use --overwrite-existing to replace)`);
      continue;
    }

    const serialized = `${JSON.stringify(envelopes[key], null, 2)}\n`;
    const buffer = Buffer.from(serialized, 'utf8');
    const expectedHash = crypto.createHash('sha256').update(buffer).digest('hex');
    const expectedCount = countItems(key, envelopes[key]);

    await putB2Object(objectKey, buffer, {
      contentType: 'application/json; charset=utf-8',
      cacheControl: 'no-store',
      metadata: {
        collection: key,
        schemaVersion: '1',
        version: '1',
      },
    });

    // Read back from B2 to verify checksum and record count
    const downloaded = await getB2Object(objectKey);
    const actualHash = crypto.createHash('sha256').update(downloaded.buffer).digest('hex');
    if (actualHash !== expectedHash) {
      throw new Error(`Verification checksum mismatch on "${objectKey}".`);
    }
    const parsedBack = JSON.parse(downloaded.text);
    const actualCount = countItems(key, parsedBack);
    if (actualCount !== expectedCount) {
      throw new Error(
        `Verification count mismatch on "${objectKey}": expected ${expectedCount}, got ${actualCount}.`
      );
    }

    console.log(`  - ${key.padEnd(20)} VERIFIED (${actualCount} item(s), ${buffer.length} bytes, sha256 ok)`);
  }

  console.log(
    '\n[Migrate B2] Migration and verification completed! Original JSON files in backend/data/ were kept untouched.'
  );
}

runMigration().catch((error) => {
  console.error('[Migrate B2] Failed:', sanitizeB2ErrorMessage(error));
  process.exit(1);
});

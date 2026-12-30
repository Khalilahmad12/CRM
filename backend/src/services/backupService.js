import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  buildBackupObjectKey,
  deleteB2Object,
  getB2Object,
  listB2Objects,
  normalizeObjectKey,
  putB2Object,
  sanitizeB2ErrorMessage,
} from '../config/b2.js';
import { config } from '../config/env.js';
import { BACKEND_ROOT } from '../config/paths.js';
import { getStorageRepository } from './storage/index.js';
import { B2_COLLECTION_FILES } from './storage/b2StorageService.js';
import { logActivity } from './activityLogService.js';

const SAFE_BACKUP_ID_PATTERN = /^[a-zA-Z0-9._-]{4,120}$/;
const BACKUP_CHECK_INTERVAL_MS = 60 * 60 * 1000; // Check every hour whether daily backup is due

let schedulerTimer = null;
let backupInFlight = null;

function createBackupError(message, statusCode = 500, code = 'BACKUP_ERROR') {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function makeBackupId(trigger = 'manual') {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeTrigger = String(trigger || 'manual')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-');
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${stamp}-${safeTrigger}-${suffix}`;
}

function countRecordsInEnvelope(collectionKey, envelope) {
  if (!envelope || typeof envelope !== 'object') return 0;
  if (collectionKey === 'settings') {
    return Object.keys(envelope.data || {}).length;
  }
  if (collectionKey === 'dataEntrySettings') {
    return Array.isArray(envelope.data?.platforms) ? envelope.data.platforms.length : 0;
  }
  if (collectionKey === 'serialSequences') {
    return envelope.sequences && typeof envelope.sequences === 'object'
      ? Object.keys(envelope.sequences).length
      : 0;
  }
  if (collectionKey === 'security') {
    return envelope.data?.hash ? 1 : 0;
  }
  return Array.isArray(envelope.records) ? envelope.records.length : 0;
}

function getLocalBackupsRoot() {
  return path.join(BACKEND_ROOT, 'backups', 'local-snapshots');
}

function assertValidBackupId(backupId) {
  const clean = String(backupId || '').trim();
  if (!SAFE_BACKUP_ID_PATTERN.test(clean) || clean.includes('..')) {
    throw createBackupError('Invalid backup identifier.', 400, 'INVALID_BACKUP_ID');
  }
  return clean;
}

function sha256OfBuffer(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function listBackupManifestsB2() {
  const prefix = normalizeObjectKey(config.b2.prefix, 'backups');
  const objects = await listB2Objects(prefix);
  const manifestKeys = objects
    .map((obj) => obj.key)
    .filter((key) => {
      // Match akorix-crm/backups/<backupId>/manifest.json (skip nested collection backups)
      const relative = key.slice(prefix.length + 1);
      const parts = relative.split('/');
      return parts.length === 2 && parts[1] === 'manifest.json';
    });

  const manifests = [];
  for (const key of manifestKeys) {
    try {
      const obj = await getB2Object(key);
      const parsed = JSON.parse(obj.text);
      if (parsed && parsed.backupId) {
        manifests.push(parsed);
      }
    } catch (err) {
      console.warn('[Backup] Skipping unreadable B2 manifest:', sanitizeB2ErrorMessage(err));
    }
  }

  return manifests.sort(
    (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
  );
}

async function listBackupManifestsLocal() {
  const root = getLocalBackupsRoot();
  try {
    const entries = await fs.readdir(root, { withFileTypes: true });
    const manifests = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const manifestPath = path.join(root, entry.name, 'manifest.json');
      try {
        const raw = await fs.readFile(manifestPath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && parsed.backupId) {
          manifests.push(parsed);
        }
      } catch {
        // Ignore incomplete backup directories
      }
    }
    return manifests.sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function pruneOldBackups(manifests) {
  const keepCount = config.b2.backupRetentionCount;
  if (!Array.isArray(manifests) || manifests.length <= keepCount) {
    return 0;
  }
  const toDelete = manifests.slice(keepCount);
  let pruned = 0;

  for (const manifest of toDelete) {
    try {
      if (config.storageDriver === 'b2') {
        const prefix = buildBackupObjectKey(manifest.backupId);
        const objs = await listB2Objects(prefix);
        for (const obj of objs) {
          await deleteB2Object(obj.key);
        }
      } else {
        const target = path.resolve(getLocalBackupsRoot(), assertValidBackupId(manifest.backupId));
        if (target.startsWith(getLocalBackupsRoot() + path.sep)) {
          await fs.rm(target, { recursive: true, force: true });
        }
      }
      pruned += 1;
    } catch (err) {
      console.warn(
        `[Backup] Failed to prune old backup "${manifest.backupId}":`,
        sanitizeB2ErrorMessage(err)
      );
    }
  }
  return pruned;
}

export async function listBackups() {
  const storage = getStorageRepository();
  const manifests =
    storage.driver === 'b2' ? await listBackupManifestsB2() : await listBackupManifestsLocal();

  const lastAutoBackup = manifests.find((m) => m.trigger === 'auto-daily') || null;
  const lastBackup = manifests[0] || null;

  return {
    driver: storage.driver,
    intervalHours: config.b2.backupIntervalHours,
    retentionCount: config.b2.backupRetentionCount,
    totalBackups: manifests.length,
    lastBackupAt: lastBackup?.createdAt || null,
    lastAutoBackupAt: lastAutoBackup?.createdAt || null,
    backups: manifests.map((m) => ({
      backupId: m.backupId,
      trigger: m.trigger || 'manual',
      status: m.status || 'completed',
      createdAt: m.createdAt,
      totalBytes: Number(m.totalBytes || 0),
      totalRecords: Number(m.totalRecords || 0),
      collections: Array.isArray(m.collections)
        ? m.collections.map((c) => ({
            collection: c.collection,
            fileName: c.fileName,
            recordCount: c.recordCount,
            sizeBytes: c.sizeBytes,
          }))
        : [],
    })),
  };
}

/**
 * Creates a complete dated backup of all CRM JSON collections.
 * Writes manifest.json LAST so a failed or interrupted backup is never treated as valid.
 * Never mutates or overwrites current working CRM data.
 */
export async function createBackup({ trigger = 'manual', logEvent = true } = {}) {
  if (backupInFlight) {
    return backupInFlight;
  }

  backupInFlight = (async () => {
    const storage = getStorageRepository();
    const safeTrigger = ['manual', 'auto-daily', 'pre-restore'].includes(trigger)
      ? trigger
      : 'manual';
    const backupId = makeBackupId(safeTrigger);
    const createdAt = new Date().toISOString();
    const collectionKeys = Object.keys(B2_COLLECTION_FILES);
    const collectionEntries = [];
    let totalBytes = 0;
    let totalRecords = 0;

    if (storage.driver === 'b2') {
      for (const collectionKey of collectionKeys) {
        const snapshot = await storage.getRawCollectionEnvelope(collectionKey);
        const serialized = `${JSON.stringify(snapshot.envelope, null, 2)}\n`;
        const buffer = Buffer.from(serialized, 'utf8');
        const sha256 = sha256OfBuffer(buffer);
        const fileName = B2_COLLECTION_FILES[collectionKey];
        const objectKey = buildBackupObjectKey(backupId, fileName);

        await putB2Object(objectKey, buffer, {
          contentType: 'application/json; charset=utf-8',
          cacheControl: 'no-store',
          metadata: {
            backupId,
            collection: collectionKey,
          },
        });

        const recordCount = countRecordsInEnvelope(collectionKey, snapshot.envelope);
        totalBytes += buffer.length;
        totalRecords += recordCount;
        collectionEntries.push({
          collection: collectionKey,
          fileName,
          objectKey,
          recordCount,
          sizeBytes: buffer.length,
          sha256,
        });
      }

      const manifest = {
        backupId,
        storageEngine: 'backblaze-b2',
        trigger: safeTrigger,
        status: 'completed',
        createdAt,
        totalBytes,
        totalRecords,
        collections: collectionEntries,
      };

      // Write manifest LAST to commit the backup atomically
      const manifestBuffer = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
      await putB2Object(buildBackupObjectKey(backupId, 'manifest.json'), manifestBuffer, {
        contentType: 'application/json; charset=utf-8',
        cacheControl: 'no-store',
      });

      const allManifests = await listBackupManifestsB2();
      await pruneOldBackups(allManifests);

      if (logEvent) {
        logActivity({
          action: 'backup.created',
          entityType: 'system',
          entityId: backupId,
          summary: `Created ${safeTrigger} Backblaze B2 backup (${totalRecords} records across ${collectionEntries.length} collections).`,
        }).catch(() => {});
      }

      return manifest;
    }

    // Non-production local snapshot backup
    const backupDir = path.join(getLocalBackupsRoot(), backupId);
    await fs.mkdir(backupDir, { recursive: true, mode: 0o700 });

    for (const collectionKey of collectionKeys) {
      const snapshot = await storage.getRawCollectionEnvelope(collectionKey);
      const serialized = `${JSON.stringify(snapshot.envelope, null, 2)}\n`;
      const buffer = Buffer.from(serialized, 'utf8');
      const sha256 = sha256OfBuffer(buffer);
      const fileName = B2_COLLECTION_FILES[collectionKey];
      await fs.writeFile(path.join(backupDir, fileName), buffer, { mode: 0o600 });

      const recordCount = countRecordsInEnvelope(collectionKey, snapshot.envelope);
      totalBytes += buffer.length;
      totalRecords += recordCount;
      collectionEntries.push({
        collection: collectionKey,
        fileName,
        recordCount,
        sizeBytes: buffer.length,
        sha256,
      });
    }

    const manifest = {
      backupId,
      storageEngine: 'local-json',
      trigger: safeTrigger,
      status: 'completed',
      createdAt,
      totalBytes,
      totalRecords,
      collections: collectionEntries,
    };
    await fs.writeFile(
      path.join(backupDir, 'manifest.json'),
      `${JSON.stringify(manifest, null, 2)}\n`,
      { mode: 0o600 }
    );

    const allManifests = await listBackupManifestsLocal();
    await pruneOldBackups(allManifests);

    if (logEvent) {
      logActivity({
        action: 'backup.created',
        entityType: 'system',
        entityId: backupId,
        summary: `Created ${safeTrigger} backup (${totalRecords} records across ${collectionEntries.length} collections).`,
      }).catch(() => {});
    }

    return manifest;
  })();

  try {
    return await backupInFlight;
  } finally {
    backupInFlight = null;
  }
}

/**
 * Safely restores CRM data from a dated backup:
 * 1. Validates explicit confirm=true and backupId format.
 * 2. Reads and verifies EVERY file + SHA-256 checksum in memory BEFORE writing anything.
 * 3. Creates a pre-restore safety backup of the current live CRM data.
 * 4. Applies the verified collection envelopes through the active storage adapter.
 */
export async function restoreBackup(backupId, { confirm = false } = {}) {
  if (!confirm) {
    throw createBackupError(
      'Restore requires explicit confirmation before replacing current CRM data.',
      400,
      'RESTORE_CONFIRMATION_REQUIRED'
    );
  }

  const safeId = assertValidBackupId(backupId);
  const storage = getStorageRepository();

  let manifest;
  if (storage.driver === 'b2') {
    const manifestObj = await getB2Object(buildBackupObjectKey(safeId, 'manifest.json'));
    manifest = JSON.parse(manifestObj.text);
  } else {
    const manifestPath = path.join(getLocalBackupsRoot(), safeId, 'manifest.json');
    let raw;
    try {
      raw = await fs.readFile(manifestPath, 'utf8');
    } catch {
      throw createBackupError(`Backup "${safeId}" was not found.`, 404, 'BACKUP_NOT_FOUND');
    }
    manifest = JSON.parse(raw);
  }

  if (!manifest || manifest.status !== 'completed' || !Array.isArray(manifest.collections)) {
    throw createBackupError(
      'Selected backup is incomplete or corrupted and cannot be restored.',
      400,
      'BACKUP_INVALID'
    );
  }

  // Step 1: Verify every file & SHA-256 checksum completely in memory before modifying live data
  const verifiedPayloads = [];
  for (const entry of manifest.collections) {
    if (!B2_COLLECTION_FILES[entry.collection]) {
      continue;
    }
    let buffer;
    if (storage.driver === 'b2') {
      const obj = await getB2Object(buildBackupObjectKey(safeId, entry.fileName));
      buffer = obj.buffer;
    } else {
      const filePath = path.resolve(getLocalBackupsRoot(), safeId, path.basename(entry.fileName));
      if (!filePath.startsWith(getLocalBackupsRoot() + path.sep)) {
        throw createBackupError('Invalid backup file path.', 400, 'BACKUP_INVALID');
      }
      buffer = await fs.readFile(filePath);
    }

    const actualHash = sha256OfBuffer(buffer);
    if (entry.sha256 && actualHash !== entry.sha256) {
      throw createBackupError(
        `Checksum mismatch for "${entry.collection}" in backup "${safeId}". Restore aborted; live data was not changed.`,
        409,
        'BACKUP_CHECKSUM_MISMATCH'
      );
    }

    let parsed;
    try {
      parsed = JSON.parse(buffer.toString('utf8'));
    } catch {
      throw createBackupError(
        `Invalid JSON in "${entry.collection}" of backup "${safeId}". Restore aborted; live data was not changed.`,
        409,
        'BACKUP_CORRUPTED'
      );
    }

    verifiedPayloads.push({
      collection: entry.collection,
      envelope: parsed,
      recordCount: countRecordsInEnvelope(entry.collection, parsed),
    });
  }

  if (verifiedPayloads.length === 0) {
    throw createBackupError(
      'Backup contains no restorable collections. Live data was not changed.',
      400,
      'BACKUP_EMPTY'
    );
  }

  // Step 2: Create a safety snapshot of current live data before applying restore
  const safetyBackup = await createBackup({ trigger: 'pre-restore', logEvent: false });

  // Step 3: Restore verified payloads
  for (const item of verifiedPayloads) {
    await storage.replaceRawCollectionEnvelope(item.collection, item.envelope);
  }

  await logActivity({
    action: 'backup.restored',
    entityType: 'system',
    entityId: safeId,
    summary: `Restored CRM data from backup "${safeId}" (${verifiedPayloads.length} collections). Safety snapshot saved as "${safetyBackup.backupId}".`,
  }).catch(() => {});

  return {
    restoredBackupId: safeId,
    safetyBackupId: safetyBackup.backupId,
    restoredCollections: verifiedPayloads.map((p) => ({
      collection: p.collection,
      recordCount: p.recordCount,
    })),
    restoredAt: new Date().toISOString(),
  };
}

export async function runAutoDailyBackupIfDue() {
  try {
    const info = await listBackups();
    const intervalMs = config.b2.backupIntervalHours * 60 * 60 * 1000;
    const latestMs = info.lastAutoBackupAt ? new Date(info.lastAutoBackupAt).getTime() : 0;
    if (latestMs && Date.now() - latestMs < intervalMs) {
      return { skipped: true, reason: 'recent-backup-exists', lastAutoBackupAt: info.lastAutoBackupAt };
    }
    const manifest = await createBackup({ trigger: 'auto-daily', logEvent: true });
    console.log(
      `[Backup] Automated daily backup completed: ${manifest.backupId} (${manifest.totalRecords} records).`
    );
    return { skipped: false, backup: manifest };
  } catch (error) {
    console.error('[Backup] Automated daily backup failed:', sanitizeB2ErrorMessage(error));
    return { skipped: true, reason: 'error', error: sanitizeB2ErrorMessage(error) };
  }
}

export function startAutoBackupScheduler() {
  if (schedulerTimer) return;
  // Delay initial check slightly so startup finishes cleanly
  const initialDelay = setTimeout(() => {
    runAutoDailyBackupIfDue().catch(() => {});
  }, 15000);
  initialDelay.unref?.();

  schedulerTimer = setInterval(() => {
    runAutoDailyBackupIfDue().catch(() => {});
  }, BACKUP_CHECK_INTERVAL_MS);
  schedulerTimer.unref?.();
}

export function stopAutoBackupScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}

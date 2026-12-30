import crypto from 'node:crypto';
import {
  buildDatabaseObjectKey,
  buildExportObjectKey,
  buildUploadObjectKey,
  checkB2BucketAccess,
  deleteB2Object,
  getB2Object,
  headB2Object,
  listB2Objects,
  normalizeObjectKey,
  putB2Object,
  sanitizeB2ErrorMessage,
} from '../../config/b2.js';
import { config } from '../../config/env.js';
import { createDefaultDataEntrySettings } from '../../config/dataEntryDefaults.js';
import { runExclusive } from '../../utils/fileQueue.js';

const SCHEMA_VERSION = 1;
const MAX_CONFLICT_RETRIES = 4;

export const B2_COLLECTION_FILES = Object.freeze({
  leads: 'leads.json',
  countries: 'countries.json',
  categories: 'categories.json',
  followups: 'followups.json',
  users: 'users.json',
  activityLogs: 'activity-logs.json',
  settings: 'settings.json',
  dataEntrySettings: 'data-entry-settings.json',
  serialSequences: 'serial-sequences.json',
  security: 'security.json',
  files: 'files.json',
});

const DEFAULT_SETTINGS = Object.freeze({
  companyName: 'AKorix Digital Solutions',
  applicationName: 'AKorix Lead Management CRM',
  storageDriver: 'b2',
  environmentPhase: 'Backblaze B2 Cloud Storage',
  defaultLeadStatus: 'new',
  defaultCurrency: 'USD',
  autoRegisterCountries: true,
  autoRegisterCategories: true,
  duplicateCheckFields: ['email', 'phone'],
  importMaxRows: 5000,
  updatedAt: null,
});

// In-memory read-through cache synchronized strictly AFTER confirmed B2 writes.
// Keyed by collectionKey -> { envelope, etag, sizeBytes, updatedAt }
const collectionCache = new Map();

function getCollectionKeyName(collectionKey) {
  const fileName = B2_COLLECTION_FILES[collectionKey];
  if (!fileName) {
    throw new Error(`Unknown Backblaze B2 storage collection: ${String(collectionKey)}`);
  }
  return buildDatabaseObjectKey(fileName);
}

function createDefaultEnvelope(collectionKey) {
  const now = new Date().toISOString();
  if (collectionKey === 'settings') {
    return {
      meta: {
        collection: 'settings',
        schemaVersion: SCHEMA_VERSION,
        storageEngine: 'backblaze-b2',
        version: 1,
        updatedAt: now,
      },
      data: {
        ...DEFAULT_SETTINGS,
        updatedAt: now,
      },
    };
  }
  if (collectionKey === 'dataEntrySettings') {
    const data = createDefaultDataEntrySettings();
    return {
      meta: {
        collection: 'dataEntrySettings',
        schemaVersion: SCHEMA_VERSION,
        storageEngine: 'backblaze-b2',
        version: 1,
        updatedAt: data.updatedAt || now,
      },
      data,
    };
  }
  if (collectionKey === 'serialSequences') {
    return {
      meta: {
        collection: 'serialSequences',
        schemaVersion: SCHEMA_VERSION,
        storageEngine: 'backblaze-b2',
        version: 1,
        updatedAt: now,
      },
      sequences: {},
    };
  }
  if (collectionKey === 'security') {
    return {
      meta: {
        collection: 'security',
        schemaVersion: SCHEMA_VERSION,
        storageEngine: 'backblaze-b2',
        version: 1,
        updatedAt: now,
      },
      data: null,
    };
  }
  return {
    meta: {
      collection: collectionKey,
      schemaVersion: SCHEMA_VERSION,
      storageEngine: 'backblaze-b2',
      version: 1,
      updatedAt: now,
    },
    records: [],
  };
}

function normalizeRecordEnvelope(collectionKey, parsed) {
  if (Array.isArray(parsed)) {
    return {
      meta: {
        collection: collectionKey,
        schemaVersion: SCHEMA_VERSION,
        storageEngine: 'backblaze-b2',
        version: 1,
        updatedAt: new Date().toISOString(),
      },
      records: parsed,
    };
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.records)) {
    throw new Error(`Invalid envelope format in B2 collection "${collectionKey}".`);
  }
  return parsed;
}

function serializeEnvelope(envelope) {
  const serialized = `${JSON.stringify(envelope, null, 2)}\n`;
  // Guarantee valid JSON before uploading to B2
  JSON.parse(serialized);
  return Buffer.from(serialized, 'utf8');
}

function deepClone(value) {
  if (value === null || value === undefined) return value;
  return JSON.parse(JSON.stringify(value));
}

function nextVersionOf(envelope) {
  const current = Number(envelope?.meta?.version);
  return Number.isFinite(current) && current >= 1 ? Math.floor(current) + 1 : 1;
}

async function fetchEnvelopeFromB2(collectionKey, { createIfMissing = true } = {}) {
  const objectKey = getCollectionKeyName(collectionKey);
  try {
    const obj = await getB2Object(objectKey);
    if (!obj.text.trim()) {
      throw new Error(`Backblaze B2 object "${objectKey}" is empty.`);
    }
    let parsed;
    try {
      parsed = JSON.parse(obj.text);
    } catch (parseErr) {
      throw new Error(
        `Backblaze B2 object "${objectKey}" contains invalid JSON: ${parseErr.message}`
      );
    }
    const entry = {
      envelope: parsed,
      etag: obj.etag,
      sizeBytes: obj.contentLength,
      updatedAt: parsed?.meta?.updatedAt || obj.lastModified || new Date().toISOString(),
    };
    collectionCache.set(collectionKey, entry);
    return entry;
  } catch (error) {
    if (error.code === 'B2_NOT_FOUND' && createIfMissing) {
      const initial = createDefaultEnvelope(collectionKey);
      const buffer = serializeEnvelope(initial);
      const putRes = await putB2Object(objectKey, buffer, {
        contentType: 'application/json; charset=utf-8',
        cacheControl: 'no-store',
        metadata: {
          collection: collectionKey,
          schemaVersion: String(SCHEMA_VERSION),
          version: String(initial.meta?.version || 1),
        },
      });
      const entry = {
        envelope: initial,
        etag: putRes.etag,
        sizeBytes: putRes.sizeBytes,
        updatedAt: initial.meta?.updatedAt || new Date().toISOString(),
      };
      collectionCache.set(collectionKey, entry);
      return entry;
    }
    throw error;
  }
}

async function getCachedOrLoadEntry(collectionKey) {
  const cached = collectionCache.get(collectionKey);
  if (cached) {
    return cached;
  }
  return runExclusive(`b2:${collectionKey}`, async () => {
    const again = collectionCache.get(collectionKey);
    if (again) return again;
    return fetchEnvelopeFromB2(collectionKey, { createIfMissing: true });
  });
}

/**
 * Concurrency-safe optimistic write to Backblaze B2:
 * 1. Serializes writers per collection via runExclusive().
 * 2. Checks the live B2 ETag against our loaded ETag before writing (detecting multi-instance updates).
 * 3. If the remote object changed externally, reloads from B2 and re-runs the mutator (up to 4 retries).
 * 4. Updates the in-memory cache ONLY AFTER B2 confirms PutObject success.
 */
async function mutateCollectionEnvelope(collectionKey, mutator) {
  const objectKey = getCollectionKeyName(collectionKey);

  return runExclusive(`b2:${collectionKey}`, async () => {
    let lastConflictError = null;

    for (let attempt = 0; attempt < MAX_CONFLICT_RETRIES; attempt += 1) {
      const entry =
        attempt === 0 && collectionCache.has(collectionKey)
          ? collectionCache.get(collectionKey)
          : await fetchEnvelopeFromB2(collectionKey, { createIfMissing: true });

      const currentEnvelope = deepClone(entry.envelope);
      const outcome = await mutator(currentEnvelope);

      // Allow mutators to short-circuit with no write when nothing changed
      if (!outcome || outcome.write === false) {
        return outcome ? outcome.result : undefined;
      }

      const now = new Date().toISOString();
      const nextEnvelope = outcome.envelope;
      nextEnvelope.meta = {
        ...(nextEnvelope.meta || {}),
        collection: collectionKey,
        schemaVersion: SCHEMA_VERSION,
        storageEngine: 'backblaze-b2',
        version: nextVersionOf(currentEnvelope),
        updatedAt: now,
      };

      // Optimistic ETag check before overwriting so concurrent instances never clobber updates
      if (entry.etag) {
        const remoteHead = await headB2Object(objectKey);
        if (remoteHead.exists && remoteHead.etag && remoteHead.etag !== entry.etag) {
          lastConflictError = new Error(
            `Concurrent update detected on "${collectionKey}"; retrying with latest B2 version.`
          );
          collectionCache.delete(collectionKey);
          continue;
        }
      }

      const buffer = serializeEnvelope(nextEnvelope);
      const putRes = await putB2Object(objectKey, buffer, {
        contentType: 'application/json; charset=utf-8',
        cacheControl: 'no-store',
        metadata: {
          collection: collectionKey,
          schemaVersion: String(SCHEMA_VERSION),
          version: String(nextEnvelope.meta.version),
        },
      });

      // Commit to local cache ONLY after Backblaze B2 confirms the write
      collectionCache.set(collectionKey, {
        envelope: nextEnvelope,
        etag: putRes.etag,
        sizeBytes: putRes.sizeBytes,
        updatedAt: now,
      });

      return outcome.result;
    }

    const conflictErr =
      lastConflictError ||
      new Error(`Failed to persist "${collectionKey}" due to concurrent writes.`);
    conflictErr.code = 'B2_WRITE_CONFLICT';
    conflictErr.statusCode = 409;
    throw conflictErr;
  });
}

function sanitizeFilenameSegment(name, fallback = 'file') {
  const base = String(name || fallback)
    .replace(/[/\\]+/g, '-')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
  return (base || fallback).slice(0, 140);
}

function datePathSegments(date = new Date()) {
  const y = String(date.getUTCFullYear());
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${y}/${m}`;
}

export const b2StorageService = {
  driver: 'b2',

  /**
   * Verifies Backblaze B2 bucket connectivity and loads every CRM collection
   * from B2 into memory on backend startup. Never falls back to local storage.
   */
  async initialize() {
    const access = await checkB2BucketAccess();
    if (!access.connected) {
      const error = new Error(
        `Unable to connect to Backblaze B2 bucket "${config.b2.bucketName}": ${access.error || 'Unknown error'}`
      );
      error.code = 'B2_CONNECTION_ERROR';
      error.statusCode = 503;
      throw error;
    }

    collectionCache.clear();
    const loaded = [];
    for (const collectionKey of Object.keys(B2_COLLECTION_FILES)) {
      const entry = await runExclusive(`b2:${collectionKey}`, () =>
        fetchEnvelopeFromB2(collectionKey, { createIfMissing: true })
      );
      loaded.push({
        collection: collectionKey,
        objectKey: getCollectionKeyName(collectionKey),
        sizeBytes: entry.sizeBytes,
        version: entry.envelope?.meta?.version || 1,
      });
    }

    return {
      driver: 'b2',
      bucket: config.b2.bucketName,
      region: config.b2.region,
      prefix: config.b2.prefix,
      collections: loaded,
    };
  },

  async reloadAllCollections() {
    collectionCache.clear();
    return this.initialize();
  },

  async checkHealth() {
    return checkB2BucketAccess();
  },

  async list(collectionKey, predicate = null) {
    const entry = await getCachedOrLoadEntry(collectionKey);
    const envelope = normalizeRecordEnvelope(collectionKey, entry.envelope);
    const records = deepClone(envelope.records);
    return predicate ? records.filter(predicate) : records;
  },

  async getById(collectionKey, id) {
    const records = await this.list(collectionKey);
    return records.find((record) => record.id === id) || null;
  },

  async findOne(collectionKey, predicate) {
    const records = await this.list(collectionKey);
    return records.find(predicate) || null;
  },

  async findOrCreate(collectionKey, predicate, factory) {
    return mutateCollectionEnvelope(collectionKey, async (raw) => {
      const envelope = normalizeRecordEnvelope(collectionKey, raw);
      const existing = envelope.records.find(predicate);
      if (existing) {
        return { write: false, result: { record: existing, created: false } };
      }
      const newRecord = await factory();
      if (!newRecord || typeof newRecord !== 'object' || !newRecord.id) {
        throw new Error('findOrCreate factory must return a record object with id');
      }
      envelope.records = [...envelope.records, newRecord];
      return {
        write: true,
        envelope,
        result: { record: newRecord, created: true },
      };
    });
  },

  async create(collectionKey, record) {
    if (!record || typeof record !== 'object' || !record.id) {
      throw new Error('Cannot persist record without a valid object and id');
    }
    return mutateCollectionEnvelope(collectionKey, async (raw) => {
      const envelope = normalizeRecordEnvelope(collectionKey, raw);
      if (envelope.records.some((item) => item.id === record.id)) {
        const dup = new Error(`Duplicate record ID "${record.id}" in ${collectionKey}`);
        dup.code = 'DUPLICATE_KEY';
        dup.statusCode = 409;
        throw dup;
      }
      envelope.records = [...envelope.records, record];
      return { write: true, envelope, result: record };
    });
  },

  async createMany(collectionKey, recordsToInsert) {
    if (!Array.isArray(recordsToInsert) || recordsToInsert.length === 0) {
      return [];
    }
    return mutateCollectionEnvelope(collectionKey, async (raw) => {
      const envelope = normalizeRecordEnvelope(collectionKey, raw);
      const existingIds = new Set(envelope.records.map((r) => r.id));
      for (const item of recordsToInsert) {
        if (!item || !item.id) {
          throw new Error('Every record in bulk insert must have an id');
        }
        if (existingIds.has(item.id)) {
          const dup = new Error(`Duplicate record ID "${item.id}" in ${collectionKey}`);
          dup.code = 'DUPLICATE_KEY';
          dup.statusCode = 409;
          throw dup;
        }
        existingIds.add(item.id);
      }
      envelope.records = [...envelope.records, ...recordsToInsert];
      return { write: true, envelope, result: recordsToInsert };
    });
  },

  async update(collectionKey, id, updater) {
    return mutateCollectionEnvelope(collectionKey, async (raw) => {
      const envelope = normalizeRecordEnvelope(collectionKey, raw);
      const index = envelope.records.findIndex((item) => item.id === id);
      if (index === -1) {
        return { write: false, result: null };
      }
      const currentRecord = envelope.records[index];
      const updatedRecord =
        typeof updater === 'function'
          ? updater(currentRecord)
          : { ...currentRecord, ...updater, id: currentRecord.id };
      const nextRecords = [...envelope.records];
      nextRecords[index] = { ...updatedRecord, id: currentRecord.id };
      envelope.records = nextRecords;
      return { write: true, envelope, result: nextRecords[index] };
    });
  },

  async remove(collectionKey, id) {
    return mutateCollectionEnvelope(collectionKey, async (raw) => {
      const envelope = normalizeRecordEnvelope(collectionKey, raw);
      const index = envelope.records.findIndex((item) => item.id === id);
      if (index === -1) {
        return { write: false, result: null };
      }
      const [removed] = envelope.records.slice(index, index + 1);
      envelope.records = envelope.records.filter((item) => item.id !== id);
      return { write: true, envelope, result: removed };
    });
  },

  async count(collectionKey) {
    const records = await this.list(collectionKey);
    return records.length;
  },

  async getSettings() {
    const entry = await getCachedOrLoadEntry('settings');
    return {
      ...DEFAULT_SETTINGS,
      ...(entry.envelope?.data || {}),
      storageDriver: 'b2',
    };
  },

  async updateSettings(patch) {
    return mutateCollectionEnvelope('settings', async (raw) => {
      const currentData = {
        ...DEFAULT_SETTINGS,
        ...(raw?.data || {}),
      };
      const updatedAt = new Date().toISOString();
      const nextData = {
        ...currentData,
        ...(patch || {}),
        storageDriver: 'b2',
        updatedAt,
      };
      return {
        write: true,
        envelope: {
          meta: raw?.meta || {},
          data: nextData,
        },
        result: nextData,
      };
    });
  },

  async readDataEntrySettingsRaw() {
    const entry = await getCachedOrLoadEntry('dataEntrySettings');
    const data =
      entry.envelope && typeof entry.envelope === 'object' && entry.envelope.data
        ? deepClone(entry.envelope.data)
        : null;
    if (!data || typeof data !== 'object' || !Array.isArray(data.platforms)) {
      return { raw: null, recoveredFromFileError: true };
    }
    return { raw: data, recoveredFromFileError: false };
  },

  async writeDataEntrySettings(data) {
    return mutateCollectionEnvelope('dataEntrySettings', async (raw) => {
      const updatedAt = new Date().toISOString();
      const nextData = {
        ...data,
        updatedAt,
      };
      return {
        write: true,
        envelope: {
          meta: raw?.meta || {},
          data: nextData,
        },
        result: nextData,
      };
    });
  },

  async getSecurityRecord() {
    const entry = await getCachedOrLoadEntry('security');
    return entry.envelope?.data && typeof entry.envelope.data === 'object'
      ? deepClone(entry.envelope.data)
      : null;
  },

  async saveSecurityRecord(data) {
    return mutateCollectionEnvelope('security', async (raw) => {
      const updatedAt = new Date().toISOString();
      const nextData = {
        ...data,
        updatedAt,
      };
      return {
        write: true,
        envelope: {
          meta: raw?.meta || {},
          data: nextData,
        },
        result: { ...nextData },
      };
    });
  },

  async getSerialSequences() {
    const entry = await getCachedOrLoadEntry('serialSequences');
    return entry.envelope?.sequences &&
      typeof entry.envelope.sequences === 'object' &&
      !Array.isArray(entry.envelope.sequences)
      ? { ...entry.envelope.sequences }
      : {};
  },

  async allocateSerialNumber(prefix, minFloor = 0) {
    const cleanPrefix = String(prefix || '').replace(/[^\d]/g, '');
    if (!cleanPrefix) {
      throw new Error('Serial prefix must be a valid numeric calling code.');
    }
    return mutateCollectionEnvelope('serialSequences', async (raw) => {
      const sequences =
        raw?.sequences && typeof raw.sequences === 'object' && !Array.isArray(raw.sequences)
          ? { ...raw.sequences }
          : {};
      const current = Number.isFinite(Number(sequences[cleanPrefix]))
        ? Math.max(0, Math.floor(Number(sequences[cleanPrefix])))
        : 0;
      const safeFloor = Number.isFinite(Number(minFloor))
        ? Math.max(0, Math.floor(Number(minFloor)))
        : 0;
      const nextSequence = Math.max(current, safeFloor) + 1;
      sequences[cleanPrefix] = nextSequence;

      return {
        write: true,
        envelope: {
          meta: raw?.meta || {},
          sequences,
        },
        result: {
          prefix: cleanPrefix,
          sequence: nextSequence,
          serialNumber: `${cleanPrefix}-${nextSequence}`,
        },
      };
    });
  },

  async setSerialSequenceAtLeast(prefix, value) {
    const cleanPrefix = String(prefix || '').replace(/[^\d]/g, '');
    const target = Number.isFinite(Number(value)) ? Math.max(0, Math.floor(Number(value))) : 0;
    if (!cleanPrefix || target <= 0) return null;

    return mutateCollectionEnvelope('serialSequences', async (raw) => {
      const sequences =
        raw?.sequences && typeof raw.sequences === 'object' && !Array.isArray(raw.sequences)
          ? { ...raw.sequences }
          : {};
      const current = Number.isFinite(Number(sequences[cleanPrefix]))
        ? Math.max(0, Math.floor(Number(sequences[cleanPrefix])))
        : 0;
      if (target <= current) {
        return {
          write: false,
          result: { prefix: cleanPrefix, sequence: current, updated: false },
        };
      }
      sequences[cleanPrefix] = target;
      return {
        write: true,
        envelope: {
          meta: raw?.meta || {},
          sequences,
        },
        result: { prefix: cleanPrefix, sequence: target, updated: true },
      };
    });
  },

  /**
   * Used by backup/restore service to snapshot exact collection envelopes from B2.
   */
  async getRawCollectionEnvelope(collectionKey) {
    const entry = await getCachedOrLoadEntry(collectionKey);
    return {
      collectionKey,
      fileName: B2_COLLECTION_FILES[collectionKey],
      objectKey: getCollectionKeyName(collectionKey),
      envelope: deepClone(entry.envelope),
      etag: entry.etag,
      sizeBytes: entry.sizeBytes,
    };
  },

  async replaceRawCollectionEnvelope(collectionKey, newEnvelope) {
    if (!newEnvelope || typeof newEnvelope !== 'object') {
      throw new Error(`Invalid envelope for restore of "${collectionKey}".`);
    }
    return mutateCollectionEnvelope(collectionKey, async () => ({
      write: true,
      envelope: deepClone(newEnvelope),
      result: true,
    }));
  },

  /**
   * Single-collection snapshot inside akorix-crm/backups/collections/
   * (used by leadMigrationService before serial migration).
   */
  async backupCollection(collectionKey, label = 'backup') {
    const entry = await getCachedOrLoadEntry(collectionKey);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safeLabel = sanitizeFilenameSegment(label, 'backup');
    const fileName = `${collectionKey}-${safeLabel}-${stamp}.json`;
    const objectKey = normalizeObjectKey(config.b2.prefix, 'backups', 'collections', fileName);
    const buffer = serializeEnvelope(entry.envelope);
    await putB2Object(objectKey, buffer, {
      contentType: 'application/json; charset=utf-8',
      cacheControl: 'no-store',
    });
    return {
      backupPath: objectKey,
      relativePath: objectKey,
    };
  },

  /**
   * Persists a generated export (PDF, Excel, CSV, ZIP) or uploaded file in B2
   * and records its metadata in akorix-crm/database/files.json.
   */
  async storeFileObject({
    kind = 'export',
    filename,
    buffer,
    contentType = 'application/octet-stream',
    format = '',
    reportType = '',
    relatedLeadId = null,
    metadata = {},
  }) {
    const safeKind = kind === 'upload' ? 'upload' : 'export';
    const id = `file_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}`;
    const safeName = sanitizeFilenameSegment(filename, `${safeKind}.bin`);
    const relativeKey = `${datePathSegments()}/${id}-${safeName}`;
    const objectKey =
      safeKind === 'upload'
        ? buildUploadObjectKey(relativeKey)
        : buildExportObjectKey(relativeKey);

    const payloadBuffer = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    const sha256 = crypto.createHash('sha256').update(payloadBuffer).digest('hex');

    const putRes = await putB2Object(objectKey, payloadBuffer, {
      contentType,
      cacheControl: 'private, max-age=0, no-store',
      metadata: {
        fileId: id,
        kind: safeKind,
        format: String(format || '').slice(0, 32),
      },
    });

    const record = {
      id,
      kind: safeKind,
      filename: safeName,
      objectKey,
      contentType,
      format: String(format || '').toLowerCase(),
      reportType: reportType ? String(reportType) : null,
      relatedLeadId: relatedLeadId ? String(relatedLeadId) : null,
      sizeBytes: putRes.sizeBytes,
      sha256,
      etag: putRes.etag,
      metadata: metadata && typeof metadata === 'object' ? metadata : {},
      createdAt: new Date().toISOString(),
    };

    await this.create('files', record);
    return record;
  },

  async listStoredFiles({ kind = '', limit = 50 } = {}) {
    const records = await this.list('files');
    const filtered = kind
      ? records.filter((item) => item.kind === kind)
      : records;
    const sorted = filtered.sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
    const max = Math.max(1, Math.min(200, Number(limit) || 50));
    return sorted.slice(0, max);
  },

  async getStoredFileWithContent(fileId) {
    const record = await this.getById('files', String(fileId || '').trim());
    if (!record) return null;

    const allowedExportPrefix = `${normalizeObjectKey(config.b2.prefix, 'exports')}/`;
    const allowedUploadPrefix = `${normalizeObjectKey(config.b2.prefix, 'uploads')}/`;
    if (
      !record.objectKey ||
      (!record.objectKey.startsWith(allowedExportPrefix) &&
        !record.objectKey.startsWith(allowedUploadPrefix))
    ) {
      throw new Error('Stored file reference points outside allowed exports/uploads folders.');
    }

    const obj = await getB2Object(record.objectKey);
    return { record, buffer: obj.buffer };
  },

  async deleteStoredFile(fileId) {
    const record = await this.getById('files', String(fileId || '').trim());
    if (!record) return null;
    try {
      await deleteB2Object(record.objectKey);
    } catch (err) {
      if (err.code !== 'B2_NOT_FOUND') throw err;
    }
    return this.remove('files', record.id);
  },

  async getStorageSummary() {
    const health = await checkB2BucketAccess();
    const collections = [];

    for (const [collectionKey, fileName] of Object.entries(B2_COLLECTION_FILES)) {
      const entry = collectionCache.get(collectionKey);
      let recordCount = 0;
      let sizeBytes = entry?.sizeBytes || 0;
      let updatedAt = entry?.updatedAt || null;

      if (entry?.envelope) {
        if (collectionKey === 'settings') {
          recordCount = Object.keys(entry.envelope?.data || {}).length;
        } else if (collectionKey === 'dataEntrySettings') {
          recordCount = Array.isArray(entry.envelope?.data?.platforms)
            ? entry.envelope.data.platforms.length
            : 0;
        } else if (collectionKey === 'serialSequences') {
          recordCount =
            entry.envelope?.sequences && typeof entry.envelope.sequences === 'object'
              ? Object.keys(entry.envelope.sequences).length
              : 0;
        } else if (collectionKey === 'security') {
          recordCount = entry.envelope?.data?.hash ? 1 : 0;
        } else {
          recordCount = Array.isArray(entry.envelope?.records)
            ? entry.envelope.records.length
            : 0;
        }
      }

      collections.push({
        collection: collectionKey,
        file: `${config.b2.prefix}/database/${fileName}`,
        recordCount,
        sizeBytes,
        updatedAt,
        version: entry?.envelope?.meta?.version || 1,
      });
    }

    let backupCount = 0;
    if (health.connected) {
      try {
        const prefix = normalizeObjectKey(config.b2.prefix, 'backups');
        const objs = await listB2Objects(prefix);
        backupCount = objs.filter((item) => item.key.endsWith('/manifest.json')).length;
      } catch (err) {
        console.warn('[B2] Unable to count backups during health check:', sanitizeB2ErrorMessage(err));
      }
    }

    return {
      driver: 'b2',
      dataDirectory: `b2://${config.b2.bucketName}/${config.b2.prefix}/database`,
      bucket: config.b2.bucketName,
      region: config.b2.region,
      prefix: config.b2.prefix,
      backupCount,
      database: {
        driver: 'b2',
        connected: health.connected,
        status: health.status,
        latencyMs: health.latencyMs,
      },
      collections,
    };
  },
};

import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  COLLECTION_FILES,
  DATA_ROOT,
  UPLOADS_ROOT,
  getCollectionPath,
} from '../../config/paths.js';
import { runExclusive } from '../../utils/fileQueue.js';
import { createDefaultDataEntrySettings } from '../../config/dataEntryDefaults.js';

const SCHEMA_VERSION = 1;

const DEFAULT_SETTINGS = Object.freeze({
  companyName: 'AKorix Digital Solutions',
  applicationName: 'AKorix Lead Management CRM',
  storageDriver: 'json',
  environmentPhase: 'Phase 1',
  defaultLeadStatus: 'new',
  defaultCurrency: 'USD',
  autoRegisterCountries: true,
  autoRegisterCategories: true,
  duplicateCheckFields: ['email', 'phone'],
  importMaxRows: 5000,
  updatedAt: null,
});

function createDefaultCollectionEnvelope(collectionKey) {
  return {
    meta: {
      collection: collectionKey,
      schemaVersion: SCHEMA_VERSION,
      storageEngine: 'local-json',
      updatedAt: new Date().toISOString(),
    },
    records: [],
  };
}

function createDefaultSettingsEnvelope() {
  return {
    meta: {
      collection: 'settings',
      schemaVersion: SCHEMA_VERSION,
      storageEngine: 'local-json',
      updatedAt: new Date().toISOString(),
    },
    data: {
      ...DEFAULT_SETTINGS,
      updatedAt: new Date().toISOString(),
    },
  };
}

function createDefaultDataEntrySettingsEnvelope() {
  const data = createDefaultDataEntrySettings();
  return {
    meta: {
      collection: 'dataEntrySettings',
      schemaVersion: SCHEMA_VERSION,
      storageEngine: 'local-json',
      updatedAt: data.updatedAt,
    },
    data,
  };
}

function createDefaultSerialSequencesEnvelope() {
  return {
    meta: {
      collection: 'serialSequences',
      schemaVersion: SCHEMA_VERSION,
      storageEngine: 'local-json',
      updatedAt: new Date().toISOString(),
    },
    sequences: {},
  };
}

function createDefaultSecurityEnvelope() {
  return {
    meta: {
      collection: 'security',
      schemaVersion: SCHEMA_VERSION,
      storageEngine: 'local-json',
      updatedAt: new Date().toISOString(),
    },
    data: null,
  };
}

async function atomicWriteJson(filePath, payload) {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });

  const serialized = `${JSON.stringify(payload, null, 2)}\n`;
  // Validate serialized JSON parses cleanly before touching target file
  JSON.parse(serialized);

  const uniqueSuffix = `${process.pid}.${Date.now()}.${crypto.randomBytes(6).toString('hex')}`;
  const tempPath = path.join(dir, `.${path.basename(filePath)}.${uniqueSuffix}.tmp`);

  let handle;
  try {
    handle = await fs.open(tempPath, 'w', 0o600);
    await handle.writeFile(serialized, 'utf8');
    await handle.sync();
    await handle.close();
    handle = null;
    await fs.rename(tempPath, filePath);
  } catch (error) {
    if (handle) {
      await handle.close().catch(() => {});
    }
    await fs.unlink(tempPath).catch(() => {});
    throw error;
  }
}

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function readJsonFile(filePath, fallbackFactory) {
  const exists = await fileExists(filePath);
  if (!exists) {
    const initial = fallbackFactory();
    await atomicWriteJson(filePath, initial);
    return initial;
  }

  const raw = await fs.readFile(filePath, 'utf8');
  if (!raw.trim()) {
    throw new Error(`Storage file is empty: ${path.relative(DATA_ROOT, filePath)}`);
  }

  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(
      `Storage file contains invalid JSON (${path.relative(DATA_ROOT, filePath)}): ${error.message}`
    );
  }
}

async function ensureCollectionFile(collectionKey) {
  const filePath = getCollectionPath(collectionKey);
  return runExclusive(filePath, async () => {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    if (await fileExists(filePath)) {
      return { collection: collectionKey, created: false, filePath };
    }
    const envelope =
      collectionKey === 'settings'
        ? createDefaultSettingsEnvelope()
        : collectionKey === 'dataEntrySettings'
          ? createDefaultDataEntrySettingsEnvelope()
          : collectionKey === 'serialSequences'
            ? createDefaultSerialSequencesEnvelope()
            : collectionKey === 'security'
              ? createDefaultSecurityEnvelope()
              : createDefaultCollectionEnvelope(collectionKey);
    await atomicWriteJson(filePath, envelope);
    return { collection: collectionKey, created: true, filePath };
  });
}

function normalizeEnvelope(collectionKey, parsed) {
  if (Array.isArray(parsed)) {
    return {
      meta: {
        collection: collectionKey,
        schemaVersion: SCHEMA_VERSION,
        storageEngine: 'local-json',
        updatedAt: new Date().toISOString(),
      },
      records: parsed,
    };
  }
  if (!parsed || !Array.isArray(parsed.records)) {
    throw new Error(`Invalid envelope format in collection "${collectionKey}"`);
  }
  return parsed;
}

export const jsonStorageService = {
  driver: 'json',

  /**
   * Automatically creates all missing backend/data directories and JSON files
   * without resetting or overwriting any existing data.
   */
  async initialize() {
    await fs.mkdir(DATA_ROOT, { recursive: true });
    await fs.mkdir(UPLOADS_ROOT, { recursive: true });

    const results = [];
    for (const collectionKey of Object.keys(COLLECTION_FILES)) {
      results.push(await ensureCollectionFile(collectionKey));
    }
    return {
      driver: 'json',
      dataRoot: DATA_ROOT,
      collections: results.map((item) => ({
        collection: item.collection,
        relativePath: path.relative(DATA_ROOT, item.filePath).replace(/\\/g, '/'),
        createdOnBoot: item.created,
      })),
    };
  },

  async list(collectionKey, predicate = null) {
    const filePath = getCollectionPath(collectionKey);
    return runExclusive(filePath, async () => {
      const parsed = await readJsonFile(filePath, () =>
        createDefaultCollectionEnvelope(collectionKey)
      );
      const envelope = normalizeEnvelope(collectionKey, parsed);
      const records = envelope.records;
      return predicate ? records.filter(predicate) : [...records];
    });
  },

  async getById(collectionKey, id) {
    const records = await this.list(collectionKey);
    return records.find((record) => record.id === id) || null;
  },

  async findOne(collectionKey, predicate) {
    const records = await this.list(collectionKey);
    return records.find(predicate) || null;
  },

  /**
   * Atomically searches for a matching record and inserts a new one within
   * the same per-file lock cycle, preventing duplicate rows under concurrent
   * lead creation or bulk imports.
   */
  async findOrCreate(collectionKey, predicate, factory) {
    const filePath = getCollectionPath(collectionKey);
    return runExclusive(filePath, async () => {
      const parsed = await readJsonFile(filePath, () =>
        createDefaultCollectionEnvelope(collectionKey)
      );
      const envelope = normalizeEnvelope(collectionKey, parsed);
      const existing = envelope.records.find(predicate);
      if (existing) {
        return { record: existing, created: false };
      }

      const newRecord = await factory();
      if (!newRecord || typeof newRecord !== 'object' || !newRecord.id) {
        throw new Error('findOrCreate factory must return a record object with id');
      }

      const nextEnvelope = {
        meta: {
          ...envelope.meta,
          collection: collectionKey,
          schemaVersion: SCHEMA_VERSION,
          updatedAt: new Date().toISOString(),
        },
        records: [...envelope.records, newRecord],
      };

      await atomicWriteJson(filePath, nextEnvelope);
      return { record: newRecord, created: true };
    });
  },

  async create(collectionKey, record) {
    if (!record || typeof record !== 'object' || !record.id) {
      throw new Error('Cannot persist record without a valid object and id');
    }

    const filePath = getCollectionPath(collectionKey);
    return runExclusive(filePath, async () => {
      const parsed = await readJsonFile(filePath, () =>
        createDefaultCollectionEnvelope(collectionKey)
      );
      const envelope = normalizeEnvelope(collectionKey, parsed);

      if (envelope.records.some((item) => item.id === record.id)) {
        throw new Error(`Duplicate record ID "${record.id}" in ${collectionKey}`);
      }

      const nextEnvelope = {
        meta: {
          ...envelope.meta,
          collection: collectionKey,
          schemaVersion: SCHEMA_VERSION,
          updatedAt: new Date().toISOString(),
        },
        records: [...envelope.records, record],
      };

      await atomicWriteJson(filePath, nextEnvelope);
      return record;
    });
  },

  async createMany(collectionKey, recordsToInsert) {
    if (!Array.isArray(recordsToInsert) || recordsToInsert.length === 0) {
      return [];
    }

    const filePath = getCollectionPath(collectionKey);
    return runExclusive(filePath, async () => {
      const parsed = await readJsonFile(filePath, () =>
        createDefaultCollectionEnvelope(collectionKey)
      );
      const envelope = normalizeEnvelope(collectionKey, parsed);
      const existingIds = new Set(envelope.records.map((r) => r.id));

      for (const item of recordsToInsert) {
        if (!item || !item.id) {
          throw new Error('Every record in bulk insert must have an id');
        }
        if (existingIds.has(item.id)) {
          throw new Error(`Duplicate record ID "${item.id}" in ${collectionKey}`);
        }
        existingIds.add(item.id);
      }

      const nextEnvelope = {
        meta: {
          ...envelope.meta,
          collection: collectionKey,
          schemaVersion: SCHEMA_VERSION,
          updatedAt: new Date().toISOString(),
        },
        records: [...envelope.records, ...recordsToInsert],
      };

      await atomicWriteJson(filePath, nextEnvelope);
      return recordsToInsert;
    });
  },

  async update(collectionKey, id, updater) {
    const filePath = getCollectionPath(collectionKey);
    return runExclusive(filePath, async () => {
      const parsed = await readJsonFile(filePath, () =>
        createDefaultCollectionEnvelope(collectionKey)
      );
      const envelope = normalizeEnvelope(collectionKey, parsed);
      const index = envelope.records.findIndex((item) => item.id === id);

      if (index === -1) {
        return null;
      }

      const currentRecord = envelope.records[index];
      const updatedRecord =
        typeof updater === 'function'
          ? updater(currentRecord)
          : { ...currentRecord, ...updater, id: currentRecord.id };

      const nextRecords = [...envelope.records];
      nextRecords[index] = updatedRecord;

      const nextEnvelope = {
        meta: {
          ...envelope.meta,
          collection: collectionKey,
          schemaVersion: SCHEMA_VERSION,
          updatedAt: new Date().toISOString(),
        },
        records: nextRecords,
      };

      await atomicWriteJson(filePath, nextEnvelope);
      return updatedRecord;
    });
  },

  async remove(collectionKey, id) {
    const filePath = getCollectionPath(collectionKey);
    return runExclusive(filePath, async () => {
      const parsed = await readJsonFile(filePath, () =>
        createDefaultCollectionEnvelope(collectionKey)
      );
      const envelope = normalizeEnvelope(collectionKey, parsed);
      const index = envelope.records.findIndex((item) => item.id === id);

      if (index === -1) {
        return null;
      }

      const [removed] = envelope.records.slice(index, index + 1);
      const nextRecords = envelope.records.filter((item) => item.id !== id);

      const nextEnvelope = {
        meta: {
          ...envelope.meta,
          collection: collectionKey,
          schemaVersion: SCHEMA_VERSION,
          updatedAt: new Date().toISOString(),
        },
        records: nextRecords,
      };

      await atomicWriteJson(filePath, nextEnvelope);
      return removed;
    });
  },

  async count(collectionKey) {
    const records = await this.list(collectionKey);
    return records.length;
  },

  async getSettings() {
    const filePath = getCollectionPath('settings');
    return runExclusive(filePath, async () => {
      const parsed = await readJsonFile(filePath, createDefaultSettingsEnvelope);
      return {
        ...DEFAULT_SETTINGS,
        ...(parsed?.data || parsed || {}),
      };
    });
  },

  async updateSettings(patch) {
    const filePath = getCollectionPath('settings');
    return runExclusive(filePath, async () => {
      const parsed = await readJsonFile(filePath, createDefaultSettingsEnvelope);
      const currentData = {
        ...DEFAULT_SETTINGS,
        ...(parsed?.data || {}),
      };
      const updatedAt = new Date().toISOString();
      const nextData = {
        ...currentData,
        ...patch,
        updatedAt,
      };

      const nextEnvelope = {
        meta: {
          collection: 'settings',
          schemaVersion: SCHEMA_VERSION,
          storageEngine: 'local-json',
          updatedAt,
        },
        data: nextData,
      };

      await atomicWriteJson(filePath, nextEnvelope);
      return nextData;
    });
  },

  async readDataEntrySettingsRaw() {
    const filePath = getCollectionPath('dataEntrySettings');
    return runExclusive(filePath, async () => {
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      const exists = await fileExists(filePath);
      if (!exists) {
        const envelope = createDefaultDataEntrySettingsEnvelope();
        await atomicWriteJson(filePath, envelope);
        return { raw: envelope.data, recoveredFromFileError: false };
      }
      try {
        const rawText = await fs.readFile(filePath, 'utf8');
        if (!rawText.trim()) {
          return { raw: null, recoveredFromFileError: true };
        }
        const parsed = JSON.parse(rawText);
        const data = parsed && typeof parsed === 'object' && parsed.data ? parsed.data : parsed;
        if (!data || typeof data !== 'object' || !Array.isArray(data.platforms)) {
          return { raw: null, recoveredFromFileError: true };
        }
        return { raw: data, recoveredFromFileError: false };
      } catch {
        return { raw: null, recoveredFromFileError: true };
      }
    });
  },

  async writeDataEntrySettings(data) {
    const filePath = getCollectionPath('dataEntrySettings');
    return runExclusive(filePath, async () => {
      const updatedAt = new Date().toISOString();
      const nextData = {
        ...data,
        updatedAt,
      };
      const envelope = {
        meta: {
          collection: 'dataEntrySettings',
          schemaVersion: SCHEMA_VERSION,
          storageEngine: 'local-json',
          updatedAt,
        },
        data: nextData,
      };
      await atomicWriteJson(filePath, envelope);
      return nextData;
    });
  },

  async getSecurityRecord() {
    const filePath = getCollectionPath('security');
    return runExclusive(filePath, async () => {
      const parsed = await readJsonFile(filePath, createDefaultSecurityEnvelope);
      return parsed?.data && typeof parsed.data === 'object' ? { ...parsed.data } : null;
    });
  },

  async saveSecurityRecord(data) {
    const filePath = getCollectionPath('security');
    return runExclusive(filePath, async () => {
      const updatedAt = new Date().toISOString();
      const nextData = {
        ...data,
        updatedAt,
      };
      const envelope = {
        meta: {
          collection: 'security',
          schemaVersion: SCHEMA_VERSION,
          storageEngine: 'local-json',
          updatedAt,
        },
        data: nextData,
      };
      await atomicWriteJson(filePath, envelope);
      return { ...nextData };
    });
  },

  async getSerialSequences() {
    const filePath = getCollectionPath('serialSequences');
    return runExclusive(filePath, async () => {
      const parsed = await readJsonFile(filePath, createDefaultSerialSequencesEnvelope);
      return parsed && typeof parsed.sequences === 'object' && !Array.isArray(parsed.sequences)
        ? { ...parsed.sequences }
        : {};
    });
  },

  async allocateSerialNumber(prefix, minFloor = 0) {
    const cleanPrefix = String(prefix || '').replace(/[^\d]/g, '');
    if (!cleanPrefix) {
      throw new Error('Serial prefix must be a valid numeric calling code.');
    }
    const filePath = getCollectionPath('serialSequences');
    return runExclusive(filePath, async () => {
      const parsed = await readJsonFile(filePath, createDefaultSerialSequencesEnvelope);
      const sequences =
        parsed && typeof parsed.sequences === 'object' && !Array.isArray(parsed.sequences)
          ? { ...parsed.sequences }
          : {};
      const current = Number.isFinite(Number(sequences[cleanPrefix]))
        ? Math.max(0, Math.floor(Number(sequences[cleanPrefix])))
        : 0;
      const safeFloor = Number.isFinite(Number(minFloor))
        ? Math.max(0, Math.floor(Number(minFloor)))
        : 0;
      const nextSequence = Math.max(current, safeFloor) + 1;
      sequences[cleanPrefix] = nextSequence;

      const updatedAt = new Date().toISOString();
      const nextEnvelope = {
        meta: {
          ...(parsed?.meta || {}),
          collection: 'serialSequences',
          schemaVersion: SCHEMA_VERSION,
          storageEngine: 'local-json',
          updatedAt,
        },
        sequences,
      };
      await atomicWriteJson(filePath, nextEnvelope);
      return {
        prefix: cleanPrefix,
        sequence: nextSequence,
        serialNumber: `${cleanPrefix}-${nextSequence}`,
      };
    });
  },

  async setSerialSequenceAtLeast(prefix, value) {
    const cleanPrefix = String(prefix || '').replace(/[^\d]/g, '');
    const target = Number.isFinite(Number(value)) ? Math.max(0, Math.floor(Number(value))) : 0;
    if (!cleanPrefix || target <= 0) return null;

    const filePath = getCollectionPath('serialSequences');
    return runExclusive(filePath, async () => {
      const parsed = await readJsonFile(filePath, createDefaultSerialSequencesEnvelope);
      const sequences =
        parsed && typeof parsed.sequences === 'object' && !Array.isArray(parsed.sequences)
          ? { ...parsed.sequences }
          : {};
      const current = Number.isFinite(Number(sequences[cleanPrefix]))
        ? Math.max(0, Math.floor(Number(sequences[cleanPrefix])))
        : 0;
      if (target <= current) {
        return { prefix: cleanPrefix, sequence: current, updated: false };
      }
      sequences[cleanPrefix] = target;
      const updatedAt = new Date().toISOString();
      await atomicWriteJson(filePath, {
        meta: {
          ...(parsed?.meta || {}),
          collection: 'serialSequences',
          schemaVersion: SCHEMA_VERSION,
          storageEngine: 'local-json',
          updatedAt,
        },
        sequences,
      });
      return { prefix: cleanPrefix, sequence: target, updated: true };
    });
  },

  async backupCollection(collectionKey, label = 'backup') {
    const filePath = getCollectionPath(collectionKey);
    return runExclusive(filePath, async () => {
      const exists = await fileExists(filePath);
      if (!exists) return null;
      const raw = await fs.readFile(filePath, 'utf8');
      const backupsDir = path.join(DATA_ROOT, 'backups');
      await fs.mkdir(backupsDir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const safeLabel = String(label || 'backup').replace(/[^a-zA-Z0-9_-]+/g, '-');
      const backupFileName = `${collectionKey}-${safeLabel}-${stamp}.json`;
      const backupPath = path.join(backupsDir, backupFileName);
      await atomicWriteJson(backupPath, JSON.parse(raw));
      return {
        backupPath,
        relativePath: `backend/data/backups/${backupFileName}`,
      };
    });
  },

  async getStorageSummary() {
    const summary = [];
    for (const collectionKey of Object.keys(COLLECTION_FILES)) {
      const filePath = getCollectionPath(collectionKey);
      const relativePath = path.relative(DATA_ROOT, filePath).replace(/\\/g, '/');
      let sizeBytes = 0;
      let updatedAt = null;
      let recordCount = 0;

      try {
        const stats = await fs.stat(filePath);
        sizeBytes = stats.size;
        updatedAt = stats.mtime.toISOString();
        const raw = await fs.readFile(filePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (collectionKey === 'settings') {
          recordCount = Object.keys(parsed?.data || {}).length;
        } else if (collectionKey === 'dataEntrySettings') {
          recordCount = Array.isArray(parsed?.data?.platforms)
            ? parsed.data.platforms.length
            : 0;
        } else if (collectionKey === 'serialSequences') {
          recordCount =
            parsed?.sequences && typeof parsed.sequences === 'object'
              ? Object.keys(parsed.sequences).length
              : 0;
        } else if (collectionKey === 'security') {
          recordCount = parsed?.data?.hash ? 1 : 0;
        } else {
          recordCount = Array.isArray(parsed?.records) ? parsed.records.length : 0;
        }
        if (parsed?.meta?.updatedAt) {
          updatedAt = parsed.meta.updatedAt;
        }
      } catch {
        // Report unavailable file cleanly without throwing on health check
      }

      summary.push({
        collection: collectionKey,
        file: `backend/data/${relativePath}`,
        recordCount,
        sizeBytes,
        updatedAt,
      });
    }

    return {
      driver: 'json',
      dataDirectory: 'backend/data',
      database: {
        driver: 'json',
        connected: true,
        status: 'local-json',
        latencyMs: 0,
      },
      collections: summary,
    };
  },

  async checkHealth() {
    return {
      connected: true,
      status: 'local-json',
      latencyMs: 0,
    };
  },

  async getRawCollectionEnvelope(collectionKey) {
    const filePath = getCollectionPath(collectionKey);
    return runExclusive(filePath, async () => {
      const parsed = await readJsonFile(filePath, () =>
        collectionKey === 'settings'
          ? createDefaultSettingsEnvelope()
          : collectionKey === 'dataEntrySettings'
            ? createDefaultDataEntrySettingsEnvelope()
            : collectionKey === 'serialSequences'
              ? createDefaultSerialSequencesEnvelope()
              : collectionKey === 'security'
                ? createDefaultSecurityEnvelope()
                : createDefaultCollectionEnvelope(collectionKey)
      );
      return {
        collectionKey,
        fileName: path.basename(filePath),
        objectKey: path.relative(DATA_ROOT, filePath).replace(/\\/g, '/'),
        envelope: parsed,
        etag: '',
        sizeBytes: Buffer.byteLength(JSON.stringify(parsed), 'utf8'),
      };
    });
  },

  async replaceRawCollectionEnvelope(collectionKey, newEnvelope) {
    const filePath = getCollectionPath(collectionKey);
    return runExclusive(filePath, async () => {
      await atomicWriteJson(filePath, newEnvelope);
      return true;
    });
  },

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
    const id = `file_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}`;
    const safeName = String(filename || `${kind}.bin`)
      .replace(/[/\\]+/g, '-')
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .slice(0, 140);
    const dir = path.join(DATA_ROOT, kind === 'upload' ? 'uploads' : 'exports');
    await fs.mkdir(dir, { recursive: true });
    const filePath = path.join(dir, `${id}-${safeName}`);
    const payloadBuffer = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    await fs.writeFile(filePath, payloadBuffer, { mode: 0o600 });
    const record = {
      id,
      kind: kind === 'upload' ? 'upload' : 'export',
      filename: safeName,
      objectKey: path.relative(DATA_ROOT, filePath).replace(/\\/g, '/'),
      contentType,
      format: String(format || '').toLowerCase(),
      reportType: reportType ? String(reportType) : null,
      relatedLeadId: relatedLeadId ? String(relatedLeadId) : null,
      sizeBytes: payloadBuffer.length,
      sha256: crypto.createHash('sha256').update(payloadBuffer).digest('hex'),
      metadata: metadata && typeof metadata === 'object' ? metadata : {},
      createdAt: new Date().toISOString(),
    };
    await this.create('files', record);
    return record;
  },

  async listStoredFiles({ kind = '', limit = 50 } = {}) {
    const records = await this.list('files');
    const filtered = kind ? records.filter((item) => item.kind === kind) : records;
    return filtered
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
      .slice(0, Math.max(1, Math.min(200, Number(limit) || 50)));
  },

  async getStoredFileWithContent(fileId) {
    const record = await this.getById('files', String(fileId || '').trim());
    if (!record) return null;
    const baseDir = path.resolve(DATA_ROOT, record.kind === 'upload' ? 'uploads' : 'exports');
    const resolved = path.resolve(DATA_ROOT, String(record.objectKey || ''));
    if (!resolved.startsWith(baseDir + path.sep)) {
      throw new Error('Stored file reference points outside allowed exports/uploads folders.');
    }
    const buffer = await fs.readFile(resolved);
    return { record, buffer };
  },
};

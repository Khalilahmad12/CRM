import { config, validateRuntimeConfig } from '../../config/env.js';
import { jsonStorageService } from './jsonStorageService.js';
import { b2StorageService } from './b2StorageService.js';

/**
 * Storage adapter facade.
 * Business services communicate strictly through this interface.
 * Production ALWAYS uses Backblaze B2 ("b2"); local JSON is only permitted
 * in explicit non-production local development when B2_* credentials are unset.
 */
const ADAPTERS = {
  b2: b2StorageService,
  backblaze: b2StorageService,
  json: jsonStorageService,
};

export function getStorageRepository() {
  validateRuntimeConfig();
  const adapter = ADAPTERS[config.storageDriver];
  if (!adapter) {
    throw new Error(
      `Unsupported STORAGE_DRIVER "${config.storageDriver}". Available: b2 (or backblaze), json`
    );
  }
  return adapter;
}

export async function initializeStorage() {
  const storage = getStorageRepository();
  return storage.initialize();
}

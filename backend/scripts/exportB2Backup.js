import { config, validateRuntimeConfig } from '../src/config/env.js';
import { initializeStorage } from '../src/services/storage/index.js';
import { createBackup } from '../src/services/backupService.js';
import { sanitizeB2ErrorMessage } from '../src/config/b2.js';

async function run() {
  validateRuntimeConfig();
  if (config.storageDriver !== 'b2') {
    throw new Error('Configure B2_* environment variables (STORAGE_DRIVER=b2) to run a Backblaze B2 backup.');
  }
  await initializeStorage();
  const manifest = await createBackup({ trigger: 'manual', logEvent: false });
  console.log(
    `[B2 Backup] Completed ${manifest.backupId} (${manifest.totalRecords} records, ${manifest.totalBytes} bytes across ${manifest.collections.length} collections).`
  );
}

run().catch((error) => {
  console.error('[B2 Backup] Failed:', sanitizeB2ErrorMessage(error));
  process.exit(1);
});

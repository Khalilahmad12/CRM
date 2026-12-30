import { config, validateRuntimeConfig } from '../src/config/env.js';
import { initializeStorage } from '../src/services/storage/index.js';
import { restoreBackup } from '../src/services/backupService.js';
import { sanitizeB2ErrorMessage } from '../src/config/b2.js';

const argv = process.argv.slice(2);
const confirm = argv.includes('--confirm-restore');
const idArg = argv.find((a) => a.startsWith('--id='));
const backupId = idArg ? idArg.slice('--id='.length).trim() : '';

async function run() {
  if (!backupId) {
    throw new Error(
      'Missing required --id=<backupId> argument. Example: npm run restore:b2 --prefix backend -- --id=<backupId> --confirm-restore'
    );
  }
  validateRuntimeConfig();
  if (config.storageDriver !== 'b2') {
    throw new Error('Configure B2_* environment variables (STORAGE_DRIVER=b2) to restore a Backblaze B2 backup.');
  }
  await initializeStorage();
  const result = await restoreBackup(backupId, { confirm });
  console.log(
    `[B2 Restore] Restored "${result.restoredBackupId}" (${result.restoredCollections.length} collections). Safety snapshot saved as "${result.safetyBackupId}".`
  );
}

run().catch((error) => {
  console.error('[B2 Restore] Failed:', sanitizeB2ErrorMessage(error));
  process.exit(1);
});

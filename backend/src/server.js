import { createApiApp } from './app.js';
import { config, validateRuntimeConfig } from './config/env.js';
import { resetB2Client, sanitizeB2ErrorMessage } from './config/b2.js';
import { initializeStorage } from './services/storage/index.js';
import { migrateGoogleMapsLeadSerials } from './services/leadMigrationService.js';
import { initializeSecurity } from './services/authService.js';
import {
  startAutoBackupScheduler,
  stopAutoBackupScheduler,
} from './services/backupService.js';

let httpServer = null;
let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[AKorix CRM Backend] Received ${signal}. Shutting down gracefully...`);

  const forceExitTimer = setTimeout(() => {
    console.error('[AKorix CRM Backend] Forced exit after shutdown timeout.');
    process.exit(1);
  }, 10000);
  forceExitTimer.unref?.();

  try {
    stopAutoBackupScheduler();
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    resetB2Client();
    clearTimeout(forceExitTimer);
    console.log('[AKorix CRM Backend] Graceful shutdown complete.');
    process.exit(0);
  } catch (error) {
    clearTimeout(forceExitTimer);
    console.error(
      '[AKorix CRM Backend] Error during shutdown:',
      sanitizeB2ErrorMessage(error)
    );
    process.exit(1);
  }
}

async function startServer() {
  validateRuntimeConfig();

  const storageInfo = await initializeStorage();
  const securityStatus = await initializeSecurity();
  if (!securityStatus.initialized) {
    console.warn(
      '[AKorix CRM Backend] Application lock password not yet initialized. Complete first-run setup in the UI or set APP_LOCK_INITIAL_PASSWORD.'
    );
  }

  const migration = await migrateGoogleMapsLeadSerials();
  if (migration.migratedCount > 0) {
    console.log(
      `[AKorix CRM Backend] Migrated ${migration.migratedCount} Google Maps lead(s) to serial numbers (backup: ${migration.backupFile})`
    );
  }

  // Start automated daily backup scheduler
  startAutoBackupScheduler();

  const app = createApiApp({ mountStandaloneHandlers: true });

  httpServer = app.listen(config.port, '0.0.0.0', () => {
    const location =
      storageInfo.driver === 'b2'
        ? `Backblaze B2 bucket "${storageInfo.bucket}" (prefix: ${storageInfo.prefix})`
        : `local JSON at ${storageInfo.dataRoot}`;
    console.log(
      `[AKorix CRM Backend] Listening on port ${config.port} (${config.env}, ${storageInfo.driver} storage: ${location})`
    );
  });

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((error) => {
  console.error(
    '[AKorix CRM Backend] Failed to start:',
    sanitizeB2ErrorMessage(error)
  );
  process.exit(1);
});

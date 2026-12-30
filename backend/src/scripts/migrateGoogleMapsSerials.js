import { initializeStorage } from '../services/storage/index.js';
import { migrateGoogleMapsLeadSerials } from '../services/leadMigrationService.js';

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  await initializeStorage();
  const result = await migrateGoogleMapsLeadSerials({ dryRun });
  console.log(
    JSON.stringify(
      {
        ok: true,
        dryRun,
        ...result,
      },
      null,
      2
    )
  );
}

main().catch((error) => {
  console.error('[AKorix CRM] Serial migration failed:', error);
  process.exit(1);
});

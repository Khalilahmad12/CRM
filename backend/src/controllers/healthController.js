import { config } from '../config/env.js';
import { getStorageRepository } from '../services/storage/index.js';

export async function getHealth(_req, res, next) {
  try {
    const storage = getStorageRepository();
    const summary = await storage.getStorageSummary();
    const dbStatus = summary.database || {
      driver: summary.driver,
      connected: summary.driver === 'json',
      status: summary.driver === 'json' ? 'local-json' : 'unknown',
      latencyMs: null,
    };
    const ok = summary.driver !== 'b2' || Boolean(dbStatus.connected);

    res.status(ok ? 200 : 503).json({
      ok,
      service: config.appName,
      company: config.companyName,
      phase: config.phase,
      database: {
        driver: dbStatus.driver,
        connected: Boolean(dbStatus.connected),
        status: dbStatus.status,
        latencyMs: dbStatus.latencyMs,
      },
      storage: {
        driver: summary.driver,
        dataDirectory: summary.dataDirectory,
        bucket: summary.bucket || null,
        region: summary.region || null,
        prefix: summary.prefix || null,
        backupCount: summary.backupCount ?? 0,
        collections: summary.collections,
      },
      runtime: {
        nodeVersion: process.version,
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    next(error);
  }
}

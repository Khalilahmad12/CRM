import path from 'node:path';
import dotenv from 'dotenv';
import { BACKEND_ROOT, PROJECT_ROOT } from './paths.js';

// Load backend/.env first, then root .env as non-overriding fallback (never overwrites real env vars)
dotenv.config({ path: path.resolve(BACKEND_ROOT, '.env') });
dotenv.config({ path: path.resolve(PROJECT_ROOT, '.env') });

const nodeEnv = String(process.env.NODE_ENV || 'development').trim().toLowerCase();
const isProduction = nodeEnv === 'production';

const b2Endpoint = String(process.env.B2_ENDPOINT || '').trim().replace(/\/+$/, '');
const b2Region = String(process.env.B2_REGION || '').trim();
const b2BucketName = String(process.env.B2_BUCKET_NAME || '').trim();
const b2KeyId = String(process.env.B2_KEY_ID || '').trim();
const b2ApplicationKey = String(process.env.B2_APPLICATION_KEY || '').trim();
const b2Prefix =
  String(process.env.B2_PREFIX || 'akorix-crm')
    .trim()
    .replace(/^\/+|\/+$/g, '') || 'akorix-crm';

const b2Configured = Boolean(
  b2Endpoint && b2Region && b2BucketName && b2KeyId && b2ApplicationKey
);

const DRIVER_ALIASES = Object.freeze({
  b2: 'b2',
  backblaze: 'b2',
  'backblaze-b2': 'b2',
  backblaze_b2: 'b2',
  'b2-s3': 'b2',
  s3: 'b2',
  json: 'json',
  'local-json': 'json',
  local: 'json',
});

const rawExplicitDriver = String(process.env.STORAGE_DRIVER || '').trim().toLowerCase();
const explicitDriver = rawExplicitDriver ? DRIVER_ALIASES[rawExplicitDriver] || rawExplicitDriver : '';

/**
 * Storage driver selection rules:
 * - In production (NODE_ENV=production), always use Backblaze B2 ("b2") and NEVER
 *   fall back to local JSON or temporary disk storage.
 * - Outside production, honor explicit STORAGE_DRIVER if set; otherwise default to "b2"
 *   when all B2_* credentials are configured, and local JSON only for unconfigured local dev.
 */
function resolveStorageDriver() {
  if (isProduction) {
    return 'b2';
  }
  if (explicitDriver) {
    return explicitDriver;
  }
  return b2Configured ? 'b2' : 'json';
}

function parseOriginList(...values) {
  const unique = new Set();
  for (const raw of values) {
    for (const entry of String(raw || '').split(',')) {
      const trimmed = entry.trim().replace(/\/+$/, '');
      if (trimmed && trimmed !== '*') {
        unique.add(trimmed);
      }
    }
  }
  return [...unique];
}

function getMissingB2Vars() {
  const missing = [];
  if (!b2Endpoint) missing.push('B2_ENDPOINT');
  if (!b2Region) missing.push('B2_REGION');
  if (!b2BucketName) missing.push('B2_BUCKET_NAME');
  if (!b2KeyId) missing.push('B2_KEY_ID');
  if (!b2ApplicationKey) missing.push('B2_APPLICATION_KEY');
  return missing;
}

const resolvedStorageDriver = resolveStorageDriver();

export const config = Object.freeze({
  env: nodeEnv,
  isProduction,
  // Render injects PORT in production; prefer BACKEND_PORT locally so Vite's /api proxy reaches port 5000
  port: Number(
    isProduction
      ? process.env.PORT || process.env.BACKEND_PORT || 5000
      : process.env.BACKEND_PORT || process.env.PORT || 5000
  ),
  storageDriver: resolvedStorageDriver,
  explicitStorageDriver: explicitDriver,
  b2: Object.freeze({
    endpoint: b2Endpoint,
    region: b2Region,
    bucketName: b2BucketName,
    keyId: b2KeyId,
    applicationKey: b2ApplicationKey,
    prefix: b2Prefix,
    configured: b2Configured,
    backupIntervalHours: Math.max(
      1,
      Math.min(168, Number(process.env.B2_BACKUP_INTERVAL_HOURS || 24) || 24)
    ),
    backupRetentionCount: Math.max(
      3,
      Math.min(365, Number(process.env.B2_BACKUP_RETENTION_COUNT || 30) || 30)
    ),
  }),
  maxUploadBytes: 15 * 1024 * 1024, // 15 MB
  allowedOrigins: parseOriginList(
    process.env.CORS_ORIGIN,
    process.env.ALLOWED_ORIGINS,
    process.env.FRONTEND_URL
  ),
  appName: 'AKorix Lead Management CRM',
  companyName: 'AKorix Digital Solutions',
  phase:
    resolvedStorageDriver === 'b2'
      ? 'Backblaze B2 Cloud Storage'
      : 'Local JSON Development Storage',
  auth: Object.freeze({
    initialPasswordEnv: process.env.APP_LOCK_INITIAL_PASSWORD || '',
    tokenTtlMinutes: Math.min(
      120,
      Math.max(5, Number(process.env.AUTH_TOKEN_TTL_MINUTES || 30))
    ),
    maxFailedAttempts: 5,
    rateLimitWindowMinutes: 15,
  }),
});

export function validateRuntimeConfig() {
  if (config.isProduction && config.explicitStorageDriver && config.explicitStorageDriver !== 'b2') {
    throw new Error(
      `STORAGE_DRIVER=${config.explicitStorageDriver} is disabled in production. Configure Backblaze B2 (B2_ENDPOINT, B2_REGION, B2_BUCKET_NAME, B2_KEY_ID, B2_APPLICATION_KEY).`
    );
  }
  if (config.storageDriver === 'b2' && !config.b2.configured) {
    const missing = getMissingB2Vars();
    throw new Error(
      `Backblaze B2 storage requires the following environment variables: ${missing.join(', ')}.`
    );
  }
}

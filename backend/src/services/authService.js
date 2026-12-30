import crypto from 'node:crypto';
import { config } from '../config/env.js';
import { getStorageRepository } from './storage/index.js';
import { logActivity } from './activityLogService.js';

const SCRYPT_PARAMS = Object.freeze({
  N: 16384,
  r: 8,
  p: 1,
  keylen: 64,
  maxmem: 64 * 1024 * 1024,
});

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

// In-memory store mapping SHA-256(token) -> { passwordVersion, createdAt, expiresAt }
// Cleared automatically on server restart or password change.
const activeSessions = new Map();

// In-memory failed-attempt rate limiter keyed by client IP.
const failedAttempts = new Map();

function createAuthError(message, statusCode = 401, code = 'UNAUTHORIZED', extra = {}) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  Object.assign(error, extra);
  return error;
}

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

function scryptAsync(password, saltBuffer, params = SCRYPT_PARAMS) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(
      password,
      saltBuffer,
      params.keylen,
      { N: params.N, r: params.r, p: params.p, maxmem: params.maxmem || SCRYPT_PARAMS.maxmem },
      (err, derivedKey) => {
        if (err) return reject(err);
        return resolve(derivedKey);
      }
    );
  });
}

export async function hashPassword(plainPassword) {
  const saltBuffer = crypto.randomBytes(32);
  const derivedKey = await scryptAsync(plainPassword, saltBuffer, SCRYPT_PARAMS);
  return {
    algorithm: 'scrypt',
    params: {
      N: SCRYPT_PARAMS.N,
      r: SCRYPT_PARAMS.r,
      p: SCRYPT_PARAMS.p,
      keylen: SCRYPT_PARAMS.keylen,
    },
    salt: saltBuffer.toString('base64'),
    hash: derivedKey.toString('base64'),
  };
}

export async function verifyPasswordAgainstRecord(plainPassword, credential) {
  if (!credential || credential.algorithm !== 'scrypt') return false;
  if (typeof plainPassword !== 'string' || plainPassword.length === 0) return false;
  if (!credential.salt || !credential.hash) return false;

  const saltBuffer = Buffer.from(credential.salt, 'base64');
  const expectedBuffer = Buffer.from(credential.hash, 'base64');
  const params = {
    N: Number(credential.params?.N) || SCRYPT_PARAMS.N,
    r: Number(credential.params?.r) || SCRYPT_PARAMS.r,
    p: Number(credential.params?.p) || SCRYPT_PARAMS.p,
    keylen: expectedBuffer.length,
    maxmem: SCRYPT_PARAMS.maxmem,
  };

  const derivedBuffer = await scryptAsync(plainPassword, saltBuffer, params);
  if (derivedBuffer.length !== expectedBuffer.length) return false;
  return crypto.timingSafeEqual(derivedBuffer, expectedBuffer);
}

function pruneExpiredSessions() {
  const now = Date.now();
  for (const [tokenKey, session] of activeSessions.entries()) {
    if (!session || session.expiresAt <= now) {
      activeSessions.delete(tokenKey);
    }
  }
}

function pruneRateLimits() {
  const now = Date.now();
  const windowMs = config.auth.rateLimitWindowMinutes * 60 * 1000;
  for (const [key, entry] of failedAttempts.entries()) {
    if (!entry || (entry.blockedUntil <= now && now - entry.firstAttemptAt > windowMs)) {
      failedAttempts.delete(key);
    }
  }
}

function normalizeRateKey(clientKey) {
  return String(clientKey || 'local').trim().slice(0, 128) || 'local';
}

function checkRateLimit(clientKey) {
  pruneRateLimits();
  const key = normalizeRateKey(clientKey);
  const entry = failedAttempts.get(key);
  if (!entry) return;
  const now = Date.now();
  if (entry.blockedUntil && entry.blockedUntil > now) {
    const retryAfterSeconds = Math.max(1, Math.ceil((entry.blockedUntil - now) / 1000));
    const minutes = Math.ceil(retryAfterSeconds / 60);
    throw createAuthError(
      `Too many incorrect password attempts. Please wait ${minutes} minute${minutes === 1 ? '' : 's'} before trying again.`,
      429,
      'RATE_LIMITED',
      { retryAfterSeconds }
    );
  }
}

function recordFailedAttempt(clientKey) {
  pruneRateLimits();
  const key = normalizeRateKey(clientKey);
  const now = Date.now();
  const windowMs = config.auth.rateLimitWindowMinutes * 60 * 1000;
  const current = failedAttempts.get(key);

  if (!current || now - current.firstAttemptAt > windowMs) {
    failedAttempts.set(key, {
      count: 1,
      firstAttemptAt: now,
      blockedUntil: 0,
    });
    return { remaining: config.auth.maxFailedAttempts - 1, blocked: false };
  }

  const nextCount = current.count + 1;
  const blocked = nextCount >= config.auth.maxFailedAttempts;
  const blockedUntil = blocked ? now + windowMs : 0;
  failedAttempts.set(key, {
    count: nextCount,
    firstAttemptAt: current.firstAttemptAt,
    blockedUntil,
  });

  return {
    remaining: Math.max(0, config.auth.maxFailedAttempts - nextCount),
    blocked,
    retryAfterSeconds: blocked ? Math.ceil(windowMs / 1000) : 0,
  };
}

function clearFailedAttempts(clientKey) {
  failedAttempts.delete(normalizeRateKey(clientKey));
}

function validateNewPasswordPolicy(newPassword, confirmPassword, currentPassword = null) {
  if (typeof newPassword !== 'string' || newPassword.length === 0) {
    throw createAuthError('New password is required.', 400, 'VALIDATION_ERROR');
  }
  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    throw createAuthError(
      `New password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  if (newPassword.length > MAX_PASSWORD_LENGTH) {
    throw createAuthError(
      `New password must not exceed ${MAX_PASSWORD_LENGTH} characters.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  if (/[\x00-\x1F\x7F]/.test(newPassword)) {
    throw createAuthError(
      'New password cannot contain control characters.',
      400,
      'VALIDATION_ERROR'
    );
  }
  if (confirmPassword !== undefined && newPassword !== confirmPassword) {
    throw createAuthError(
      'New password and confirmation do not match.',
      400,
      'PASSWORD_MISMATCH'
    );
  }
  if (currentPassword !== null && newPassword === currentPassword) {
    throw createAuthError(
      'New password must be different from your current password.',
      400,
      'VALIDATION_ERROR'
    );
  }
}

export function issueSessionToken(passwordVersion) {
  pruneExpiredSessions();
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const now = Date.now();
  const ttlMs = config.auth.tokenTtlMinutes * 60 * 1000;
  const expiresAt = now + ttlMs;

  activeSessions.set(tokenHash, {
    passwordVersion,
    createdAt: now,
    expiresAt,
  });

  return {
    token: rawToken,
    expiresAt: new Date(expiresAt).toISOString(),
    expiresInSeconds: Math.round(ttlMs / 1000),
  };
}

export function revokeSessionToken(rawToken) {
  if (!rawToken) return false;
  return activeSessions.delete(hashToken(rawToken));
}

export function revokeAllSessions() {
  activeSessions.clear();
}

export async function verifySessionToken(rawToken) {
  pruneExpiredSessions();
  if (!rawToken || typeof rawToken !== 'string') return null;

  const session = activeSessions.get(hashToken(rawToken));
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    activeSessions.delete(hashToken(rawToken));
    return null;
  }

  const storage = getStorageRepository();
  const security = await storage.getSecurityRecord();
  if (!security || !security.hash || !security.salt) return null;
  if (session.passwordVersion !== security.passwordVersion) {
    activeSessions.delete(hashToken(rawToken));
    return null;
  }

  return {
    expiresAt: new Date(session.expiresAt).toISOString(),
    passwordVersion: session.passwordVersion,
  };
}

/**
 * Ensures security.json is initialized if APP_LOCK_INITIAL_PASSWORD is provided.
 * Never writes plaintext passwords anywhere and never overrides an existing saved hash.
 */
export async function initializeSecurity() {
  const storage = getStorageRepository();
  const existing = await storage.getSecurityRecord();
  if (existing && existing.hash && existing.salt) {
    return { initialized: true, source: 'stored-hash' };
  }

  const envInitial = config.auth.initialPasswordEnv;
  if (typeof envInitial === 'string' && envInitial.length >= MIN_PASSWORD_LENGTH) {
    const hashed = await hashPassword(envInitial);
    const now = new Date().toISOString();
    await storage.saveSecurityRecord({
      ...hashed,
      passwordVersion: 1,
      initializedAt: now,
      passwordChangedAt: null,
      updatedAt: now,
    });
    return { initialized: true, source: 'env-initialized' };
  }

  return { initialized: false, source: 'setup-required' };
}

export async function getAuthStatus(rawToken = '') {
  const storage = getStorageRepository();
  const security = await storage.getSecurityRecord();
  const initialized = Boolean(security && security.hash && security.salt);
  const session = initialized && rawToken ? await verifySessionToken(rawToken) : null;

  return {
    initialized,
    setupRequired: !initialized,
    authenticated: Boolean(session),
    expiresAt: session?.expiresAt || null,
  };
}

/**
 * One-time first-run password claim route. Locks itself permanently once a hash exists.
 */
export async function setupInitialPassword(newPassword, confirmPassword) {
  const storage = getStorageRepository();
  const existing = await storage.getSecurityRecord();
  if (existing && existing.hash && existing.salt) {
    throw createAuthError(
      'Application password is already configured.',
      403,
      'SETUP_LOCKED'
    );
  }

  validateNewPasswordPolicy(newPassword, confirmPassword);

  const hashed = await hashPassword(newPassword);
  const now = new Date().toISOString();
  const saved = await storage.saveSecurityRecord({
    ...hashed,
    passwordVersion: 1,
    initializedAt: now,
    passwordChangedAt: null,
    updatedAt: now,
  });

  revokeAllSessions();
  const session = issueSessionToken(saved.passwordVersion);

  logActivity({
    action: 'security.password_initialized',
    entityType: 'security',
    entityId: 'app-lock',
    summary: 'Initialized application lock password.',
  }).catch(() => {});

  return session;
}

export async function unlockApplication(password, clientKey) {
  checkRateLimit(clientKey);

  const storage = getStorageRepository();
  const security = await storage.getSecurityRecord();
  if (!security || !security.hash || !security.salt) {
    throw createAuthError(
      'Application password has not been initialized yet.',
      503,
      'SETUP_REQUIRED'
    );
  }

  if (typeof password !== 'string' || password.length === 0) {
    throw createAuthError('Please enter your password.', 400, 'VALIDATION_ERROR');
  }

  const valid = await verifyPasswordAgainstRecord(password, security);
  if (!valid) {
    const attempt = recordFailedAttempt(clientKey);
    if (attempt.blocked) {
      throw createAuthError(
        `Too many incorrect password attempts. Locked for ${config.auth.rateLimitWindowMinutes} minutes.`,
        429,
        'RATE_LIMITED',
        { retryAfterSeconds: attempt.retryAfterSeconds }
      );
    }
    throw createAuthError(
      `Incorrect password. ${attempt.remaining} attempt${attempt.remaining === 1 ? '' : 's'} remaining before temporary lockout.`,
      401,
      'INVALID_PASSWORD'
    );
  }

  clearFailedAttempts(clientKey);
  const session = issueSessionToken(security.passwordVersion);

  logActivity({
    action: 'security.unlocked',
    entityType: 'security',
    entityId: 'app-lock',
    summary: 'Application unlocked successfully.',
  }).catch(() => {});

  return session;
}

export async function changeApplicationPassword({
  currentPassword,
  newPassword,
  confirmPassword,
  clientKey,
}) {
  checkRateLimit(`change:${normalizeRateKey(clientKey)}`);

  const storage = getStorageRepository();
  const security = await storage.getSecurityRecord();
  if (!security || !security.hash || !security.salt) {
    throw createAuthError(
      'Application password is not configured.',
      400,
      'SETUP_REQUIRED'
    );
  }

  if (typeof currentPassword !== 'string' || currentPassword.length === 0) {
    throw createAuthError('Current password is required.', 400, 'VALIDATION_ERROR');
  }

  const currentValid = await verifyPasswordAgainstRecord(currentPassword, security);
  if (!currentValid) {
    const attempt = recordFailedAttempt(`change:${normalizeRateKey(clientKey)}`);
    if (attempt.blocked) {
      throw createAuthError(
        `Too many incorrect password attempts. Please wait ${config.auth.rateLimitWindowMinutes} minutes.`,
        429,
        'RATE_LIMITED',
        { retryAfterSeconds: attempt.retryAfterSeconds }
      );
    }
    throw createAuthError(
      'Current password is incorrect.',
      401,
      'INVALID_CURRENT_PASSWORD'
    );
  }

  validateNewPasswordPolicy(newPassword, confirmPassword, currentPassword);

  const hashed = await hashPassword(newPassword);
  const now = new Date().toISOString();
  const nextVersion = (Number(security.passwordVersion) || 1) + 1;

  await storage.saveSecurityRecord({
    ...hashed,
    passwordVersion: nextVersion,
    initializedAt: security.initializedAt || now,
    passwordChangedAt: now,
    updatedAt: now,
  });

  // Invalidate every active token immediately and clear failed-attempt counters
  revokeAllSessions();
  clearFailedAttempts(`change:${normalizeRateKey(clientKey)}`);
  clearFailedAttempts(clientKey);

  logActivity({
    action: 'security.password_changed',
    entityType: 'security',
    entityId: 'app-lock',
    summary: 'Application password changed; all active sessions invalidated.',
  }).catch(() => {});

  return {
    requiresUnlock: true,
    passwordChangedAt: now,
  };
}

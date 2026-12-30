import {
  changeApplicationPassword,
  getAuthStatus,
  revokeSessionToken,
  setupInitialPassword,
  unlockApplication,
} from '../services/authService.js';
import { extractBearerToken } from '../middleware/authMiddleware.js';

function getClientKey(req) {
  return req.ip || req.socket?.remoteAddress || 'local';
}

function attachRetryAfter(res, error) {
  if (error?.statusCode === 429 && Number(error.retryAfterSeconds) > 0) {
    res.setHeader('Retry-After', String(Math.ceil(Number(error.retryAfterSeconds))));
  }
}

export async function handleAuthStatus(req, res, next) {
  try {
    const token = extractBearerToken(req);
    const status = await getAuthStatus(token);
    return res.json({ ok: true, data: status });
  } catch (error) {
    return next(error);
  }
}

export async function handleAuthSetup(req, res, next) {
  try {
    const { newPassword, confirmPassword } = req.body || {};
    const session = await setupInitialPassword(newPassword, confirmPassword);
    return res.status(201).json({ ok: true, data: session });
  } catch (error) {
    return next(error);
  }
}

export async function handleUnlock(req, res, next) {
  try {
    const { password } = req.body || {};
    const session = await unlockApplication(password, getClientKey(req));
    return res.json({ ok: true, data: session });
  } catch (error) {
    attachRetryAfter(res, error);
    return next(error);
  }
}

export async function handleLogout(req, res, next) {
  try {
    const token = extractBearerToken(req);
    revokeSessionToken(token);
    return res.json({ ok: true, data: { locked: true } });
  } catch (error) {
    return next(error);
  }
}

export async function handleChangePassword(req, res, next) {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body || {};
    const result = await changeApplicationPassword({
      currentPassword,
      newPassword,
      confirmPassword,
      clientKey: getClientKey(req),
    });
    return res.json({
      ok: true,
      data: {
        ...result,
        message: 'Password updated successfully. Please unlock with your new password.',
      },
    });
  } catch (error) {
    attachRetryAfter(res, error);
    return next(error);
  }
}

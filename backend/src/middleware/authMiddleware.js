import { verifySessionToken } from '../services/authService.js';

export function extractBearerToken(req) {
  const header = req.headers?.authorization || req.headers?.Authorization;
  if (typeof header !== 'string') return '';
  const match = header.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1].trim() : '';
}

export async function requireAuth(req, res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({
        ok: false,
        error: {
          code: 'AUTH_REQUIRED',
          message: 'Application is locked. Please unlock with your password.',
        },
      });
    }

    const session = await verifySessionToken(token);
    if (!session) {
      return res.status(401).json({
        ok: false,
        error: {
          code: 'INVALID_TOKEN',
          message: 'Your session has expired or been invalidated. Please unlock again.',
        },
      });
    }

    req.auth = session;
    return next();
  } catch (error) {
    return next(error);
  }
}

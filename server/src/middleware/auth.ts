import type { Request, Response, NextFunction } from 'express';
import { User } from '../models/User.js';
import { SESSION_COOKIE, verifySession } from '../services/tokens.js';
import { forbidden, unauthorized } from '../services/errors.js';

/** Attaches req.user when a valid session cookie is present. Never rejects. */
export async function loadUser(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (token) {
    const payload = verifySession(token);
    if (payload) {
      const user = await User.findById(payload.sub);
      if (user && user.isActive && user.tokenVersion === payload.tv) req.user = user;
    }
  }
  next();
}

export function requireUser(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(unauthorized());
  next();
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(unauthorized());
  if (req.user.role !== 'admin') return next(forbidden());
  next();
}

/**
 * CSRF defence: state-changing requests must carry a custom header,
 * which a cross-site form or a simple cross-origin fetch cannot send.
 */
export function requireCustomHeader(req: Request, _res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('X-Requested-With') !== 'fetch') return next(forbidden('Відсутній заголовок X-Requested-With'));
  next();
}

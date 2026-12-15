import type { Request, Response, NextFunction } from 'express';
import { User } from '../models/User.js';
import { SESSION_COOKIE, verifySession } from '../services/tokens.js';
import { authenticateApiToken, bearerToken } from '../services/apiTokens.js';
import { forbidden, unauthorized } from '../services/errors.js';

/**
 * Attaches req.user from an API token (Authorization: Bearer) or, failing
 * that, from the session cookie. A bearer token that does not check out is
 * rejected outright rather than falling back to the cookie.
 */
export async function loadUser(req: Request, _res: Response, next: NextFunction) {
  const bearer = bearerToken(req.get('Authorization'));
  if (bearer) {
    const auth = await authenticateApiToken(bearer);
    if (!auth) return next(unauthorized('Недійсний або відкликаний API-токен'));
    req.user = auth.user;
    req.apiToken = auth.apiToken;
    return next();
  }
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
 * Token requests carry no cookies, so CSRF does not apply to them.
 */
export function requireCustomHeader(req: Request, _res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.apiToken) return next();
  if (req.get('X-Requested-With') !== 'fetch') return next(forbidden('Відсутній заголовок X-Requested-With'));
  next();
}

/**
 * What an API token may do: read documents, create them and publish new
 * versions. Viewer passwords, deletion, users, the audit log and tokens
 * themselves stay session-only, which limits the damage of a leaked token.
 */
const TOKEN_ALLOWED: [string, RegExp][] = [
  ['GET', /^\/auth\/me$/],
  ['GET', /^\/files$/],
  ['GET', /^\/authors$/],
  ['GET', /^\/files\/[^/]+$/],
  ['GET', /^\/files\/[^/]+\/html$/],
  ['GET', /^\/files\/[^/]+\/versions$/],
  ['POST', /^\/files$/],
  ['POST', /^\/files\/[^/]+\/versions$/],
];

export function restrictApiToken(req: Request, _res: Response, next: NextFunction) {
  if (!req.apiToken) return next();
  const allowed = TOKEN_ALLOWED.some(([m, re]) => m === req.method && re.test(req.path));
  if (!allowed) return next(forbidden('Ця дія недоступна для API-токена. Виконайте її в застосунку.'));
  next();
}

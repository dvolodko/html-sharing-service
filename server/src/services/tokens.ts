import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export const SESSION_COOKIE = 'hs_session';
export const VIEWER_COOKIE = 'hs_viewer';
export const SESSION_TTL_SEC = 60 * 60 * 24 * 14; // 14 days
export const VIEWER_TTL_SEC = 60 * 60 * 24 * 30; // 30 days
export const CONTENT_TTL_SEC = 60 * 5; // 5 minutes

interface SessionPayload {
  typ: 'session';
  sub: string;
  tv: number;
}
interface ViewerPayload {
  typ: 'viewer';
  fid: string;
  kid: string;
  gen: number;
}
interface ContentPayload {
  typ: 'content';
  fid: string;
  /** Specific version; omitted = current version. */
  ver?: number;
}

function sign(payload: object, secret: string, ttl: number) {
  return jwt.sign(payload, secret, { expiresIn: ttl, algorithm: 'HS256' });
}

function verify<T extends { typ: string }>(token: string, secret: string, typ: T['typ']): T | null {
  try {
    const p = jwt.verify(token, secret, { algorithms: ['HS256'] }) as T;
    return p.typ === typ ? p : null;
  } catch {
    return null;
  }
}

export const signSession = (userId: string, tokenVersion: number) =>
  sign({ typ: 'session', sub: userId, tv: tokenVersion }, config().jwtSecret, SESSION_TTL_SEC);
export const verifySession = (t: string) =>
  verify<SessionPayload>(t, config().jwtSecret, 'session');

export const signViewer = (fileId: string, keyId: string, generation: number) =>
  sign({ typ: 'viewer', fid: fileId, kid: keyId, gen: generation }, config().jwtSecret, VIEWER_TTL_SEC);
export const verifyViewer = (t: string) => verify<ViewerPayload>(t, config().jwtSecret, 'viewer');

// Content tokens use a separate secret: they travel in URLs.
export const signContent = (fileId: string, version?: number) =>
  sign(
    version ? { typ: 'content', fid: fileId, ver: version } : { typ: 'content', fid: fileId },
    config().contentTokenSecret,
    CONTENT_TTL_SEC,
  );
export const verifyContent = (t: string) =>
  verify<ContentPayload>(t, config().contentTokenSecret, 'content');

export function cookieOptions(maxAgeSec: number, path = '/') {
  return {
    httpOnly: true,
    secure: config().isProd,
    sameSite: 'lax' as const,
    path,
    maxAge: maxAgeSec * 1000,
  };
}

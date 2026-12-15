import { createHash, randomBytes } from 'node:crypto';
import { ApiToken, type ApiTokenDoc } from '../models/ApiToken.js';
import { User, type UserDoc } from '../models/User.js';

const PREFIX = 'hs_';

export function generateApiToken() {
  const token = PREFIX + randomBytes(32).toString('base64url');
  return { token, tokenHash: hashApiToken(token), prefix: token.slice(0, PREFIX.length + 6) };
}

export function hashApiToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

/** Token from an `Authorization: Bearer hs_…` header, or null if there is none. */
export function bearerToken(header: string | undefined): string | null {
  const m = /^Bearer\s+(\S+)$/i.exec(header ?? '');
  return m ? m[1] : null;
}

/** Resolves a token to its active user. Returns null for unknown, revoked or disabled. */
export async function authenticateApiToken(token: string): Promise<{ user: UserDoc; apiToken: ApiTokenDoc } | null> {
  if (!token.startsWith(PREFIX) || token.length > 100) return null;
  const apiToken = await ApiToken.findOne({ tokenHash: hashApiToken(token), revokedAt: null });
  if (!apiToken) return null;
  const user = await User.findById(apiToken.userId);
  if (!user || !user.isActive) return null;
  // Record use at most once a minute to avoid a write per request.
  if (!apiToken.lastUsedAt || Date.now() - apiToken.lastUsedAt.getTime() > 60_000) {
    ApiToken.updateOne({ _id: apiToken._id }, { $set: { lastUsedAt: new Date() } }).catch(() => {});
  }
  return { user, apiToken };
}

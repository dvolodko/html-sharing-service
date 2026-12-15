import { rateLimit } from 'express-rate-limit';

const common = {
  standardHeaders: 'draft-8' as const,
  legacyHeaders: false,
  // Behind Vercel/Render proxies; this is an internal tool, so the leftmost
  // X-Forwarded-For address is good enough as a key.
  validate: { trustProxy: false, xForwardedForHeader: false },
  message: { error: 'Забагато спроб. Спробуйте пізніше.', code: 'rate_limited' },
};

/** Failed logins: 10 per 15 minutes per IP. */
export const createLoginLimiter = () =>
  rateLimit({ ...common, windowMs: 15 * 60 * 1000, limit: 10, skipSuccessfulRequests: true });

/** Failed viewer-password attempts: 20 per 15 minutes per IP. */
export const createUnlockLimiter = () =>
  rateLimit({ ...common, windowMs: 15 * 60 * 1000, limit: 20, skipSuccessfulRequests: true });

/** Requests with a bad API token: 30 per 15 minutes per IP. Only counts failures. */
export const createTokenLimiter = () =>
  rateLimit({ ...common, windowMs: 15 * 60 * 1000, limit: 30, skipSuccessfulRequests: true });

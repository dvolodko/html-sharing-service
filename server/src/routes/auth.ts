import { Router } from 'express';
import { z } from 'zod';
import { User, publicUser } from '../models/User.js';
import { DUMMY_HASH, hashPassword, verifyPassword } from '../services/passwords.js';
import { SESSION_COOKIE, SESSION_TTL_SEC, cookieOptions, signSession } from '../services/tokens.js';
import { requireUser } from '../middleware/auth.js';
import { createLoginLimiter } from '../middleware/rateLimit.js';
import { badRequest, unauthorized } from '../services/errors.js';
import { audit } from '../services/audit.js';

export const PASSWORD_MIN = 8;

const loginSchema = z.object({
  username: z.string().trim().toLowerCase().min(1).max(100),
  password: z.string().min(1).max(200),
});

const changeSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(PASSWORD_MIN).max(200),
});

export function authRouter() {
  const r = Router();

  r.post('/login', createLoginLimiter(), async (req, res) => {
    const { username, password } = loginSchema.parse(req.body);
    const user = await User.findOne({ username });
    const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok || !user.isActive) {
      // Linked to the account when the login exists, so the person filter in the audit log finds it.
      audit(req, {
        action: 'login_failed',
        actorType: 'system',
        actorId: user?._id ?? null,
        actorLabel: user ? `${user.displayName} (@${user.username})` : username,
      });
      throw unauthorized('Невірний логін або пароль');
    }
    user.lastLoginAt = new Date();
    await user.save();
    res.cookie(SESSION_COOKIE, signSession(user.id, user.tokenVersion), cookieOptions(SESSION_TTL_SEC));
    req.user = user;
    audit(req, { action: 'login' });
    res.json({ user: publicUser(user) });
  });

  r.post('/logout', (_req, res) => {
    res.clearCookie(SESSION_COOKIE, { ...cookieOptions(0), maxAge: undefined });
    res.json({ ok: true });
  });

  r.get('/me', requireUser, (req, res) => {
    res.json({ user: publicUser(req.user!) });
  });

  r.post('/change-password', requireUser, async (req, res) => {
    const { currentPassword, newPassword } = changeSchema.parse(req.body);
    const user = req.user!;
    if (!(await verifyPassword(currentPassword, user.passwordHash))) {
      throw badRequest('Поточний пароль невірний', 'wrong_password');
    }
    user.passwordHash = await hashPassword(newPassword);
    user.tokenVersion += 1; // log out other devices
    await user.save();
    res.cookie(SESSION_COOKIE, signSession(user.id, user.tokenVersion), cookieOptions(SESSION_TTL_SEC));
    audit(req, { action: 'password_change' });
    res.json({ ok: true });
  });

  return r;
}

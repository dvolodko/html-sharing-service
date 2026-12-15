import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { ROLES, User, publicUser } from '../models/User.js';
import { ApiToken } from '../models/ApiToken.js';
import { AuditLog } from '../models/AuditLog.js';
import { FileModel } from '../models/File.js';
import { requireAdmin } from '../middleware/auth.js';
import { hashPassword } from '../services/passwords.js';
import { badRequest, HttpError, notFound } from '../services/errors.js';
import { audit } from '../services/audit.js';
import { PASSWORD_MIN } from './auth.js';

const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,40}$/, 'від 3 до 40 символів: латиниця, цифри, . _ -');

const createSchema = z.object({
  username: usernameSchema,
  displayName: z.string().trim().min(1).max(100),
  role: z.enum(ROLES),
  password: z.string().min(PASSWORD_MIN).max(200),
});

const patchSchema = z.object({
  displayName: z.string().trim().min(1).max(100).optional(),
  role: z.enum(ROLES).optional(),
  isActive: z.boolean().optional(),
});

async function loadUser(id: string) {
  if (!Types.ObjectId.isValid(id)) throw notFound('Користувача не знайдено');
  const user = await User.findById(id);
  if (!user) throw notFound('Користувача не знайдено');
  return user;
}

export function adminRouter() {
  const r = Router();
  r.use(requireAdmin);

  r.get('/users', async (_req, res) => {
    const [users, counts] = await Promise.all([
      User.find().sort({ isActive: -1, displayName: 1 }),
      FileModel.aggregate<{ _id: Types.ObjectId; count: number }>([
        { $match: { deletedAt: null } },
        { $group: { _id: '$authorId', count: { $sum: 1 } } },
      ]),
    ]);
    const byId = new Map(counts.map((c) => [c._id.toString(), c.count]));
    res.json({ users: users.map((u) => ({ ...publicUser(u), fileCount: byId.get(u.id) ?? 0 })) });
  });

  r.post('/users', async (req, res) => {
    const data = createSchema.parse(req.body);
    if (await User.exists({ username: data.username })) {
      throw new HttpError(409, 'Такий логін уже існує', 'username_taken');
    }
    const user = await User.create({
      username: data.username,
      displayName: data.displayName,
      role: data.role,
      passwordHash: await hashPassword(data.password),
    });
    audit(req, { action: 'user_create', meta: { username: user.username, role: user.role } });
    res.status(201).json({ user: publicUser(user) });
  });

  r.patch('/users/:id', async (req, res) => {
    const user = await loadUser(req.params.id);
    const data = patchSchema.parse(req.body);
    const isSelf = user._id.equals(req.user!._id);
    if (isSelf && (data.role && data.role !== user.role)) throw badRequest('Не можна змінити власну роль');
    if (isSelf && data.isActive === false) throw badRequest('Не можна деактивувати себе');

    const changes: Record<string, unknown> = {};
    if (data.displayName !== undefined && data.displayName !== user.displayName) {
      changes.displayName = data.displayName;
      user.displayName = data.displayName;
    }
    if (data.role !== undefined && data.role !== user.role) {
      changes.role = data.role;
      user.role = data.role;
      user.tokenVersion += 1;
    }
    if (data.isActive !== undefined && data.isActive !== user.isActive) {
      changes.isActive = data.isActive;
      user.isActive = data.isActive;
      if (!data.isActive) user.tokenVersion += 1;
    }
    await user.save();
    if (Object.keys(changes).length) {
      audit(req, { action: 'user_update', meta: { username: user.username, ...changes } });
    }
    res.json({ user: publicUser(user) });
  });

  r.post('/users/:id/reset-password', async (req, res) => {
    const user = await loadUser(req.params.id);
    const { password } = z.object({ password: z.string().min(PASSWORD_MIN).max(200) }).parse(req.body);
    user.passwordHash = await hashPassword(password);
    user.tokenVersion += 1; // ends all of the user's sessions
    await user.save();
    // A reset usually means the account may be compromised: its API tokens go too.
    await ApiToken.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
    audit(req, { action: 'password_reset', meta: { username: user.username } });
    res.json({ ok: true });
  });

  r.get('/audit', async (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 100, 500);
    const filter: Record<string, unknown> = {};
    if (typeof req.query.before === 'string' && req.query.before) {
      const d = new Date(req.query.before);
      if (!Number.isNaN(d.getTime())) filter.createdAt = { $lt: d };
    }
    if (typeof req.query.action === 'string' && req.query.action) filter.action = req.query.action;
    const items = await AuditLog.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
    res.json({
      items: items.map((i) => ({
        id: i._id.toString(),
        action: i.action,
        actorType: i.actorType,
        actorLabel: i.actorLabel,
        fileTitle: i.fileTitle,
        meta: i.meta ?? {}, // Mongoose drops empty objects on save
        ip: i.ip,
        createdAt: i.createdAt,
      })),
    });
  });

  return r;
}

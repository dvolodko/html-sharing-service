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

/** Event groups for the audit filter. A group may share actions with another. */
const AUDIT_GROUPS = {
  failed: { label: 'Невдалі спроби входу', actions: ['login_failed', 'viewer_unlock_failed'] },
  logins: { label: 'Входи й паролі співробітників', actions: ['login', 'login_failed', 'password_change', 'password_reset'] },
  documents: { label: 'Документи й версії', actions: ['file_create', 'file_rename', 'file_delete', 'version_upload', 'version_restore'] },
  viewers: {
    label: 'Доступ за паролем (глядачі)',
    actions: ['key_create', 'key_revoke', 'key_regenerate', 'key_delete', 'key_reveal', 'viewer_unlock', 'viewer_unlock_failed'],
  },
  tokens: { label: 'API-токени', actions: ['token_create', 'token_revoke', 'token_rotate'] },
  users: { label: 'Керування користувачами', actions: ['user_create', 'user_update', 'password_reset'] },
} satisfies Record<string, { label: string; actions: string[] }>;

const objectId = z.string().refine((v) => Types.ObjectId.isValid(v), 'Некоректний ідентифікатор');
const optionalDate = z
  .string()
  .optional()
  .transform((v, ctx) => {
    if (!v) return undefined;
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) {
      ctx.addIssue({ code: 'custom', message: 'Некоректна дата' });
      return z.NEVER;
    }
    return d;
  });
const auditQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).catch(100),
  before: optionalDate,
  from: optionalDate,
  to: optionalDate,
  group: z.enum(Object.keys(AUDIT_GROUPS) as [keyof typeof AUDIT_GROUPS]).optional().or(z.literal('').transform(() => undefined)),
  user: objectId.optional().or(z.literal('').transform(() => undefined)),
  file: objectId.optional().or(z.literal('').transform(() => undefined)),
});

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

  /** Options for the audit filters: event groups, people, and documents seen in the log (deleted ones too). */
  r.get('/audit/filters', async (_req, res) => {
    const [users, files] = await Promise.all([
      User.find({}, 'displayName username').sort({ displayName: 1 }),
      AuditLog.aggregate<{ _id: Types.ObjectId; title: string; last: Date }>([
        { $match: { fileId: { $ne: null } } },
        { $sort: { createdAt: -1 } },
        { $group: { _id: '$fileId', title: { $first: '$fileTitle' }, last: { $first: '$createdAt' } } },
        { $sort: { last: -1 } },
        { $limit: 500 },
      ]),
    ]);
    res.json({
      groups: Object.entries(AUDIT_GROUPS).map(([key, g]) => ({ key, label: g.label })),
      users: users.map((u) => ({ id: u.id as string, displayName: u.displayName, username: u.username })),
      files: files.map((f) => ({ id: f._id.toString(), title: f.title })),
    });
  });

  r.get('/audit', async (req, res) => {
    const q = auditQuerySchema.parse(req.query);
    const filter: Record<string, unknown> = {};
    const createdAt: Record<string, Date> = {};
    if (q.from) createdAt.$gte = q.from;
    // before (paging cursor) and to (period end) both cap the range: use the earlier one.
    const upper = [q.before, q.to].filter((d): d is Date => !!d).sort((a, b) => a.getTime() - b.getTime())[0];
    if (upper) createdAt.$lt = upper;
    if (Object.keys(createdAt).length) filter.createdAt = createdAt;
    if (q.group) filter.action = { $in: AUDIT_GROUPS[q.group].actions };
    if (q.user) filter.actorId = new Types.ObjectId(q.user);
    if (q.file) filter.fileId = new Types.ObjectId(q.file);
    const items = await AuditLog.find(filter).sort({ createdAt: -1 }).limit(q.limit).lean();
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

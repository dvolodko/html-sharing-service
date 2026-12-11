import { Router, type Request } from 'express';
import { z } from 'zod';
import { AccessKey, type AccessKeyDoc } from '../models/AccessKey.js';
import { User } from '../models/User.js';
import type { FileDoc } from '../models/File.js';
import { canManage, currentVersionMeta, getFileBySlug } from '../services/files.js';
import { normalizeViewerPassword, verifyPassword } from '../services/passwords.js';
import { VIEWER_COOKIE, VIEWER_TTL_SEC, cookieOptions, signViewer, verifyViewer } from '../services/tokens.js';
import { createUnlockLimiter } from '../middleware/rateLimit.js';
import { HttpError } from '../services/errors.js';
import { audit } from '../services/audit.js';
import { contentUrl } from './files.js';

type Access = { kind: 'user' } | { kind: 'viewer'; key: AccessKeyDoc };

/** The viewer cookie is scoped to this path, so each document has its own. */
const viewerCookiePath = (slug: string) => `/api/v/${slug}`;

const needPassword = () => new HttpError(401, 'Потрібен пароль доступу', 'password_required');

async function resolveAccess(req: Request, file: FileDoc): Promise<Access | null> {
  if (req.user) return { kind: 'user' };
  const token = req.cookies?.[VIEWER_COOKIE];
  const p = token ? verifyViewer(token) : null;
  if (!p || p.fid !== file.id) return null;
  const key = await AccessKey.findOne({ _id: p.kid, fileId: file._id });
  // Revoked or regenerated keys stop working immediately.
  if (!key || key.revokedAt || key.generation !== p.gen) return null;
  return { kind: 'viewer', key };
}

async function meta(req: Request, file: FileDoc, access: Access) {
  const [author, current] = await Promise.all([
    User.findById(file.authorId, 'displayName'),
    currentVersionMeta(file),
  ]);
  return {
    slug: file.slug,
    title: file.title,
    author: author?.displayName ?? null,
    version: current?.number ?? 0,
    updatedAt: current?.createdAt ?? file.updatedAt,
    access: access.kind,
    keyLabel: access.kind === 'viewer' ? access.key.label : null,
    canManage: canManage(req.user, file),
  };
}

export function viewerRouter() {
  const r = Router();

  r.get('/v/:slug', async (req, res) => {
    const file = await getFileBySlug(req.params.slug);
    const access = await resolveAccess(req, file);
    if (!access) throw needPassword();
    res.json({ file: await meta(req, file, access) });
  });

  r.post('/v/:slug/unlock', createUnlockLimiter(), async (req, res) => {
    const file = await getFileBySlug(req.params.slug);
    const { password } = z.object({ password: z.string().min(1).max(200) }).parse(req.body);
    const candidate = normalizeViewerPassword(password);
    const keys = await AccessKey.find({ fileId: file._id, revokedAt: null });
    let matched: AccessKeyDoc | null = null;
    for (const key of keys) {
      if (await verifyPassword(candidate, key.passwordHash)) {
        matched = key;
        break;
      }
    }
    if (!matched) {
      audit(req, { action: 'viewer_unlock_failed', actorType: 'viewer', file });
      throw new HttpError(401, 'Невірний пароль', 'wrong_password');
    }
    matched.lastUsedAt = new Date();
    matched.useCount += 1;
    await matched.save();
    res.cookie(
      VIEWER_COOKIE,
      signViewer(file.id, matched.id, matched.generation),
      cookieOptions(VIEWER_TTL_SEC, viewerCookiePath(file.slug)),
    );
    audit(req, {
      action: 'viewer_unlock',
      actorType: 'viewer',
      actorId: matched._id,
      actorLabel: `Пароль «${matched.label}»`,
      file,
    });
    res.json({ file: await meta(req, file, { kind: 'viewer', key: matched }) });
  });

  r.post('/v/:slug/lock', (req, res) => {
    res.clearCookie(VIEWER_COOKIE, { ...cookieOptions(0, viewerCookiePath(req.params.slug)), maxAge: undefined });
    res.json({ ok: true });
  });

  /** Short-lived signed URL of the current version, for the sandboxed iframe. */
  r.get('/v/:slug/view-url', async (req, res) => {
    const file = await getFileBySlug(req.params.slug);
    const access = await resolveAccess(req, file);
    if (!access) throw needPassword();
    if (access.kind === 'viewer') {
      await AccessKey.updateOne({ _id: access.key._id }, { $set: { lastUsedAt: new Date() } });
    }
    res.json({ url: contentUrl(file.id), version: file.versionCount });
  });

  return r;
}

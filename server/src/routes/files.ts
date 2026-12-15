import { Router } from 'express';
import multer from 'multer';
import { customAlphabet } from 'nanoid';
import { Types } from 'mongoose';
import { z } from 'zod';
import { config } from '../config.js';
import { FileModel } from '../models/File.js';
import { FileVersion } from '../models/FileVersion.js';
import { AccessKey, publicKey } from '../models/AccessKey.js';
import { User } from '../models/User.js';
import { requireUser } from '../middleware/auth.js';
import { decodeHtmlUpload, extractTitle, titleFromFilename } from '../services/html.js';
import {
  addVersion,
  assertCanManage,
  canManage,
  currentVersionMeta,
  getFileBySlug,
} from '../services/files.js';
import { generatePassword, hashPassword } from '../services/passwords.js';
import { open, seal } from '../services/secretBox.js';
import { signContent } from '../services/tokens.js';
import { badRequest, HttpError, notFound } from '../services/errors.js';
import { audit } from '../services/audit.js';
import { readHtml } from '../services/documents.js';

const newSlug = customAlphabet('23456789abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ', 10);

const titleSchema = z.string().trim().min(1).max(200);
const noteSchema = z.string().trim().max(500).optional();
const labelSchema = z.object({ label: z.string().trim().min(1).max(100) });

type AuthorRef = { _id: Types.ObjectId; displayName: string; username: string } | null;

function authorOut(a: AuthorRef) {
  return a ? { id: a._id.toString(), displayName: a.displayName, username: a.username } : null;
}

export function contentUrl(fileId: string, version?: number) {
  const params = new URLSearchParams({ t: signContent(fileId, version) });
  return `${config().contentOrigin}/content/${fileId}?${params}`;
}

export function filesRouter() {
  const r = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config().maxUploadBytes, files: 1, fields: 10 },
  });

  r.use(requireUser);

  // ---- list ----------------------------------------------------------------
  r.get('/files', async (req, res) => {
    const filter: Record<string, unknown> = { deletedAt: null };
    const author = typeof req.query.author === 'string' ? req.query.author : '';
    if (author) {
      if (!Types.ObjectId.isValid(author)) throw badRequest('Некоректний автор');
      filter.authorId = new Types.ObjectId(author);
    }
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q) filter.title = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };

    const files = await FileModel.find(filter)
      .sort({ updatedAt: -1 })
      .limit(1000)
      .populate<{ authorId: AuthorRef }>('authorId', 'displayName username');

    res.json({
      files: files.map((f) => ({
        slug: f.slug,
        title: f.title,
        author: authorOut(f.authorId),
        versionCount: f.versionCount,
        sizeBytes: f.sizeBytes,
        createdAt: f.createdAt,
        updatedAt: f.updatedAt,
        canManage:
          req.user!.role === 'admin' || (f.authorId?._id.equals(req.user!._id) ?? false),
      })),
    });
  });

  r.get('/authors', async (_req, res) => {
    const rows = await FileModel.aggregate<{ _id: Types.ObjectId; count: number }>([
      { $match: { deletedAt: null } },
      { $group: { _id: '$authorId', count: { $sum: 1 } } },
    ]);
    const users = await User.find({ _id: { $in: rows.map((r) => r._id) } }, 'displayName username');
    const byId = new Map(users.map((u) => [u.id as string, u]));
    res.json({
      authors: rows
        .map((r) => {
          const u = byId.get(r._id.toString());
          return u ? { id: u.id as string, displayName: u.displayName, username: u.username, count: r.count } : null;
        })
        .filter(Boolean)
        .sort((a, b) => a!.displayName.localeCompare(b!.displayName, 'uk')),
    });
  });

  // ---- create ----------------------------------------------------------------
  r.post('/files', upload.single('file'), async (req, res) => {
    const data = decodeHtmlUpload(req.file);
    const rawTitle = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const title = titleSchema.parse(
      rawTitle || extractTitle(data.html) || titleFromFilename(data.originalFilename),
    );
    const note = noteSchema.parse(req.body?.note || undefined);

    const file = await FileModel.create({ slug: newSlug(), title, authorId: req.user!._id });
    try {
      const result = await addVersion(file, { ...data, note: note ?? '' }, req.user!._id);
      audit(req, { action: 'file_create', file: result.file, meta: { sizeBytes: data.sizeBytes } });
      res.status(201).json({ slug: result.file.slug, title: result.file.title });
    } catch (err) {
      await FileModel.deleteOne({ _id: file._id });
      throw err;
    }
  });

  // ---- details -------------------------------------------------------------
  r.get('/files/:slug', async (req, res) => {
    const file = await getFileBySlug(req.params.slug);
    const [author, current] = await Promise.all([
      User.findById(file.authorId, 'displayName username'),
      currentVersionMeta(file),
    ]);
    res.json({
      file: {
        slug: file.slug,
        title: file.title,
        author: author ? { id: author.id, displayName: author.displayName, username: author.username } : null,
        versionCount: file.versionCount,
        sizeBytes: file.sizeBytes,
        createdAt: file.createdAt,
        updatedAt: file.updatedAt,
        currentVersion: current
          ? {
              number: current.number,
              createdAt: current.createdAt,
              uploadedBy: current.uploadedBy?.displayName ?? null,
            }
          : null,
        canManage: canManage(req.user, file),
      },
    });
  });

  r.patch('/files/:slug', async (req, res) => {
    const file = await getFileBySlug(req.params.slug);
    assertCanManage(req.user, file);
    const { title } = z.object({ title: titleSchema }).parse(req.body);
    const old = file.title;
    file.title = title;
    await file.save();
    audit(req, { action: 'file_rename', file, meta: { from: old } });
    res.json({ ok: true });
  });

  r.delete('/files/:slug', async (req, res) => {
    const file = await getFileBySlug(req.params.slug);
    assertCanManage(req.user, file);
    file.deletedAt = new Date();
    await file.save();
    await AccessKey.updateMany({ fileId: file._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
    audit(req, { action: 'file_delete', file });
    res.json({ ok: true });
  });

  // ---- versions ------------------------------------------------------------
  r.get('/files/:slug/versions', async (req, res) => {
    const file = await getFileBySlug(req.params.slug);
    const versions = await FileVersion.find({ fileId: file._id }, { html: 0 })
      .sort({ number: -1 })
      .populate<{ uploadedBy: AuthorRef }>('uploadedBy', 'displayName username');
    res.json({
      versions: versions.map((v) => ({
        number: v.number,
        sizeBytes: v.sizeBytes,
        originalFilename: v.originalFilename,
        note: v.note,
        restoredFrom: v.restoredFrom,
        uploadedBy: authorOut(v.uploadedBy),
        createdAt: v.createdAt,
        isCurrent: file.currentVersionId?.equals(v._id) ?? false,
      })),
    });
  });

  r.post('/files/:slug/versions', upload.single('file'), async (req, res) => {
    const file = await getFileBySlug(req.params.slug);
    assertCanManage(req.user, file);
    const data = decodeHtmlUpload(req.file);
    const note = noteSchema.parse(req.body?.note || undefined);
    const current = await FileVersion.findById(file.currentVersionId, { sha256: 1 });
    if (current?.sha256 === data.sha256) {
      throw new HttpError(409, 'Цей файл ідентичний поточній версії', 'identical');
    }
    const result = await addVersion(file, { ...data, note: note ?? '' }, req.user!._id);
    audit(req, {
      action: 'version_upload',
      file: result.file,
      meta: { number: result.version.number, sizeBytes: data.sizeBytes },
    });
    res.status(201).json({ number: result.version.number });
  });

  r.post('/files/:slug/versions/:n/restore', async (req, res) => {
    const file = await getFileBySlug(req.params.slug);
    assertCanManage(req.user, file);
    const n = Number(req.params.n);
    const source = Number.isInteger(n) ? await FileVersion.findOne({ fileId: file._id, number: n }) : null;
    if (!source) throw notFound('Версію не знайдено');
    if (file.currentVersionId?.equals(source._id)) throw badRequest('Ця версія вже поточна');
    const result = await addVersion(
      file,
      {
        html: source.html,
        sizeBytes: source.sizeBytes,
        sha256: source.sha256,
        originalFilename: source.originalFilename,
        note: `Відновлено з версії ${n}`,
        restoredFrom: n,
      },
      req.user!._id,
    );
    audit(req, { action: 'version_restore', file: result.file, meta: { from: n, number: result.version.number } });
    res.status(201).json({ number: result.version.number });
  });

  /** Raw HTML of the current (or ?version=n) version, for programs that edit documents. */
  r.get('/files/:slug/html', async (req, res) => {
    const file = await getFileBySlug(req.params.slug);
    const n = req.query.version ? Number(req.query.version) : undefined;
    if (n !== undefined && !Number.isInteger(n)) throw badRequest('Некоректний номер версії');
    const { version, html } = await readHtml(file, n);
    res.set('X-Document-Version', String(version)).type('text/plain; charset=utf-8').send(html);
  });

  /** Signed iframe URL for a specific (old) version; current version is served via /v/:slug. */
  r.get('/files/:slug/versions/:n/view-url', async (req, res) => {
    const file = await getFileBySlug(req.params.slug);
    const n = Number(req.params.n);
    const exists = Number.isInteger(n) && (await FileVersion.exists({ fileId: file._id, number: n }));
    if (!exists) throw notFound('Версію не знайдено');
    res.json({ url: contentUrl(file.id, n), version: n });
  });

  // ---- viewer passwords ------------------------------------------------------
  r.get('/files/:slug/keys', async (req, res) => {
    const file = await getFileBySlug(req.params.slug);
    assertCanManage(req.user, file);
    const keys = await AccessKey.find({ fileId: file._id }).sort({ revokedAt: 1, createdAt: -1 });
    res.json({ keys: keys.map(publicKey) });
  });

  r.post('/files/:slug/keys', async (req, res) => {
    const file = await getFileBySlug(req.params.slug);
    assertCanManage(req.user, file);
    const { label } = labelSchema.parse(req.body);
    const password = generatePassword();
    const key = await AccessKey.create({
      fileId: file._id,
      label,
      passwordHash: await hashPassword(password),
      passwordSealed: seal(password),
      createdBy: req.user!._id,
    });
    audit(req, { action: 'key_create', file, meta: { label } });
    res.status(201).json({ key: publicKey(key), password });
  });

  async function loadKey(fileId: Types.ObjectId, id: string) {
    if (!Types.ObjectId.isValid(id)) throw notFound('Пароль не знайдено');
    const key = await AccessKey.findOne({ _id: id, fileId });
    if (!key) throw notFound('Пароль не знайдено');
    return key;
  }

  /** Show an existing password again, e.g. to resend it to someone who lost it. */
  r.get('/files/:slug/keys/:id/password', async (req, res) => {
    const file = await getFileBySlug(req.params.slug);
    assertCanManage(req.user, file);
    const key = await loadKey(file._id, req.params.id);
    if (key.revokedAt) throw badRequest('Пароль відкликано');
    const password = open(key.passwordSealed);
    if (!password) throw badRequest('Цей пароль не можна показати: його створено до появи цієї функції. Згенеруйте новий.');
    audit(req, { action: 'key_reveal', file, meta: { label: key.label } });
    res.set('Cache-Control', 'no-store').json({ password });
  });

  r.post('/files/:slug/keys/:id/revoke', async (req, res) => {
    const file = await getFileBySlug(req.params.slug);
    assertCanManage(req.user, file);
    const key = await loadKey(file._id, req.params.id);
    if (!key.revokedAt) {
      key.revokedAt = new Date();
      await key.save();
      audit(req, { action: 'key_revoke', file, meta: { label: key.label } });
    }
    res.json({ key: publicKey(key) });
  });

  /** New password for the same label; old password and its open sessions stop working. */
  r.post('/files/:slug/keys/:id/regenerate', async (req, res) => {
    const file = await getFileBySlug(req.params.slug);
    assertCanManage(req.user, file);
    const key = await loadKey(file._id, req.params.id);
    const password = generatePassword();
    key.passwordHash = await hashPassword(password);
    key.passwordSealed = seal(password);
    key.generation += 1;
    key.revokedAt = null;
    await key.save();
    audit(req, { action: 'key_regenerate', file, meta: { label: key.label } });
    res.json({ key: publicKey(key), password });
  });

  r.delete('/files/:slug/keys/:id', async (req, res) => {
    const file = await getFileBySlug(req.params.slug);
    assertCanManage(req.user, file);
    const key = await loadKey(file._id, req.params.id);
    if (!key.revokedAt) throw badRequest('Спочатку відкличте пароль');
    await key.deleteOne();
    audit(req, { action: 'key_delete', file, meta: { label: key.label } });
    res.json({ ok: true });
  });

  return r;
}


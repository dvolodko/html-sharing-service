import { createHash } from 'node:crypto';
import type { Request } from 'express';
import { customAlphabet } from 'nanoid';
import { config } from '../config.js';
import { FileModel, type FileDoc } from '../models/File.js';
import { FileVersion } from '../models/FileVersion.js';
import { User } from '../models/User.js';
import { addVersion, assertCanManage, canManage } from './files.js';
import { audit } from './audit.js';
import { badRequest, HttpError, notFound } from './errors.js';
import { extractTitle } from './html.js';

/** Shared by the REST API and the MCP tools: documents as HTML text. */

export const newSlug = customAlphabet('23456789abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ', 10);

export function documentLink(slug: string) {
  return `${config().appOrigin}/v/${slug}`;
}

/** Validates HTML text the same way as an uploaded file. */
export function htmlInput(html: string, originalFilename: string) {
  if (html.charCodeAt(0) === 0xfeff) html = html.slice(1);
  if (!html.trim()) throw badRequest('HTML порожній', 'empty');
  if (html.includes('\u0000')) throw badRequest('HTML містить двійкові дані', 'binary');
  const sizeBytes = Buffer.byteLength(html, 'utf8');
  if (sizeBytes > config().maxUploadBytes) {
    throw badRequest(`Документ завеликий: ${(sizeBytes / 1024 / 1024).toFixed(1)} МБ, максимум ${config().maxUploadBytes / 1024 / 1024} МБ`, 'too_large');
  }
  return { html, sizeBytes, sha256: createHash('sha256').update(html).digest('hex'), originalFilename };
}

export async function documentInfo(req: Request, file: FileDoc) {
  const author = await User.findById(file.authorId, 'displayName username');
  return {
    slug: file.slug,
    title: file.title,
    author: author ? `${author.displayName} (@${author.username})` : null,
    version: file.versionCount,
    sizeBytes: file.sizeBytes,
    updatedAt: file.updatedAt,
    link: documentLink(file.slug),
    canEdit: canManage(req.user, file),
  };
}

/** HTML of the current version, or of version `n`. */
export async function readHtml(file: FileDoc, n?: number) {
  const version = n
    ? await FileVersion.findOne({ fileId: file._id, number: n })
    : await FileVersion.findById(file.currentVersionId);
  if (!version) throw notFound(n ? `Версії ${n} не існує` : 'У документа немає версій');
  return { version: version.number, html: version.html };
}

/**
 * Publishes `html` as the new current version. `baseVersion` is the version
 * the edit was made from: if someone published in between, nothing is
 * overwritten and the caller must re-read the document.
 */
export async function publishVersion(
  req: Request,
  file: FileDoc,
  opts: { html: string; baseVersion: number; note?: string; filename?: string },
) {
  assertCanManage(req.user, file);
  if (opts.baseVersion !== file.versionCount) {
    throw new HttpError(
      409,
      `Документ уже змінився: поточна версія ${file.versionCount}, а правки зроблено до версії ${opts.baseVersion}. Прочитайте документ ще раз і повторіть правки.`,
      'stale',
    );
  }
  const current = await FileVersion.findById(file.currentVersionId, { sha256: 1, originalFilename: 1 });
  const data = htmlInput(opts.html, opts.filename || current?.originalFilename || 'index.html');
  if (current?.sha256 === data.sha256) throw new HttpError(409, 'Нова версія ідентична поточній', 'identical');
  const result = await addVersion(file, { ...data, note: opts.note ?? '' }, req.user!._id);
  audit(req, { action: 'version_upload', file: result.file, meta: { number: result.version.number, sizeBytes: data.sizeBytes } });
  return result;
}

export async function createDocument(req: Request, opts: { html: string; title?: string; note?: string; filename?: string }) {
  const data = htmlInput(opts.html, opts.filename || 'index.html');
  const title = (opts.title?.trim() || extractTitle(data.html) || 'Без назви').slice(0, 200);
  const file = await FileModel.create({ slug: newSlug(), title, authorId: req.user!._id });
  try {
    const result = await addVersion(file, { ...data, note: opts.note ?? '' }, req.user!._id);
    audit(req, { action: 'file_create', file: result.file, meta: { sizeBytes: data.sizeBytes } });
    return result.file;
  } catch (err) {
    await FileModel.deleteOne({ _id: file._id });
    throw err;
  }
}

export interface Edit {
  old_text: string;
  new_text: string;
}

/** Applies find-and-replace edits in order. Each old_text must occur exactly once. */
export function applyEdits(html: string, edits: Edit[]) {
  let out = html;
  edits.forEach((e, i) => {
    if (!e.old_text) throw badRequest(`Правка ${i + 1}: old_text порожній`);
    const first = out.indexOf(e.old_text);
    if (first < 0) throw badRequest(`Правка ${i + 1}: фрагмент old_text не знайдено в документі`, 'edit_not_found');
    if (out.indexOf(e.old_text, first + 1) >= 0) {
      throw badRequest(`Правка ${i + 1}: фрагмент old_text зустрічається кілька разів; додайте більше контексту, щоб він був унікальним`, 'edit_ambiguous');
    }
    out = out.slice(0, first) + e.new_text + out.slice(first + e.old_text.length);
  });
  return out;
}

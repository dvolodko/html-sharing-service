import { Types } from 'mongoose';
import { FileModel, type FileDoc } from '../models/File.js';
import { FileVersion } from '../models/FileVersion.js';
import type { UserDoc } from '../models/User.js';
import { forbidden, HttpError, notFound } from './errors.js';

export async function getFileBySlug(slug: string) {
  const file = await FileModel.findOne({ slug, deletedAt: null });
  if (!file) throw notFound('Документ не знайдено');
  return file;
}

export function canManage(user: UserDoc | undefined, file: FileDoc) {
  if (!user) return false;
  return user.role === 'admin' || file.authorId.equals(user._id);
}

export function assertCanManage(user: UserDoc | undefined, file: FileDoc) {
  if (!canManage(user, file)) throw forbidden('Керувати документом може лише автор або адміністратор');
}

interface VersionInput {
  html: string;
  sizeBytes: number;
  sha256: string;
  originalFilename: string;
  note?: string;
  restoredFrom?: number | null;
}

/** Appends a version and makes it current. The link (slug) never changes. */
export async function addVersion(file: FileDoc, input: VersionInput, userId: Types.ObjectId) {
  const number = file.versionCount + 1;
  let version;
  try {
    version = await FileVersion.create({ ...input, fileId: file._id, number, uploadedBy: userId });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      throw new HttpError(409, 'Документ щойно оновив хтось інший. Оновіть сторінку й спробуйте ще раз.', 'conflict');
    }
    throw err;
  }
  const updated = await FileModel.findOneAndUpdate(
    { _id: file._id, versionCount: file.versionCount },
    { $set: { currentVersionId: version._id, sizeBytes: input.sizeBytes }, $inc: { versionCount: 1 } },
    { returnDocument: 'after' },
  );
  if (!updated) {
    await FileVersion.deleteOne({ _id: version._id });
    throw new HttpError(409, 'Документ щойно оновив хтось інший. Оновіть сторінку й спробуйте ще раз.', 'conflict');
  }
  return { file: updated, version };
}

export async function currentVersionMeta(file: FileDoc) {
  if (!file.currentVersionId) return null;
  return FileVersion.findById(file.currentVersionId, { html: 0 }).populate<{
    uploadedBy: UserDoc | null;
  }>('uploadedBy', 'displayName username');
}

import type { Request } from 'express';
import { Types } from 'mongoose';
import { AuditLog } from '../models/AuditLog.js';

interface AuditInput {
  action: string;
  actorType?: 'user' | 'viewer' | 'system';
  actorId?: Types.ObjectId | string | null;
  actorLabel?: string;
  file?: { _id: Types.ObjectId; title: string } | null;
  meta?: Record<string, unknown>;
}

/** Fire-and-forget: audit failures must never break the request. */
export function audit(req: Request | null, input: AuditInput) {
  const user = req?.user;
  const doc = {
    action: input.action,
    actorType: input.actorType ?? (user ? 'user' : 'system'),
    actorId: input.actorId ?? user?._id ?? null,
    actorLabel:
      input.actorLabel ??
      (user
        ? `${user.displayName} (@${user.username})${req?.apiToken ? ` · токен «${req.apiToken.name}»` : ''}`
        : ''),
    fileId: input.file?._id ?? null,
    fileTitle: input.file?.title ?? '',
    meta: input.meta ?? {},
    ip: req?.ip ?? '',
  };
  AuditLog.create(doc).catch((err) => console.error('audit failed', err));
}

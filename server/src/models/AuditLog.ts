import { Schema, model, Types } from 'mongoose';

const auditSchema = new Schema(
  {
    action: { type: String, required: true },
    actorType: { type: String, enum: ['user', 'viewer', 'system'], required: true },
    actorId: { type: Types.ObjectId, default: null },
    /** Denormalized for readable logs even after renames/deletions. */
    actorLabel: { type: String, default: '' },
    fileId: { type: Types.ObjectId, default: null, index: true },
    fileTitle: { type: String, default: '' },
    meta: { type: Schema.Types.Mixed, default: {} },
    ip: { type: String, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
auditSchema.index({ createdAt: -1 });
// For the audit filters (each combined with newest-first order).
auditSchema.index({ actorId: 1, createdAt: -1 });
auditSchema.index({ fileId: 1, createdAt: -1 });
auditSchema.index({ action: 1, createdAt: -1 });

export const AuditLog = model('AuditLog', auditSchema);

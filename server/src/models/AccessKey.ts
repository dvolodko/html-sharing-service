import { Schema, model, Types, type InferSchemaType, type HydratedDocument } from 'mongoose';

/** A named viewer password for one file. */
const accessKeySchema = new Schema(
  {
    fileId: { type: Types.ObjectId, ref: 'File', required: true, index: true },
    label: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true },
    /** Encrypted copy for showing the password again (services/secretBox). Null for keys made before this existed. */
    passwordSealed: { type: String, default: null },
    createdBy: { type: Types.ObjectId, ref: 'User', required: true },
    revokedAt: { type: Date, default: null },
    /** Incremented on regenerate: viewer sessions carrying an older generation stop working. */
    generation: { type: Number, required: true, default: 0 },
    lastUsedAt: { type: Date, default: null },
    useCount: { type: Number, required: true, default: 0 },
  },
  { timestamps: true },
);

export type AccessKeyFields = InferSchemaType<typeof accessKeySchema>;
export type AccessKeyDoc = HydratedDocument<AccessKeyFields>;
export const AccessKey = model('AccessKey', accessKeySchema);

export function publicKey(k: AccessKeyDoc) {
  return {
    id: k.id as string,
    label: k.label,
    revokedAt: k.revokedAt ?? null,
    lastUsedAt: k.lastUsedAt ?? null,
    useCount: k.useCount,
    canReveal: !!k.passwordSealed,
    createdAt: k.createdAt,
    updatedAt: k.updatedAt,
  };
}

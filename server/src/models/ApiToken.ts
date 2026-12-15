import { Schema, model, Types, type InferSchemaType, type HydratedDocument } from 'mongoose';

/**
 * Personal API token for programs acting as a user (Claude via MCP, scripts).
 * Only a SHA-256 hash is stored: tokens are 256-bit random, so a fast hash is
 * enough and lets us look the token up directly.
 */
const apiTokenSchema = new Schema(
  {
    userId: { type: Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true },
    tokenHash: { type: String, required: true, unique: true },
    /** First characters of the token, to recognise it in the list. */
    prefix: { type: String, required: true },
    lastUsedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

export type ApiTokenFields = InferSchemaType<typeof apiTokenSchema>;
export type ApiTokenDoc = HydratedDocument<ApiTokenFields>;
export const ApiToken = model('ApiToken', apiTokenSchema);

export function publicToken(t: ApiTokenDoc) {
  return {
    id: t.id as string,
    name: t.name,
    prefix: t.prefix,
    lastUsedAt: t.lastUsedAt ?? null,
    revokedAt: t.revokedAt ?? null,
    createdAt: t.createdAt,
  };
}

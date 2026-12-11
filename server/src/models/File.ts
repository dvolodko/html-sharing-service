import { Schema, model, Types, type InferSchemaType, type HydratedDocument } from 'mongoose';

const fileSchema = new Schema(
  {
    /** Permanent public identifier used in links. Never changes. */
    slug: { type: String, required: true, unique: true },
    title: { type: String, required: true, trim: true },
    authorId: { type: Types.ObjectId, ref: 'User', required: true, index: true },
    currentVersionId: { type: Types.ObjectId, ref: 'FileVersion' },
    versionCount: { type: Number, required: true, default: 0 },
    sizeBytes: { type: Number, required: true, default: 0 },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
fileSchema.index({ deletedAt: 1, updatedAt: -1 });

export type FileFields = InferSchemaType<typeof fileSchema>;
export type FileDoc = HydratedDocument<FileFields>;
export const FileModel = model('File', fileSchema);

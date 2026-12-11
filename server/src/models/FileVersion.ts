import { Schema, model, Types, type InferSchemaType } from 'mongoose';

const fileVersionSchema = new Schema(
  {
    fileId: { type: Types.ObjectId, ref: 'File', required: true },
    number: { type: Number, required: true },
    html: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    sha256: { type: String, required: true },
    originalFilename: { type: String, default: '' },
    uploadedBy: { type: Types.ObjectId, ref: 'User', required: true },
    note: { type: String, default: '' },
    /** Set when this version was created by restoring an older one. */
    restoredFrom: { type: Number, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
fileVersionSchema.index({ fileId: 1, number: -1 }, { unique: true });

export type FileVersionFields = InferSchemaType<typeof fileVersionSchema>;
export const FileVersion = model('FileVersion', fileVersionSchema);

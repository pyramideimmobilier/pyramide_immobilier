import { Schema, model, models, type Types } from "mongoose";

// Traceability of every document generated from the agency's Word models.
// The filled file is kept so it can be downloaded again exactly as it was issued.
export interface IGeneratedDocument {
  _id: Types.ObjectId;
  number?: string;
  templateId: string;
  templateName: string;
  filename: string;
  file: Buffer;
  client?: Types.ObjectId;
  clientName?: string;
  listing?: Types.ObjectId;
  listings?: Types.ObjectId[];
  listingLabel?: string;
  createdBy: Types.ObjectId;
  createdByName?: string;
  values: Record<string, string>;
  /** The whole document as a PDF, its last page signed and stamped; the original file stays unchanged. */
  signedFile?: Buffer;
  signedAt?: Date;
  signedBy?: Types.ObjectId;
  signedByName?: string;
  createdAt: Date;
  updatedAt: Date;
}

const generatedDocumentSchema = new Schema<IGeneratedDocument>(
  {
    number: { type: String, index: true },
    templateId: { type: String, required: true, index: true },
    templateName: { type: String, required: true },
    filename: { type: String, required: true },
    file: { type: Buffer, required: true, select: false },
    client: { type: Schema.Types.ObjectId, ref: "Client", index: true },
    clientName: String,
    listing: { type: Schema.Types.ObjectId, ref: "Listing" },
    listings: [{ type: Schema.Types.ObjectId, ref: "Listing" }],
    listingLabel: String,
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    createdByName: String,
    values: { type: Schema.Types.Mixed, default: {} },
    signedFile: { type: Buffer, select: false },
    signedAt: Date,
    signedBy: { type: Schema.Types.ObjectId, ref: "User" },
    signedByName: String,
  },
  { timestamps: true },
);
generatedDocumentSchema.index({ createdAt: -1 });

const GeneratedDocument = models.GeneratedDocument || model<IGeneratedDocument>("GeneratedDocument", generatedDocumentSchema);
export default GeneratedDocument;

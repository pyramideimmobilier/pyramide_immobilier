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
  /** What was typed in the form, to open it again filled; absent on older documents. */
  formData?: { data: Record<string, string>; listingRows: string[] };
  /** Last correction of the details, before the document was signed. */
  editedAt?: Date;
  editedBy?: Types.ObjectId;
  editedByName?: string;
  /** The whole document as a PDF, its last page signed and stamped; the original file stays unchanged. */
  signedFile?: Buffer;
  signedAt?: Date;
  signedBy?: Types.ObjectId;
  signedByName?: string;
  /** The signed version the gérant replaced last, and every replacement made (4 MB per file: one is kept). */
  previousSignedFile?: Buffer;
  signedHistory?: Array<{ signedAt: Date; signedByName?: string; replacedAt: Date; replacedBy: Types.ObjectId; replacedByName?: string }>;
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
    formData: { type: Schema.Types.Mixed, select: false },
    editedAt: Date,
    editedBy: { type: Schema.Types.ObjectId, ref: "User" },
    editedByName: String,
    signedFile: { type: Buffer, select: false },
    signedAt: Date,
    signedBy: { type: Schema.Types.ObjectId, ref: "User" },
    signedByName: String,
    previousSignedFile: { type: Buffer, select: false },
    signedHistory: { type: [{ _id: false, signedAt: Date, signedByName: String, replacedAt: Date, replacedBy: { type: Schema.Types.ObjectId, ref: "User" }, replacedByName: String }], default: undefined, select: false },
  },
  { timestamps: true },
);
generatedDocumentSchema.index({ createdAt: -1 });

const GeneratedDocument = models.GeneratedDocument || model<IGeneratedDocument>("GeneratedDocument", generatedDocumentSchema);
export default GeneratedDocument;

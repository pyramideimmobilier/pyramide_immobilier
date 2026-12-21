import { Schema, model, models } from "mongoose";

// One counter per series and year (for example "DOCUMENT:mandat-vente:2026"), incremented atomically.
export interface IDocumentCounter {
  _id: string;
  sequence: number;
}

const documentCounterSchema = new Schema<IDocumentCounter>(
  {
    _id: { type: String, required: true },
    sequence: { type: Number, required: true, default: 0 },
  },
  { timestamps: true },
);

const DocumentCounter = models.DocumentCounter || model<IDocumentCounter>("DocumentCounter", documentCounterSchema);
export default DocumentCounter;

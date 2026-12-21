import { DocumentCounter, GeneratedDocument } from "@/models";

export function documentCounterKey(templateId: string, year: number) {
  return `DOCUMENT:${templateId}:${year}`;
}

export function documentSequence(number: string | undefined, year: number) {
  const match = /^(\d+)\/(\d{4})$/.exec(number?.trim() ?? "");
  const sequence = match ? Number(match[1]) : 0;
  return match && Number(match[2]) === year && Number.isSafeInteger(sequence) ? sequence : 0;
}

async function initializeSeries(templateId: string, year: number) {
  const numberPattern = new RegExp(`^\\s*\\d+/${year}\\s*$`);
  const documents = await GeneratedDocument.find({ templateId, $or: [
    { number: numberPattern }, { "values.MANDATE_NUMBER": numberPattern },
  ] }).select("number values.MANDATE_NUMBER").lean<Array<{ number?: string; values?: { MANDATE_NUMBER?: string } }>>();
  const highest = documents.reduce((max, document) => Math.max(max, documentSequence(document.number ?? document.values?.MANDATE_NUMBER, year)), 0);
  const id = documentCounterKey(templateId, year);
  try {
    await DocumentCounter.findOneAndUpdate({ _id: id }, { $max: { sequence: highest } }, { upsert: true, new: true });
  } catch (error) {
    if (!(error && typeof error === "object" && "code" in error && error.code === 11000)) throw error;
    await DocumentCounter.findOneAndUpdate({ _id: id }, { $max: { sequence: highest } }, { new: true });
  }
  return id;
}

export async function nextDocumentNumber(templateId: string, year: number, reserve = true) {
  const id = await initializeSeries(templateId, year);
  const counter = reserve
    ? await DocumentCounter.findOneAndUpdate({ _id: id }, { $inc: { sequence: 1 } }, { new: true }).lean<{ sequence: number }>()
    : await DocumentCounter.findById(id).lean<{ sequence: number }>();
  if (!counter) throw new Error("Compteur du document indisponible.");
  const sequence = counter.sequence + (reserve ? 0 : 1);
  return `${String(sequence).padStart(4, "0")}/${year}`;
}

"use server";

import { Types } from "mongoose";
import { revalidatePath } from "next/cache";
import dbConnect from "@/lib/mongoose";
import handleError from "@/lib/handlers/error";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";
import { canSeeDocumentRegister } from "@/constants/values";
import { DocumentCounter, GeneratedDocument } from "@/models";
import { documentCounterKey, documentSequence } from "@/lib/documents/numbering";

// One-time cleanup asked by the gérant on 22/12/2026: two documents issued by mistake, and the number of
// the réceptions des clés. Nothing is shown once they are gone; to remove from the code afterwards.
const YEAR = 2026;
const KEYS = "reception-cles";
const day = (date: string) => ({ $gte: new Date(`${date}T00:00:00+01:00`), $lte: new Date(`${date}T23:59:59.999+01:00`) });
const TARGETS = [
  { templateId: KEYS, number: "0002/2026", client: "6b23c424ff264257dafcc950", createdAt: day("2026-12-17") },
  { templateId: "bon-visite", number: null, client: "6b1fc84b4e52272d4b2bdbbd", createdAt: day("2026-12-14") },
];

export interface CleanupDocument { id: string; name: string; number?: string; date: string; clientName?: string }

/** The two documents, or null unless each one matches exactly one unsigned document. */
async function findTargets() {
  const found = await Promise.all(TARGETS.map((target) =>
    GeneratedDocument.find({ ...target, client: new Types.ObjectId(target.client), signedAt: null })
      .select("templateName number createdAt clientName").limit(2)
      .lean<Array<{ _id: Types.ObjectId; templateName: string; number?: string; createdAt: Date; clientName?: string }>>()));
  return found.every((matches) => matches.length === 1) ? found.map(([match]) => match) : null;
}

export async function fetchCleanup(): Promise<CleanupDocument[]> {
  const { data: user } = await getUserBySessionEmail();
  if (!canSeeDocumentRegister(user?.role)) return [];
  await dbConnect();
  return (await findTargets() ?? []).map((item) => ({
    id: String(item._id), name: item.templateName, number: item.number, clientName: item.clientName,
    date: item.createdAt.toLocaleDateString("fr-FR", { timeZone: "Africa/Algiers" }),
  }));
}

export async function runCleanup(): Promise<ActionResponse<{ nextNumber: string }>> {
  try {
    const { data: user } = await getUserBySessionEmail();
    if (!canSeeDocumentRegister(user?.role)) return { success: false, error: { message: "Non autorisé" }, status: 403 };
    await dbConnect();
    const targets = await findTargets();
    if (!targets) return { success: false, error: { message: "Les 2 documents ne correspondent plus : rien n’a été supprimé." }, status: 409 };
    const ids = targets.map((item) => item._id);
    const counterId = documentCounterKey(KEYS, YEAR);
    const counter = await DocumentCounter.findById(counterId).lean<{ sequence: number }>();

    // A complete copy (file included) is kept apart before anything is deleted.
    const originals = await GeneratedDocument.collection.find({ _id: { $in: ids } }).toArray();
    const kept = GeneratedDocument.db.collection("deleteddocuments");
    for (const original of originals) {
      await kept.replaceOne({ _id: original._id }, { ...original, deletedAt: new Date(), deletedBy: user!._id }, { upsert: true });
    }
    const copies = await kept.find({ _id: { $in: ids } }).toArray();
    const complete = originals.length === 2 && originals.every((original) => {
      const copy = copies.find((item) => String(item._id) === String(original._id));
      return copy && original.file?.length() > 0 && copy.file?.length() === original.file.length();
    });
    if (!complete) throw new Error("La copie des documents a échoué : rien n’a été supprimé.");

    const { deletedCount } = await GeneratedDocument.deleteMany({ _id: { $in: ids }, signedAt: null });
    if (deletedCount !== 2) throw new Error("La suppression est incomplète.");

    // The series goes back to its highest remaining number, unless a number was taken in the meantime.
    const remaining = await GeneratedDocument.find({ templateId: KEYS }).select("number").lean<Array<{ number?: string }>>();
    const highest = Math.max(0, ...remaining.map((item) => documentSequence(item.number, YEAR)));
    if (counter) await DocumentCounter.updateOne({ _id: counterId, sequence: counter.sequence }, { $set: { sequence: highest } });
    revalidatePath("/dashboard/documents/history");
    return { success: true, data: { nextNumber: `${String(highest + 1).padStart(4, "0")}/${YEAR}` } };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

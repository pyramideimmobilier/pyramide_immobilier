import { NextResponse } from "next/server";
import { Types } from "mongoose";
import dbConnect from "@/lib/mongoose";
import { GeneratedDocument } from "@/models";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";
import { canSeeDocumentRegister } from "@/constants/values";
import { documentScope, isPdf, MAX_SIGNED_BYTES } from "@/lib/documents/signed";

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

// Saves the final version of a document (its last page signed and stamped). Once added, only the gérant can
// replace it after a mistake (header X-Replace); the version replaced is kept.
// The original Word file and the document's information are never changed here.
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { data: user } = await getUserBySessionEmail();
  if (!user?._id) return refuse("Connectez-vous.", 401);
  const { id } = await params;
  if (!Types.ObjectId.isValid(id)) return refuse("Document introuvable.", 404);
  if (request.headers.get("content-type") !== "application/pdf") return refuse("Le document final doit être un PDF.", 415);
  if (Number(request.headers.get("content-length")) > MAX_SIGNED_BYTES) return refuse("Le document est trop lourd. Reprenez la photo ou choisissez un fichier plus léger.", 413);
  await dbConnect();
  const scope = { _id: id, ...documentScope(user) };
  const replacing = request.headers.get("x-replace") === "1";
  const current = await GeneratedDocument.findOne(scope).select("+signedFile signedAt signedByName").lean<{ signedFile?: unknown; signedAt?: Date; signedByName?: string }>();
  if (!current) return refuse("Document introuvable.", 404);
  if (current.signedAt && !canSeeDocumentRegister(user.role)) return refuse("Ce document est déjà signé. Seul le gérant peut remplacer la page.", 403);
  if (Boolean(current.signedAt) !== replacing) return refuse("Ce document vient de changer. Fermez et actualisez la page.", 409);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MAX_SIGNED_BYTES) return refuse("Le document est trop lourd. Reprenez la photo ou choisissez un fichier plus léger.", 413);
  if (!isPdf(bytes)) return refuse("Ce fichier n’est pas un PDF valide.", 415);
  // The signed pages were joined to a given text: refuse them if the details were corrected in the meantime.
  const version = Number(request.headers.get("x-document-version"));
  const now = new Date();
  const userName = [user.firstname, user.lastname].filter(Boolean).join(" ") || user.email;
  // The filter repeats what was read above, so a page added or replaced meanwhile is never overwritten.
  const saved = await GeneratedDocument.updateOne({ ...scope, signedAt: current.signedAt ?? null, editedAt: version > 0 ? new Date(version) : null }, {
    $set: {
      signedFile: Buffer.from(bytes), signedAt: now, signedBy: user._id, signedByName: userName,
      ...(current.signedAt ? { previousSignedFile: current.signedFile } : {}),
    },
    ...(current.signedAt ? { $push: { signedHistory: { signedAt: current.signedAt, signedByName: current.signedByName, replacedAt: now, replacedBy: user._id, replacedByName: userName } } } : {}),
  });
  if (!saved.matchedCount) return refuse(replacing ? "Ce document vient de changer. Fermez et actualisez la page." : "Ce document vient d’être modifié ou signé. Fermez et actualisez la page.", 409);
  return NextResponse.json({ success: true });
}

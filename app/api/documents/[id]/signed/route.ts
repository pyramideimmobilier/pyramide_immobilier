import { NextResponse } from "next/server";
import { Types } from "mongoose";
import dbConnect from "@/lib/mongoose";
import { GeneratedDocument } from "@/models";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";
import { documentScope, isPdf, MAX_SIGNED_BYTES } from "@/lib/documents/signed";

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

// Saves the final version of a document (its last page signed and stamped), or replaces it after a mistake.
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
  if (!await GeneratedDocument.exists(scope)) return refuse("Document introuvable.", 404);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > MAX_SIGNED_BYTES) return refuse("Le document est trop lourd. Reprenez la photo ou choisissez un fichier plus léger.", 413);
  if (!isPdf(bytes)) return refuse("Ce fichier n’est pas un PDF valide.", 415);
  const saved = await GeneratedDocument.updateOne(scope, { $set: {
    signedFile: Buffer.from(bytes),
    signedAt: new Date(),
    signedBy: user._id,
    signedByName: [user.firstname, user.lastname].filter(Boolean).join(" ") || user.email,
  } });
  if (!saved.matchedCount) return refuse("Document introuvable.", 404);
  return NextResponse.json({ success: true });
}

import { NextResponse } from "next/server";
import { Types } from "mongoose";
import dbConnect from "@/lib/mongoose";
import { GeneratedDocument } from "@/models";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";
import { canSeeDocumentRegister } from "@/constants/values";

// Downloads a generated document again, exactly as it was issued.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { data: user } = await getUserBySessionEmail();
  if (!user?._id) return NextResponse.json({ error: "Connectez-vous." }, { status: 401 });
  if (!canSeeDocumentRegister(user.role)) return NextResponse.json({ error: "Réservé au gérant." }, { status: 403 });
  const { id } = await params;
  if (!Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Document introuvable." }, { status: 404 });
  await dbConnect();
  const record = await GeneratedDocument.findOne({ _id: id })
    .select("+file filename").lean<{ file: { buffer?: ArrayBuffer } | Buffer; filename: string }>();
  if (!record) return NextResponse.json({ error: "Document introuvable." }, { status: 404 });
  const file = Buffer.isBuffer(record.file) ? record.file : Buffer.from((record.file as { buffer: ArrayBuffer }).buffer);
  return new NextResponse(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${encodeURIComponent(record.filename)}.docx"; filename*=UTF-8''${encodeURIComponent(record.filename)}.docx`,
      "Cache-Control": "private, no-store",
    },
  });
}

import { NextResponse } from "next/server";
import { Types } from "mongoose";
import dbConnect from "@/lib/mongoose";
import { GeneratedDocument } from "@/models";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";
import { documentScope } from "@/lib/documents/signed";

type StoredFile = { buffer: ArrayBuffer } | Buffer;
const bytesOf = (file: StoredFile) => new Uint8Array(Buffer.isBuffer(file) ? file : Buffer.from((file as { buffer: ArrayBuffer }).buffer));

// Gives a generated document again, exactly as it was issued, or its signed version (?version=signee).
// The gérant can open every document, the other users only their own.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { data: user } = await getUserBySessionEmail();
  if (!user?._id) return NextResponse.json({ error: "Connectez-vous." }, { status: 401 });
  const { id } = await params;
  if (!Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Document introuvable." }, { status: 404 });
  const signed = new URL(request.url).searchParams.get("version") === "signee";
  await dbConnect();
  const record = await GeneratedDocument.findOne({ _id: id, ...documentScope(user) })
    .select(signed ? "+signedFile filename" : "+file filename editedAt").lean<{ file?: StoredFile; signedFile?: StoredFile; filename: string; editedAt?: Date }>();
  const file = signed ? record?.signedFile : record?.file;
  if (!record || !file) return NextResponse.json({ error: "Document introuvable." }, { status: 404 });
  const name = encodeURIComponent(signed ? `${record.filename}_signe.pdf` : `${record.filename}.docx`);
  return new NextResponse(bytesOf(file), {
    headers: {
      "Content-Type": signed ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      // The signed version opens in the browser's own reader.
      "Content-Disposition": `${signed ? "inline" : "attachment"}; filename="${name}"; filename*=UTF-8''${name}`,
      "X-Document-Version": String(record.editedAt?.getTime() ?? 0),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

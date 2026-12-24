import Link from "next/link";
import { FileSignature } from "lucide-react";
import dbConnect from "@/lib/mongoose";
import { GeneratedDocument } from "@/models";
import { canSeeDocumentRegister } from "@/constants/values";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";
import { cn } from "@/lib/utils";
import { MANDATE_TEMPLATE_IDS, mandateEndLabel, mandateTerm } from "@/lib/mandates";

/** « Mandat de vente N° 0014/2026 · BENALI Karim · Expire le 12-03-2027 » under the property's buttons; orange in its last 7 days. A click opens the mandate in the register. */
export async function ListingMandateEnd({ listingId }: { listingId: string }) {
  const { data: user } = await getUserBySessionEmail();
  await dbConnect();
  const rows = await GeneratedDocument.find({ templateId: { $in: MANDATE_TEMPLATE_IDS }, $or: [{ listing: listingId }, { listings: listingId }] })
    .select("number templateId templateName clientName createdBy values createdAt").sort({ createdAt: -1 }).limit(20)
    .lean<Array<{ _id: unknown; number?: string; templateId: string; templateName: string; clientName?: string; createdBy?: unknown; values?: Record<string, string>; createdAt: Date }>>();
  // The newest mandate of each kind is the one running.
  const latest = rows.filter((row, index) => rows.findIndex((other) => other.templateId === row.templateId) === index);
  if (!latest.length) return null;
  return (
    <div className="mt-3 flex flex-wrap justify-end gap-2">
      {latest.map((row) => {
        const term = mandateTerm(row);
        const close = term.state === "soon" || term.state === "today";
        // The same rule as the register: every document for the gérant, only their own for the others.
        const canOpen = canSeeDocumentRegister(user?.role) || (user && String(row.createdBy) === String(user._id));
        const name = user && user.role !== "VIEWER" ? row.clientName?.trim() : undefined;
        const className = cn("inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs text-muted-foreground",
            close && "border-orange-300 bg-orange-50 font-medium text-orange-700 dark:border-orange-900 dark:bg-orange-950/30 dark:text-orange-300",
            term.state === "expired" && "border-red-200 text-red-700/80 dark:border-red-900 dark:text-red-400/80",
            canOpen && "outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:py-2.5 motion-reduce:transition-none");
        const content = <>
          <FileSignature className="size-3.5 shrink-0" aria-hidden />
          <span>{row.templateName}{row.number ? ` N° ${row.number}` : ""}{name ? ` · ${name}` : ""} · {mandateEndLabel(term)}</span>
        </>;
        return canOpen
          ? <Link key={String(row._id)} href={`/dashboard/documents/history?document=${String(row._id)}`} className={className}>{content}</Link>
          : <span key={String(row._id)} className={className}>{content}</span>;
      })}
    </div>
  );
}

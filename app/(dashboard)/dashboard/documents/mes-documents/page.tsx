import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DocumentRegister } from "@/components/documents/DocumentRegister";
import { fetchGeneratedDocuments } from "@/lib/actions/document.action";
import { DOCUMENT_TEMPLATES } from "@/lib/documents/template-config";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";
import { canSeeDocumentRegister } from "@/constants/values";

export const metadata = { title: "Mes documents | Pyramide" };
export const dynamic = "force-dynamic";

// The documents a user generated, to add their signed page. The gérant has them all in the register.
export default async function MyDocumentsPage({ searchParams }: { searchParams: Promise<{ document?: string | string[] }> }) {
  // ?document=…: the page opens on that document (link from a property).
  const { document } = await searchParams;
  const documentId = typeof document === "string" ? document : undefined;
  const { data: user } = await getUserBySessionEmail();
  if (canSeeDocumentRegister(user?.role)) redirect(`/dashboard/documents/history${documentId ? `?document=${encodeURIComponent(documentId)}` : ""}`);
  const result = await fetchGeneratedDocuments();
  const rows = result.success ? result.data ?? [] : [];
  const folders = DOCUMENT_TEMPLATES.map((template) => ({ id: template.id, name: template.name }));

  return (
    <div className="container mx-auto space-y-6 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-2">
        <h1 className="sr-only">Mes documents</h1>
        <Button asChild variant="ghost" className="max-sm:px-1!">
          <Link href="/dashboard/documents"><ArrowLeft className="size-4" />Retour</Link>
        </Button>
        <Button asChild className="max-sm:px-3!">
          <Link href="/dashboard/documents"><Plus className="size-4" />Nouveau<span className="max-sm:hidden"> document</span></Link>
        </Button>
      </div>

      {!result.success && <p role="alert" className="text-sm text-destructive">{result.error?.message ?? "Impossible de charger vos documents."}</p>}

      <DocumentRegister key={documentId} documentId={documentId} rows={rows} folders={folders} own />
    </div>
  );
}

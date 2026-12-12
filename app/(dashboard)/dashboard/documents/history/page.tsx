import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DocumentRegister } from "@/components/documents/DocumentRegister";
import { fetchGeneratedDocuments } from "@/lib/actions/document.action";
import { DOCUMENT_TEMPLATES } from "@/lib/documents/template-config";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";
import { canSeeDocumentRegister } from "@/constants/values";

export const metadata = { title: "Registre des documents | Pyramide" };
export const dynamic = "force-dynamic";

// The register is the gérant's: other roles go back to the documents page.
export default async function DocumentHistoryPage() {
  const { data: user } = await getUserBySessionEmail();
  if (!canSeeDocumentRegister(user?.role)) redirect("/dashboard/documents");
  const result = await fetchGeneratedDocuments();
  const rows = result.success ? result.data ?? [] : [];
  const folders = DOCUMENT_TEMPLATES.map((template) => ({ id: template.id, name: template.name }));

  return (
    <div className="container mx-auto space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="sr-only">Registre</h1>
        <Button asChild variant="ghost">
          <Link href="/dashboard/documents"><ArrowLeft className="mr-2 size-4" />Retour</Link>
        </Button>
        <Button asChild>
          <Link href="/dashboard/documents"><Plus className="mr-2 size-4" />Ajouter un mandat</Link>
        </Button>
      </div>

      {!result.success && <p role="alert" className="text-sm text-destructive">{result.error?.message ?? "Impossible de charger le registre."}</p>}

      <DocumentRegister rows={rows} folders={folders} />
    </div>
  );
}

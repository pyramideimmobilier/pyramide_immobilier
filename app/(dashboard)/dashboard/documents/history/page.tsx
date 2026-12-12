import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DocumentRegister } from "@/components/documents/DocumentRegister";
import { fetchGeneratedDocuments } from "@/lib/actions/document.action";
import { DOCUMENT_TEMPLATES } from "@/lib/documents/template-config";

export const metadata = { title: "Registre des documents | Pyramide" };
export const dynamic = "force-dynamic";

export default async function DocumentHistoryPage() {
  const result = await fetchGeneratedDocuments();
  const rows = result.success ? result.data ?? [] : [];
  const folders = DOCUMENT_TEMPLATES.map((template) => ({ id: template.id, name: template.name }));

  return (
    <div className="container mx-auto space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-end gap-3">
        <h1 className="sr-only">Registre</h1>
        <Button asChild>
          <Link href="/dashboard/documents"><Plus className="mr-2 size-4" />Ajouter un mandat</Link>
        </Button>
      </div>

      {!result.success && <p role="alert" className="text-sm text-destructive">{result.error?.message ?? "Impossible de charger le registre."}</p>}

      <DocumentRegister rows={rows} folders={folders} />
    </div>
  );
}

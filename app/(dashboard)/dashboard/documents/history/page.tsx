import Link from "next/link";
import { ArrowLeft, Download } from "lucide-react";
import { SectionHeader } from "@/components/SectionHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchGeneratedDocuments } from "@/lib/actions/document.action";
import { DOCUMENT_TEMPLATES } from "@/lib/documents/template-config";

export const metadata = { title: "Registre des documents | Pyramide" };
export const dynamic = "force-dynamic";

const dateFormat = new Intl.DateTimeFormat("fr-DZ", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Algiers" });

export default async function DocumentHistoryPage({ searchParams }: { searchParams: Promise<{ q?: string; type?: string }> }) {
  const { q, type } = await searchParams;
  const result = await fetchGeneratedDocuments({ search: q, templateId: type });
  const rows = result.success ? result.data ?? [] : [];

  return (
    <div className="container mx-auto space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionHeader title="Registre des mandats et documents" subtitle="Tous les documents générés, avec leur numéro, le client et la personne qui les a générés" />
        <Button asChild variant="outline">
          <Link href="/dashboard/documents"><ArrowLeft className="mr-2 size-4" />Modèles</Link>
        </Button>
      </div>

      <form className="flex flex-wrap gap-2" action="/dashboard/documents/history">
        <Input name="q" defaultValue={q} placeholder="N° de mandat, client, bien, agent…" className="max-w-sm" />
        <select name="type" defaultValue={type ?? ""} className="h-9 rounded-md border bg-background px-3 text-sm">
          <option value="">Tous les documents</option>
          {DOCUMENT_TEMPLATES.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
        </select>
        <Button type="submit" variant="secondary">Filtrer</Button>
      </form>

      {!result.success && <p role="alert" className="text-sm text-destructive">{result.error?.message ?? "Impossible de charger le registre."}</p>}

      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">N°</th>
              <th className="px-3 py-2">Document</th>
              <th className="px-3 py-2">Client</th>
              <th className="px-3 py-2">Bien</th>
              <th className="px-3 py-2">Généré par</th>
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2"><span className="sr-only">Télécharger</span></th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((row) => (
              <tr key={row.id} className="hover:bg-muted/30">
                <td className="whitespace-nowrap px-3 py-2 font-semibold">{row.number ?? "—"}</td>
                <td className="px-3 py-2">{row.templateName}</td>
                <td className="px-3 py-2">
                  {row.clientId ? <Link className="underline-offset-4 hover:underline" href={`/dashboard/clients/${row.clientId}`}>{row.clientName ?? "Client"}</Link> : row.clientName ?? "—"}
                </td>
                <td className="px-3 py-2 text-muted-foreground">{row.listingLabel ?? "—"}</td>
                <td className="px-3 py-2">{row.createdByName ?? "—"}</td>
                <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{dateFormat.format(new Date(row.createdAt))}</td>
                <td className="px-3 py-2 text-right">
                  <Button asChild size="sm" variant="ghost">
                    <a href={`/api/documents/${row.id}`} download><Download className="mr-1 size-4" />Word</a>
                  </Button>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr><td colSpan={7} className="px-3 py-10 text-center text-muted-foreground">Aucun document généré pour le moment.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

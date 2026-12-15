"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Download, FileText, FolderOpen, Loader2, Printer, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { docxToPdf, downloadBlob, printDocx } from "@/lib/documents/print-docx";
import type { GeneratedDocumentRow } from "@/lib/actions/document.action";

type Folder = { id: string; name: string };

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Africa/Algiers" });
const normalize = (value?: string) => (value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function DocumentRegister({ rows, folders }: { rows: GeneratedDocumentRow[]; folders: Folder[] }) {
  const [active, setActive] = useState("all");
  const [query, setQuery] = useState("");
  const [printing, setPrinting] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of rows) map.set(row.templateId, (map.get(row.templateId) ?? 0) + 1);
    return map;
  }, [rows]);

  const visible = useMemo(() => {
    const q = normalize(query.trim());
    return rows.filter((row) =>
      (active === "all" || row.templateId === active) &&
      (!q || [row.number, row.clientName, row.listingLabel].some((value) => normalize(value).includes(q))));
  }, [rows, active, query]);

  const handlePrint = async (row: GeneratedDocumentRow) => {
    setPrinting(row.id);
    try {
      const response = await fetch(`/api/documents/${row.id}`);
      if (!response.ok) throw new Error();
      await printDocx(await response.blob());
    } catch {
      toast.error("Impossible d'imprimer ce document.");
    } finally {
      setPrinting(null);
    }
  };

  // The register keeps the Word file as issued; it is downloaded as a PDF.
  const handleDownload = async (row: GeneratedDocumentRow) => {
    setDownloading(row.id);
    try {
      const response = await fetch(`/api/documents/${row.id}`);
      if (!response.ok) throw new Error();
      const name = decodeURIComponent(/filename\*=UTF-8''([^;]+)/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "document.docx");
      downloadBlob(await docxToPdf(await response.blob()), name.replace(/\.docx$/i, "") + ".pdf");
    } catch {
      toast.error("Impossible de télécharger ce document.");
    } finally {
      setDownloading(null);
    }
  };

  const tabs: Array<Folder & { count: number }> = [
    { id: "all", name: "Tous", count: rows.length },
    ...folders.map((folder) => ({ ...folder, count: counts.get(folder.id) ?? 0 })),
  ];
  const activeName = tabs.find((tab) => tab.id === active)?.name;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" role="tablist" aria-label="Dossiers de documents">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active === tab.id}
            onClick={() => setActive(tab.id)}
            className={cn(
              "flex flex-col items-start gap-2 rounded-xl border p-3 text-left transition-colors hover:bg-muted/50",
              active === tab.id && "border-primary bg-primary/5 ring-1 ring-primary",
            )}
          >
            <FolderOpen className={cn("size-5", active === tab.id ? "text-primary" : "text-muted-foreground")} />
            <span className="line-clamp-2 text-sm font-medium leading-tight">{tab.name}</span>
            <span className="text-xs text-muted-foreground">{tab.count} document{tab.count > 1 ? "s" : ""}</span>
          </button>
        ))}
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher un client ou un N° de mandat…" className="pl-9" aria-label="Rechercher" />
      </div>

      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">N°</th>
              {active === "all" && <th className="px-3 py-2">Document</th>}
              <th className="px-3 py-2">Client</th>
              <th className="px-3 py-2">Bien / référence</th>
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2">Fin du mandat</th>
              <th className="px-3 py-2">Généré par</th>
              <th className="px-3 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {visible.map((row) => (
              <tr key={row.id} className="hover:bg-muted/30">
                <td className="whitespace-nowrap px-3 py-2 font-semibold">{row.number ?? "—"}</td>
                {active === "all" && (
                  <td className="px-3 py-2"><span className="inline-flex items-center gap-1.5"><FileText className="size-4 text-muted-foreground" />{row.templateName}</span></td>
                )}
                <td className="px-3 py-2">
                  {row.clientId ? <Link className="underline-offset-4 hover:underline" href={`/dashboard/clients/${row.clientId}`}>{row.clientName || "Client"}</Link> : row.clientName || "—"}
                </td>
                <td className="px-3 py-2 text-muted-foreground">{row.listingLabel || "—"}</td>
                <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{dateFormat.format(new Date(row.createdAt))}</td>
                <td className={cn("whitespace-nowrap px-3 py-2 text-muted-foreground",
                  (row.mandateEnd?.state === "soon" || row.mandateEnd?.state === "today") && "font-medium text-orange-600 dark:text-orange-400",
                  row.mandateEnd?.state === "expired" && "text-red-600/80 dark:text-red-400/80")}>
                  {row.mandateEnd?.label ?? "—"}
                </td>
                <td className="px-3 py-2">{row.createdByName || "—"}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right">
                  <Button size="sm" variant="ghost" onClick={() => handlePrint(row)} disabled={printing === row.id}>
                    {printing === row.id ? <Loader2 className="mr-1 size-4 animate-spin" /> : <Printer className="mr-1 size-4" />}Imprimer
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void handleDownload(row)} disabled={downloading === row.id}>
                    {downloading === row.id ? <Loader2 className="mr-1 size-4 animate-spin" /> : <Download className="mr-1 size-4" />}Télécharger (PDF)
                  </Button>
                </td>
              </tr>
            ))}
            {!visible.length && (
              <tr>
                <td colSpan={8} className="px-3 py-10 text-center text-muted-foreground">
                  {query ? "Aucun document ne correspond à la recherche." : `Aucun document dans « ${activeName} » pour le moment.`}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

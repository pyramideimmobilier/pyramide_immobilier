"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, CircleCheck, Download, ExternalLink, Loader2, MoreHorizontal, Pencil, Plus, Printer, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DocumentGenerationForm } from "@/components/documents/DocumentGenerationForm";
import { SignedPageDialog } from "@/components/documents/SignedPageDialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { docxPages, downloadBlob, pagesToPdf, printPages } from "@/lib/documents/print-docx";
import { pdfPages } from "@/lib/documents/signed-pages";
import { getTemplateById } from "@/lib/documents/template-config";
import type { DocumentEditData } from "@/lib/documents/edit-values";
import { fetchDocumentForEdit, type GeneratedDocumentRow } from "@/lib/actions/document.action";

type Folder = { id: string; name: string };
type Status = "all" | "missing" | "signed";

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Africa/Algiers" });
const normalize = (value?: string) => (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const signedUrl = (row: GeneratedDocumentRow) => `/api/documents/${row.id}?version=signee`;

function SignedBadge({ row }: { row: GeneratedDocumentRow }) {
  if (!row.signedAt) {
    return <Badge variant="outline" className="gap-1.5 rounded-full bg-muted/60 text-muted-foreground"><span className="size-1.5 rounded-full bg-orange-500 dark:bg-orange-400" aria-hidden />À signer</Badge>;
  }
  return (
    <Badge variant="outline" title={`Ajouté le ${dateFormat.format(new Date(row.signedAt))}${row.signedByName ? ` par ${row.signedByName}` : ""}`}
      className="border-green-300 bg-green-50 text-green-800 dark:border-green-800 dark:bg-green-950/40 dark:text-green-300"><CircleCheck aria-hidden />Signé et cacheté</Badge>
  );
}

/** The columns of the rows and of their titles, on computers. */
const COLUMNS = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-3.5 @3xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_9.5rem_8.75rem] @5xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)_9.5rem_8.75rem]";

/** The register of the gérant (every document), or a user's own documents (`own`). With `documentId`, only that document is shown first. */
export function DocumentRegister({ rows, folders, own = false, documentId }: { rows: GeneratedDocumentRow[]; folders: Folder[]; own?: boolean; documentId?: string }) {
  const router = useRouter();
  const [only, setOnly] = useState(() => rows.some((row) => row.id === documentId) ? documentId : undefined);
  const [active, setActive] = useState("all");
  const [status, setStatus] = useState<Status>("all");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState<GeneratedDocumentRow | null>(null);
  const [editing, setEditing] = useState<DocumentEditData | null>(null);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of rows) map.set(row.templateId, (map.get(row.templateId) ?? 0) + 1);
    return map;
  }, [rows]);

  const found = useMemo(() => {
    const q = normalize(query.trim());
    return rows.filter((row) =>
      (!only || row.id === only) &&
      (active === "all" || row.templateId === active) &&
      (!q || [row.number, row.clientName, row.listingLabel].some((value) => normalize(value).includes(q))));
  }, [rows, active, query, only]);
  const signedCount = found.filter((row) => row.signedAt).length;
  const visible = found.filter((row) => status === "all" || Boolean(row.signedAt) === (status === "signed"));
  const statuses: Array<{ id: Status; name: string; count: number }> = [
    { id: "all", name: "Tous", count: found.length },
    { id: "missing", name: "À signer", count: found.length - signedCount },
    { id: "signed", name: "Signés", count: signedCount },
  ];

  // The register keeps the Word file as issued; it is printed and downloaded as A4 pages. The signed version is a PDF.
  const run = async (row: GeneratedDocumentRow, action: "print" | "download", signed: boolean) => {
    setBusy(row.id);
    try {
      const response = await fetch(signed ? signedUrl(row) : `/api/documents/${row.id}`);
      if (!response.ok) throw new Error();
      const file = await response.blob();
      if (action === "print") {
        await printPages(await (signed ? pdfPages(file) : docxPages(file)));
      } else {
        const name = decodeURIComponent(/filename\*=UTF-8''([^;]+)/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "document");
        downloadBlob(signed ? file : await pagesToPdf(await docxPages(file)), name.replace(/\.(docx|pdf)$/i, "") + ".pdf");
      }
    } catch {
      toast.error(action === "print" ? "Impossible d'imprimer ce document." : "Impossible de télécharger ce document.");
    } finally {
      setBusy(null);
    }
  };

  // Opens the form again, filled as it was, to correct a document not signed yet.
  const edit = async (row: GeneratedDocumentRow) => {
    setBusy(row.id);
    try {
      const result = await fetchDocumentForEdit(row.id);
      if (result.success && result.data) setEditing(result.data);
      else { toast.error(result.error?.message ?? "Impossible d'ouvrir ce document."); router.refresh(); }
    } catch {
      toast.error("Impossible d'ouvrir ce document. Réessayez.");
    } finally {
      setBusy(null);
    }
  };
  const editedTemplate = editing && getTemplateById(editing.templateId);

  const tabs: Array<Folder & { count: number }> = [
    { id: "all", name: "Tout", count: rows.length },
    ...folders.map((folder) => ({ ...folder, count: counts.get(folder.id) ?? 0 })).filter((folder) => !own || folder.count),
  ];
  const activeName = tabs.find((tab) => tab.id === active)?.name;
  const empty = query ? "Aucun document ne correspond à la recherche."
    : status === "missing" && found.length ? "Tout est signé et cacheté."
    : status === "signed" && found.length ? "Aucun document signé pour le moment."
    : own && !rows.length ? "Vous n’avez pas encore généré de document." : active === "all" ? "Aucun document pour le moment." : `Aucun document dans « ${activeName} » pour le moment.`;

  // One main action per document; the rest is in the « … » menu.
  const actions = (row: GeneratedDocumentRow, large = false) => (
    <div className={cn("flex shrink-0 items-center", large ? "w-full gap-1.5" : "justify-end gap-0.5")}>
      {row.signedAt ? (
        <Button asChild size={large ? "default" : "sm"} variant="outline" className={cn(large ? "h-11 flex-1" : "pointer-coarse:h-10")}>
          <a href={signedUrl(row)} target="_blank" rel="noopener"><ExternalLink className="size-4" />Ouvrir</a>
        </Button>
      ) : (
        <Button size={large ? "default" : "sm"} className={cn(large ? "h-11 flex-1" : "pointer-coarse:h-10")} onClick={() => setAdding(row)}><Plus className="size-4" />Ajouter</Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className={cn(large ? "size-11" : "size-8 pointer-coarse:size-10")} disabled={busy === row.id} aria-label={`Autres actions${row.number ? `, N° ${row.number}` : ""}`}>
            {busy === row.id ? <Loader2 className="size-4 animate-spin" /> : <MoreHorizontal className="size-4" />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44 pointer-coarse:[&_[role=menuitem]]:py-2.5">
          <DropdownMenuItem onSelect={() => void run(row, "download", Boolean(row.signedAt))}><Download />Télécharger</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void run(row, "print", Boolean(row.signedAt))}><Printer />Imprimer</DropdownMenuItem>
          {row.signedAt && !own && <DropdownMenuItem onSelect={() => setAdding(row)}><RefreshCw />Remplacer la page signée</DropdownMenuItem>}
          {!row.signedAt && <DropdownMenuItem onSelect={() => void edit(row)}><Pencil />Modifier</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
  const client = (row: GeneratedDocumentRow) => row.clientId
    ? <Link className="underline-offset-4 hover:underline" href={`/dashboard/clients/${row.clientId}`}>{row.clientName || "Client"}</Link> : row.clientName || "—";
  const endColor = (row: GeneratedDocumentRow) => cn(
    (row.mandateEnd?.state === "soon" || row.mandateEnd?.state === "today") && "font-medium text-orange-600 dark:text-orange-400",
    row.mandateEnd?.state === "expired" && "text-red-600/80 dark:text-red-400/80");

  return (
    <>
      {only && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/30 py-2 pl-4 pr-2 text-sm">
          <span>Un seul document est affiché.</span>
          <Button size="sm" variant="outline" className="pointer-coarse:h-10" onClick={() => { setOnly(undefined); router.replace(own ? "/dashboard/documents/mes-documents" : "/dashboard/documents/history", { scroll: false }); }}>Voir tous les documents</Button>
        </div>
      )}
      {/* Phone: small chips to scroll through, then one card per document. */}
      <div className="space-y-4 sm:hidden">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" aria-label="Type de document">
          {tabs.map((tab) => (
            <button key={tab.id} type="button" aria-pressed={active === tab.id} onClick={() => setActive(tab.id)}
              className={cn("h-10 shrink-0 whitespace-nowrap rounded-full border px-4 text-sm text-muted-foreground transition-colors motion-reduce:transition-none",
                active === tab.id && "border-primary bg-primary text-primary-foreground")}>
              {tab.id === "all" ? "Tous" : tab.name}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-3">
          <div className="relative w-full max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher un client ou un N° de mandat…" className="pl-9" aria-label="Rechercher" />
          </div>
          <div role="group" aria-label="Filtrer par signature" className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1 sm:flex">
            {statuses.map((item) => (
              <button key={item.id} type="button" aria-pressed={status === item.id} onClick={() => setStatus(item.id)}
                className={cn("whitespace-nowrap rounded-md px-1 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground motion-reduce:transition-none sm:px-3 sm:py-1.5",
                  status === item.id && "bg-background font-medium text-foreground shadow-sm")}>
                {item.name} <span className="tabular-nums opacity-70">{item.count}</span>
              </button>
            ))}
          </div>
        </div>

        {!visible.length && <p className="rounded-xl border px-3 py-10 text-center text-sm text-muted-foreground">{empty}</p>}
        <ul className="grid gap-3">
          {visible.map((row) => (
            <li key={row.id} className="flex flex-col gap-3 rounded-xl border bg-card p-4">
              <SignedBadge row={row} />
              <div className="min-w-0 space-y-1">
                <p className="font-semibold">{row.templateName}{row.number && ` N° ${row.number}`}</p>
                <p className="text-sm">{client(row)}</p>
                {row.listingLabel && <p className="line-clamp-2 text-sm text-muted-foreground">{row.listingLabel}</p>}
                <p className="text-sm text-muted-foreground">
                  {dateFormat.format(new Date(row.createdAt))}{!own && row.createdByName && ` · ${row.createdByName}`}
                  {row.mandateEnd && <> · <span className={endColor(row)}>{row.mandateEnd.label}</span></>}
                </p>
              </div>
              <div className="mt-auto">{actions(row, true)}</div>
            </li>
          ))}
        </ul>
      </div>

      {/* Computer and tablet: one bar, then rows. */}
      <div className="@container hidden sm:block">
        <div className="overflow-hidden rounded-xl border bg-card">
          {/* One bar: search, type of document, signature. */}
          <div className="flex flex-wrap items-center border-b @3xl:flex-nowrap">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Client ou N°…" aria-label="Rechercher un client ou un numéro"
                className="h-12 w-full bg-transparent pl-10 pr-2 text-base outline-none placeholder:text-muted-foreground focus-visible:bg-muted/40 @3xl:text-sm" />
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" aria-label={`Type de document : ${active === "all" ? "tous les documents" : activeName}`} className="h-12 max-w-[11.5rem] shrink-0 gap-1.5 rounded-none px-3 font-normal @3xl:max-w-none">
                  <span className="truncate">{activeName}</span><ChevronDown className="size-4 text-muted-foreground" aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-64 pointer-coarse:[&_[role=menuitemradio]]:py-2.5">
                <DropdownMenuRadioGroup value={active} onValueChange={setActive}>
                  {tabs.map((tab) => (
                    <DropdownMenuRadioItem key={tab.id} value={tab.id} aria-label={tab.id === "all" ? `Tous les documents, ${tab.count}` : undefined}>
                      {tab.name}<span className="ml-auto pl-4 text-xs tabular-nums text-muted-foreground">{tab.count}</span>
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <div role="group" aria-label="Filtrer par signature" className="flex w-full gap-1 border-t px-2 py-1 @3xl:w-auto @3xl:border-t-0">
              {statuses.map((item) => (
                <button key={item.id} type="button" aria-pressed={status === item.id} onClick={() => setStatus(item.id)}
                  className={cn("flex-1 whitespace-nowrap rounded-full px-3 py-1.5 text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:py-2.5 motion-reduce:transition-none @3xl:flex-none",
                    status === item.id && "bg-muted font-medium text-foreground")}>
                  {item.name} <span className="text-xs tabular-nums opacity-60">{item.count}</span>
                </button>
              ))}
            </div>
          </div>

          {!visible.length && <p className="px-3 py-12 text-center text-sm text-muted-foreground">{empty}</p>}

          {/* As the width shrinks: first the date and author go, then the client moves under the document. */}
          <div role="table" aria-label="Documents" className={cn(!visible.length && "hidden")}>
            <div role="rowgroup">
              <div role="row" className={cn(COLUMNS, "border-b bg-muted/30 py-2 text-xs text-muted-foreground")}>
                <span role="columnheader"><span className="@3xl:hidden">Document</span><span className="hidden @3xl:inline">Type et N°</span></span>
                <span role="columnheader" className="hidden @3xl:block">Client et bien</span>
                <span role="columnheader" className="hidden @5xl:block">{own ? "Date" : "Date, fait par"}</span>
                <span role="columnheader" className="hidden @3xl:block">État</span>
                <span role="columnheader"><span className="sr-only">Actions</span></span>
              </div>
            </div>
            <ul role="rowgroup" className="divide-y">
              {visible.map((row) => (
                <li key={row.id} role="row" className={cn(COLUMNS, "py-2.5 transition-colors hover:bg-muted/30 @3xl:py-3")}>
                  <div role="cell" className="min-w-0">
                    <p className="text-sm font-medium leading-snug">{row.templateName}{row.number && <span className="whitespace-nowrap font-normal text-muted-foreground"> {row.number}</span>}</p>
                    <p className="truncate text-xs text-muted-foreground @3xl:hidden">{client(row)}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 @3xl:hidden">
                      <SignedBadge row={row} />
                      {row.mandateEnd && row.mandateEnd.state !== "renewed" && endColor(row) && <span className={cn("text-xs", endColor(row))}>{row.mandateEnd.label}</span>}
                    </div>
                    {row.mandateEnd && <p className={cn("hidden text-xs text-muted-foreground @3xl:block", endColor(row))}>{row.mandateEnd.label}</p>}
                  </div>
                  <div role="cell" className="hidden min-w-0 @3xl:block">
                    <p className="truncate text-sm">{client(row)}</p>
                    {row.listingLabel && <p className="truncate text-xs text-muted-foreground" title={row.listingLabel}>{row.listingLabel}</p>}
                  </div>
                  <div role="cell" className="hidden min-w-0 text-xs text-muted-foreground @5xl:block">
                    <p>{dateFormat.format(new Date(row.createdAt))}</p>
                    {!own && row.createdByName && <p className="truncate">{row.createdByName}</p>}
                  </div>
                  <div role="cell" className="hidden @3xl:block"><SignedBadge row={row} /></div>
                  <div role="cell">{actions(row)}</div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {adding && <SignedPageDialog key={adding.id} row={adding} onClose={() => setAdding(null)} onSaved={() => router.refresh()} />}
      {editing && editedTemplate && (
        <DocumentGenerationForm key={editing.id} template={editedTemplate} open editing={editing}
          onOpenChange={(open) => { if (!open) setEditing(null); }} onSaved={() => router.refresh()} />
      )}
    </>
  );
}

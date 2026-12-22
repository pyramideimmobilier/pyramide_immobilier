"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useDropzone } from "react-dropzone";
import { ArrowLeft, ArrowRight, CircleCheck, Crop, FileUp, Loader2, Plus, RotateCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { docxPages } from "@/lib/documents/print-docx";
import { finalPdf, readSignedPages, SignedPageError, toA4 } from "@/lib/documents/signed-pages";
import type { Corners } from "@/lib/documents/photo-scan";
import type { GeneratedDocumentRow } from "@/lib/actions/document.action";

// Only needed for a photo: a PDF from the printer is already clean.
const PhotoCorners = dynamic(() => import("./PhotoCorners").then((module) => module.PhotoCorners), { ssr: false });

const ACCEPT = { "image/jpeg": [".jpg", ".jpeg"], "image/png": [".png"], "image/webp": [".webp"], "image/heic": [".heic"], "image/heif": [".heif"], "application/pdf": [".pdf"] };
/** One signed page: as read, the quarter turns asked, and what it gives on an A4 sheet. */
type Scan = { key: number; page: HTMLCanvasElement; turns: number; image: string; photo?: HTMLCanvasElement; corners?: Corners };
type Step = "choose" | "preparing" | "corners" | "check" | "saving" | "done";

async function loadPages(id: string) {
  const response = await fetch(`/api/documents/${id}`);
  if (!response.ok) throw new SignedPageError("Ce document ne s’ouvre pas. Actualisez la page et réessayez.");
  return { version: response.headers.get("x-document-version") ?? "0", images: await docxPages(await response.blob()) };
}

/** « Ajouter » (or, for the gérant, « Remplacer la page signée »): drop the signed last page (or several pages), look at the final document, save it. */
export function SignedPageDialog({ row, onClose, onSaved }: { row: GeneratedDocumentRow; onClose: () => void; onSaved: () => void }) {
  // Fixed when the window opens: the list is refreshed behind it once saved.
  const [replacing] = useState(Boolean(row.signedAt));
  const [step, setStep] = useState<Step>("choose");
  const [error, setError] = useState("");
  const [original, setOriginal] = useState<string[]>([]);
  const [scans, setScans] = useState<Scan[]>([]);
  /** Photos whose corners are still to be checked, one after another, and how many there were. */
  const [queue, setQueue] = useState<{ keys: number[]; total: number }>({ keys: [], total: 0 });
  const nextKey = useRef(0);
  const signedPage = useRef<HTMLElement>(null);

  // The bon de visite is signed on every page: the agency on the first, the visitor on the second.
  const everyPage = row.templateId === "bon-visite";

  // The document is laid out as soon as the window opens, so it is ready when the page is chosen.
  const pages = useRef<ReturnType<typeof loadPages> | null>(null);
  const version = useRef("0");
  const preparePages = () => {
    pages.current ??= loadPages(row.id).catch((reason) => { pages.current = null; throw reason; });
    return pages.current;
  };
  useEffect(() => { preparePages().catch(() => undefined); /* shown once a file is chosen */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Shows the corners of these photos, then the final document. */
  const adjust = (keys: number[]) => {
    setError("");
    setQueue({ keys, total: keys.length });
    setStep(keys.length ? "corners" : "check");
  };
  const adjusted = scans.find((scan) => scan.key === queue.keys[0]);

  /** Adds the pages chosen after those already there. */
  const choose = async (files: File[]) => {
    const before = step === "check" ? scans : [];
    setError("");
    setStep("preparing");
    try {
      const { version: loaded, images: documentPages } = await preparePages();
      version.current = loaded;
      const read = await readSignedPages(files, documentPages.length - before.length, documentPages.length);
      setOriginal(documentPages);
      const added = read.map(({ page, photo }): Scan => ({ key: nextKey.current++, page, turns: 0, ...(photo ? { photo: page, image: "" } : { image: toA4(page, 0) }) }));
      setScans([...before, ...added]);
      adjust(added.filter((scan) => scan.photo).map((scan) => scan.key));
    } catch (reason) {
      setError(reason instanceof SignedPageError ? reason.message : "Le document n’a pas pu être préparé. Réessayez.");
      setStep(before.length ? "check" : "choose");
    }
  };

  const turn = (key: number) => setScans((all) => all.map((scan) => {
    if (scan.key !== key) return scan;
    const turns = (scan.turns + 1) % 4;
    return { ...scan, turns, image: toA4(scan.page, turns) };
  }));
  const move = (index: number, by: 1 | -1) => setScans((all) => {
    const next = [...all];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    return next;
  });

  const save = async () => {
    setError("");
    setStep("saving");
    try {
      const response = await fetch(`/api/documents/${row.id}/signed`, {
        method: "PUT", headers: { "Content-Type": "application/pdf", "X-Document-Version": version.current, ...(replacing ? { "X-Replace": "1" } : {}) }, body: await finalPdf(original, scans),
      });
      if (!response.ok) throw new SignedPageError((await response.json().catch(() => null))?.error ?? "Le document n’a pas été enregistré. Réessayez.");
      setStep("done");
      onSaved();
    } catch (reason) {
      setError(reason instanceof SignedPageError ? reason.message : "Pas de connexion. Vérifiez Internet et réessayez.");
      setStep("check");
    }
  };

  // Pages can also be dropped on the preview while the document has room for them.
  const room = original.length - scans.length;
  const { getRootProps, getInputProps, isDragActive, open: openFiles } = useDropzone({
    accept: ACCEPT, multiple: true, disabled: !(step === "choose" || (step === "check" && room > 0)),
    noClick: step !== "choose", noKeyboard: step !== "choose",
    onDropAccepted: (files) => void choose(files),
    onDropRejected: () => setError("Choisissez des photos ou un PDF."),
  });

  useEffect(() => {
    if (step === "check") signedPage.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [step]);

  const position = queue.total - queue.keys.length + 1;
  const subject = [row.templateName, row.number && `N° ${row.number}`].filter(Boolean).join(" ");
  const kept = original.slice(0, room);
  const busy = step === "saving";

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className={cn("max-h-[92dvh] grid-cols-[minmax(0,1fr)] overflow-y-auto p-4 sm:p-6", (step === "check" || busy) && "sm:max-w-3xl")}>
        <DialogHeader className="pr-6 text-left">
          <DialogTitle className="leading-snug">{subject}</DialogTitle>
          <DialogDescription>
            {step === "corners" ? `${queue.total > 1 ? `Photo ${position} sur ${queue.total}. ` : ""}Vérifiez les 4 coins de la feuille.` : step === "check" || busy ? "Vérifiez le document final, puis enregistrez." : step === "done" ? row.clientName : replacing ? (everyPage ? "Les nouvelles pages remplaceront celles déjà ajoutées." : "La nouvelle page remplacera celle déjà ajoutée.") : row.clientName || "Ajoutez la page signée et cachetée."}
          </DialogDescription>
        </DialogHeader>

        {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

        {step === "choose" && (
          <div {...getRootProps({ role: "button", "aria-label": everyPage ? "Choisir les pages signées" : "Choisir la dernière page signée" })}
            className={cn("flex min-h-60 cursor-pointer flex-col items-center justify-center gap-4 rounded-xl border-2 border-dashed p-6 text-center outline-none transition-colors hover:border-primary hover:bg-primary/5 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
              isDragActive && "border-primary bg-primary/10")}>
            <input {...getInputProps()} />
            <span className="rounded-full bg-primary/10 p-4"><FileUp className="size-8 text-primary" aria-hidden /></span>
            <span className="text-base font-medium">
              {isDragActive ? "Déposez ici" : <>
                <span className="pointer-coarse:hidden">{everyPage ? "Glissez les 2 pages signées ici, ou cliquez pour les choisir" : "Glissez la dernière page signée ici, ou cliquez pour la choisir"}</span>
                <span className="hidden pointer-coarse:inline">{everyPage ? "Touchez ici pour ajouter les 2 pages signées" : "Touchez ici pour ajouter la dernière page signée"}</span>
              </>}
            </span>
            <span className="text-sm text-muted-foreground">{everyPage ? "Photos ou PDF" : "Photo ou PDF"}</span>
          </div>
        )}

        {step === "corners" && adjusted?.photo && (
          <PhotoCorners key={adjusted.key} photo={adjusted.photo} corners={adjusted.corners} onDone={(result) => {
            setScans((all) => all.map((scan) => scan.key === adjusted.key ? { ...scan, ...result, corners: result.corners, turns: 0, image: toA4(result.page, 0) } : scan));
            const keys = queue.keys.slice(1);
            setQueue({ ...queue, keys });
            if (!keys.length) setStep("check");
          }} />
        )}

        {step === "preparing" && (
          <div role="status" className="flex min-h-60 flex-col items-center justify-center gap-4 rounded-xl border text-center">
            <Loader2 className="size-8 animate-spin text-primary" aria-hidden />
            <span className="text-base font-medium">Préparation du document…</span>
          </div>
        )}

        {(step === "check" || busy) && (
          <>
            <div {...getRootProps({ role: undefined, tabIndex: 0, "aria-label": "Pages du document final" })}
              className={cn("flex snap-x gap-4 overflow-x-auto rounded-xl bg-muted/60 p-4", isDragActive && "ring-2 ring-primary")}>
              <input {...getInputProps()} />
              {kept.map((image, index) => (
                <figure key={`page-${index}`} className="mx-auto w-[min(70vw,17rem)] shrink-0 snap-center space-y-2 sm:w-[clamp(14.5rem,36dvh,18rem)]">
                  {/* eslint-disable-next-line @next/next/no-img-element -- page drawn in the browser */}
                  <img src={image} alt={`Page ${index + 1}`} className="aspect-[210/297] w-full rounded-md border bg-white shadow-sm" />
                  <figcaption className="flex h-9 items-center justify-center text-xs text-muted-foreground">Page {index + 1}</figcaption>
                </figure>
              ))}
              {scans.map((scan, index) => {
                const number = kept.length + index + 1;
                return (
                  <figure key={scan.key} ref={index === 0 ? signedPage : undefined} className="mx-auto w-[min(70vw,17rem)] shrink-0 snap-center space-y-2 sm:w-[clamp(14.5rem,36dvh,18rem)]">
                    {/* eslint-disable-next-line @next/next/no-img-element -- page drawn in the browser */}
                    <img src={scan.image} alt={`Page ${number}, signée`} className="aspect-[210/297] w-full rounded-md border bg-white shadow-sm ring-2 ring-green-600 dark:ring-green-500" />
                    <figcaption className="flex h-9 items-center justify-center text-xs font-medium text-green-700 dark:text-green-400">
                      {scans.length > 1 && <PageButton label={`Avancer la page ${number}`} disabled={busy || index === 0} onClick={() => move(index, -1)}><ArrowLeft /></PageButton>}
                      <span className="whitespace-nowrap px-1">Page {number} · signée</span>
                      {scans.length > 1 && <PageButton label={`Reculer la page ${number}`} disabled={busy || index === scans.length - 1} onClick={() => move(index, 1)}><ArrowRight /></PageButton>}
                      {scan.photo && <PageButton label={`Ajuster les coins de la page ${number}`} disabled={busy} onClick={() => adjust([scan.key])}><Crop /></PageButton>}
                      <PageButton label={`Tourner la page ${number}`} disabled={busy} onClick={() => turn(scan.key)}><RotateCw /></PageButton>
                      {scans.length > 1 && <PageButton label={`Retirer la page ${number}`} disabled={busy} onClick={() => { setError(""); setScans((all) => all.filter((item) => item.key !== scan.key)); }}><X /></PageButton>}
                    </figcaption>
                  </figure>
                );
              })}
            </div>
            {everyPage && kept.length > 0 && (
              <p role="status" className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
                {kept.length === 1 ? "La page 1 restera sans signature." : `Les pages 1 à ${kept.length} resteront sans signature.`} Vous pouvez l’ajouter, ou enregistrer ainsi.
              </p>
            )}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Button className="h-11 sm:order-3 sm:h-9" onClick={() => void save()} disabled={busy}>
                {busy && <Loader2 className="size-4 animate-spin" />}{busy ? "Enregistrement…" : "Enregistrer"}
              </Button>
              {everyPage && kept.length > 0 && <Button variant="outline" className="h-11 sm:order-1 sm:mr-auto sm:h-9" onClick={openFiles} disabled={busy}><Plus className="size-4" />Ajouter une page</Button>}
              <Button variant="outline" className="h-11 sm:order-2 sm:ml-auto sm:h-9" onClick={() => { setError(""); setScans([]); setStep("choose"); }} disabled={busy}>{scans.length > 1 ? "Changer les pages" : "Changer la page"}</Button>
            </div>
          </>
        )}

        {step === "done" && (
          <div role="status" className="flex flex-col items-center gap-5 py-6 text-center animate-in fade-in-0 motion-reduce:animate-none">
            <CircleCheck className="size-14 text-green-600 dark:text-green-500" aria-hidden />
            <p className="text-lg font-semibold">Document signé enregistré</p>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              <Button asChild className="h-11 sm:h-9"><a href={`/api/documents/${row.id}?version=signee`} target="_blank" rel="noopener">Ouvrir le document</a></Button>
              <Button variant="outline" className="h-11 sm:h-9" onClick={onClose}>Fermer</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function PageButton({ label, ...props }: { label: string } & Omit<React.ComponentProps<typeof Button>, "size" | "variant">) {
  return <Button type="button" variant="ghost" size="icon" className="size-9 text-foreground sm:size-8" aria-label={label} title={label} {...props} />;
}

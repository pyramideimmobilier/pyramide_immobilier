"use client";

import { useEffect, useRef, useState } from "react";
import { useDropzone } from "react-dropzone";
import { CircleCheck, FileUp, Loader2, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { docxPages } from "@/lib/documents/print-docx";
import { finalPdf, readSignedPages, SignedPageError, toA4 } from "@/lib/documents/signed-pages";
import type { GeneratedDocumentRow } from "@/lib/actions/document.action";

const ACCEPT = { "image/jpeg": [".jpg", ".jpeg"], "image/png": [".png"], "image/webp": [".webp"], "image/heic": [".heic"], "image/heif": [".heif"], "application/pdf": [".pdf"] };
type Step = "choose" | "preparing" | "check" | "saving" | "done";

async function loadPages(id: string) {
  const response = await fetch(`/api/documents/${id}`);
  if (!response.ok) throw new SignedPageError("Ce document ne s’ouvre pas. Actualisez la page et réessayez.");
  return { version: response.headers.get("x-document-version") ?? "0", images: await docxPages(await response.blob()) };
}

/** « Ajouter » (or, for the gérant, « Remplacer la page signée »): drop the signed last page, look at the final document, save it. */
export function SignedPageDialog({ row, onClose, onSaved }: { row: GeneratedDocumentRow; onClose: () => void; onSaved: () => void }) {
  // Fixed when the window opens: the list is refreshed behind it once saved.
  const [replacing] = useState(Boolean(row.signedAt));
  const [step, setStep] = useState<Step>("choose");
  const [error, setError] = useState("");
  const [original, setOriginal] = useState<string[]>([]);
  const [scans, setScans] = useState<HTMLCanvasElement[]>([]);
  const [turns, setTurns] = useState(0);
  const [signedImages, setSignedImages] = useState<string[]>([]);
  const signedPage = useRef<HTMLElement>(null);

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

  const choose = async (file: File) => {
    setError("");
    setStep("preparing");
    try {
      const { version: loaded, images: documentPages } = await preparePages();
      version.current = loaded;
      const read = await readSignedPages(file, documentPages.length);
      setOriginal(documentPages);
      setScans(read);
      setTurns(0);
      setSignedImages(read.map((scan) => toA4(scan, 0)));
      setStep("check");
    } catch (reason) {
      setError(reason instanceof SignedPageError ? reason.message : "Le document n’a pas pu être préparé. Réessayez.");
      setStep("choose");
    }
  };

  const turn = () => {
    const next = (turns + 1) % 4;
    setTurns(next);
    setSignedImages(scans.map((scan) => toA4(scan, next)));
  };

  const save = async () => {
    setError("");
    setStep("saving");
    try {
      const response = await fetch(`/api/documents/${row.id}/signed`, {
        method: "PUT", headers: { "Content-Type": "application/pdf", "X-Document-Version": version.current, ...(replacing ? { "X-Replace": "1" } : {}) }, body: await finalPdf(original, scans, turns),
      });
      if (!response.ok) throw new SignedPageError((await response.json().catch(() => null))?.error ?? "Le document n’a pas été enregistré. Réessayez.");
      setStep("done");
      onSaved();
    } catch (reason) {
      setError(reason instanceof SignedPageError ? reason.message : "Pas de connexion. Vérifiez Internet et réessayez.");
      setStep("check");
    }
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: ACCEPT, multiple: false, disabled: step !== "choose",
    onDropAccepted: ([file]) => void choose(file),
    onDropRejected: (files) => setError(files.length > 1 ? "Choisissez un seul fichier." : "Choisissez une photo ou un PDF."),
  });

  useEffect(() => {
    if (step === "check") signedPage.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [step]);

  const subject = [row.templateName, row.number && `N° ${row.number}`].filter(Boolean).join(" ");
  const kept = original.slice(0, original.length - scans.length);
  const busy = step === "saving";

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className={cn("max-h-[92dvh] grid-cols-[minmax(0,1fr)] overflow-y-auto p-4 sm:p-6", (step === "check" || busy) && "sm:max-w-3xl")}>
        <DialogHeader className="pr-6 text-left">
          <DialogTitle className="leading-snug">{subject}</DialogTitle>
          <DialogDescription>
            {step === "check" || busy ? "Vérifiez le document final, puis enregistrez." : step === "done" ? row.clientName : replacing ? "La nouvelle page remplacera celle déjà ajoutée." : row.clientName || "Ajoutez la page signée et cachetée."}
          </DialogDescription>
        </DialogHeader>

        {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

        {step === "choose" && (
          <div {...getRootProps({ role: "button", "aria-label": "Choisir la dernière page signée" })}
            className={cn("flex min-h-60 cursor-pointer flex-col items-center justify-center gap-4 rounded-xl border-2 border-dashed p-6 text-center outline-none transition-colors hover:border-primary hover:bg-primary/5 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
              isDragActive && "border-primary bg-primary/10")}>
            <input {...getInputProps()} />
            <span className="rounded-full bg-primary/10 p-4"><FileUp className="size-8 text-primary" aria-hidden /></span>
            <span className="text-base font-medium">
              {isDragActive ? "Déposez la page ici" : <>
                <span className="pointer-coarse:hidden">Glissez la dernière page signée ici, ou cliquez pour la choisir</span>
                <span className="hidden pointer-coarse:inline">Touchez ici pour ajouter la dernière page signée</span>
              </>}
            </span>
            <span className="text-sm text-muted-foreground">Photo ou PDF</span>
          </div>
        )}

        {step === "preparing" && (
          <div role="status" className="flex min-h-60 flex-col items-center justify-center gap-4 rounded-xl border text-center">
            <Loader2 className="size-8 animate-spin text-primary" aria-hidden />
            <span className="text-base font-medium">Préparation du document…</span>
          </div>
        )}

        {(step === "check" || busy) && (
          <>
            <div className="flex snap-x gap-4 overflow-x-auto rounded-xl bg-muted/60 p-4" tabIndex={0} aria-label="Pages du document final">
              {[...kept, ...signedImages].map((image, index) => {
                const signed = index >= kept.length;
                return (
                  <figure key={index} ref={signed && index === kept.length ? signedPage : undefined} className="mx-auto w-[min(70vw,17rem)] shrink-0 snap-center space-y-2 sm:w-72">
                    {/* eslint-disable-next-line @next/next/no-img-element -- page drawn in the browser */}
                    <img src={image} alt={signed ? `Page ${index + 1}, signée` : `Page ${index + 1}`}
                      className={cn("aspect-[210/297] w-full rounded-md border bg-white shadow-sm", signed && "ring-2 ring-green-600 dark:ring-green-500")} />
                    <figcaption className={cn("text-center text-xs text-muted-foreground", signed && "font-medium text-green-700 dark:text-green-400")}>
                      Page {index + 1}{signed && " · signée"}
                    </figcaption>
                  </figure>
                );
              })}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Button className="h-11 sm:order-3 sm:h-9" onClick={() => void save()} disabled={busy}>
                {busy && <Loader2 className="size-4 animate-spin" />}{busy ? "Enregistrement…" : "Enregistrer"}
              </Button>
              <Button variant="ghost" className="h-11 sm:order-1 sm:mr-auto sm:h-9" onClick={turn} disabled={busy}><RotateCw className="size-4" />Tourner la page</Button>
              <Button variant="outline" className="h-11 sm:order-2 sm:h-9" onClick={() => { setError(""); setStep("choose"); }} disabled={busy}>Changer la page</Button>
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

"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ExternalLink, FileText, IdCard, Loader2, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { uploadDocument } from "@/components/listing/ListingDocumentUpload";
import {
  addClientIdentityDocuments,
  removeClientIdentityDocument,
} from "@/lib/actions/client.action";

type IdentityDocument = NonNullable<Client["identityDocuments"]>[number];

// Photos taken on the phone (camera opens on mobile) or a scanned PDF.
const ACCEPTED_TYPES = "image/*,application/pdf,.pdf";

function formatUploadDate(date?: string | Date) {
  if (!date) return null;
  return new Intl.DateTimeFormat("fr-DZ", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(date));
}

/** The client's pièce d'identité: recto, verso, passeport... */
export function ClientIdentityDocuments({
  clientId,
  documents: initialDocuments = [],
}: {
  clientId: string;
  documents?: IdentityDocument[];
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [documents, setDocuments] = useState<IdentityDocument[]>(initialDocuments);
  const [uploading, setUploading] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  async function handleUpload(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    if (!files.length) return;
    setUploading(true);
    try {
      const uploaded = await Promise.all(
        files.map((file) => uploadDocument(file, `pyramide/clients/identity/${clientId}`))
      );
      const result = await addClientIdentityDocuments(clientId, uploaded);
      if (!result.success || !result.data) {
        toast.error("Erreur", { description: result.error?.message || "Impossible d'ajouter la pièce d'identité" });
        return;
      }
      setDocuments(result.data);
      toast.success(files.length > 1 ? `${files.length} fichiers ajoutés` : "Pièce d'identité ajoutée");
      router.refresh();
    } catch (error) {
      toast.error("Échec du téléchargement", {
        description: error instanceof Error ? error.message : "Impossible d'envoyer le fichier",
      });
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  async function handleRemove(document: IdentityDocument) {
    if (!document._id) return;
    if (!window.confirm("Supprimer ce fichier de la pièce d'identité ?")) return;
    setRemovingId(document._id);
    try {
      const result = await removeClientIdentityDocument(clientId, document._id);
      if (!result.success || !result.data) {
        toast.error("Erreur", { description: result.error?.message || "Impossible de supprimer le fichier" });
        return;
      }
      setDocuments(result.data);
      toast.success("Fichier supprimé");
      router.refresh();
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <IdCard className="h-4 w-4 text-muted-foreground" />
          <p className="text-sm font-medium">Pièce d’identité</p>
        </div>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPTED_TYPES}
          className="hidden"
          onChange={handleUpload}
          disabled={uploading}
        />
        <Button type="button" variant="outline" size="sm" onClick={() => inputRef.current?.click()} disabled={uploading}>
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          {uploading ? "Envoi..." : "Joindre une pièce d’identité"}
        </Button>
      </div>

      {documents.length === 0 ? (
        <div className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">
          Aucune pièce d’identité jointe. Ajoutez une photo ou un scan (recto et verso).
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {documents.map((document) => {
            const href = document.secureUrl ?? document.url;
            const isImage = document.resourceType === "image" && document.format !== "pdf";
            const id = document._id ?? document.publicId;
            return (
              <div key={id} className="overflow-hidden rounded-md border">
                <a href={href} target="_blank" rel="noopener noreferrer" className="block bg-muted">
                  {isImage ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={href} alt={document.originalFilename ?? "Pièce d'identité"} className="h-36 w-full object-contain" />
                  ) : (
                    <div className="flex h-36 items-center justify-center">
                      <FileText className="h-10 w-10 text-muted-foreground" />
                    </div>
                  )}
                </a>
                <div className="flex items-center justify-between gap-2 p-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{document.originalFilename ?? "Fichier"}</p>
                    <p className="text-xs text-muted-foreground">
                      {[document.format?.toUpperCase(), formatUploadDate(document.uploadedAt)].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button type="button" variant="ghost" size="icon" onClick={() => window.open(href, "_blank")} aria-label="Ouvrir">
                      <ExternalLink className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => handleRemove(document)}
                      disabled={!document._id || removingId === document._id}
                      aria-label="Supprimer"
                    >
                      {removingId === document._id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

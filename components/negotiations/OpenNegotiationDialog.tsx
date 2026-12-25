"use client";

import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";

import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatPriceAlgeria } from "@/lib/utils";
import {
  openNegotiation,
  type NegotiationListingOption,
} from "@/lib/actions/negotiation.action";

type BlockHoursChoice = "24" | "48" | "OTHER";

type NegotiationDocument = {
  publicId: string;
  url: string;
  secureUrl?: string;
  originalFilename?: string;
  format?: string;
  resourceType?: string;
  bytes?: number;
};

/** Open a negotiation on a listing for a client's demand. */
export function OpenNegotiationDialog({
  clientId,
  demandId,
  listings,
  open: dialogOpen,
  onOpenChange: setDialogOpen,
}: {
  clientId: string;
  demandId?: string;
  listings: NegotiationListingOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [listingId, setListingId] = useState("");
  const [listingSearch, setListingSearch] = useState("");
  const [blockHours, setBlockHours] = useState<BlockHoursChoice>("24");
  const [customBlockHours, setCustomBlockHours] = useState("72");
  const [notes, setNotes] = useState("");
  const [uploadingDocument, setUploadingDocument] = useState(false);
  const [uploadedDocument, setUploadedDocument] =
    useState<NegotiationDocument | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredListings = listings.filter((listing) => {
    const query = listingSearch.trim().toLowerCase();
    if (!query) return true;
    return [listing.referenceCode, listing.label]
      .filter(Boolean)
      .some((field) => field?.toLowerCase().includes(query));
  });

  const handleOpenNegotiation = async () => {
    if (!listingId) {
      toast.error("Erreur", {
        description: "Sélectionnez un bien pour ouvrir la négociation",
      });
      return;
    }

    const selectedBlockHours =
      blockHours === "OTHER" ? Number(customBlockHours) : Number(blockHours);

    if (
      !Number.isInteger(selectedBlockHours) ||
      selectedBlockHours < 24 ||
      selectedBlockHours > 2160
    ) {
      toast.error("Durée invalide", {
        description: "Choisissez une durée entre 24h et 2160h.",
      });
      return;
    }

    setLoading(true);
    const result = await openNegotiation({
      clientId,
      demandId,
      listingId,
      blockHours: selectedBlockHours,
      notes,
      document: uploadedDocument ?? undefined,
    });
    setLoading(false);

    if (!result.success) {
      toast.error("Erreur", {
        description: result.error?.message,
      });
      return;
    }

    toast.success("Négociation ouverte", {
      description: `Bien sélectionné: ${
        listings.find((l) => l.value === listingId)?.label || listingId
      }`,
    });
    setDialogOpen(false);
    setListingId("");
    setBlockHours("24");
    setCustomBlockHours("72");
    setNotes("");
    setUploadedDocument(null);
    router.refresh();
  };

  const handleDocumentUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET) {
      toast.error("Configuration Cloudinary manquante");
      return;
    }

    if (!process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME) {
      toast.error("Configuration Cloudinary manquante");
      return;
    }

    setUploadingDocument(true);
    setUploadedDocument(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append(
        "upload_preset",
        process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET
      );
      formData.append("folder", "pyramide/negotiations");

      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME}/upload`,
        {
          method: "POST",
          body: formData,
        }
      );

      if (!response.ok) {
        const errorData = await response.json().catch(() => null);
        throw new Error(
          errorData?.error?.message ||
            "Erreur lors du téléchargement du document"
        );
      }

      const result = await response.json();
      setUploadedDocument({
        publicId: result.public_id,
        url: result.url,
        secureUrl: result.secure_url,
        originalFilename: result.original_filename ?? file.name,
        format: result.format,
        resourceType: result.resource_type,
        bytes: result.bytes,
      });
      toast.success("Document téléchargé");
    } catch (error) {
      toast.error("Échec du téléchargement", {
        description:
          error instanceof Error
            ? error.message
            : "Erreur lors de l'upload",
      });
    } finally {
      setUploadingDocument(false);
    }
  };

  return (
  <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Ouvrir une négociation</DialogTitle>
        <DialogDescription>
          Sélectionnez un bien et configurez les paramètres de la
          négociation
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="listing">Bien immobilier</Label>
          <Select value={listingId} onValueChange={setListingId}>
            <SelectTrigger id="listing">
              <SelectValue placeholder="Sélectionner un bien" />
            </SelectTrigger>
            <SelectContent>
              <div className="p-3">
                <Input
                  id="listingSearch"
                  placeholder="Référence ou titre du bien"
                  value={listingSearch}
                  onChange={(e) => setListingSearch(e.target.value)}
                  className="mb-2"
                />
              </div>
              {filteredListings.length > 0 ? (
                filteredListings.map((listing) => (
                  <SelectItem key={listing.value} value={listing.value}>
                    <div className="flex flex-col">
                      <span className="font-medium">{listing.label}</span>
                      {listing.price && (
                        <span className="text-xs text-muted-foreground">
                          {formatPriceAlgeria(listing.price)}
                        </span>
                      )}
                    </div>
                  </SelectItem>
                ))
              ) : (
                <div className="px-2 py-1.5 text-sm text-muted-foreground">
                  Aucun bien correspondant
                </div>
              )}
            </SelectContent>
          </Select>
          {(!listings || listings.length === 0) && (
            <p className="text-xs text-amber-600">
              ⚠️ Aucun bien disponible pour cette négociation. Vérifiez que
              vous avez des biens qui ne sont pas archivés ou vendus.
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="blockHours">Blocage (heures)</Label>
          <Select
            value={blockHours}
            onValueChange={(v) => setBlockHours(v as BlockHoursChoice)}
          >
            <SelectTrigger id="blockHours">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="24">24 heures</SelectItem>
              <SelectItem value="48">48 heures</SelectItem>
              <SelectItem value="OTHER">Autre</SelectItem>
            </SelectContent>
          </Select>
          {blockHours === "OTHER" && (
            <Input
              type="number"
              min={24}
              max={2160}
              step={1}
              value={customBlockHours}
              onChange={(e) => setCustomBlockHours(e.target.value)}
              placeholder="Durée en heures"
            />
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="notes">Notes</Label>
          <Textarea
            id="notes"
            placeholder="Ajouter des notes..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="min-h-24"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="document">Document (optionnel)</Label>
          <input
            ref={fileInputRef}
            id="document"
            type="file"
            className="hidden"
            onChange={handleDocumentUpload}
            disabled={uploadingDocument}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploadingDocument}
          >
            {uploadingDocument ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Upload...
              </>
            ) : (
              "Importer un document"
            )}
          </Button>
          {uploadedDocument && (
            <p className="text-sm text-green-600">
              ✓ {uploadedDocument.originalFilename}
            </p>
          )}
        </div>
      </div>

      <DialogFooter>
        <Button
          variant="outline"
          onClick={() => setDialogOpen(false)}
          disabled={loading}
        >
          Annuler
        </Button>
        <Button
          onClick={handleOpenNegotiation}
          disabled={
            loading || !listingId || !listings || listings.length === 0
          }
        >
          {loading ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Ouverture...
            </>
          ) : (
            "Ouvrir la négociation"
          )}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
  );
}

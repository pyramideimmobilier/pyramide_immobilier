"use client";

import { useRouter } from "next/navigation";
import { Circle, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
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
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { updateClientQualification } from "@/lib/actions/client.action";
import { CLIENT_STATES, toClientState, type ClientState } from "@/constants/demands";

/**
 * The client's own state: Nouveau, Qualifié, Non pertinent (administrator),
 * Archivé (an archive request, or a direct archive for the administrator).
 * The temperature and the negotiation belong to each demand.
 */
export default function ClientStateSelect({
  clientId,
  qualificationStatus,
  canUseRestrictedStatuses = false,
  canArchiveDirectly = false,
}: {
  clientId: string;
  qualificationStatus?: string;
  canUseRestrictedStatuses?: boolean;
  canArchiveDirectly?: boolean;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [archiveDialogOpen, setArchiveDialogOpen] = useState(false);
  const [archiveReason, setArchiveReason] = useState("");
  const current = toClientState(qualificationStatus);
  const currentOption = CLIENT_STATES.find((s) => s.value === current)!;
  const archiveReasonId = `archiveReason-${clientId}`;
  const options = CLIENT_STATES.filter((s) => canUseRestrictedStatuses || s.value !== "NOT_RELEVANT" || current === "NOT_RELEVANT");

  const handleChange = async (next: ClientState) => {
    if (next === current) return;
    if (next === "ARCHIVED") {
      setArchiveDialogOpen(true);
      return;
    }
    setLoading(true);
    const result = await updateClientQualification(clientId, next);
    setLoading(false);
    if (!result.success) {
      toast.error("Erreur", { description: result.error?.message as string });
      return;
    }
    toast.success("État du client mis à jour");
    router.refresh();
  };

  const handleArchiveClient = async () => {
    const trimmedReason = archiveReason.trim();
    if (!canArchiveDirectly && trimmedReason.length < 5) {
      toast.error("Raison requise", {
        description: "La raison doit contenir au moins 5 caractères.",
      });
      return;
    }

    setLoading(true);
    const result = await updateClientQualification(
      clientId,
      "ARCHIVED",
      canArchiveDirectly ? "Archivage direct par l’administrateur" : trimmedReason
    );
    setLoading(false);

    if (!result.success) {
      toast.error("Erreur", {
        description: result.error?.message as string,
      });
      return;
    }

    toast.success(
      result.status === 200 ? "Client archivé" : "Demande d'archivage envoyée"
    );
    setArchiveDialogOpen(false);
    setArchiveReason("");
    router.refresh();
  };

  return (
    <>
      <Select value={current} onValueChange={(v) => handleChange(v as ClientState)} disabled={loading}>
        <SelectTrigger
          className={cn("h-8 w-[140px] justify-between rounded-md px-2.5 text-xs font-medium", currentOption.className)}
        >
          <span className="flex min-w-0 items-center gap-1.5">
            {loading ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Circle className="size-3" aria-hidden="true" />}
            <span className="truncate">{currentOption.label}</span>
          </span>
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Dialog
        open={archiveDialogOpen}
        onOpenChange={(open) => {
          setArchiveDialogOpen(open);
          if (!open) setArchiveReason("");
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Archiver le client</DialogTitle>
            <DialogDescription>
              {canArchiveDirectly
                ? "Confirmez l’archivage de ce client. Il sera immédiatement retiré des clients actifs."
                : "Indiquez la raison de l’archivage. Le client restera actif jusqu’à validation."}
            </DialogDescription>
          </DialogHeader>

          {!canArchiveDirectly && <div className="space-y-2">
            <Label htmlFor={archiveReasonId}>Raison d&apos;archivage</Label>
            <Textarea
              id={archiveReasonId}
              value={archiveReason}
              onChange={(e) => setArchiveReason(e.target.value)}
              placeholder="Ex: demande non pertinente, client injoignable, dossier abandonné..."
              className="min-h-28"
              disabled={loading}
            />
          </div>}

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setArchiveDialogOpen(false)}
              disabled={loading}
            >
              Annuler
            </Button>
            <Button
              variant="destructive"
              onClick={handleArchiveClient}
              disabled={loading || (!canArchiveDirectly && archiveReason.trim().length < 5)}
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Envoi...
                </>
              ) : (
                canArchiveDirectly ? "Confirmer l’archivage" : "Envoyer la demande"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

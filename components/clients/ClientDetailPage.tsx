"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock3,
  Loader2,
  Plus,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogClose,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import ROUTES from "@/constants/routes";
import { getLeadSourceLabel } from "@/constants/values";
import { getClientState } from "@/constants/demands";
import { archiveClient, restoreClient } from "@/lib/actions/client.action";
import { cancelClientArchiveRequest } from "@/lib/actions/archiveRequest.action";
import type { ClientDealDoneSummary } from "@/lib/actions/negotiation.action";
import { SetBreadcrumbTitle } from "@/components/navigation/BreadcrumbTitleContext";
import ClientEditForm from "./ClientEditForm";
import { FastTrackButton } from "@/components/FastTrackButton";
import { FollowUpList } from "@/components/followUp/FollowUpList";
import { QuickFollowUpForm } from "@/components/followUp/QuickFollowUpForm";
import PhoneActionLink from "@/components/PhoneActionLink";

const TYPE_LABELS: Record<string, string> = {
  BUYER: "Acheteur",
  SELLER: "Vendeur",
  RENTER: "Loueur",
  INVESTOR: "Investisseur",
  INTERMEDIARY: "Courtier immobilier",
};




interface ClientDetailPageProps {
  client: Client;
  /** The client's demands, shown under the header. */
  demandsSlot?: React.ReactNode;
  followUps: FollowUp[];
  dealDone?: ClientDealDoneSummary | null;
  canArchiveDirectly?: boolean;
}

export default function ClientDetailPage({
  client,
  demandsSlot,
  followUps,
  dealDone,
  canArchiveDirectly = false,
}: ClientDetailPageProps) {
  const router = useRouter();
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiveReason, setArchiveReason] = useState("");
  const [isWorking, setIsWorking] = useState(false);

  const clientState = getClientState(client.qualificationStatus);
  const archiveReasonId = `archiveReason-${client._id}`;
  const archiveRequesterName = client.archiveRequestedBy
    ? [
        client.archiveRequestedBy.firstname,
        client.archiveRequestedBy.lastname,
      ]
        .filter(Boolean)
        .join(" ")
    : "";
  const dealDoneListingLabel = dealDone?.listing
    ? [dealDone.listing.referenceCode, dealDone.listing.title]
        .filter(Boolean)
        .join(" - ") || "Bien conclu"
    : "Bien conclu";
  const dealDoneListingAddress = dealDone?.listing?.location
    ? [
        dealDone.listing.location.address,
        dealDone.listing.location.district,
        dealDone.listing.location.city,
      ]
        .filter(Boolean)
        .join(", ")
    : "";
  const dealDoneHref = `${ROUTES.DEAL_DONE_NEGOTIATIONS}&clientId=${client._id}`;

  const handleArchive = async () => {
    const trimmedReason = archiveReason.trim();
    if (!canArchiveDirectly && trimmedReason.length < 5) {
      toast.error("Raison requise", {
        description: "La raison doit contenir au moins 5 caractères.",
      });
      return;
    }

    setIsWorking(true);
    const result = await archiveClient(
      client._id,
      canArchiveDirectly ? "Archivage direct par l’administrateur" : trimmedReason
    );
    setIsWorking(false);

    if (!result.success) {
      toast.error("Erreur", { description: result.error?.message });
      return;
    }

    toast.success(
      result.status === 200
        ? "Client archivé"
        : "Demande d'archivage envoyée",
      result.status === 200
        ? undefined
        : {
            description: `${client.firstName} ${client.lastName} attend une validation.`,
          }
    );
    setArchiveOpen(false);
    setArchiveReason("");
    router.refresh();
  };

  const handleRestore = async () => {
    setIsWorking(true);
    const result = await restoreClient(client._id);
    setIsWorking(false);

    if (!result.success) {
      toast.error("Erreur", { description: result.error?.message });
      return;
    }

    toast.success("Client restauré", {
      description: `${client.firstName} ${client.lastName} est actif à nouveau.`,
    });
    router.refresh();
  };

  const handleCancelArchiveRequest = async () => {
    setIsWorking(true);
    const result = await cancelClientArchiveRequest(client._id);
    setIsWorking(false);

    if (!result.success) {
      toast.error("Impossible d'annuler la demande", {
        description: result.error?.message,
      });
      return;
    }

    toast.success("Demande d'archivage annulée");
    router.refresh();
  };

  return (
    <section className="container py-6 space-y-6">
      <SetBreadcrumbTitle title={client.referenceCode} />
      {/* Back link */}
      <Link
        href={ROUTES.CLIENTS_DASHBOARD}
        className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        Retour aux clients
      </Link>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-2xl font-serif">
            {client.firstName} {client.lastName}
          </h1>
          <Badge variant="outline">{client.referenceCode}</Badge>
          <Badge>{client.profileKind === "BROKER" ? "Courtier immobilier" : TYPE_LABELS[client.type]}</Badge>
          <Badge variant="outline">Source : {getLeadSourceLabel(client.leadSource)}{client.leadSourceDetails ? ` · ${client.leadSourceDetails}` : ""}</Badge>
          <Badge variant="outline" className={clientState.className}>{clientState.label}</Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
        {client.phone && (
          <PhoneActionLink
            phone={client.phone}
            asButton
            followUp={{ clientId: client._id, name: [client.firstName, client.lastName].filter(Boolean).join(" ") || client.referenceCode }}
          />
        )}
        {!client.archived && <FastTrackButton entityType="CLIENT" entityId={client._id} active={client.isFastTrack} initialReason={client.fastTrackReason} />}
        {client.archived ? (
          <Button
            variant="outline"
            size="sm"
            onClick={handleRestore}
            disabled={isWorking}
          >
            {isWorking ? "En cours…" : "Restaurer"}
          </Button>
        ) : client.hasPendingArchiveRequest ? (
          <Button
            variant="outline"
            size="sm"
            className="border-amber-300 text-amber-800 hover:bg-amber-50 hover:text-amber-900 dark:border-amber-800 dark:text-amber-200"
            onClick={handleCancelArchiveRequest}
            disabled={
              isWorking || !client.canCancelPendingArchiveRequest
            }
          >
            {isWorking ? (
              <Loader2 className="mr-1.5 size-4 animate-spin" />
            ) : client.canCancelPendingArchiveRequest ? (
              <X className="mr-1.5 size-4" />
            ) : (
              <Clock3 className="mr-1.5 size-4" />
            )}
            {isWorking
              ? "Annulation…"
              : client.canCancelPendingArchiveRequest
                ? "Annuler la demande"
                : "Archivage en attente"}
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className="text-red-600 hover:text-red-700 hover:bg-red-50 border-red-200"
            onClick={() => setArchiveOpen(true)}
          >
            Archiver ce client
          </Button>
        )}
        </div>
      </div>

      {/* Archived banner */}
      {client.archived && (
        <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          <p>
            Ce client est actuellement archivé. Utilisez le bouton
            &quot;Restaurer&quot; pour le rendre actif.
          </p>
          {(client.archiveReason || archiveRequesterName) && (
            <div className="space-y-1 border-t border-amber-200 pt-2 dark:border-amber-900">
              {archiveRequesterName && (
                <p>
                  <span className="font-medium">Demande effectuée par :</span>{" "}
                  {archiveRequesterName}
                </p>
              )}
              {client.archiveReason && (
                <p className="whitespace-pre-wrap">
                  <span className="font-medium">Motif :</span>{" "}
                  {client.archiveReason}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {client.hasPendingArchiveRequest && !client.archived && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          <Clock3 className="size-4 shrink-0" aria-hidden="true" />
          La demande d&apos;archivage est en attente de validation.
        </div>
      )}

      {dealDone && (
        <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-green-950 shadow-sm dark:border-green-900/50 dark:bg-green-950/25 dark:text-green-50">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="success" className="gap-1">
                  <CheckCircle2 className="h-3 w-3" />
                  Deal done
                </Badge>
                <span className="text-sm font-medium">
                  Ce client est lié à un bien conclu.
                </span>
              </div>

              <div className="space-y-1 text-sm">
                <div className="inline-flex max-w-full items-center gap-1.5 font-medium">
                  <Building2 className="h-4 w-4 shrink-0" />
                  <span className="truncate">{dealDoneListingLabel}</span>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-green-800 dark:text-green-200">
                  {dealDoneListingAddress && (
                    <span>{dealDoneListingAddress}</span>
                  )}
                  {dealDone.closingDetails?.finalPrice !== undefined && (
                    <span>
                      {dealDone.closingDetails.finalPrice.toLocaleString(
                        "fr-DZ"
                      )}{" "}
                      DZD
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {dealDone.listing?._id && (
                <Button asChild variant="outline" className="bg-background">
                  <Link
                    href={ROUTES.LISTING_DETAIL_DASHBOARD(
                      dealDone.listing._id
                    )}
                  >
                    Voir le bien
                  </Link>
                </Button>
              )}
              <Button asChild variant="outline" className="bg-background">
                <Link href={dealDoneHref}>
                  Voir deals done
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      )}

      {demandsSlot}

      {/* Suivi: add in one step, then what is late, to do, and done */}
      <Card id="suivi" className="scroll-mt-20">
        <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
          <CardTitle>Suivi</CardTitle>
          <Button asChild variant="outline" size="sm" className="gap-1.5">
            <Link href={`${ROUTES.NEW_FOLLOWUP}?clientId=${client._id}`}>
              <Plus className="h-4 w-4" />
              Suivi détaillé / visite
            </Link>
          </Button>
        </CardHeader>
        <CardContent className="space-y-5">
          {!client.archived && <QuickFollowUpForm clientId={client._id} />}
          <FollowUpList
            followUps={followUps}
            showClient={false}
            showAgent
            historyLimit={8}
            emptyText="Aucun suivi pour ce client pour l’instant."
          />
        </CardContent>
      </Card>


      {/* Edit Form */}
      {client.documentIdentity && <Card>
        <CardHeader><CardTitle>Identité et documents</CardTitle></CardHeader>
        <CardContent><dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {[
            ["Adresse", client.address], ["Date de naissance", client.documentIdentity.birthDate],
            [client.documentIdentity.birthAbroad ? "Ville de naissance" : "Commune de naissance", client.documentIdentity.birthPlace || client.documentIdentity.commune],
            [client.documentIdentity.birthAbroad ? "Pays de naissance" : "Wilaya", client.documentIdentity.wilaya],
            ["N° de carte d’identité", client.documentIdentity.idNumber],
            ["Carte délivrée le", client.documentIdentity.idDate], ["Carte délivrée par", client.documentIdentity.idPlace],
          ].filter(([, value]) => value).map(([label, value]) => <div key={label}>
            <dt className="text-sm text-muted-foreground">{label}</dt><dd className="font-medium">{value}</dd>
          </div>)}
        </dl></CardContent>
      </Card>}

      <Card>
        <CardHeader>
          <CardTitle>Fiche client</CardTitle>
        </CardHeader>
        <CardContent>
          <ClientEditForm client={client} />
        </CardContent>
      </Card>

      {/* Archive confirmation dialog */}
      <Dialog
        open={archiveOpen}
        onOpenChange={(open) => {
          setArchiveOpen(open);
          if (!open) setArchiveReason("");
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Archiver le client</DialogTitle>
            <DialogDescription>
              {canArchiveDirectly ? "Confirmez l’archivage immédiat de " : "Cette action enverra une demande d’archivage pour "}
              <strong>{client.firstName} {client.lastName}</strong>
              {canArchiveDirectly ? "." : ". Le client restera actif jusqu’à validation."}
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
              disabled={isWorking}
            />
          </div>}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" disabled={isWorking}>
                Annuler
              </Button>
            </DialogClose>
            <Button
              variant="destructive"
              onClick={handleArchive}
              disabled={isWorking || (!canArchiveDirectly && archiveReason.trim().length < 5)}
            >
              {isWorking ? "En cours…" : canArchiveDirectly ? "Confirmer l’archivage" : "Envoyer la demande"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

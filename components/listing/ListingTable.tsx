"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  requestArchive,
  cancelListingArchiveRequest,
} from "@/lib/actions/archiveRequest.action";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  ArrowDownUp,
  ArrowUp,
  ArrowDown,
  Bed,
  Car,
  ChevronDown,
  FileText,
  Loader2,
  ShowerHead,
  Radio,
  MoreHorizontal,
  MapPin,
  Star,
} from "lucide-react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import Image from "next/image";
import {
  formatDate,
  formatPrice,
  formatPriceAlgeria,
  getGoogleMapsUrl,
} from "@/lib/utils";
import {
  toggleListingPublished,
  requestListingPublication,
  toggleListingValidation,
  approveListingWithoutReference,
  setListingNeutre,
} from "@/lib/actions/listings.action";
import { STATUS_COLORS } from "@/constants/values";
import { useState } from "react";
import { toast } from "sonner";
import ROUTES from "@/constants/routes";
import { getListingPotential } from "@/lib/listing-potential";
import ListingAgentSelect from "./ListingAgentSelect";

interface ListingTableProps {
  listings: Listing[];
  agents?: User[];
  canAssignAgent?: boolean;
  canPublish?: boolean;
  canRequestPublication?: boolean;
  currentUserId?: string;
  publicationReviewMode?: boolean;
  canArchiveDirectly?: boolean;
  /** Agents and the gérant may validate properties. */
  canValidate?: boolean;
}

type ValidationState = "validé" | "approuvé" | "neutre" | "archivé";

function getValidationState(listing: Listing): ValidationState {
  if (listing.archived) return "archivé";
  if (listing.validationStatus === "APPROVED") return "approuvé";
  if (listing.isValidated) return "validé";
  return "neutre";
}

function ValidationBadge({ state }: { state: ValidationState }) {
  if (state === "validé")
    return (
      <Badge variant="success" className="text-xs">
        Validé
      </Badge>
    );
  if (state === "approuvé")
    return (
      <Badge variant="blue" className="text-xs">
        Approuvé
      </Badge>
    );
  if (state === "archivé")
    return (
      <Badge variant="destructive" className="text-xs">
        Archivé
      </Badge>
    );
  return (
    <Badge variant="secondary" className="text-xs">
      Neutre
    </Badge>
  );
}

function hasNegotiationPipeline(listing: Listing) {
  return listing.pipelineStatus === "UNDER_NEGOTIATION";
}

function CommercialScoreBadge({ score }: { score?: number }) {
  if (score === undefined) {
    return (
      <Badge variant="outline" className="text-xs text-muted-foreground">
        Non noté
      </Badge>
    );
  }
  const className =
    score >= 8
      ? "border-emerald-300 bg-emerald-50 text-emerald-700"
      : score >= 5
        ? "border-amber-300 bg-amber-50 text-amber-700"
        : "border-red-300 bg-red-50 text-red-700";
  const label = getListingPotential(score).label;
  return (
    <Badge variant="outline" className={`gap-1 text-xs ${className}`}>
      <Star className="h-3 w-3" />
      {label}
    </Badge>
  );
}

export function ListingTable({
  listings,
  agents = [],
  canAssignAgent = false,
  canPublish = false,
  canRequestPublication = false,
  currentUserId,
  publicationReviewMode = false,
  canArchiveDirectly = false,
  canValidate = false,
}: ListingTableProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const currentSortBy = searchParams.get("sortBy");
  const currentSortOrder = searchParams.get("sortOrder") as
    | "asc"
    | "desc"
    | null;

  const handleSortByRef = () => {
    const params = new URLSearchParams(searchParams.toString());
    if (currentSortBy === "referenceCode") {
      params.set("sortOrder", currentSortOrder === "asc" ? "desc" : "asc");
    } else {
      params.set("sortBy", "referenceCode");
      params.set("sortOrder", "desc");
    }
    params.set("page", "1");
    router.push(`${pathname}?${params.toString()}`);
  };

  const handleSortByScore = () => {
    const params = new URLSearchParams(searchParams.toString());
    if (currentSortBy === "evaluation.finalScore") {
      params.set("sortOrder", currentSortOrder === "desc" ? "asc" : "desc");
    } else {
      params.set("sortBy", "evaluation.finalScore");
      params.set("sortOrder", "desc");
    }
    params.set("page", "1");
    router.push(`${pathname}?${params.toString()}`);
  };

  const RefSortIcon =
    currentSortBy === "referenceCode"
      ? currentSortOrder === "asc"
        ? ArrowUp
        : ArrowDown
      : ArrowDownUp;

  const [publishingStates, setPublishingStates] = useState<
    Record<string, boolean>
  >({});
  const [validatingStates, setValidatingStates] = useState<
    Record<string, boolean>
  >({});
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    listingId: string;
    currentStatus: boolean;
  } | null>(null);
  const [archiveReason, setArchiveReason] = useState("");
  const [archiveDialog, setArchiveDialog] = useState<{
    open: boolean;
    listingId: string;
  } | null>(null);

  const handleTogglePublish = async (
    listingId: string,
    currentStatus: boolean
  ) => {
    setPublishingStates((prev) => ({ ...prev, [listingId]: true }));
    const result = await toggleListingPublished(listingId, currentStatus);
    if (result.success) {
      toast.success(
        result.data?.isPublished
          ? "Annonce publiée avec succès"
          : "Annonce dépubliée avec succès"
      );
    } else {
      toast.error("Erreur lors de la modification du statut");
    }
    setPublishingStates((prev) => ({ ...prev, [listingId]: false }));
    setConfirmDialog(null);
  };

  const handleRequestPublication = async (listingId: string) => {
    setPublishingStates((prev) => ({ ...prev, [listingId]: true }));
    const result = await requestListingPublication(listingId);
    if (result.success) {
      toast.success("Annonce envoyée à l’administrateur pour publication");
      router.refresh();
    } else {
      toast.error(result.error?.message || "Impossible d’envoyer la demande");
    }
    setPublishingStates((prev) => ({ ...prev, [listingId]: false }));
  };

  const renderPublicationControl = (listing: Listing) => {
    // Publication is a downstream concern: an unqualified listing must first be
    // reviewed and validated before the team has to decide whether to publish it.
    if (!listing.isValidated || listing.validationStatus !== "VALIDATED") {
      return null;
    }

    if (canPublish) {
      if (publicationReviewMode) {
        return (
          <label className="flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5">
            <Checkbox
              checked={false}
              disabled={publishingStates[listing._id]}
              onCheckedChange={(checked) => {
                if (checked) openConfirmDialog(listing._id, false);
              }}
              aria-label="Confirmer la publication"
            />
            <span className="text-xs text-muted-foreground">Publier</span>
          </label>
        );
      }
      return (
        <div className="flex items-center gap-2 rounded-md border px-2.5 py-1.5">
          <Switch
            checked={listing.isPublished}
            onCheckedChange={() =>
              openConfirmDialog(listing._id, listing.isPublished)
            }
            disabled={publishingStates[listing._id]}
            aria-label={listing.isPublished ? "Dépublier" : "Publier"}
          />
          <span className="text-xs text-muted-foreground">
            {listing.isPublished
              ? "Publié"
              : listing.publicationRequested
                ? "À publier"
                : "Non publié"}
          </span>
        </div>
      );
    }

    if (
      canRequestPublication &&
      !listing.isPublished &&
      listing.agent?._id === currentUserId
    ) {
      return listing.publicationRequested ? (
        <Badge variant="outline" className="border-amber-300 text-amber-700">
          À publier
        </Badge>
      ) : (
        <Button
          size="sm"
          variant="outline"
          disabled={publishingStates[listing._id]}
          onClick={() => void handleRequestPublication(listing._id)}
        >
          {publishingStates[listing._id] && (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          )}
          Marquer « À publier »
        </Button>
      );
    }

    return (
      <Badge variant="outline">
        {listing.isPublished ? "Publié" : "Non publié"}
      </Badge>
    );
  };

  const openConfirmDialog = (listingId: string, currentStatus: boolean) => {
    setConfirmDialog({ open: true, listingId, currentStatus });
  };

  const handleValidate = async (listingId: string) => {
    setValidatingStates((prev) => ({ ...prev, [listingId]: true }));
    const result = await toggleListingValidation(listingId, false);
    if (result.success) {
      toast.success(`Annonce validée — Réf : ${result.data?.referenceCode}`);
    } else {
      toast.error(result.error?.message || "Erreur lors de la validation");
    }
    setValidatingStates((prev) => ({ ...prev, [listingId]: false }));
  };

  const handleApprove = async (listingId: string) => {
    setValidatingStates((prev) => ({ ...prev, [listingId]: true }));
    const result = await approveListingWithoutReference(listingId);
    if (result.success) {
      toast.success("Annonce approuvée");
    } else {
      toast.error(result.error?.message || "Erreur lors de l'approbation");
    }
    setValidatingStates((prev) => ({ ...prev, [listingId]: false }));
  };

  const handleSetNeutre = async (listingId: string) => {
    setValidatingStates((prev) => ({ ...prev, [listingId]: true }));
    const result = await setListingNeutre(listingId);
    if (result.success) {
      toast.success("Annonce remise en Neutre");
    } else {
      toast.error(result.error?.message || "Erreur");
    }
    setValidatingStates((prev) => ({ ...prev, [listingId]: false }));
  };

  const handleConfirmArchive = async () => {
    if (
      !archiveDialog ||
      (!canArchiveDirectly && archiveReason.trim().length < 5)
    )
      return;
    const { listingId } = archiveDialog;
    setValidatingStates((prev) => ({ ...prev, [listingId]: true }));
    const result = await requestArchive({
      entityType: "LISTING",
      entityId: listingId,
      reason: canArchiveDirectly
        ? "Archivage direct par l’administrateur"
        : archiveReason.trim(),
    });
    if (result.success) {
      toast.success(
        result.status === 200
          ? "Annonce archivée"
          : "Demande d’archivage envoyée"
      );
      setArchiveDialog(null);
      setArchiveReason("");
      router.refresh();
    } else {
      toast.error(result.error?.message || "Erreur lors de l'archivage");
    }
    setValidatingStates((prev) => ({ ...prev, [listingId]: false }));
  };

  const handleCancelArchive = async (listingId: string) => {
    setValidatingStates((prev) => ({ ...prev, [listingId]: true }));
    const result = await cancelListingArchiveRequest(listingId);
    if (result.success) {
      toast.success("Demande d’archivage annulée");
      router.refresh();
    } else {
      toast.error(result.error?.message || "Impossible d’annuler la demande");
    }
    setValidatingStates((prev) => ({ ...prev, [listingId]: false }));
  };

  const renderArchivePending = (listing: Listing) =>
    listing.hasPendingArchiveRequest ? (
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline" className="border-amber-300 text-amber-700">
          Archivage en attente
        </Badge>
        {listing.canCancelPendingArchiveRequest && (
          <Button
            size="sm"
            variant="outline"
            disabled={validatingStates[listing._id]}
            onClick={() => handleCancelArchive(listing._id)}
          >
            Annuler la demande
          </Button>
        )}
      </div>
    ) : null;

  const renderValidationMenu = (listing: Listing) => {
    const vState = getValidationState(listing);
    const isLoading = validatingStates[listing._id];

    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9"
            disabled={isLoading}
            aria-label="Actions de validation"
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <MoreHorizontal className="h-5 w-5" />
            )}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {canValidate && (<>
          <DropdownMenuItem
            disabled={vState === "validé"}
            onClick={() => handleValidate(listing._id)}
          >
            Valider
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={vState === "validé" || vState === "approuvé"}
            onClick={() => handleApprove(listing._id)}
          >
            Approuver
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={vState === "neutre"}
            onClick={() => handleSetNeutre(listing._id)}
          >
            Mettre en Neutre
          </DropdownMenuItem>
          </>)}
          <DropdownMenuItem
            disabled={vState === "archivé" || listing.hasPendingArchiveRequest}
            className="text-destructive focus:text-destructive"
            onClick={() =>
              setArchiveDialog({ open: true, listingId: listing._id })
            }
          >
            Archiver
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  return (
    <Card>
      <CardContent className="p-3 md:hidden">
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="h-8 gap-1 px-2 text-xs text-muted-foreground"
              onClick={handleSortByRef}
            >
              Trier par référence <RefSortIcon className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 gap-1 px-2 text-xs text-muted-foreground"
              onClick={handleSortByScore}
            >
              Trier par note <Star className="h-3.5 w-3.5" />
            </Button>
          </div>
          {listings.map((listing) => {
            const vState = getValidationState(listing);
            const documentsCount = listing.documents?.length ?? 0;
            return (
              <article
                key={listing._id}
                className="rounded-xl border bg-card p-3 shadow-sm"
              >
                <div className="flex gap-3">
                  <Image
                    src={listing?.images?.[0]?.url || "/placeholder.png"}
                    alt={listing.title || "Image du bien"}
                    width={80}
                    height={72}
                    className="h-[72px] w-20 shrink-0 rounded-lg object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {listing.referenceCode && (
                            <Badge
                              variant="outline"
                              className="font-mono text-[11px]"
                            >
                              {listing.referenceCode}
                            </Badge>
                          )}
                          <Badge variant="default" className="text-[11px]">
                            {listing.propertyTypeCustom || listing.propertyType}
                          </Badge>
                        </div>
                        <p className="mt-1 truncate text-sm font-semibold">
                          {listing.title || "Bien immobilier"}
                        </p>
                      </div>
                      {renderValidationMenu(listing)}
                    </div>
                    <a
                      href={getGoogleMapsUrl(listing.location)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="mt-1 flex items-center gap-1 truncate text-xs text-muted-foreground hover:text-primary hover:underline"
                    >
                      <MapPin className="h-3 w-3 shrink-0" />
                      {listing.location.city || "Localisation non renseignée"}
                    </a>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-muted/40 p-2.5 text-sm">
                  <div>
                    <p className="text-[11px] text-muted-foreground">Prix</p>
                    <p className="font-semibold">
                      {listing.price
                        ? formatPriceAlgeria(listing.price)
                        : "À estimer"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">Surface</p>
                    <p className="font-semibold">
                      {listing.features.area || "—"} m²
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <ValidationBadge state={vState} />
                  {renderArchivePending(listing)}
                  <Badge
                    variant="outline"
                    className={STATUS_COLORS[listing.status]}
                  >
                    {listing.status}
                  </Badge>
                  <CommercialScoreBadge
                    score={listing.evaluation?.finalScore}
                  />
                  {hasNegotiationPipeline(listing) && (
                    <Badge variant="purple" className="text-xs">
                      <Radio className="h-3 w-3" />
                      Négociation
                    </Badge>
                  )}
                  {documentsCount > 0 && (
                    <Badge variant="outline" className="gap-1 text-xs">
                      <FileText className="h-3 w-3" />
                      {documentsCount}
                    </Badge>
                  )}
                </div>
                {listing.createdAt && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Bien ajouté le {formatDate(listing.createdAt)}
                  </p>
                )}
                <div className="mt-3 flex items-center gap-2 border-t pt-3">
                  <Button
                    className="h-11 flex-1 rounded-md"
                    onClick={() =>
                      window.open(
                        ROUTES.LISTING_DETAIL_DASHBOARD(listing._id),
                        "_blank"
                      )
                    }
                  >
                    Ouvrir le bien
                  </Button>
                  {renderPublicationControl(listing) && (
                    <div className="[&>*]:h-11" onClick={(e) => e.stopPropagation()}>
                      {renderPublicationControl(listing)}
                    </div>
                  )}
                </div>
                <div className="mt-2" onClick={(e) => e.stopPropagation()}>
                  {canAssignAgent ? (
                    <ListingAgentSelect
                      listingId={listing._id}
                      agents={agents}
                      value={listing.agent?._id}
                      className="w-full text-sm data-[size=default]:h-11"
                    />
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Responsable :{" "}
                      {listing.agent
                        ? `${listing.agent.firstname ?? ""} ${listing.agent.lastname ?? ""}`.trim()
                        : "Non affecté"}
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </CardContent>
      <CardContent className="hidden overflow-x-auto md:block">
        <Table className="min-w-[1100px]">
          <TableHeader>
            <TableRow>
              <TableHead className="w-[150px]">
                <button
                  onClick={handleSortByRef}
                  className="flex items-center gap-1 transition-colors hover:text-foreground"
                >
                  Référence
                  <RefSortIcon className="h-3 w-3" />
                </button>
              </TableHead>
              <TableHead className="w-[430px]">Bien</TableHead>
              <TableHead>Prix</TableHead>
              <TableHead>Agent</TableHead>
              <TableHead className="w-[170px]">État</TableHead>
              <TableHead className="w-[140px]">Validation / ajout</TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {listings.map((listing) => {
              const vState = getValidationState(listing);
              const isLoading = validatingStates[listing._id];
              const documentsCount = listing.documents?.length ?? 0;

              return (
                <TableRow
                  key={listing._id}
                  onClick={() =>
                    window.open(
                      ROUTES.LISTING_DETAIL_DASHBOARD(listing._id),
                      "_blank"
                    )
                  }
                  onAuxClick={(e) =>
                    e.button === 1 &&
                    window.open(
                      ROUTES.LISTING_DETAIL_DASHBOARD(listing._id),
                      "_blank"
                    )
                  }
                  className="cursor-pointer hover:bg-muted/50"
                >
                  <TableCell
                    className="font-medium"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex flex-col items-start gap-2">
                      {listing.referenceCode && (
                        <Badge variant="outline" className="font-mono">
                          {listing.referenceCode}
                        </Badge>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-auto p-0 hover:bg-transparent"
                            disabled={isLoading}
                          >
                            <span className="flex items-center gap-1">
                              {isLoading ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <>
                                  {listing.hasPendingArchiveRequest ? (
                                    <Badge variant="outline">
                                      Archivage en attente
                                    </Badge>
                                  ) : (
                                    <ValidationBadge state={vState} />
                                  )}
                                  <ChevronDown className="h-3 w-3 text-muted-foreground" />
                                </>
                              )}
                            </span>
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start">
                          {canValidate && (<>
                          <DropdownMenuItem
                            disabled={vState === "validé"}
                            onClick={() => handleValidate(listing._id)}
                          >
                            <Badge variant="success" className="text-xs mr-2">
                              Validé
                            </Badge>
                            Valider
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            disabled={
                              vState === "validé" || vState === "approuvé"
                            }
                            onClick={() => handleApprove(listing._id)}
                          >
                            <Badge variant="blue" className="text-xs mr-2">
                              Approuvé
                            </Badge>
                            Approuver
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            disabled={vState === "neutre"}
                            onClick={() => handleSetNeutre(listing._id)}
                          >
                            <Badge variant="secondary" className="text-xs mr-2">
                              Neutre
                            </Badge>
                            Mettre en Neutre
                          </DropdownMenuItem>
                          </>)}
                          {listing.hasPendingArchiveRequest && (
                            <DropdownMenuItem
                              disabled={!listing.canCancelPendingArchiveRequest}
                              onClick={() => handleCancelArchive(listing._id)}
                            >
                              Annuler la demande d’archivage
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem
                            disabled={
                              vState === "archivé" ||
                              listing.hasPendingArchiveRequest
                            }
                            className="text-destructive focus:text-destructive"
                            onClick={() =>
                              setArchiveDialog({
                                open: true,
                                listingId: listing._id,
                              })
                            }
                          >
                            <Badge
                              variant="destructive"
                              className="text-xs mr-2"
                            >
                              Archivé
                            </Badge>
                            Archiver
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                      {hasNegotiationPipeline(listing) && (
                        <Badge variant="purple" className="text-xs">
                          <Radio className="h-3 w-3" />
                          En Négociation
                        </Badge>
                      )}
                      {documentsCount > 0 && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Badge
                              variant="outline"
                              className="gap-1 border-blue-200 bg-blue-50 text-xs text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-300"
                            >
                              <FileText className="h-3 w-3" />
                              {documentsCount}
                            </Badge>
                          </TooltipTrigger>
                          <TooltipContent>
                            {documentsCount > 1
                              ? `${documentsCount} documents uploadés`
                              : "1 document uploadé"}
                          </TooltipContent>
                        </Tooltip>
                      )}
                    </div>
                  </TableCell>

                  <TableCell className="min-w-[430px]">
                    <div className="flex items-start gap-3">
                      <Image
                        src={listing?.images?.[0]?.url || "/placeholder.png"}
                        alt={listing.title || "Image de l'annonce"}
                        width={112}
                        height={84}
                        className="h-[84px] w-28 shrink-0 rounded-lg object-cover"
                      />
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="default">
                            {listing.propertyTypeCustom || listing.propertyType}
                          </Badge>
                          {listing.propertyType === "Appartement" && (
                            <Badge variant="success">
                              {listing.features.layoutNotation ?? "F"}
                              {listing.features.roomCount
                                ? listing.features.roomCount
                                : listing.features.bedrooms
                                  ? listing.features.bedrooms
                                  : "?"}
                            </Badge>
                          )}
                          {listing.propertyType === "Appartement" &&
                            listing.features.etage && (
                              <span className="text-xs text-muted-foreground">
                                {listing.features.etage}ème étage
                              </span>
                            )}
                        </div>
                        <div className="space-y-1">
                          <p className="truncate text-sm font-semibold">
                            {listing.title || "Bien immobilier"}
                          </p>
                          <a
                            href={getGoogleMapsUrl(listing.location)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(event) => event.stopPropagation()}
                            className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground hover:text-primary hover:underline"
                          >
                            <MapPin className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">
                              {listing.location.city || "Localisation non renseignée"}
                              {listing.location.address
                                ? ` · ${listing.location.address}`
                                : ""}
                            </span>
                          </a>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-muted/50 px-2 py-1.5 text-xs text-muted-foreground">
                          <span className="font-semibold text-foreground">
                            {listing.features.area || "—"} m²
                          </span>
                          <span
                            className="flex items-center gap-1"
                            title="Chambres"
                          >
                            <Bed className="h-3.5 w-3.5" />
                            {listing.features.bedrooms || 0}
                          </span>
                          <span
                            className="flex items-center gap-1"
                            title="Salles de bain"
                          >
                            <ShowerHead className="h-3.5 w-3.5" />
                            {listing.features.bathrooms || 0}
                          </span>
                          <span
                            className={
                              listing.features.parking
                                ? "flex items-center gap-1"
                                : "flex items-center gap-1 text-muted-foreground/60"
                            }
                            title={
                              listing.features.parking
                                ? "Parking"
                                : "Sans parking"
                            }
                          >
                            <Car className="h-3.5 w-3.5" />
                            {listing.features.parking
                              ? "Parking"
                              : "Sans parking"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </TableCell>

                  <TableCell>
                    <div className="text-sm font-medium">
                      {listing.price ? (
                        <>
                          {formatPriceAlgeria(listing.price)}
                          <p className="text-xs font-normal text-muted-foreground">
                            {formatPrice(listing.price)}
                          </p>
                        </>
                      ) : (
                        <p className="text-yellow-600">À estimer</p>
                      )}
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          handleSortByScore();
                        }}
                        className="mt-1.5 flex items-center gap-1 text-left"
                        title="Trier les biens par intérêt commercial"
                      >
                        <CommercialScoreBadge
                          score={listing.evaluation?.finalScore}
                        />
                        <ArrowDownUp className="h-3 w-3 text-muted-foreground" />
                      </button>
                    </div>
                  </TableCell>

                  <TableCell onClick={(e) => e.stopPropagation()}>
                    {canAssignAgent ? (
                      <ListingAgentSelect
                        listingId={listing._id}
                        agents={agents}
                        value={listing.agent?._id}
                      />
                    ) : listing.agent ? (
                      <Badge variant="outline">
                        {`${listing.agent.firstname ?? ""} ${
                          listing.agent.lastname ?? ""
                        }`.trim()}
                      </Badge>
                    ) : (
                      <span className="text-sm text-muted-foreground">-</span>
                    )}
                  </TableCell>

                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <div className="flex flex-col items-start gap-2">
                      {renderPublicationControl(listing)}
                      <Badge
                        variant="outline"
                        className={STATUS_COLORS[listing.status]}
                      >
                        {listing.status}
                      </Badge>
                    </div>
                  </TableCell>

                  <TableCell>
                    <div className="space-y-1 text-sm">
                      <p className="font-medium">
                        {listing.validatedAt
                          ? formatDate(listing.validatedAt)
                          : listing.createdAt
                            ? formatDate(listing.createdAt)
                            : "-"}
                      </p>
                      {listing.validatedAt && listing.createdAt && (
                        <p className="text-xs text-muted-foreground">
                          Ajouté {formatDate(listing.createdAt)}
                        </p>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>

      {/* Publish confirm dialog */}
      <AlertDialog
        open={confirmDialog?.open || false}
        onOpenChange={(open) => !open && setConfirmDialog(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmDialog?.currentStatus
                ? "Dépublier l'annonce"
                : "Publier l'annonce"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmDialog?.currentStatus
                ? "Êtes-vous sûr de vouloir dépublier cette annonce ? Elle ne sera plus visible sur le site."
                : "Êtes-vous sûr de vouloir publier cette annonce ? Elle sera visible par tous les visiteurs du site."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirmDialog) {
                  handleTogglePublish(
                    confirmDialog.listingId,
                    confirmDialog.currentStatus
                  );
                }
              }}
            >
              Confirmer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Archive confirm dialog */}
      <AlertDialog
        open={archiveDialog?.open || false}
        onOpenChange={(open) => {
          if (!open && !validatingStates[archiveDialog?.listingId || ""]) {
            setArchiveDialog(null);
            setArchiveReason("");
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archiver l&apos;annonce</AlertDialogTitle>
            <AlertDialogDescription>
              {canArchiveDirectly
                ? "Confirmez l’archivage de ce bien. Il sera immédiatement retiré des annonces actives."
                : "Indiquez la raison de l’archivage. L’annonce restera active jusqu’à l’approbation de la demande par un responsable."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {!canArchiveDirectly && (
            <div className="space-y-2">
              <Label htmlFor="listing-archive-reason">Raison d’archivage</Label>
              <Textarea
                id="listing-archive-reason"
                value={archiveReason}
                onChange={(event) => setArchiveReason(event.target.value)}
                placeholder="Au moins 5 caractères"
              />
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={validatingStates[archiveDialog?.listingId || ""]}
            >
              Annuler
            </AlertDialogCancel>
            <Button
              variant="destructive"
              onClick={handleConfirmArchive}
              disabled={
                (!canArchiveDirectly && archiveReason.trim().length < 5) ||
                validatingStates[archiveDialog?.listingId || ""]
              }
            >
              {canArchiveDirectly
                ? "Confirmer l’archivage"
                : "Envoyer la demande"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

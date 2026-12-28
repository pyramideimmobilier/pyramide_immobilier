"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlarmClock, CalendarDays, CalendarPlus, ChevronDown, FileText, Handshake, House, ListPlus, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";

import { VisitStatusBadge } from "@/components/pipeline/PipelineBadges";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ScheduleVisitDialog } from "@/components/visits/ScheduleVisitDialog";
import { CancelVisitDialog, CompleteVisitDialog } from "@/components/visits/VisitActionDialogs";
import ROUTES from "@/constants/routes";
import { createFollowUp } from "@/lib/actions/followUp.action";
import { matchDemandToListings, type MatchedListing } from "@/lib/actions/matching.action";
import { cn } from "@/lib/utils";
import type { PopulatedVisit } from "@/types/visit";
import { clientName, formatDay } from "./client-display";

const RECENT_FOLLOW_UPS = 5;
const smallButton = "h-9 rounded-md px-3 text-[13px] font-semibold has-[>svg]:px-3";
const iconClass = "size-4 shrink-0 text-[#8a6a4d] dark:text-[#c9a98a]";

const formatMoment = (date: string | Date) =>
  `${formatDay(date)} à ${new Date(date).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Algiers" })}`;

const visitProperty = (visit: PopulatedVisit) =>
  visit.listing
    ? [visit.listing.title, visit.listing.referenceCode].filter(Boolean).join(" · ")
    : visit.externalListingRef || "Bien d’une autre agence";

/**
 * What is done for one demand: its suivi, its visits, the properties that
 * answer it and the negotiation. Each part opens and closes on its own.
 */
export function DemandActivity({
  client,
  demandId,
  followUps,
  visits,
  loading,
  onNegotiate,
}: {
  client: Client;
  demandId: string;
  followUps: FollowUp[];
  visits: PopulatedVisit[];
  loading: boolean;
  /** Not given when a negotiation cannot be opened on this demand. */
  onNegotiate?: () => void;
}) {
  return (
    <div className="divide-y border-t *:py-2 *:last:pb-0">
      <Fold icon={ListPlus} title={loading ? "Suivi" : `Suivi (${followUps.length})`} loading={loading}>
        <FollowUps client={client} demandId={demandId} followUps={followUps} />
      </Fold>
      <section>
        <div className="flex min-h-9 items-center justify-between gap-2">
          <Title icon={CalendarDays}>Visites{visits.length ? ` (${visits.length})` : ""}</Title>
          <VisitButton client={client} demandId={demandId} />
        </div>
        {visits.length > 0 && (
          <div className="mt-2 divide-y border-t text-[13px]">
            {visits.map((visit) => (
              <div key={visit._id} className="space-y-2 py-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold">{formatMoment(visit.scheduledAt)}</p>
                    <p className="break-words text-muted-foreground">{visitProperty(visit)}</p>
                  </div>
                  <VisitStatusBadge status={visit.status} />
                </div>
                {visit.status === "SCHEDULED" && (
                  <div className="flex flex-wrap justify-end gap-2">
                    <CompleteVisitDialog visitId={visit._id} />
                    <CancelVisitDialog visitId={visit._id} />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
      <MatchingListings client={client} demandId={demandId} />
      {onNegotiate && (
        <div className="flex justify-end">
          <Button variant="outline" className={smallButton} onClick={onNegotiate}>
            <Handshake />
            Passer en négociation
          </Button>
        </div>
      )}
    </div>
  );
}

/** One line that opens and closes alone, without touching the others. */
function Fold({
  icon,
  title,
  loading,
  onOpen,
  children,
}: {
  icon: typeof House;
  title: string;
  loading?: boolean;
  onOpen?: () => void;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <section>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          if (!open) onOpen?.();
        }}
        className="flex min-h-9 w-full items-center justify-between gap-2 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Title icon={icon}>{title}</Title>
        {loading ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden="true" />
        )}
      </button>
      {open && <div className="pt-2">{children}</div>}
    </section>
  );
}

function Title({ icon: Icon, children }: { icon: typeof House; children: React.ReactNode }) {
  return (
    <h4 className="flex items-center gap-2 text-sm font-semibold">
      <Icon className={iconClass} aria-hidden="true" />
      {children}
    </h4>
  );
}

function VisitButton({ client, demandId, listing }: { client: Client; demandId: string; listing?: MatchedListing }) {
  const clientOption = useMemo(
    () => ({ value: client._id, label: clientName(client), metadata: client.referenceCode }),
    [client]
  );
  const listingOption = useMemo(
    () => listing && { value: listing._id, label: listing.title ?? "Sans titre", metadata: listing.referenceCode },
    [listing]
  );
  return (
    <ScheduleVisitDialog
      prefilledClientId={client._id}
      prefilledClientOption={clientOption}
      demandId={demandId}
      prefilledListingId={listing?._id}
      prefilledListingOption={listingOption}
      trigger={
        <Button variant="outline" className={smallButton}>
          <CalendarPlus />
          {listing ? "Visite" : "Organiser une visite"}
        </Button>
      }
    />
  );
}

function FollowUps({ client, demandId, followUps }: { client: Client; demandId: string; followUps: FollowUp[] }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const add = async () => {
    setSaving(true);
    const result = await createFollowUp({ client: client._id, demand: demandId, type: "CUSTOM", title: "Note", note: note.trim() });
    setSaving(false);
    if (!result.success) {
      toast.error("Le suivi n’a pas été enregistré", { description: result.error?.message });
      return;
    }
    toast.success("Ajouté au suivi");
    setNote("");
    router.refresh();
  };

  return (
    <div className="space-y-2">
      <Textarea
        aria-label="Ajouter au suivi de la demande"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Écrivez ce que vous avez fait avec lui"
        className="min-h-20 bg-background"
      />
      <div className="flex items-center justify-between gap-2">
        <Button asChild variant="ghost" className={cn(smallButton, "-ml-3 text-muted-foreground")}>
          <Link href={`${ROUTES.NEW_FOLLOWUP}?clientId=${client._id}`}>
            <AlarmClock />
            Programmer un rappel
          </Link>
        </Button>
        <Button className={smallButton} onClick={add} disabled={saving || !note.trim()}>
          {saving ? <Loader2 className="animate-spin" /> : <Plus />}
          Ajouter
        </Button>
      </div>
      <ul className="divide-y text-[13px]">
        {followUps.slice(0, RECENT_FOLLOW_UPS).map((followUp) => (
          <li key={followUp._id} className="flex items-start gap-2 py-2">
            <FileText className={cn(iconClass, "mt-0.5 size-3.5")} aria-hidden="true" />
            <time className="shrink-0 tabular-nums text-muted-foreground">{formatDay(followUp.createdAt)}</time>
            <div className="min-w-0 flex-1">
              <p className="break-words whitespace-pre-wrap">{followUp.note || followUp.title}</p>
              {followUp.reminderAt && followUp.status !== "DONE" && followUp.status !== "CANCELLED" && (
                <p className="text-muted-foreground">Rappel le {formatMoment(followUp.reminderAt)}</p>
              )}
            </div>
          </li>
        ))}
      </ul>
      {followUps.length > RECENT_FOLLOW_UPS && (
        <p className="text-xs text-muted-foreground">Les plus anciens sont dans « Voir les suivis », en bas de la fiche.</p>
      )}
    </div>
  );
}

function MatchingListings({ client, demandId }: { client: Client; demandId: string }) {
  const [listings, setListings] = useState<MatchedListing[]>();
  const [error, setError] = useState("");
  const assigned = Boolean(client.assignedAgent);

  // Searched on demand: it reads all the agency's listings.
  const search = async () => {
    if (listings || !assigned) return;
    setError("");
    const result = await matchDemandToListings(demandId);
    if (result.success) setListings(result.data ?? []);
    else setError(result.error?.message ?? "Impossible de chercher les biens.");
  };

  return (
    <Fold icon={House} title={`Biens qui correspondent${listings ? ` (${listings.length})` : ""}`} onOpen={search}>
      <div className="text-[13px]">
          {listings?.length ? (
            <ul className="divide-y border-t">
              {listings.map((listing) => (
                <li key={listing._id} className="flex items-center justify-between gap-3 py-2">
                  <Link href={ROUTES.LISTING_DETAIL_DASHBOARD(listing._id)} className="min-w-0 hover:underline">
                    <p className="font-semibold break-words">{listing.title || listing.propertyType}</p>
                    <p className="break-words text-muted-foreground">
                      {[listing.referenceCode, listing.location.city].filter(Boolean).join(" · ")}
                    </p>
                    <p className="font-semibold text-[#6b4423] dark:text-[#e0c3a5]">
                      {Number(listing.price).toLocaleString("fr-FR")} DZD{listing.overBudget ? " · au-dessus du budget" : ""}
                    </p>
                  </Link>
                  <VisitButton client={client} demandId={demandId} listing={listing} />
                </li>
              ))}
            </ul>
          ) : (
            <p role="status" className="text-muted-foreground">
              {!assigned
                ? "Attribuez d’abord un agent à ce client."
                : error || (listings ? "Aucun bien ne correspond pour l’instant." : "Recherche des biens…")}
            </p>
          )}
      </div>
    </Fold>
  );
}

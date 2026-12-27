"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Handshake, Loader2, MapPin, Pencil, Plus, RotateCcw, Wallet, XCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import ROUTES from "@/constants/routes";
import {
  DEMAND_STATUSES,
  MANUAL_DEMAND_STATUSES,
  describeDemandBudget,
  describeDemandProperty,
  getDemandStatus,
  getDemandTypeLabel,
  type DemandStatus,
} from "@/constants/demands";
import { setDemandStatus, type ClientDemand } from "@/lib/actions/demand.action";
import { cn } from "@/lib/utils";
import { DemandFormDialog } from "./DemandFormDialog";
import { OpenNegotiationDialog } from "@/components/negotiations/OpenNegotiationDialog";
import type { NegotiationListingOption } from "@/lib/actions/negotiation.action";

export function DemandStatusBadge({ status, className }: { status: string; className?: string }) {
  const s = getDemandStatus(status);
  return (
    <Badge variant="outline" className={cn("font-medium", s.className, className)}>
      {s.label}
    </Badge>
  );
}

/** The client's demands, each with its own state. */
export function ClientDemandsSection({
  clientId,
  demands,
  canEdit,
  archived = false,
  negotiationListings = [],
}: {
  clientId: string;
  demands: ClientDemand[];
  canEdit: boolean;
  archived?: boolean;
  negotiationListings?: NegotiationListingOption[];
}) {
  const open = demands.filter((d) => getDemandStatus(d.status).open);
  const closed = demands.filter((d) => !getDemandStatus(d.status).open);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
        <CardTitle className="flex items-center gap-2">
          Demandes
          <Badge variant="secondary">{open.length}</Badge>
        </CardTitle>
        {canEdit && !archived && (
          <DemandFormDialog
            clientId={clientId}
            trigger={
              <Button size="sm" className="gap-2">
                <Plus className="h-4 w-4" />
                Nouvelle demande
              </Button>
            }
          />
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {demands.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Aucune demande. Ajoutez ce que le client recherche pour le matcher avec les biens.
          </p>
        )}
        {open.map((demand) => (
          <DemandCard key={demand._id} clientId={clientId} demand={demand} canEdit={canEdit && !archived} negotiationListings={negotiationListings} />
        ))}
        {closed.length > 0 && (
          <details className="rounded-lg border bg-muted/20 p-3">
            <summary className="cursor-pointer text-sm text-muted-foreground">
              Demandes clôturées ({closed.length})
            </summary>
            <div className="mt-3 space-y-3">
              {closed.map((demand) => (
                <DemandCard key={demand._id} clientId={clientId} demand={demand} canEdit={canEdit && !archived} />
              ))}
            </div>
          </details>
        )}
      </CardContent>
    </Card>
  );
}

function DemandCard({
  clientId,
  demand,
  canEdit,
  negotiationListings = [],
}: {
  clientId: string;
  demand: ClientDemand;
  canEdit: boolean;
  negotiationListings?: NegotiationListingOption[];
}) {
  const router = useRouter();
  const [negotiationOpen, setNegotiationOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [abandonOpen, setAbandonOpen] = useState(false);
  const [reason, setReason] = useState("");
  const status = getDemandStatus(demand.status);
  const followsNegotiation = demand.status === "IN_NEGOTIATION" || demand.status === "CLOSING";

  const change = async (next: DemandStatus, why?: string) => {
    setBusy(true);
    const result = await setDemandStatus(demand._id, next, why);
    setBusy(false);
    if (!result.success) {
      toast.error("Impossible de changer l’état", { description: result.error?.message });
      return false;
    }
    toast.success(`Demande : ${getDemandStatus(next).label}`);
    router.refresh();
    return true;
  };

  const agentName = demand.agent ? [demand.agent.firstname, demand.agent.lastname].filter(Boolean).join(" ") : "";

  return (
    <div className={cn("rounded-lg border p-4", !status.open && "opacity-75")}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{getDemandTypeLabel(demand.type)}</Badge>
            <span className="font-medium">{describeDemandProperty(demand)}</span>
            {demand.furnished && <Badge variant="outline">Meublé</Badge>}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" />
              {[demand.city, demand.preferredLocation].filter(Boolean).join(" · ") || "Ville non précisée"}
            </span>
            <span className="inline-flex items-center gap-1">
              <Wallet className="h-3.5 w-3.5" />
              {describeDemandBudget(demand)}
            </span>
            {demand.wantedArea ? <span>{demand.wantedArea} m²</span> : null}
            {agentName && <span>Agent : {agentName}</span>}
          </div>
          {demand.notes && <p className="whitespace-pre-wrap text-sm">{demand.notes}</p>}
          {demand.closeReason && <p className="text-sm text-muted-foreground">Motif : {demand.closeReason}</p>}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {canEdit && !followsNegotiation && status.open ? (
            <Select value={demand.status} onValueChange={(v) => change(v as DemandStatus)} disabled={busy}>
              <SelectTrigger className={cn("h-9 w-[150px]", status.className)}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <SelectValue />}
              </SelectTrigger>
              <SelectContent>
                {DEMAND_STATUSES.filter((s) => MANUAL_DEMAND_STATUSES.includes(s.value)).map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <DemandStatusBadge status={demand.status} />
          )}
          {followsNegotiation && demand.openNegotiationId && (
            <Button asChild size="sm" variant="outline" className="gap-1.5">
              <Link href={ROUTES.NEGOTIATION_DETAIL(demand.openNegotiationId)}>
                <Handshake className="h-4 w-4" />
                Négociation
              </Link>
            </Button>
          )}
          {canEdit && status.open && !followsNegotiation && (
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setNegotiationOpen(true)}>
              <Handshake className="h-4 w-4" />
              Négocier
            </Button>
          )}
          {canEdit && (
            <DemandFormDialog
              clientId={clientId}
              demand={demand}
              trigger={
                <Button size="icon" variant="ghost" aria-label="Modifier la demande">
                  <Pencil className="h-4 w-4" />
                </Button>
              }
            />
          )}
          {canEdit && status.open && !followsNegotiation && (
            <Button size="icon" variant="ghost" aria-label="Abandonner la demande" onClick={() => setAbandonOpen(true)}>
              <XCircle className="h-4 w-4 text-muted-foreground" />
            </Button>
          )}
          {canEdit && demand.status === "ABANDONED" && (
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => change("COLD")} disabled={busy}>
              <RotateCcw className="h-4 w-4" />
              Réactiver
            </Button>
          )}
        </div>
      </div>

      {negotiationOpen && (
        <OpenNegotiationDialog
          clientId={clientId}
          demandId={demand._id}
          listings={negotiationListings}
          open
          onOpenChange={setNegotiationOpen}
        />
      )}

      <Dialog open={abandonOpen} onOpenChange={setAbandonOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Abandonner cette demande</DialogTitle>
            <DialogDescription>
              La demande est clôturée ; le client et ses autres demandes restent actifs. Vous pourrez la réactiver.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor={`abandon-${demand._id}`}>Motif (facultatif)</Label>
            <Textarea
              id={`abandon-${demand._id}`}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ex : a trouvé ailleurs, projet reporté…"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAbandonOpen(false)} disabled={busy}>
              Annuler
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={async () => {
                if (await change("ABANDONED", reason)) {
                  setAbandonOpen(false);
                  setReason("");
                }
              }}
            >
              Abandonner
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

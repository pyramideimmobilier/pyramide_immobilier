"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Clock3, Handshake, ListPlus, Loader2, MapPin, X } from "lucide-react";
import { toast } from "sonner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "./ui/card";
import ClientAgentSelect from "./ClientAgentSelect";
import ClientStateSelect from "./clients/ClientStateSelect";
import { DemandStatusBadge } from "./clients/ClientDemandsSection";
import { OpenNegotiationDialog } from "./negotiations/OpenNegotiationDialog";
import {
  describeDemandBudget,
  describeDemandProperty,
  getClientState,
  getDemandStatus,
  getDemandTypeLabel,
} from "@/constants/demands";
import ClientNotesDialog from "./clients/ClientNotesDialog";
import ROUTES from "@/constants/routes";
import type { NegotiationListingOption } from "@/lib/actions/negotiation.action";
import { cancelClientArchiveRequest } from "@/lib/actions/archiveRequest.action";
import { formatDate } from "@/lib/utils";
import PhoneActionLink from "@/components/PhoneActionLink";
import { getLeadSourceLabel } from "@/constants/values";

type ClientsTableProps = {
  clients: Client[];
  agents?: User[];
  userRole?: string;
  negotiationListings?: NegotiationListingOption[];
};

const TYPE_LABELS: Record<string, string> = {
  BUYER: "Acheteur",
  SELLER: "Vendeur",
  RENTER: "Loueur",
  INVESTOR: "Investisseur",
  INTERMEDIARY: "Courtier immobilier",
};

const TYPE_COLORS: Record<string, "default" | "secondary" | "outline"> = {
  BUYER: "default",
  SELLER: "secondary",
  RENTER: "outline",
  INVESTOR: "secondary",
  INTERMEDIARY: "outline",
};

const getClientTypeLabel = (client: Client) =>
  client.profileKind === "BROKER" ? "Courtier immobilier" : TYPE_LABELS[client.type];

const getClientTypeColor = (client: Client) =>
  client.profileKind === "BROKER" ? "outline" as const : TYPE_COLORS[client.type];

export default function ClientsTable({
  clients,
  agents = [],
  userRole,
  negotiationListings = [],
}: ClientsTableProps) {
  const router = useRouter();
  const [cancelingClientId, setCancelingClientId] = useState<string | null>(
    null
  );
  const canAssignAgent =
    userRole === "ADMIN" || userRole === "MANAGER" || userRole === "DEVELOPER";

  const canQualifyClient =
    userRole === "ADMIN" ||
    userRole === "MANAGER" ||
    userRole === "DEVELOPER" ||
    userRole === "AGENT";

  const activeClients = clients.filter(
    (client) => !client.hasPendingArchiveRequest
  );
  const pendingArchiveClients = clients.filter(
    (client) => client.hasPendingArchiveRequest
  );
  const columnCount = canAssignAgent ? 8 : 7;
  const [negotiationFor, setNegotiationFor] = useState<{ clientId: string; demandId?: string } | null>(null);

  /** The client's most advanced open demand, and how many others it has. */
  const mainDemand = (client: Client) => {
    const open = (client.demands ?? []).filter((d) => getDemandStatus(d.status).open);
    return { main: open[0], others: open.length - 1 };
  };

  const renderDemand = (client: Client) => {
    const { main, others } = mainDemand(client);
    if (!main) {
      return <span className="text-xs text-muted-foreground">Aucune demande en cours</span>;
    }
    return (
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <DemandStatusBadge status={main.status} className="text-[10px]" />
          <span className="text-sm font-medium">
            {getDemandTypeLabel(main.type)} · {describeDemandProperty(main)}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
          {(main.city || main.preferredLocation) && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3 w-3" />
              {[main.city, main.preferredLocation].filter(Boolean).join(" · ")}
            </span>
          )}
          <span>{describeDemandBudget(main)}</span>
          {others > 0 && (
            <span className="font-medium text-foreground">
              +{others} autre{others > 1 ? "s" : ""} demande{others > 1 ? "s" : ""}
            </span>
          )}
        </div>
      </div>
    );
  };

  const canNegotiate = (client: Client) => {
    const { main } = mainDemand(client);
    return canQualifyClient && !client.hasPendingArchiveRequest && main && main.status !== "IN_NEGOTIATION" && main.status !== "CLOSING";
  };

  const renderState = (client: Client) =>
    canQualifyClient ? (
      <ClientStateSelect
        clientId={client._id}
        qualificationStatus={client.qualificationStatus}
        canUseRestrictedStatuses={userRole === "ADMIN" || userRole === "DEVELOPER"}
        canArchiveDirectly={userRole === "ADMIN"}
      />
    ) : (
      <Badge variant="outline" className={getClientState(client.qualificationStatus).className}>
        {getClientState(client.qualificationStatus).label}
      </Badge>
    );

  const handleCancelArchiveRequest = async (clientId: string) => {
    setCancelingClientId(clientId);
    const result = await cancelClientArchiveRequest(clientId);
    setCancelingClientId(null);

    if (!result.success) {
      toast.error("Impossible d'annuler la demande", {
        description: result.error?.message,
      });
      return;
    }

    toast.success("Demande d'archivage annulée");
    router.refresh();
  };

  const renderClientRow = (client: Client) => (
    <TableRow
      key={client._id}
      className={
        client.hasPendingArchiveRequest
          ? "cursor-pointer bg-amber-50/70 hover:bg-amber-100/70 dark:bg-amber-950/20 dark:hover:bg-amber-950/30"
          : "cursor-pointer hover:bg-muted/50"
      }
      onClick={() =>
        window.open(ROUTES.CLIENT_DETAIL(client._id), "_blank")
      }
      onAuxClick={(e) =>
        e.button === 1 &&
        window.open(ROUTES.CLIENT_DETAIL(client._id), "_blank")
      }
    >
      <TableCell>
        <Badge variant="outline">{client.referenceCode}</Badge>
      </TableCell>

      <TableCell>
        <div className="flex min-w-0 flex-col items-start gap-1">
          <span className="font-medium">{[client.firstName, client.lastName].filter(Boolean).join(" ") || "Client"}</span>
          <div className="flex flex-wrap gap-1">
            {client.profileKind === "BROKER" && <Badge variant={getClientTypeColor(client)} className="text-[10px]">{getClientTypeLabel(client)}</Badge>}
            <Badge variant="outline" className="text-[10px]">{getLeadSourceLabel(client.leadSource)}</Badge>
          </div>
        </div>
      </TableCell>

      <TableCell className="max-w-[360px]">{renderDemand(client)}</TableCell>

      <TableCell className="text-muted-foreground text-sm">
        {formatDate(client.createdAt)}
      </TableCell>

      {canAssignAgent && (
        <TableCell
          className="w-[190px] text-center"
          onClick={(e) => e.stopPropagation()}
        >
          <ClientAgentSelect
            clientId={client._id}
            agents={agents}
            value={client.assignedAgent?._id}
          />
        </TableCell>
      )}

      <TableCell onClick={(e) => e.stopPropagation()}>
        {client.hasPendingArchiveRequest ? (
          <div className="flex items-center gap-2">
            <Badge className="border-amber-300 bg-amber-100 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
              <Clock3 className="mr-1 size-3" />
              Archivage en attente
            </Badge>
            {client.canCancelPendingArchiveRequest && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 gap-1 border-amber-300 text-amber-800 hover:bg-amber-100 hover:text-amber-900 dark:border-amber-800 dark:text-amber-200"
                disabled={cancelingClientId === client._id}
                onClick={() => handleCancelArchiveRequest(client._id)}
              >
                {cancelingClientId === client._id ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <X className="size-3.5" />
                )}
                Annuler
              </Button>
            )}
          </div>
        ) : (
          renderState(client)
        )}
      </TableCell>

      <TableCell onClick={(e) => e.stopPropagation()}>
        <ClientNotesDialog
          clientId={client._id}
          clientName={
            [client.firstName, client.lastName].filter(Boolean).join(" ") ||
            client.referenceCode
          }
          initialNotes={client.extraNotes}
          preferredLocation={mainDemand(client).main?.preferredLocation}
          budgetMin={mainDemand(client).main?.budgetMin}
          budgetMax={mainDemand(client).main?.budgetMax}
          priceCurrency={mainDemand(client).main?.priceCurrency}
          wantedPropertyType={mainDemand(client).main?.wantedPropertyType}
          rooms={mainDemand(client).main?.rooms}
          clientCreatedAt={client.createdAt}
        />
      </TableCell>

      <TableCell onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-1.5">
          <PhoneActionLink phone={client.phone} asButton className="h-8" followUp={{ clientId: client._id, name: [client.firstName, client.lastName].filter(Boolean).join(" ") || client.referenceCode }} />
          {canNegotiate(client) && (
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5"
              title="Ouvrir une négociation"
              onClick={() => setNegotiationFor({ clientId: client._id, demandId: mainDemand(client).main?._id })}
            >
              <Handshake className="h-4 w-4" />
            </Button>
          )}
          <Button
            asChild
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 whitespace-nowrap"
            title="Ajouter un suivi"
          >
            <Link href={`${ROUTES.NEW_FOLLOWUP}?clientId=${client._id}`}>
              <ListPlus className="h-4 w-4" />
              Suivi
            </Link>
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );

  const renderClientCard = (client: Client) => (
    <article key={client._id} className={`rounded-xl border p-3 shadow-sm ${client.hasPendingArchiveRequest ? "border-amber-200 bg-amber-50/60 dark:border-amber-900 dark:bg-amber-950/20" : "bg-card"}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5"><Badge variant="outline">{client.referenceCode}</Badge><Badge variant={getClientTypeColor(client)}>{getClientTypeLabel(client)}</Badge><Badge variant="outline">{getLeadSourceLabel(client.leadSource)}</Badge></div>
          <p className="mt-2 truncate font-semibold">{[client.firstName, client.lastName].filter(Boolean).join(" ") || "Client"}</p>
          {client.email && <p className="truncate text-xs text-muted-foreground">{client.email}</p>}
          <div className="mt-2">{renderDemand(client)}</div>
        </div>
        <ClientNotesDialog clientId={client._id} clientName={[client.firstName, client.lastName].filter(Boolean).join(" ") || client.referenceCode} initialNotes={client.extraNotes} preferredLocation={mainDemand(client).main?.preferredLocation} budgetMin={mainDemand(client).main?.budgetMin} budgetMax={mainDemand(client).main?.budgetMax} priceCurrency={mainDemand(client).main?.priceCurrency} wantedPropertyType={mainDemand(client).main?.wantedPropertyType} rooms={mainDemand(client).main?.rooms} clientCreatedAt={client.createdAt} />
      </div>
      <div className="mt-3 space-y-2 border-t pt-3">
        <p className="text-xs text-muted-foreground">
          Client ajouté le {formatDate(client.createdAt)}
        </p>
        {client.hasPendingArchiveRequest ? <div className="flex flex-wrap items-center gap-2"><Badge className="border-amber-300 bg-amber-100 text-amber-800"><Clock3 className="mr-1 size-3" />Archivage en attente</Badge>{client.canCancelPendingArchiveRequest && <Button size="sm" variant="outline" disabled={cancelingClientId === client._id} onClick={() => handleCancelArchiveRequest(client._id)}>{cancelingClientId === client._id ? <Loader2 className="size-3.5 animate-spin" /> : <X className="size-3.5" />} Annuler</Button>}</div> : renderState(client)}
        {canAssignAgent && <ClientAgentSelect clientId={client._id} agents={agents} value={client.assignedAgent?._id} />}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <PhoneActionLink phone={client.phone} asButton className="w-full" followUp={{ clientId: client._id, name: [client.firstName, client.lastName].filter(Boolean).join(" ") || client.referenceCode }} />
        <Button variant="outline" size="sm" asChild><Link href={`${ROUTES.NEW_FOLLOWUP}?clientId=${client._id}`}><ListPlus className="h-4 w-4" />Suivi</Link></Button>
        <Button size="sm" onClick={() => window.open(ROUTES.CLIENT_DETAIL(client._id), "_blank")}>Ouvrir</Button>
      </div>
    </article>
  );

  return (
    <Card>
      <CardContent className="space-y-3 p-3 md:hidden">
        {activeClients.map(renderClientCard)}
        {pendingArchiveClients.length > 0 && <div className="flex items-center gap-2 px-1 pt-2 text-sm font-semibold text-amber-800"><Clock3 className="size-4" />Archivages en attente <Badge variant="outline">{pendingArchiveClients.length}</Badge></div>}
        {pendingArchiveClients.map(renderClientCard)}
      </CardContent>
      <CardContent className="hidden overflow-x-auto md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Code</TableHead>
              <TableHead>Client</TableHead>
              <TableHead>Demande</TableHead>
              <TableHead>Créé le</TableHead>
              {canAssignAgent && (
                <TableHead className="w-[190px] text-center">Agent</TableHead>
              )}
              <TableHead>État</TableHead>
              <TableHead>C.R.</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {activeClients.map(renderClientRow)}
            {pendingArchiveClients.length > 0 && (
              <TableRow className="border-y border-amber-200 bg-amber-50 hover:bg-amber-50 dark:border-amber-900 dark:bg-amber-950/30">
                <TableCell colSpan={columnCount} className="py-3">
                  <div className="flex items-center gap-2 text-sm font-semibold text-amber-800 dark:text-amber-200">
                    <Clock3 className="size-4" aria-hidden="true" />
                    Demandes d&apos;archivage en attente
                    <Badge
                      variant="outline"
                      className="border-amber-300 text-amber-800 dark:border-amber-800 dark:text-amber-200"
                    >
                      {pendingArchiveClients.length}
                    </Badge>
                  </div>
                </TableCell>
              </TableRow>
            )}
            {pendingArchiveClients.map(renderClientRow)}
          </TableBody>
        </Table>
      </CardContent>
      {negotiationFor && (
        <OpenNegotiationDialog
          clientId={negotiationFor.clientId}
          demandId={negotiationFor.demandId}
          listings={negotiationListings}
          open
          onOpenChange={(open) => !open && setNegotiationFor(null)}
        />
      )}
    </Card>
  );
}

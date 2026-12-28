"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronRight, Clock3, ListPlus } from "lucide-react";
import { toast } from "sonner";

import PhoneActionLink from "@/components/PhoneActionLink";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getDemandStatus, toClientState } from "@/constants/demands";
import ROUTES from "@/constants/routes";
import { cancelClientArchiveRequest } from "@/lib/actions/archiveRequest.action";
import type { NegotiationListingOption } from "@/lib/actions/negotiation.action";
import { cn } from "@/lib/utils";
import ClientAgentSelect from "./ClientAgentSelect";
import { ClientPanel } from "./clients/ClientPanel";
import {
  DemandBudget,
  DemandDetails,
  DemandPlace,
  DemandProperty,
  DemandStatusBadge,
  DemandStatusSelect,
  DemandTypeChip,
} from "./clients/DemandBadges";
import { clientName, formatDay } from "./clients/client-display";
import { OpenNegotiationDialog } from "./negotiations/OpenNegotiationDialog";

/** The open client, kept in the address: "back" closes the panel and a refresh keeps it. */
const PANEL_PARAM = "fiche";
/** Space kept above and below the panel, in pixels. */
const PANEL_GAP = 16;

type ClientsTableProps = {
  clients: Client[];
  agents?: User[];
  userRole?: string;
  negotiationListings?: NegotiationListingOption[];
};

const openDemands = (client: Client) =>
  (client.demands ?? []).filter((demand) => getDemandStatus(demand.status).open);

const agentIdOf = (client: Client) =>
  (client.assignedAgent as unknown as { _id?: string } | undefined)?._id;

/** Controls inside a clickable client must not open its panel. */
const ownClick = { onClick: (event: React.MouseEvent) => event.stopPropagation() };

/**
 * The clients and what each one looks for. A click opens the client beside
 * the list on a computer, and over it on a phone.
 */
export default function ClientsTable({
  clients,
  agents = [],
  userRole,
  negotiationListings = [],
}: ClientsTableProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const selectedId = searchParams.get(PANEL_PARAM);
  const selected = clients.find((client) => client._id === selectedId);
  const openedHere = useRef(false);
  const [cancelingArchive, setCancelingArchive] = useState(false);
  const [negotiationFor, setNegotiationFor] = useState<{ clientId: string; demandId: string } | null>(null);

  const canAssignAgent = userRole === "ADMIN" || userRole === "MANAGER" || userRole === "DEVELOPER";
  const canEdit = canAssignAgent || userRole === "AGENT";

  // On a phone the panel covers the page: the list behind must not scroll.
  const isOpen = Boolean(selected);
  useEffect(() => {
    if (!isOpen) return;
    document.body.classList.add("max-lg:overflow-hidden");
    return () => document.body.classList.remove("max-lg:overflow-hidden");
  }, [isOpen]);

  // On a computer the panel scrolls by itself, down to the bottom of the
  // screen, whatever the place of the list on the page.
  const listArea = useRef<HTMLDivElement>(null);
  const [panelTop, setPanelTop] = useState(PANEL_GAP);
  useEffect(() => {
    if (!isOpen) return;
    const measure = () => setPanelTop(Math.max(PANEL_GAP, Math.round(listArea.current?.getBoundingClientRect().top ?? 0)));
    measure();
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [isOpen]);

  const address = (id: string | null) => {
    const params = new URLSearchParams(window.location.search);
    if (id) params.set(PANEL_PARAM, id);
    else params.delete(PANEL_PARAM);
    const query = params.toString();
    return `${window.location.pathname}${query ? `?${query}` : ""}`;
  };
  const open = (client: Client) => {
    if (selected) {
      window.history.replaceState(null, "", address(client._id));
      return;
    }
    openedHere.current = true;
    window.history.pushState(null, "", address(client._id));
  };
  const close = () => {
    if (openedHere.current) {
      openedHere.current = false;
      window.history.back();
    } else {
      window.history.replaceState(null, "", address(null));
    }
  };

  const handleCancelArchiveRequest = async (clientId: string) => {
    setCancelingArchive(true);
    const result = await cancelClientArchiveRequest(clientId);
    setCancelingArchive(false);
    if (!result.success) {
      toast.error("Impossible d'annuler la demande", { description: result.error?.message });
      return;
    }
    toast.success("Demande d'archivage annulée");
    router.refresh();
  };

  /** A middle click opens the full page in a new tab. */
  const rowProps = (client: Client) => ({
    onClick: () => open(client),
    onAuxClick: (event: React.MouseEvent) => {
      if (event.button === 1) window.open(ROUTES.CLIENT_DETAIL(client._id), "_blank");
    },
  });

  const rowClass = (client: Client) =>
    cn(
      "cursor-pointer transition-colors",
      client._id === selected?._id
        ? "bg-[#f5ece3] dark:bg-[#3a2d22]"
        : client.hasPendingArchiveRequest
          ? "bg-amber-50/70 hover:bg-amber-100/60 dark:bg-amber-950/20"
          : "hover:bg-[#faf7f4] dark:hover:bg-muted/40"
    );

  const reference = (client: Client) => (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <button
        type="button"
        className="rounded-sm text-xs font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`Ouvrir ${client.referenceCode}, ${clientName(client)}`}
      >
        {client.referenceCode}
      </button>
      {toClientState(client.qualificationStatus) === "NEW" && (
        <Badge className="rounded border-transparent bg-blue-50 px-1.5 py-0 text-[11px] text-blue-700 dark:bg-blue-950 dark:text-blue-200">
          Nouveau
        </Badge>
      )}
      {client.profileKind === "BROKER" && (
        <Badge variant="outline" className="rounded px-1.5 py-0 text-[11px]">Courtier</Badge>
      )}
      {client.hasPendingArchiveRequest && (
        <Badge className="rounded border-amber-300 bg-amber-100 px-1.5 py-0 text-[11px] text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          <Clock3 aria-hidden="true" />
          Archivage en attente
        </Badge>
      )}
    </div>
  );

  const noDemand = <p className="text-xs text-muted-foreground">Aucune demande en cours</p>;

  const callButton = (client: Client, iconOnly: boolean) => (
    <PhoneActionLink
      phone={client.phone}
      asButton
      iconOnly={iconOnly}
      variant={iconOnly ? "outline" : "default"}
      className={iconOnly ? "size-9 rounded-md" : "h-11 w-full rounded-md px-2 font-semibold has-[>svg]:px-2"}
      followUp={{ clientId: client._id, name: clientName(client) }}
    />
  );

  // Wide screens, no client open: every demand with its controls.
  const tableColumns = canAssignAgent
    ? "grid-cols-[minmax(0,1fr)_148px_132px_52px_78px]"
    : "grid-cols-[minmax(0,1fr)_132px_52px_78px]";

  const renderTable = () => (
    <div className="hidden overflow-hidden rounded-lg border bg-background xl:block">
      <div className={cn("grid gap-x-4 border-b bg-[#faf9f7] px-3 py-2.5 text-xs font-medium text-muted-foreground dark:bg-muted/40", tableColumns)}>
        <span>Demande du client</span>
        {canAssignAgent && <span>Agent</span>}
        <span>État de la demande</span>
        <span>Appeler</span>
        <span>Date</span>
      </div>
      <ul className="divide-y">
        {clients.map((client) => {
          const demands = openDemands(client);
          return (
            <li key={client._id} {...rowProps(client)} className={cn("space-y-2 px-3 py-3.5", rowClass(client))}>
              {reference(client)}
              {(demands.length ? demands : [undefined]).map((demand, index) => (
                <div key={demand?._id ?? "none"} className={cn("grid items-center gap-x-4", tableColumns)}>
                  {demand ? (
                    <div className="grid grid-cols-[88px_minmax(0,1fr)_minmax(0,1.25fr)] items-center gap-x-3">
                      <DemandTypeChip type={demand.type} />
                      <div className="space-y-1 text-xs text-muted-foreground">
                        <DemandProperty demand={demand} className="text-foreground" />
                        <DemandPlace demand={demand} />
                      </div>
                      <div className="space-y-1 text-xs text-muted-foreground">
                        <DemandBudget demand={demand} />
                        <div className="flex flex-wrap gap-x-3 gap-y-1">
                          <DemandDetails demand={demand} />
                        </div>
                      </div>
                    </div>
                  ) : (
                    noDemand
                  )}
                  {canAssignAgent &&
                    (index === 0 ? (
                      <div {...ownClick}>
                        <ClientAgentSelect clientId={client._id} agents={agents} value={agentIdOf(client)} className="w-full" />
                      </div>
                    ) : (
                      <span />
                    ))}
                  {demand ? (
                    <div {...ownClick} className="justify-self-start">
                      <DemandStatusSelect demand={demand} canEdit={canEdit && !client.archived} />
                    </div>
                  ) : (
                    <span />
                  )}
                  {index === 0 && (
                    <>
                      <div {...ownClick} className="justify-self-start">{callButton(client, true)}</div>
                      <time className="text-xs tabular-nums text-muted-foreground">{formatDay(client.createdAt)}</time>
                    </>
                  )}
                </div>
              ))}
            </li>
          );
        })}
      </ul>
    </div>
  );

  // Beside the open client, or on a medium screen: the same demands, to read.
  const renderCompactList = () => (
    <ul className={cn("hidden divide-y overflow-hidden rounded-lg border bg-background lg:block", !selected && "xl:hidden")}>
      {clients.map((client) => (
        <li
          key={client._id}
          {...rowProps(client)}
          aria-current={client._id === selected?._id ? "true" : undefined}
          className={cn("space-y-2.5 px-3 py-3", rowClass(client))}
        >
          <div className="flex items-start justify-between gap-2">
            {reference(client)}
            <time className="shrink-0 text-xs tabular-nums text-muted-foreground">{formatDay(client.createdAt)}</time>
          </div>
          {openDemands(client).length === 0 && noDemand}
          {openDemands(client).map((demand) => (
            <div key={demand._id} className="flex items-start gap-3">
              <DemandTypeChip type={demand.type} />
              <div className="min-w-0 flex-1 space-y-1 text-xs text-muted-foreground">
                <div className="flex items-start justify-between gap-2 text-foreground">
                  <DemandProperty demand={demand} className="pt-0.5" />
                  <DemandStatusBadge status={demand.status} />
                </div>
                <DemandBudget demand={demand} />
                <DemandPlace demand={demand} />
              </div>
            </div>
          ))}
        </li>
      ))}
    </ul>
  );

  // Phones and tablets: one card per client, its actions on one even row.
  const renderCards = () => (
    <ul className="grid gap-3 lg:hidden">
      {clients.map((client) => (
        <li
          key={client._id}
          {...rowProps(client)}
          className={cn("flex flex-col gap-3 rounded-xl border bg-background p-3.5", rowClass(client))}
        >
          <div className="space-y-1">
            <div className="flex items-start justify-between gap-2">
              {reference(client)}
              <time className="shrink-0 text-xs tabular-nums text-muted-foreground">{formatDay(client.createdAt)}</time>
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className="min-w-0 truncate text-base font-semibold">{clientName(client)}</p>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </div>
          </div>
          <div className="space-y-3 border-t pt-3">
            {openDemands(client).length === 0 && noDemand}
            {openDemands(client).map((demand) => (
              <div key={demand._id} className="space-y-1.5 text-[13px] text-muted-foreground">
                <div className="flex items-center justify-between gap-2">
                  <DemandTypeChip type={demand.type} />
                  <div {...ownClick}>
                    <DemandStatusSelect demand={demand} canEdit={canEdit && !client.archived} />
                  </div>
                </div>
                <DemandProperty demand={demand} className="text-foreground" />
                <DemandBudget demand={demand} />
                <DemandPlace demand={demand} />
              </div>
            ))}
          </div>
          <div {...ownClick} className="mt-auto space-y-2 border-t pt-3">
            {canAssignAgent && (
              <ClientAgentSelect
                clientId={client._id}
                agents={agents}
                value={agentIdOf(client)}
                className="w-full [&_[data-slot=select-trigger]]:h-11 [&_[data-slot=select-trigger]]:text-sm"
              />
            )}
            <div className="grid grid-cols-2 gap-2">
              {callButton(client, false)}
              <Button asChild variant="outline" className="h-11 w-full rounded-md px-2 font-semibold has-[>svg]:px-2">
                <Link href={`${ROUTES.NEW_FOLLOWUP}?clientId=${client._id}`}>
                  <ListPlus />
                  Suivi
                </Link>
              </Button>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );

  return (
    <div ref={listArea} className={cn("tracking-normal", selected && "lg:grid lg:grid-cols-[minmax(0,12fr)_minmax(0,13fr)] lg:items-start lg:gap-3")}>
      <div className="min-w-0">
        {renderCards()}
        {renderCompactList()}
        {!selected && renderTable()}
      </div>

      {selected && (
        <aside
          key={selected._id}
          style={{ "--panel-height": `max(20rem, 100dvh - ${panelTop + PANEL_GAP}px)` } as React.CSSProperties}
          aria-label={`Fiche de ${clientName(selected)}`}
          className="fixed inset-0 z-40 overflow-y-auto overscroll-contain bg-background pb-[env(safe-area-inset-bottom)] lg:sticky lg:inset-auto lg:top-4 lg:z-auto lg:max-h-(--panel-height) lg:rounded-lg lg:border lg:pb-0"
        >
          <ClientPanel
            client={selected}
            agents={agents}
            canAssignAgent={canAssignAgent}
            canEdit={canEdit}
            isAdministrator={userRole === "ADMIN" || userRole === "DEVELOPER"}
            canArchiveDirectly={userRole === "ADMIN"}
            onNegotiate={(demandId) => setNegotiationFor({ clientId: selected._id, demandId })}
            onCancelArchive={() => handleCancelArchiveRequest(selected._id)}
            cancelingArchive={cancelingArchive}
            onClose={close}
          />
        </aside>
      )}

      {negotiationFor && (
        <OpenNegotiationDialog
          clientId={negotiationFor.clientId}
          demandId={negotiationFor.demandId}
          listings={negotiationListings}
          open
          onOpenChange={(isOpenNow) => !isOpenNow && setNegotiationFor(null)}
        />
      )}
    </div>
  );
}

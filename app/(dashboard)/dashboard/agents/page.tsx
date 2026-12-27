import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, Building2, CalendarCheck2, Eye, Handshake, Users } from "lucide-react";
import ROUTES from "@/constants/routes";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";
import { fetchAgents } from "@/lib/actions/users.action";
import { fetchClients } from "@/lib/actions/client.action";
import { fetchListings } from "@/lib/actions/listings.action";
import { fetchAllFollowUps } from "@/lib/actions/followUp.action";
import { fetchVisits } from "@/lib/actions/visit.action";
import { fetchNegotiationListingOptions, fetchNegotiations } from "@/lib/actions/negotiation.action";
import { NEGOTIATION_STATUSES, VISIT_STATUSES } from "@/constants/values";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import ClientsTable from "@/components/ClientsTable";
import { FollowUpList } from "@/components/followUp/FollowUpList";
import { AgentPicker } from "@/components/agents/AgentPicker";
import { formatDate } from "@/lib/utils";

const PER_TAB = 25;

const TABS = [
  { key: "clients", label: "Clients", icon: Users },
  { key: "listings", label: "Biens", icon: Building2 },
  { key: "followups", label: "Suivis", icon: CalendarCheck2 },
  { key: "visits", label: "Visites", icon: Eye },
  { key: "negotiations", label: "Négociations", icon: Handshake },
] as const;
type TabKey = (typeof TABS)[number]["key"];

const statusLabel = (list: ReadonlyArray<{ value: string; label: string }>, value?: string) =>
  list.find((item) => item.value === value)?.label ?? value ?? "—";

type ListingRow = {
  _id: string;
  referenceCode?: string;
  title?: string;
  price?: number;
  status?: string;
  validationStatus?: string;
  location?: { city?: string };
};
type NegotiationRow = {
  _id: string;
  status?: string;
  createdAt?: string;
  listing?: { referenceCode?: string; title?: string };
  client?: { firstName?: string; lastName?: string; referenceCode?: string };
};

const VALIDATION_LABELS: Record<string, string> = {
  VALIDATED: "Validé",
  APPROVED: "Approuvé",
  NEUTRAL: "À publier",
};

export default async function AgentSupervisionPage({
  searchParams,
}: {
  searchParams: Promise<{ agentId?: string; tab?: string }>;
}) {
  const params = await searchParams;
  const currentUser = await getUserBySessionEmail();
  const role = currentUser.data?.role;
  if (role !== "ADMIN" && role !== "MANAGER" && role !== "DEVELOPER") {
    redirect(ROUTES.DASHBOARD);
  }

  const agentsResult = await fetchAgents();
  const agents = (agentsResult.data ?? []).map((agent) => ({
    _id: String(agent._id),
    name: `${agent.firstname ?? ""} ${agent.lastname ?? ""}`.trim() || agent.email,
  }));
  const tab: TabKey = TABS.some((item) => item.key === params.tab)
    ? (params.tab as TabKey)
    : "clients";
  const agent = agents.find((item) => item._id === params.agentId);

  const header = (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Supervision des agents</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Choisissez un agent pour voir ses clients, ses biens, ses suivis, ses visites et ses négociations.
        </p>
      </div>
      <AgentPicker agents={agents} agentId={agent?._id} tab={tab} />
    </div>
  );

  if (!agent) {
    return (
      <section className="container space-y-6 py-6">
        {header}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {agents.map((item) => (
            <Link key={item._id} href={ROUTES.AGENT_SUPERVISION_DETAIL(item._id)}>
              <Card className="transition-colors hover:border-primary/30 hover:bg-muted/30">
                <CardContent className="flex items-center justify-between p-4">
                  <span className="font-medium">{item.name}</span>
                  <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
                </CardContent>
              </Card>
            </Link>
          ))}
          {agents.length === 0 && <p className="text-sm text-muted-foreground">Aucun agent.</p>}
        </div>
      </section>
    );
  }

  const agentId = agent._id;
  const [clientsResult, listingsResult, todoResult, historyResult, visitsResult, negotiationsResult, listingOptions] =
    await Promise.all([
      fetchClients({ agentId, limit: PER_TAB }),
      fetchListings({ agentId, limit: PER_TAB }),
      fetchAllFollowUps({ agentId, view: "todo", limit: 50 }),
      fetchAllFollowUps({ agentId, view: "history", limit: 20 }),
      fetchVisits({ agentId, limit: PER_TAB }),
      fetchNegotiations({ agentId, limit: PER_TAB }),
      tab === "clients" ? fetchNegotiationListingOptions() : Promise.resolve({ success: true, data: [] }),
    ]);

  const clients = clientsResult.data?.clients ?? [];
  const listings = (listingsResult.data ?? []) as unknown as ListingRow[];
  const followUps = [
    ...(todoResult.data?.followUps ?? []),
    ...(historyResult.data?.followUps ?? []),
  ] as FollowUp[];
  const visits = visitsResult.data?.visits ?? [];
  const negotiations = (negotiationsResult.data?.negotiations ?? []) as unknown as NegotiationRow[];

  const counts: Record<TabKey, number> = {
    clients: clientsResult.data?.total ?? clients.length,
    listings: listingsResult.total ?? listings.length,
    followups: todoResult.data?.total ?? 0,
    visits: visitsResult.data?.total ?? visits.length,
    negotiations: negotiationsResult.data?.total ?? negotiations.length,
  };
  // The full, filterable list for each tab.
  const seeAll: Record<TabKey, string> = {
    clients: `${ROUTES.CLIENTS_DASHBOARD}?agentId=${agentId}`,
    listings: `${ROUTES.LISTINGS_DASHBOARD}?agentId=${agentId}`,
    followups: `${ROUTES.FOLLOWUPS}?agentId=${agentId}`,
    visits: `${ROUTES.VISITS}?agentId=${agentId}`,
    negotiations: `${ROUTES.NEGOTIATIONS}?agentId=${agentId}`,
  };

  return (
    <section className="container space-y-6 py-6">
      {header}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {TABS.map((item) => (
          <Link key={item.key} href={`${ROUTES.AGENT_SUPERVISION_DETAIL(agentId)}&tab=${item.key}`}>
            <Card
              className={`h-full transition-colors hover:bg-muted/30 ${
                tab === item.key ? "border-primary ring-1 ring-primary/30" : ""
              }`}
            >
              <CardContent className="flex items-center gap-3 p-4">
                <item.icon className="h-5 w-5 text-primary" />
                <div>
                  <p className="text-xl font-semibold tabular-nums">{counts[item.key]}</p>
                  <p className="text-xs text-muted-foreground">
                    {item.key === "followups" ? "Suivis à faire" : item.label}
                  </p>
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">
          {TABS.find((item) => item.key === tab)?.label} de {agent.name}
        </h2>
        <Link href={seeAll[tab]} className="flex items-center gap-1 text-sm font-medium text-primary hover:underline">
          Voir la liste complète <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {tab === "clients" &&
        (clients.length ? (
          <ClientsTable
            clients={clients}
            agents={agentsResult.data ?? []}
            userRole={role}
            negotiationListings={listingOptions.data ?? []}
          />
        ) : (
          <Empty text="Aucun client assigné à cet agent." />
        ))}

      {tab === "listings" &&
        (listings.length ? (
          <SimpleTable
            head={["Référence", "Bien", "Ville", "Prix", "Statut"]}
            rows={listings.map((listing) => ({
              key: listing._id,
              href: ROUTES.LISTING_DETAIL_DASHBOARD(listing._id),
              cells: [
                listing.referenceCode ?? "—",
                listing.title ?? "Sans titre",
                listing.location?.city ?? "—",
                listing.price ? `${listing.price.toLocaleString("fr-FR")} DA` : "—",
                <span key="status" className="flex flex-wrap gap-1">
                  <Badge variant="outline">{listing.status ?? "—"}</Badge>
                  {listing.validationStatus && (
                    <Badge variant="secondary">
                      {VALIDATION_LABELS[listing.validationStatus] ?? listing.validationStatus}
                    </Badge>
                  )}
                </span>,
              ],
            }))}
          />
        ) : (
          <Empty text="Aucun bien pour cet agent." />
        ))}

      {tab === "followups" && (
        <FollowUpList followUps={followUps} emptyText="Aucun suivi pour cet agent." />
      )}

      {tab === "visits" &&
        (visits.length ? (
          <SimpleTable
            head={["Date", "Client", "Bien", "Statut"]}
            rows={visits.map((visit) => ({
              key: visit._id,
              // No visit page: open the client's fiche, where the visit is followed up.
              href: visit.client?._id
                ? ROUTES.CLIENT_DETAIL(visit.client._id)
                : visit.listing?._id
                  ? ROUTES.LISTING_DETAIL_DASHBOARD(visit.listing._id)
                  : `${ROUTES.VISITS}?agentId=${agentId}`,
              cells: [
                formatDate(new Date(visit.scheduledAt)),
                visit.client
                  ? `${visit.client.firstName ?? ""} ${visit.client.lastName ?? ""}`.trim() || visit.client.referenceCode
                  : "—",
                visit.listing?.referenceCode ?? visit.listing?.title ?? visit.externalListingRef ?? "Bien externe",
                <Badge key="status" variant="outline">{statusLabel(VISIT_STATUSES, visit.status)}</Badge>,
              ],
            }))}
          />
        ) : (
          <Empty text="Aucune visite pour cet agent." />
        ))}

      {tab === "negotiations" &&
        (negotiations.length ? (
          <SimpleTable
            head={["Ouverte le", "Client", "Bien", "Statut"]}
            rows={negotiations.map((negotiation) => ({
              key: negotiation._id,
              href: ROUTES.NEGOTIATION_DETAIL(negotiation._id),
              cells: [
                negotiation.createdAt ? formatDate(new Date(negotiation.createdAt)) : "—",
                negotiation.client
                  ? `${negotiation.client.firstName ?? ""} ${negotiation.client.lastName ?? ""}`.trim() ||
                    negotiation.client.referenceCode ||
                    "—"
                  : "—",
                negotiation.listing?.referenceCode ?? negotiation.listing?.title ?? "—",
                <Badge key="status" variant="outline">{statusLabel(NEGOTIATION_STATUSES, negotiation.status)}</Badge>,
              ],
            }))}
          />
        ) : (
          <Empty text="Aucune négociation pour cet agent." />
        ))}
    </section>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">{text}</p>;
}

function SimpleTable({
  head,
  rows,
}: {
  head: string[];
  rows: Array<{ key: string; href: string; cells: React.ReactNode[] }>;
}) {
  return (
    <Card className="overflow-x-auto py-0">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b text-left text-muted-foreground">
            {head.map((label) => (
              <th key={label} className="px-4 py-3 font-medium">{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-b last:border-0 hover:bg-muted/40">
              {row.cells.map((cell, index) => (
                <td key={index} className="p-0">
                  <Link href={row.href} className="block px-4 py-3">{cell}</Link>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

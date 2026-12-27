import { Suspense } from "react";
import Link from "next/link";
import { Archive, ArrowLeft } from "lucide-react";
import { fetchPendingArchiveRequests } from "@/lib/actions/archiveRequest.action";
import {
  PendingArchiveRequests,
  PendingCountBadge,
} from "@/components/archive/PendingArchiveRequests";
import type { ArchiveRequestItem } from "@/components/negotiations/ArchiveRequestsList";
import {
  fetchClients,
  fetchClientPipelineCounts,
} from "@/lib/actions/client.action";
import {
  fetchNegotiationListingOptions,
  fetchPendingNegotiationVerificationCount,
} from "@/lib/actions/negotiation.action";
import { fetchAgents } from "@/lib/actions/users.action";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";
import { ListingsSkeleton } from "@/components/skeletons/ListingsSkeleton";
import ClientsTable from "@/components/ClientsTable";
import ClientsFilter from "@/components/ClientsFilter";
import { PaginationControls } from "@/components/PaginationControls";
import { PipelineBar } from "@/components/pipeline/PipelineBar";
import { ClientFilters } from "@/types/client";
import { pluralize } from "@/lib/pluralize";
import ROUTES from "@/constants/routes";
import { canWorkClientPipeline } from "@/constants/values";

const CLIENTS_PER_PAGE = 10;

type SearchParams = {
  agentId?: string;
  qualification?: string;
  type?: string;
  propertyType?: string;
  search?: string;
  page?: string;
  view?: string;
  stage?: string;
  leadSource?: string;
};

async function ClientsContent({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const currentUser = await getUserBySessionEmail();
  const isAdmin =
    currentUser.data?.role === "ADMIN" || currentUser.data?.role === "MANAGER" || currentUser.data?.role === "DEVELOPER";
  const canUsePipeline = canWorkClientPipeline(currentUser.data?.role);

  const isArchiveView = searchParams.view === "archives";
  const page = searchParams.page ? Math.max(1, Number(searchParams.page)) : 1;

  const filterParams: ClientFilters = {
    page,
    limit: CLIENTS_PER_PAGE,
    archived: isArchiveView ? true : undefined,
    includeArchived: Boolean(searchParams.search) && !isArchiveView,
  };

  if (searchParams.agentId && searchParams.agentId !== "__all__") {
    filterParams.agentId = searchParams.agentId;
  }
  if (
    searchParams.qualification &&
    searchParams.qualification !== "__all__"
  ) {
    filterParams.qualificationStatus =
      searchParams.qualification as ClientFilters["qualificationStatus"];
  }
  if (searchParams.type && searchParams.type !== "__all__") {
    filterParams.type = searchParams.type as ClientFilters["type"];
  }
  if (searchParams.propertyType && searchParams.propertyType !== "__all__") {
    filterParams.wantedPropertyType = searchParams.propertyType;
  }
  if (searchParams.search) {
    filterParams.search = searchParams.search;
  }
  if (searchParams.leadSource && searchParams.leadSource !== "__all__") {
    filterParams.leadSource = searchParams.leadSource as ClientFilters["leadSource"];
  }
  if ((canUsePipeline || isAdmin) && !isArchiveView && searchParams.stage) {
    filterParams.pipelineStage =
      searchParams.stage as ClientFilters["pipelineStage"];
  }

  const [result, agentsResult, listingsResult] = await Promise.all([
    fetchClients(filterParams),
    isAdmin ? fetchAgents() : Promise.resolve({ success: true, data: [] }),
    fetchNegotiationListingOptions(),
  ]);

  if (!result.success) {
    return (
      <div className="text-center text-red-500 py-20">
        Impossible de charger les clients.
      </div>
    );
  }

  const clients = result.data?.clients;

  if (!clients || clients.length === 0) {
    return (
      <div className="text-center text-muted-foreground py-20">
        {isArchiveView ? "Aucun client archivé." : "Aucun client trouvé."}
      </div>
    );
  }

  const totalPages = Math.ceil((result.data?.total ?? 0) / CLIENTS_PER_PAGE);

  return (
    <>
      <ClientsTable
        clients={clients}
        agents={isAdmin ? agentsResult.data || [] : []}
        userRole={currentUser.data?.role}
        negotiationListings={listingsResult.data || []}
      />
      <PaginationControls currentPage={page} totalPages={totalPages} />
    </>
  );
}

export default async function ClientPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const currentUser = await getUserBySessionEmail();
  const isAdmin =
    currentUser.data?.role === "ADMIN" || currentUser.data?.role === "MANAGER" || currentUser.data?.role === "DEVELOPER";
  const showStates = isAdmin || canWorkClientPipeline(currentUser.data?.role);
  const isArchiveView = params?.view === "archives";

  const [agentsResult, countsResult, pendingNegotiationVerificationResult, archiveRequestsResult] =
    await Promise.all([
      isAdmin
        ? fetchAgents()
        : Promise.resolve({ success: true, data: [] }),
      showStates && !isArchiveView
        ? fetchClientPipelineCounts()
        : Promise.resolve({ success: true, data: [] }),
      showStates && !isArchiveView
        ? fetchPendingNegotiationVerificationCount()
        : Promise.resolve({ success: true, data: 0 }),
      isAdmin ? fetchPendingArchiveRequests("CLIENT") : undefined,
    ]);
  const archiveRequests = (archiveRequestsResult?.data?.requests ??
    []) as unknown as ArchiveRequestItem[];
  const countOf = (stage: string) =>
    countsResult.data?.find((item) => item.stage === stage)?.count ?? 0;

  return (
    <section className="space-y-3 tracking-normal">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="text-xl font-semibold">{isArchiveView ? "Clients archivés" : "Tous les clients"}</h2>
        <div className="flex items-center gap-3 text-sm">
          {showStates && !isArchiveView && (
            <p className="text-muted-foreground">
              {countOf("TOTAL")} {pluralize(countOf("TOTAL"), "client")} · {countOf("DEMANDS")} {pluralize(countOf("DEMANDS"), "demande")}
            </p>
          )}
          {isAdmin && (
            <Link
              href={isArchiveView ? ROUTES.CLIENTS_DASHBOARD : `${ROUTES.CLIENTS_DASHBOARD}?view=archives`}
              className="inline-flex h-9 items-center gap-2 rounded-lg border bg-background px-3 text-[13px] font-medium transition-colors hover:bg-muted"
            >
              {isArchiveView ? <ArrowLeft className="size-4" /> : <Archive className="size-4" />}
              {isArchiveView ? "Clients actifs" : "Archives"}
              {!isArchiveView && <PendingCountBadge count={archiveRequests.length} />}
            </Link>
          )}
        </div>
      </div>

      {isAdmin && isArchiveView && (
        <PendingArchiveRequests requests={archiveRequests} entityLabel="clients" />
      )}

      {showStates && !isArchiveView && (
        <PipelineBar
          counts={countsResult.data ?? []}
          pendingNegotiationVerificationCount={
            pendingNegotiationVerificationResult.data ?? 0
          }
        />
      )}

      <ClientsFilter
        key={isArchiveView ? "archives" : "active"}
        agents={isAdmin ? agentsResult.data || [] : []}
        canFilterByAgent={isAdmin}
      />

      <Suspense fallback={<ListingsSkeleton />}>
        <ClientsContent searchParams={params} />
      </Suspense>
    </section>
  );
}

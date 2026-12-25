export const dynamic = "force-dynamic";

import { Suspense } from "react";
import { TableSkeleton } from "@/components/skeletons/TableSkeleton";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import ROUTES from "@/constants/routes";
import { Plus } from "lucide-react";
import { fetchAllFollowUps } from "@/lib/actions/followUp.action";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";
import { fetchAgents } from "@/lib/actions/users.action";
import { FollowUpList } from "@/components/followUp/FollowUpList";
import { FollowUpsTabs } from "@/components/followUp/FollowUpsTabs";
import FollowUpsFilter from "@/components/FollowUpsFilter";
import { PaginationControls } from "@/components/PaginationControls";
import { FollowUpFilters } from "@/types/followUp";

const FOLLOW_UPS_PER_PAGE = 25;

const VIEWS = [
  { value: "todo", label: "À faire" },
  { value: "history", label: "Historique" },
  { value: "all", label: "Tout" },
] as const;
type View = (typeof VIEWS)[number]["value"];

type SearchParams = {
  tab?: string;
  agentId?: string;
  type?: string;
  status?: string;
  channel?: string;
  search?: string;
  page?: string;
  view?: string;
};

function currentView(params: SearchParams): View {
  return VIEWS.some((v) => v.value === params.view) ? (params.view as View) : "todo";
}

async function FollowUpsContent({
  tab,
  searchParams,
}: {
  tab: "clients" | "listings";
  searchParams: SearchParams;
}) {
  const currentUser = await getUserBySessionEmail();
  const pageParam = Number(searchParams.page ?? 1);
  const page = Number.isFinite(pageParam) ? Math.max(1, pageParam) : 1;

  // Build filter params, excluding "__all__" values
  const filterParams: FollowUpFilters = {
    page,
    limit: FOLLOW_UPS_PER_PAGE,
    context: tab === "listings" ? "LISTING" : "CLIENT",
  };
  const view = currentView(searchParams);
  if (view !== "all") filterParams.view = view;

  if (searchParams.agentId && searchParams.agentId !== "__all__") {
    filterParams.agentId = searchParams.agentId;
  }
  if (tab === "clients" && searchParams.type && searchParams.type !== "__all__") {
    filterParams.type = searchParams.type as FollowUpFilters["type"];
  }
  if (searchParams.status && searchParams.status !== "__all__") {
    filterParams.status = searchParams.status as FollowUpFilters["status"];
  }
  if (
    tab === "clients" &&
    searchParams.channel &&
    searchParams.channel !== "__all__"
  ) {
    filterParams.channel = searchParams.channel as FollowUpFilters["channel"];
  }
  if (searchParams.search) {
    filterParams.search = searchParams.search;
  }

  const result = await fetchAllFollowUps(filterParams);

  if (!result.success) {
    return (
      <div className="text-center text-red-500 py-20">
        Impossible de charger les suivis.
      </div>
    );
  }

  const followUps = result.data?.followUps;
  const total = result.data?.total ?? 0;
  const totalPages = Math.ceil(total / FOLLOW_UPS_PER_PAGE);

  if (!followUps || total === 0) {
    return (
      <div className="text-center text-muted-foreground py-20">
        {view === "todo"
          ? "Rien à faire pour l’instant."
          : tab === "listings"
            ? "Aucun suivi d'annonce trouvé."
            : "Aucun suivi trouvé."}
      </div>
    );
  }

  return (
    <>
      <p className="text-sm text-muted-foreground">
        {total} suivi{total > 1 ? "s" : ""} · cliquez sur une ligne pour ouvrir la fiche
      </p>
      <FollowUpList
        followUps={followUps}
        showAgent={["ADMIN", "MANAGER", "DEVELOPER"].includes(currentUser.data?.role ?? "")}
      />
      <PaginationControls currentPage={page} totalPages={totalPages} />
    </>
  );
}

export default async function FollowUpsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const tab: "clients" | "listings" =
    params.tab === "listings" ? "listings" : "clients";
  const currentUser = await getUserBySessionEmail();
  const isAdmin =
    currentUser.data?.role === "ADMIN" ||
    currentUser.data?.role === "MANAGER" ||
    currentUser.data?.role === "DEVELOPER";

  const agentsResult = isAdmin
    ? await fetchAgents()
    : { success: true, data: [] };

  return (
    <section className="min-w-0 space-y-4 sm:space-y-6">
      <div className="flex justify-end">
        {tab === "clients" && (
          <Button asChild className="w-full shrink-0 sm:w-auto">
            <Link href={ROUTES.NEW_FOLLOWUP}>
              <Plus className="h-4 w-4" /> Nouveau suivi
            </Link>
          </Button>
        )}
      </div>

      <FollowUpsTabs active={tab} />

      <div className="flex flex-wrap gap-1.5">
        {VIEWS.map((v) => {
          const query = new URLSearchParams();
          if (tab === "listings") query.set("tab", "listings");
          if (v.value !== "todo") query.set("view", v.value);
          const active = currentView(params) === v.value;
          return (
            <Link
              key={v.value}
              href={`${ROUTES.FOLLOWUPS}${query.toString() ? `?${query}` : ""}`}
              className={`rounded-full border px-3 py-1 text-sm transition-colors ${active ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}
            >
              {v.label}
            </Link>
          );
        })}
      </div>

      {tab === "listings" && (
        <p className="text-sm text-muted-foreground">
          Les suivis d&apos;annonces s&apos;ajoutent directement depuis la
          fiche de chaque annonce, dans la section « Historique &amp; Suivis ».
        </p>
      )}

      <FollowUpsFilter
        agents={isAdmin ? agentsResult.data || [] : []}
        canFilterByAgent={isAdmin}
        hideTypeChannel={tab === "listings"}
        searchPlaceholder={
          tab === "listings"
            ? "Rechercher par référence, titre d'annonce, notes..."
            : "Rechercher par code client, nom, téléphone, notes..."
        }
      />

      <Suspense key={`${tab}-${currentView(params)}`} fallback={<TableSkeleton />}>
        <FollowUpsContent tab={tab} searchParams={params} />
      </Suspense>
    </section>
  );
}

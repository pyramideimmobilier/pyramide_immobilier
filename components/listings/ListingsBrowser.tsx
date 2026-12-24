import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { fetchListings } from "@/lib/actions/listings.action";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";
import { ListingTable } from "@/components/listing/ListingTable";
import { TableSkeleton } from "@/components/skeletons/TableSkeleton";
import ListingFilterDashboard from "@/components/ListingFilterDashboard";
import { PaginationControls } from "@/components/PaginationControls";
import { Button } from "@/components/ui/button";
import ROUTES from "@/constants/routes";
import { fetchListingAssignees } from "@/lib/actions/users.action";
import { canManageListingPublication, canValidateListings } from "@/constants/values";
import { CircleAlert } from "lucide-react";
import { fetchPendingArchiveRequests } from "@/lib/actions/archiveRequest.action";
import {
  PendingArchiveRequests,
  PendingCountBadge,
} from "@/components/archive/PendingArchiveRequests";
import type { ArchiveRequestItem } from "@/components/negotiations/ArchiveRequestsList";

const LISTINGS_PER_PAGE = 15;

function canAccessNewListings(role?: string) {
  return role === "ADMIN" || role === "MANAGER" || role === "DEVELOPER";
}

export type ListingsSectionProps = {
  searchParams?: Promise<{
    city?: string;
    status?: string;
    minPrice?: string;
    maxPrice?: string;
    rentMinPrice?: string;
    rentMaxPrice?: string;
    saleMinPrice?: string;
    saleMaxPrice?: string;
    bedrooms?: string;
    minScore?: number;
    propertyType?: string;
    isPremium?: boolean;
    validated?: string;
    page?: string;
    search?: string;
    view?: string;
    sortBy?: string;
    sortOrder?: string;
    agentId?: string;
  }>;
};

type ListingsContentProps = ListingsSectionProps & {
  assignees?: User[];
  canAssignAgent?: boolean;
  assignedToCurrentUser?: boolean;
  /** Mes biens: every view is limited to the current user's listings. */
  onlyMine?: boolean;
  canPublish?: boolean;
  canRequestPublication?: boolean;
  currentUserId?: string;
  canArchiveDirectly?: boolean;
  canValidate?: boolean;
};

async function ListingsContent({
  searchParams,
  assignees = [],
  canAssignAgent = false,
  assignedToCurrentUser = false,
  onlyMine = false,
  canPublish = false,
  canRequestPublication = false,
  currentUserId,
  canArchiveDirectly = false,
  canValidate = false,
}: ListingsContentProps) {
  const params = await searchParams;
  const page = params?.page ? Math.max(1, Number(params.page)) : 1;
  const isArchiveView = params?.view === "archives";
  const isNeutreView = params?.view === "neutre";
  const isApprovedView = params?.view === "approved";
  const isPublishingView = params?.view === "publishing";
  const isActiveView = !isArchiveView && !isNeutreView && !isApprovedView && !isPublishingView;

  const sortBy = params?.sortBy ?? (isActiveView ? "referenceCode" : undefined);
  const sortOrder =
    (params?.sortOrder as "asc" | "desc" | undefined) ??
    (isActiveView ? "desc" : undefined);

  const result = await fetchListings({
    publicationRequested: isPublishingView ? true : undefined,
    isPublished: isPublishingView ? false : undefined,
    assignedToCurrentUser:
      onlyMine || ((isApprovedView || isPublishingView) && assignedToCurrentUser),
    agentId: onlyMine ? undefined : params?.agentId,
    search: params?.search,
    city: params?.city,
    status: params?.status as ListingInput["status"] | undefined,
    minPrice: params?.minPrice ? Number(params.minPrice) : undefined,
    maxPrice: params?.maxPrice ? Number(params.maxPrice) : undefined,
    rentMinPrice: params?.rentMinPrice
      ? Number(params.rentMinPrice)
      : undefined,
    rentMaxPrice: params?.rentMaxPrice
      ? Number(params.rentMaxPrice)
      : undefined,
    saleMinPrice: params?.saleMinPrice
      ? Number(params.saleMinPrice)
      : undefined,
    saleMaxPrice: params?.saleMaxPrice
      ? Number(params.saleMaxPrice)
      : undefined,
    minScore: params?.minScore ? Number(params.minScore) : undefined,
    bedrooms: params?.bedrooms ? Number(params.bedrooms) : undefined,
    propertyType: params?.propertyType,
    isPremium: params?.isPremium,
    isValidated: params?.search
      ? undefined
      : isActiveView || isApprovedView ? true : isNeutreView ? false : undefined,
    validationStatus: params?.search
      ? undefined
      : isActiveView
      ? "VALIDATED"
      : isApprovedView
        ? "APPROVED"
        : isNeutreView
          ? "NEUTRAL"
          : undefined,
    archived: isArchiveView ? true : undefined,
    includeArchived: Boolean(params?.search) && !isArchiveView,
    page,
    limit: LISTINGS_PER_PAGE,
    sortBy,
    sortOrder,
  });

  if (!result.success) {
    return (
      <div className="text-center text-red-500 py-20">
        Impossible de charger les annonces.
      </div>
    );
  }

  const listings = result.data;

  if (!listings || listings.length === 0) {
    return (
      <div className="text-center text-muted-foreground py-20">
        {isPublishingView
            ? "Aucune annonce en attente de publication."
          : isArchiveView
          ? "Aucune annonce archivée."
          : isApprovedView
            ? "Aucune annonce approuvée."
          : isNeutreView
            ? "Aucune nouvelle annonce en attente."
            : "Aucune annonce trouvée."}
      </div>
    );
  }

  const totalPages = Math.ceil((result.total ?? 0) / LISTINGS_PER_PAGE);

  return (
    <>
      <ListingTable
        listings={listings}
        agents={assignees}
        canAssignAgent={canAssignAgent}
        canPublish={canPublish}
        canRequestPublication={canRequestPublication}
        currentUserId={currentUserId}
        publicationReviewMode={isPublishingView}
        canArchiveDirectly={canArchiveDirectly}
        canValidate={canValidate}
      />
      <PaginationControls currentPage={page} totalPages={totalPages} />
    </>
  );
}

export type ListingsScope = "agency" | "mine";

/**
 * The listings table with its tabs. "agency" is Tous les biens; "mine" is
 * Mes biens: the same table, limited to the current user's listings.
 * In Tous les biens an agent sees only the validated and approved listings;
 * the listings to publish and the archived ones are in Mes biens.
 */
export async function ListingsBrowser({
  searchParams,
  scope = "agency",
}: ListingsSectionProps & { scope?: ListingsScope }) {
  const params = await searchParams;
  const user = await getUserBySessionEmail();
  const isMine = scope === "mine";
  const isAgent = user.data?.role === "AGENT";
  const basePath = isMine ? ROUTES.MES_BIENS : ROUTES.LISTINGS_DASHBOARD;
  const canViewNewListings = !isMine && canAccessNewListings(user.data?.role);
  const canAssignAgent = user.data?.role === "ADMIN" || user.data?.role === "DEVELOPER";
  const canPublish = canManageListingPublication(user.data?.role);
  const canRequestPublication = user.data?.role === "AGENT";
  const canFilterByAgent = !isMine && (canAssignAgent || isAgent);
  const canViewArchives = isMine || !isAgent;
  // The gérant accepts or refuses archive requests from the archived listings.
  const canReviewArchives = !isMine && canAccessNewListings(user.data?.role);
  const archiveRequestsResult = canReviewArchives
    ? await fetchPendingArchiveRequests("LISTING")
    : undefined;
  const archiveRequests = (archiveRequestsResult?.data?.requests ??
    []) as unknown as ArchiveRequestItem[];
  const assigneesResult = canFilterByAgent
    ? await fetchListingAssignees()
    : undefined;
  const isArchiveView = canViewArchives && params?.view === "archives";
  const isNeutreView = canViewNewListings && params?.view === "neutre";
  const isApprovedView = params?.view === "approved";
  const canViewPublishingQueue =
    (canPublish || canRequestPublication) && (isMine || !isAgent);
  const isPublishingView = canViewPublishingQueue && params?.view === "publishing";
  const isActiveView = !isArchiveView && !isNeutreView && !isApprovedView && !isPublishingView;

  if (params?.view === "neutre" && !canViewNewListings) {
    redirect(basePath);
  }
  if (params?.view === "publishing" && !canViewPublishingQueue) {
    redirect(isAgent ? `${ROUTES.MES_BIENS}?view=publishing` : basePath);
  }
  if (params?.view === "archives" && !canViewArchives) {
    redirect(`${ROUTES.MES_BIENS}?view=archives`);
  }
  if (params?.view === "social") {
    redirect(basePath);
  }

  const tabClass = (active: boolean) =>
    `px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
      active
        ? "border-blue-600 text-blue-600"
        : "border-transparent text-muted-foreground hover:text-foreground"
    }`;

  return (
    <section className="space-y-10">
      <div className="flex justify-end">
        <Button asChild>
          <Link href={ROUTES.LISTING_ADD}>Ajouter un bien</Link>
        </Button>
      </div>

      <div className="flex flex-wrap gap-2 border-b">
        {canViewNewListings && (
          <Link
            href={`${basePath}?view=neutre`}
            className={tabClass(isNeutreView)}
          >
            Nouvelles annonces
          </Link>
        )}
        <Link
          href={basePath}
          className={tabClass(isActiveView)}
        >
          Annonces validées
        </Link>
        <Link
          href={`${basePath}?view=approved`}
          className={tabClass(isApprovedView)}
        >
          Annonces approuvées
        </Link>
        {canViewPublishingQueue && (
          <Link
            href={`${basePath}?view=publishing`}
            className={tabClass(isPublishingView)}
          >
            Annonces à publier
          </Link>
        )}
        {canViewArchives && (
          <Link
            href={`${basePath}?view=archives`}
            className={tabClass(isArchiveView)}
          >
            Annonces archivées
            <PendingCountBadge count={archiveRequests.length} />
          </Link>
        )}
      </div>

      {canReviewArchives && isArchiveView && (
        <PendingArchiveRequests requests={archiveRequests} entityLabel="biens" />
      )}

      {isNeutreView && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">Annonces à qualifier</p>
            <p className="text-amber-800 dark:text-amber-200/80">
              Les nouvelles annonces sont classées de la plus récente à la plus ancienne. Vérifiez les informations, affectez un agent, puis approuvez ou validez le bien.
            </p>
          </div>
        </div>
      )}

      <Suspense fallback={<TableSkeleton />}>
        <ListingFilterDashboard
          agents={
            isMine || (isApprovedView && isAgent)
              ? []
              : assigneesResult?.data ?? []
          }
          key={
            isPublishingView
                ? "publishing"
              : isArchiveView
              ? "archives"
              : isApprovedView
                ? "approved"
                : isNeutreView
                  ? "neutre"
                  : "active"
          }
        />
        <ListingsContent
          searchParams={searchParams}
          assignees={assigneesResult?.data ?? []}
          canAssignAgent={canAssignAgent}
          assignedToCurrentUser={isAgent}
          onlyMine={isMine}
          canPublish={canPublish}
          canRequestPublication={canRequestPublication}
          currentUserId={user.data?._id?.toString()}
          canArchiveDirectly={user.data?.role === "ADMIN"}
          canValidate={canValidateListings(user.data?.role)}
        />
      </Suspense>
    </section>
  );
}


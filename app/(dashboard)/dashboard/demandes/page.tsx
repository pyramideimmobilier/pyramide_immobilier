import { redirect } from "next/navigation";

import ROUTES from "@/constants/routes";
import { fetchPendingNegotiationRequests } from "@/lib/actions/negotiation.action";
import { fetchPendingArchiveRequests } from "@/lib/actions/archiveRequest.action";

/**
 * The requests page is gone: negotiations are reviewed in Négociations, archive
 * requests in the archived clients and listings. Older notifications still link
 * here, so send the gérant to where something is waiting.
 */
export default async function DemandesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  if (tab === "negotiations") redirect(ROUTES.NEGOTIATION_REQUESTS);

  const [negotiations, clientArchives, listingArchives] = await Promise.all([
    tab === "archive" ? undefined : fetchPendingNegotiationRequests(),
    fetchPendingArchiveRequests("CLIENT"),
    fetchPendingArchiveRequests("LISTING"),
  ]);

  if ((negotiations?.data?.total ?? 0) > 0) redirect(ROUTES.NEGOTIATION_REQUESTS);
  if ((clientArchives.data?.total ?? 0) > 0) redirect(ROUTES.CLIENT_ARCHIVE_REQUESTS);
  if ((listingArchives.data?.total ?? 0) > 0) redirect(ROUTES.LISTING_ARCHIVE_REQUESTS);
  redirect(tab === "archive" ? ROUTES.CLIENT_ARCHIVE_REQUESTS : ROUTES.NEGOTIATION_REQUESTS);
}

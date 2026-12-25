import { fetchClientById } from "@/lib/actions/client.action";
import { fetchFollowUpsByClient } from "@/lib/actions/followUp.action";
import { fetchListingsBySellerClient } from "@/lib/actions/listings.action";
import { fetchClientDealDone, fetchNegotiationListingOptions } from "@/lib/actions/negotiation.action";
import { fetchVisitsByClient } from "@/lib/actions/visit.action";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";
import { canValidateListings, canWorkClientPipeline, isElevatedRole } from "@/constants/values";
import { notFound } from "next/navigation";
import ClientDetailPage from "@/components/clients/ClientDetailPage";
import ClientMatchingPanel from "@/components/clients/ClientMatchingPanel";
import { ClientDemandsSection } from "@/components/clients/ClientDemandsSection";
import { fetchClientDemands } from "@/lib/actions/demand.action";
import { OPEN_DEMAND_STATUSES } from "@/constants/demands";
import { ListingTable } from "@/components/listing/ListingTable";
import { VisitsList } from "@/components/visits/VisitsList";
import { ScheduleVisitDialog } from "@/components/visits/ScheduleVisitDialog";

export default async function ClientDetailRoute({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [clientResult, followUpsResult, visitsResult, dealDoneResult, user, demandsResult] =
    await Promise.all([
      fetchClientById(id),
      fetchFollowUpsByClient(id),
      fetchVisitsByClient(id, 1, 50),
      fetchClientDealDone(id),
      getUserBySessionEmail(),
      fetchClientDemands(id),
    ]);
  const negotiationListingsResult = canWorkClientPipeline(user.data?.role) ? await fetchNegotiationListingOptions() : null;

  if (!clientResult.success || !clientResult.data) {
    notFound();
  }

  const client = clientResult.data;
  const isManager = isElevatedRole(user.data?.role ?? "");
  const canUsePipeline = canWorkClientPipeline(user.data?.role);
  const visits = visitsResult.data?.visits ?? [];

  const demands = demandsResult.data ?? [];
  const openDemands = demands.filter((d) => OPEN_DEMAND_STATUSES.includes(d.status));
  const isBroker = client.profileKind === "BROKER";
  // One person, one record: the same client can look for a property and own some.
  const sellerListingsResult = await fetchListingsBySellerClient(id);
  const ownedListings = sellerListingsResult?.success ? sellerListingsResult.data ?? [] : [];

  return (
    <>
      <ClientDetailPage
        client={client}
        demandsSlot={
          !isBroker && (canUsePipeline || demands.length > 0) ? (
            <ClientDemandsSection
              clientId={client._id}
              demands={demands}
              canEdit={canUsePipeline}
              archived={client.archived}
              negotiationListings={negotiationListingsResult?.data ?? []}
            />
          ) : null
        }
        followUps={followUpsResult.data ?? []}
        dealDone={dealDoneResult.success ? dealDoneResult.data : null}
        canArchiveDirectly={user.data?.role === "ADMIN"}
      />

      {/* Visit history */}
      <div className="container pb-6 space-y-3">
        <div className="flex justify-end">
          <ScheduleVisitDialog prefilledClientId={client._id} />
        </div>
        <VisitsList visits={visits} showAgent={isManager} showClient={false} />
      </div>

      {openDemands.map((demand) => (
        <div key={demand._id} className="container pb-6">
          <ClientMatchingPanel demand={demand} />
        </div>
      ))}
      {ownedListings.length > 0 && (
        <div className="container pb-10 space-y-3">
          <h2 className="text-lg font-semibold">Biens de ce propriétaire</h2>
          <ListingTable listings={ownedListings} currentUserId={user.data?._id?.toString()}
            canValidate={canValidateListings(user.data?.role)} />
        </div>
      )}
    </>
  );
}

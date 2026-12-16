import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { Visit } from "@/models";

const tz = "Africa/Algiers";

/**
 * Link that opens the bon de visite for a visit: the client, the property, and the client's other properties
 * visited the same day (one bon de visite covers up to 4 properties); the date is the visit's.
 */
export async function bonDeVisiteHref(clientId: string, listingId: string, visitId?: string) {
  const visit = visitId ? await Visit.findById(visitId).select("scheduledAt").lean<{ scheduledAt?: Date }>() : null;
  let listingIds = [listingId];
  if (visit?.scheduledAt) {
    const day = formatInTimeZone(visit.scheduledAt, tz, "yyyy-MM-dd");
    const start = fromZonedTime(`${day}T00:00:00`, tz);
    const sameDay = await Visit.find({ client: clientId, status: "SCHEDULED", listing: { $ne: null }, scheduledAt: { $gte: start, $lt: new Date(start.getTime() + 86_400_000) } })
      .select("listing").sort({ scheduledAt: 1 }).lean<Array<{ listing?: unknown }>>();
    listingIds = [...new Set([listingId, ...sameDay.map((item) => String(item.listing))])].slice(0, 4);
  }
  return `/dashboard/documents?${new URLSearchParams({ modele: "bon-visite", client: clientId, bien: listingIds.join(","), ...(visitId ? { visite: visitId } : {}) })}`;
}

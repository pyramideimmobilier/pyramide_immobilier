import { Types } from "mongoose";

import Client from "@/models/client.model";
import Demand from "@/models/demand.model";
import Listing from "@/models/listing.model";
import Negotiation from "@/models/negotiation.model";
import {
  OPEN_DEMAND_STATUSES,
  type DemandStatus,
  type DemandType,
} from "@/constants/demands";
import { DEMAND_RANK as RANK, summarizeDemands } from "@/lib/demand-summary";

/**
 * Server-only helpers (not server actions). A client's pipelineStage and
 * clientTemperature are a summary of its demands: the dashboard, the
 * reminders and the visits still read them, so they are kept in step here
 * whenever a demand changes.
 */

const OPEN_NEGOTIATION_STATUSES = ["PENDING_VERIFICATION", "ACTIVE", "CLOSING", "CLOSING_DEPOSIT", "CLOSING_FINALISATION"];

/** Recompute the client's summary from its demands. An archived client keeps its archived stage. */
export async function syncClientFromDemands(clientId: string | Types.ObjectId) {
  const [client, demands] = await Promise.all([
    Client.findById(clientId).select("archived pipelineStage").lean<{ archived?: boolean; pipelineStage?: string }>(),
    Demand.find({ client: clientId }).select("status").lean<{ status: DemandStatus }[]>(),
  ]);
  if (!client || client.archived || demands.length === 0) return;
  const summary = summarizeDemands(demands.map((d) => d.status));
  await Client.updateOne(
    { _id: clientId },
    summary.clientTemperature
      ? { $set: { pipelineStage: summary.pipelineStage, clientTemperature: summary.clientTemperature } }
      : { $set: { pipelineStage: summary.pipelineStage }, $unset: { clientTemperature: "" } }
  );
}

/** The kind of demand a listing answers: a sale for buyers and investors, a rental for renters. */
function demandTypesForListingStatus(status?: string): DemandType[] {
  return status === "En Location" || status === "Loué" ? ["RENTER"] : ["BUYER", "INVESTOR"];
}

/**
 * The demand a negotiation belongs to: the one it names, otherwise the
 * client's most advanced open demand of the matching kind.
 */
export async function findDemandForNegotiation(input: {
  client: string | Types.ObjectId;
  listing?: string | Types.ObjectId;
  demand?: string | Types.ObjectId | null;
}): Promise<Types.ObjectId | null> {
  if (input.demand) {
    // Only a demand of this client counts.
    const own = await Demand.exists({ _id: input.demand, client: input.client });
    if (own) return own._id as Types.ObjectId;
  }
  const listing = input.listing
    ? await Listing.findById(input.listing).select("status").lean<{ status?: string }>()
    : null;
  const demands = await Demand.find({
    client: input.client,
    status: { $in: OPEN_DEMAND_STATUSES },
    ...(listing ? { type: { $in: demandTypesForListingStatus(listing.status) } } : {}),
  })
    .select("status updatedAt")
    .sort({ updatedAt: -1 })
    .lean<{ _id: Types.ObjectId; status: DemandStatus }[]>();
  if (demands.length === 0) return null;
  return demands.reduce((a, b) => (RANK[b.status] > RANK[a.status] ? b : a))._id;
}

/**
 * Move the demand behind a negotiation, then the client's summary.
 * "back" returns a demand to Chaud when its negotiation is cancelled or
 * refused, unless another negotiation on the same demand is still open.
 * A client with no demand yet (records not migrated) gets the stage directly.
 */
export async function setDemandStatusForNegotiation(
  input: { client: unknown; listing?: unknown; demand?: unknown },
  status: DemandStatus | "back"
): Promise<Types.ObjectId | null> {
  const ref = (value: unknown) =>
    value && typeof value === "object" && "_id" in value ? String((value as { _id: unknown })._id) : value ? String(value) : undefined;
  const clientId = ref(input.client)!;
  const demandId = await findDemandForNegotiation({ client: clientId, listing: ref(input.listing), demand: ref(input.demand) });

  if (!demandId) {
    const legacyStage =
      status === "WON" ? "CLOSED" : status === "back" ? "ACTIVE_SEARCH" : status === "IN_NEGOTIATION" || status === "CLOSING" ? "IN_NEGOTIATION" : undefined;
    if (legacyStage) await Client.updateOne({ _id: clientId, archived: { $ne: true } }, { $set: { pipelineStage: legacyStage } });
    return null;
  }

  if (status === "back") {
    const [demand, stillOpen] = await Promise.all([
      Demand.findById(demandId).select("status").lean<{ status: DemandStatus }>(),
      Negotiation.exists({ demand: demandId, status: { $in: OPEN_NEGOTIATION_STATUSES } }),
    ]);
    if (!stillOpen && demand && (demand.status === "IN_NEGOTIATION" || demand.status === "CLOSING")) {
      await Demand.updateOne({ _id: demandId }, { $set: { status: "HOT" } });
    }
  } else {
    await Demand.updateOne(
      { _id: demandId },
      status === "WON"
        ? { $set: { status, closedAt: new Date() } }
        : { $set: { status }, $unset: { closedAt: "", closeReason: "" } }
    );
  }
  await syncClientFromDemands(clientId);
  return demandId;
}

const CRITERIA_FIELDS = [
  "budgetMin", "budgetMax", "priceCurrency", "wantedArea", "wantedAreaMin", "city",
  "wantedPropertyType", "wantedLayoutNotation", "rooms", "roomsMax", "furnished",
  "floorMin", "floorMax", "preferredLocation",
] as const;

/**
 * For screens that show one search per client (documents, suivi): fill the
 * client's search fields from its most advanced open demand. Clients without
 * a demand keep what is stored on them.
 */
export async function withMainDemandCriteria<T extends { _id: unknown }>(clients: T[]): Promise<T[]> {
  if (clients.length === 0) return clients;
  const demands = await Demand.find({
    client: { $in: clients.map((c) => c._id) },
    status: { $in: OPEN_DEMAND_STATUSES },
  })
    .sort({ updatedAt: -1 })
    .lean<(Record<string, unknown> & { client: Types.ObjectId; status: DemandStatus })[]>();
  const main = new Map<string, (typeof demands)[number]>();
  for (const d of demands) {
    const key = String(d.client);
    const current = main.get(key);
    if (!current || RANK[d.status] > RANK[current.status]) main.set(key, d);
  }
  return clients.map((client) => {
    const demand = main.get(String(client._id));
    if (!demand) return client;
    const criteria = Object.fromEntries(CRITERIA_FIELDS.map((f) => [f, demand[f]]));
    // The client keeps its own city when the demand names none.
    if (!criteria.city) delete criteria.city;
    return { ...client, ...criteria };
  });
}

"use server";

import { Client, Demand, Listing } from "@/models";
import { OPEN_DEMAND_STATUSES } from "@/constants/demands";
import type { Types } from "mongoose";
import dbConnect from "@/lib/mongoose";
import handleError from "@/lib/handlers/error";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";
import { isElevatedRole } from "@/constants/values";

// ─── Helpers ────────────────────────────────────────────────────────────────

type BudgetWindow = {
  targetBudget: number;
  min: number;
  max: number;
  exactMin: number;
  exactMax: number;
};

function getListingStatusForClient(client: Client): Listing["status"] | null {
  if (client.type === "BUYER" || client.type === "INVESTOR") return "En Vente";
  if (client.type === "RENTER") return "En Location";
  return null;
}

function getClientTypesForListing(listing: Listing): Array<Client["type"]> {
  if (listing.status === "En Vente") return ["BUYER", "INVESTOR"];
  if (listing.status === "En Location") return ["RENTER"];
  return [];
}

/** A demand for an apartment is only answered by apartments; "Autre" accepts everything. */
function propertyTypeFits(listing: Listing, client: Client): boolean {
  const kind = (type?: string) => {
    const name = type?.trim().toLowerCase();
    return name === "commercial" ? "local commercial" : name;
  };
  const wanted = kind(client.wantedPropertyType);
  return !wanted || wanted === "autre" || wanted === kind(listing.propertyType);
}

function getBudgetWindow(client: Client): BudgetWindow | null {
  // Listings are priced in dinars: a budget in euros or dollars cannot be compared with them.
  if (client.priceCurrency && client.priceCurrency !== "DZD") return null;

  const budgetReference =
    client.budgetMax !== undefined
      ? Number(client.budgetMax)
      : client.budgetMin !== undefined
        ? Number(client.budgetMin)
        : undefined;

  if (budgetReference === undefined || isNaN(budgetReference)) {
    return null;
  }

  return {
    targetBudget: budgetReference,
    min: Math.max(0, budgetReference * 0.85),
    max: budgetReference * 1.35,
    exactMin: client.budgetMin !== undefined ? Number(client.budgetMin) : 0,
    exactMax:
      client.budgetMax !== undefined
        ? Number(client.budgetMax)
        : Number.POSITIVE_INFINITY,
  };
}

function getPriceScore(price: number, window: BudgetWindow): number {
  if (window.exactMin == 0) window.exactMin = window.targetBudget * 0.8;
  if (price >= window.exactMin && price <= window.exactMax) {
    return 2;
  }

  if (price < window.min) {
    return 0;
  } else {
    return 1;
  }
}

function getAreaScore(listing: Listing, client: Client): number {
  if (client.wantedArea === undefined) {
    return 0;
  }

  const area = Number(listing.features.area);
  const targetArea = Number(client.wantedArea);

  if (isNaN(area) || isNaN(targetArea) || targetArea <= 0) {
    return 0;
  }

  const exactLower = targetArea * 0.85;
  const exactUpper = targetArea * 1.15;
  const toleranceLower = targetArea * 0.65;
  const toleranceUpper = targetArea * 1.35;

  if (area >= exactLower && area <= exactUpper) {
    return 2;
  }

  if (area >= toleranceLower && area <= toleranceUpper) {
    return 1;
  }

  return 0;
}

/** A client wanting F3 ou F4 (rooms 3, roomsMax 4) accepts both; a single rooms value is exact. */
function roomsFit(count: number | undefined, client: Client) {
  if (count === undefined || client.rooms === undefined) return false;
  return client.roomsMax !== undefined && client.roomsMax > client.rooms ? count >= client.rooms && count <= client.roomsMax : count === client.rooms;
}

function scoreListing(listing: Listing, client: Client): number {
  let score = 0;

  if (
    client.city &&
    listing.location.city.toLowerCase() === client.city.toLowerCase()
  ) {
    score += 2;
  }

  if (
    client.wantedPropertyType &&
    listing.propertyType.toLowerCase() ===
      client.wantedPropertyType.toLowerCase()
  ) {
    score += 2;
  }

  const price = Number(listing.price);
  const budgetWindow = getBudgetWindow(client);
  if (!isNaN(price) && budgetWindow) {
    score += getPriceScore(price, budgetWindow);
  }

  score += getAreaScore(listing, client);

  if (
    client.rooms !== undefined &&
    roomsFit(listing.features.roomCount ?? listing.features.bedrooms, client)
  ) {
    score += 3;
  }

  if (client.furnished && listing.features.furnished) score += 1;

  if (client.wantedLayoutNotation && listing.features.layoutNotation === client.wantedLayoutNotation) {
    score += 1;
  }

  return score;
}

function scoreClient(
  client: Client & {
    wantedPropertyType?: string;
    rooms?: number;
    wantedLayoutNotation?: "F" | "T";
    city?: string;
    budgetMin?: number;
    budgetMax?: number;
  },
  listing: Listing
): number {
  let score = 0;

  if (
    client.city &&
    listing.location.city.toLowerCase() === client.city.toLowerCase()
  ) {
    score += 2;
  }

  if (
    client.wantedPropertyType &&
    listing.propertyType.toLowerCase() ===
      client.wantedPropertyType.toLowerCase()
  ) {
    score += 2;
  }

  const price = Number(listing.price);
  const budgetWindow = getBudgetWindow(client);
  if (!isNaN(price) && budgetWindow) {
    score += getPriceScore(price, budgetWindow);
  }

  score += getAreaScore(listing, client);

  if (
    client.rooms !== undefined &&
    roomsFit(listing.features.roomCount ?? listing.features.bedrooms, client)
  ) {
    score += 3;
  }

  if (client.furnished && listing.features.furnished) score += 1;


  if (client.wantedLayoutNotation && listing.features.layoutNotation === client.wantedLayoutNotation) {
    score += 1;
  }

  return score;
}

// ─── Actions ─────────────────────────────────────────────────────────────────

export type MatchedListing = Listing & {
  matchScore: number;
  overBudget?: boolean;
};
/** A client matched through one of its demands: the client's identity with that demand's criteria. */
export type MatchedClient = Client & { matchScore: number; demandId: string; demandStatus: string };

/**
 * Given a demand, return up to 20 listings ranked by match score.
 * The agent's clients are matched with the listings of the whole agency.
 */
export async function matchDemandToListings(
  demandId: string
): Promise<ActionResponse<MatchedListing[]>> {
  try {
    await dbConnect();

    const currentUser = await getUserBySessionEmail();
    if (!currentUser.data) return { success: false, error: { message: "Non autorisé" }, status: 401 };

    const demand = await Demand.findById(demandId).lean<Client & { client: Types.ObjectId }>();
    if (!demand) {
      return { success: false, error: { message: "Demande introuvable" } };
    }
    const owner = await Client.findById(demand.client).select("assignedAgent").lean<{ assignedAgent?: Types.ObjectId }>();
    // The demand's criteria are read the same way as the client's used to be.
    const client = demand as unknown as Client;
    const assignedAgentId = owner?.assignedAgent?.toString();
    if (!assignedAgentId) return { success: true, data: [] };
    if (!isElevatedRole(currentUser.data.role) && assignedAgentId !== currentUser.data._id.toString()) {
      return { success: false, error: { message: "Ce client ne vous est pas attribué" }, status: 403 };
    }

    const statusFilter = getListingStatusForClient(client);

    if (!statusFilter) {
      return { success: true, data: [] };
    }

    const listings = await Listing.find({
      status: statusFilter,
      archived: { $ne: true },
    })
      .select(
        "referenceCode title propertyType status location price features.bedrooms features.roomCount features.layoutNotation features.area evaluation.finalScore isPublished images coverImage"
      )
      .lean<Listing[]>();

    const budgetWindow = getBudgetWindow(client);
    const scored: MatchedListing[] = listings
      .filter((l) => propertyTypeFits(l, client))
      .map((l) => {
        const price = Number(l.price);
        const budgetMax =
          client.budgetMax !== undefined ? Number(client.budgetMax) : undefined;
        const overBudget =
          budgetWindow !== null &&
          budgetMax !== undefined &&
          !isNaN(price) &&
          price > budgetMax &&
          price <= budgetMax * 1.35;
        return { ...l, matchScore: scoreListing(l, client), overBudget };
      })
      .filter((l) => {
        const price = Number(l.price);
        const withinBudgetWindow =
          budgetWindow === null ||
          (!isNaN(price) &&
            price >= budgetWindow.min &&
            price <= budgetWindow.max);
        return l.matchScore >= 1 && withinBudgetWindow;
      })
      .sort((a, b) => b.matchScore - a.matchScore)
      .slice(0, 20);

    return { success: true, data: JSON.parse(JSON.stringify(scored)) };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/**
 * Given a listing, return up to 8 BUYER/RENTER clients ranked by match score.
 */
export async function matchListingToClients(
  listingId: string,
  agencyWide = false
): Promise<ActionResponse<MatchedClient[]>> {
  try {
    await dbConnect();

    const currentUser = await getUserBySessionEmail();
    if (!currentUser.data) return { success: false, error: { message: "Non autorisé" }, status: 401 };

    const listing = await Listing.findById(listingId).lean<Listing>();
    if (!listing) {
      return { success: false, error: { message: "Annonce introuvable" } };
    }
    const assignedAgentId = listing.agent?.toString();
    if (!assignedAgentId) return { success: true, data: [] };
    if (!isElevatedRole(currentUser.data.role) && assignedAgentId !== currentUser.data._id.toString()) {
      return { success: false, error: { message: "Ce bien ne vous est pas attribué" }, status: 403 };
    }

    const typeFilter = getClientTypesForListing(listing);

    if (typeFilter.length === 0) {
      return { success: true, data: [] };
    }

    const agencyClients = await Client.find({
      archived: { $ne: true },
      ...(!agencyWide ? { assignedAgent: listing.agent } : {}),
    })
      .select("referenceCode firstName lastName phone assignedAgent")
      .lean<Client[]>();
    const clientById = new Map(agencyClients.map((c) => [String(c._id), c]));
    const demands = await Demand.find({
      client: { $in: agencyClients.map((c) => c._id) },
      status: { $in: OPEN_DEMAND_STATUSES },
      type: { $in: typeFilter },
    }).lean<(Client & { client: Types.ObjectId; status: string })[]>();
    // One entry per demand: the client's identity with the demand's criteria.
    const clients = demands.map((d) => {
      const owner = clientById.get(String(d.client))!;
      return {
        ...d,
        _id: owner._id,
        demandId: String(d._id),
        demandStatus: d.status,
        referenceCode: owner.referenceCode,
        firstName: owner.firstName,
        lastName: owner.lastName,
        phone: owner.phone,
      } as unknown as Client & { demandId: string; demandStatus: string };
    });

    const budgetWindowCache = clients.reduce<
      Record<string, ReturnType<typeof getBudgetWindow>>
    >(
      (acc, client) => {
        acc[client.demandId] = getBudgetWindow(client);
        return acc;
      },
      {} as Record<string, ReturnType<typeof getBudgetWindow>>
    );

    const scored: MatchedClient[] = clients
      .filter((c) => propertyTypeFits(listing, c))
      .map((c) => ({ ...c, matchScore: scoreClient(c, listing) }))
      .filter((c) => {
        const budgetWindow = budgetWindowCache[c.demandId];
        const price = Number(listing.price);
        const withinBudgetWindow =
          budgetWindow === null ||
          (!isNaN(price) &&
            price >= budgetWindow.min &&
            price <= budgetWindow.max);
        return c.matchScore >= 1 && withinBudgetWindow;
      })
      .sort((a, b) => b.matchScore - a.matchScore)
      .slice(0, 8);

    return { success: true, data: JSON.parse(JSON.stringify(scored)) };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

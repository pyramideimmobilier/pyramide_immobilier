"use server";

import { NextResponse } from "next/server";
import { toClientState, type ClientState } from "@/constants/demands";
import { Types } from "mongoose";
import dbConnect from "@/lib/mongoose";
import { fromZonedTime, toZonedTime } from "date-fns-tz";
import { Listing, Client, FollowUp, User, Negotiation, Demand } from "@/models";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";

const ZONE = "Africa/Algiers";

/** Midnight (Algiers) of the given Algiers calendar day, as an instant. */
function algiersMidnight(year: number, month: number, day: number) {
  const pad = (n: number) => String(n).padStart(2, "0");
  const d = new Date(Date.UTC(year, month, day));
  return fromZonedTime(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T00:00:00`, ZONE);
}

function clientDisplayName(client: { firstName?: string; lastName?: string; referenceCode?: string }) {
  return [client.firstName, client.lastName].filter(Boolean).join(" ").trim() || client.referenceCode || "Client";
}

export async function GET() {
  try {
    await dbConnect();

    // Derive identity and permissions from the authenticated account. Never
    // trust role or userId query parameters for access control.
    const currentUser = await getUserBySessionEmail();
    if (!currentUser.data?._id) {
      return NextResponse.json(
        { success: false, error: { message: "Non autorisé" } },
        { status: 401 }
      );
    }

    const role = currentUser.data.role;
    const userId = currentUser.data._id.toString();
    const isAdmin = role === "ADMIN" || role === "MANAGER" || role === "DEVELOPER";
    const isAssistant = role === "ASSISTANT";
    const userObjectId = Types.ObjectId.isValid(userId)
      ? new Types.ObjectId(userId)
      : null;

    // Base filters scoped to the current user when not admin
    const listingFilter = isAdmin || isAssistant
      ? { archived: { $ne: true } }
      : { agent: userId, archived: { $ne: true } };
    // As in the clients list: an owner (SELLER) counts as a client only once
    // they have a demand of their own.
    const clientsWithDemand = await Demand.distinct("client");
    const listedClients = { $or: [{ type: { $ne: "SELLER" } }, { _id: { $in: clientsWithDemand } }] };
    const ownClients = [{ assignedAgent: userId }, { createdBy: userId }];
    const clientFilter = isAdmin || isAssistant
      ? { archived: { $ne: true }, $and: [listedClients] }
      : { archived: { $ne: true }, $and: [listedClients, { $or: ownClients }] };
    const allClientsFilter = isAdmin || isAssistant
      ? { $and: [listedClients] }
      : { $and: [listedClients, { $or: ownClients }] };
    const followUpFilter = isAdmin ? {} : { agent: userId };
    const negotiationFilter = isAdmin
      ? {}
      : { agent: userObjectId ?? new Types.ObjectId() };
    const activityListingFilter = isAdmin
      ? {}
      : { agent: userId };
    const activityClientFilter = isAdmin
      ? { archived: { $ne: true } }
      : isAssistant
        ? { createdBy: userId, archived: { $ne: true } }
        : clientFilter;
    const activityFollowUpFilter = isAdmin ? {} : { agent: userId };

    // 2. Calculate date ranges, on the agency's calendar (Algiers), whatever
    // the server's own time zone.
    const now = new Date();
    const local = toZonedTime(now, ZONE);
    const [y, m, d] = [local.getFullYear(), local.getMonth(), local.getDate()];
    const startOfMonth = algiersMidnight(y, m, 1);
    const startOfLastMonth = algiersMidnight(y, m - 1, 1);
    const startOfDay = algiersMidnight(y, m, d);
    const endOfDay = new Date(algiersMidnight(y, m, d + 1).getTime() - 1);
    // Open suivis: to do, whether or not a job has marked them late.
    const openFollowUp = { status: { $in: ["PENDING", "OVERDUE"] } };
    // Late: marked so, or still to do with its reminder already past.
    const lateFollowUp = {
      $or: [{ status: "OVERDUE" }, { status: "PENDING", reminderAt: { $lt: now } }],
    };
    // Done in a range: by completedAt, or updatedAt for those done before it existed.
    const doneBetween = (from: Date, to?: Date) => {
      const range = to ? { $gte: from, $lte: to } : { $gte: from };
      return {
        status: "DONE",
        $or: [{ completedAt: range }, { completedAt: { $exists: false }, updatedAt: range }],
      };
    };

    // 3. Get all stats in parallel for better performance
    const [
      // Listings stats
      totalListings,
      activeListings,
      soldListings,
      listingsThisMonth,
      listingsLastMonth,

      // Clients stats
      totalClients,
      newClients,
      qualifiedClients,
      totalBuyerRenterClients,
      qualifiedBuyerRenterThisMonth,
      buyerRenterClientsThisMonth,
      clientsThisMonth,
      clientsLastMonth,

      // Follow-ups stats
      pendingFollowUps,
      overdueFollowUps,
      todayFollowUps,
      completedFollowUpsThisMonth,
      activeNegotiations,
      closedDeals,
      closedDealsThisMonth,

      // Revenue
      closedTransactions,
      totalGainAggregation,
      monthlyGainAggregation,

      // For charts
      allListings,
      allClients,
    ] = await Promise.all([
      // Listings
      Listing.countDocuments(listingFilter),
      Listing.countDocuments({
        ...listingFilter,
        status: { $in: ["En Vente", "En Location"] },
      }),
      Negotiation.countDocuments({ ...negotiationFilter, status: "DEAL_DONE" }),
      Listing.countDocuments({
        ...listingFilter,
        createdAt: { $gte: startOfMonth },
      }),
      Listing.countDocuments({
        ...listingFilter,
        createdAt: { $gte: startOfLastMonth, $lt: startOfMonth },
      }),

      // Clients
      Client.countDocuments(clientFilter),
      Client.countDocuments({
        ...clientFilter,
        qualificationStatus: { $in: ["NEW", "NEUTRAL", "NO_RESPONSE", null] },
      }),
      Client.countDocuments({
        ...clientFilter,
        qualificationStatus: { $in: ["QUALIFIED", "WARM", "HOT", "COLD"] },
      }),
      Client.countDocuments({
        ...allClientsFilter,
        type: { $in: ["BUYER", "RENTER"] },
      }),
      Client.countDocuments({
        ...clientFilter,
        qualificationStatus: { $in: ["QUALIFIED", "WARM", "HOT", "COLD"] },
        type: { $in: ["BUYER", "RENTER"] },
        createdAt: { $gte: startOfMonth },
      }),
      Client.countDocuments({
        ...allClientsFilter,
        type: { $in: ["BUYER", "RENTER"] },
        createdAt: { $gte: startOfMonth },
      }),
      Client.countDocuments({
        ...clientFilter,
        createdAt: { $gte: startOfMonth },
      }),
      Client.countDocuments({
        ...clientFilter,
        createdAt: { $gte: startOfLastMonth, $lt: startOfMonth },
      }),

      // Follow-ups
      FollowUp.countDocuments({ ...followUpFilter, ...openFollowUp }),
      FollowUp.countDocuments({ ...followUpFilter, ...lateFollowUp }),
      FollowUp.countDocuments({
        ...followUpFilter,
        ...openFollowUp,
        reminderAt: { $gte: startOfDay, $lte: endOfDay },
      }),
      FollowUp.countDocuments({ ...followUpFilter, ...doneBetween(startOfMonth) }),
      Negotiation.countDocuments({
        ...negotiationFilter,
        status: {
          $in: [
            "ACTIVE",
            "CLOSING",
            "CLOSING_DEPOSIT",
            "CLOSING_FINALISATION",
          ],
        },
      }),
      Negotiation.countDocuments({
        ...negotiationFilter,
        status: "DEAL_DONE",
      }),
      Negotiation.countDocuments({
        ...negotiationFilter,
        status: "DEAL_DONE",
        closedAt: { $gte: startOfMonth },
      }),

      // Revenue (always global for admin, scoped for agent)
      Negotiation.find({ ...negotiationFilter, status: "DEAL_DONE" })
        .select("closingDetails.finalPrice closedAt")
        .lean(),
      Negotiation.aggregate([
        {
          $match: {
            ...negotiationFilter,
            status: "DEAL_DONE",
          },
        },
        {
          $group: {
            _id: null,
            amount: {
              $sum: {
                $ifNull: [
                  "$closingDetails.commissionAmount",
                  {
                    $divide: [
                      {
                        $multiply: [
                          { $ifNull: ["$closingDetails.finalPrice", 0] },
                          {
                            $ifNull: [
                              "$closingDetails.commissionPercentage",
                              0,
                            ],
                          },
                        ],
                      },
                      100,
                    ],
                  },
                ],
              },
            },
          },
        },
      ]),
      Negotiation.aggregate([
        {
          $match: {
            ...negotiationFilter,
            status: "DEAL_DONE",
            closedAt: { $gte: startOfMonth },
          },
        },
        {
          $group: {
            _id: null,
            amount: {
              $sum: {
                $ifNull: [
                  "$closingDetails.commissionAmount",
                  {
                    $divide: [
                      {
                        $multiply: [
                          { $ifNull: ["$closingDetails.finalPrice", 0] },
                          {
                            $ifNull: [
                              "$closingDetails.commissionPercentage",
                              0,
                            ],
                          },
                        ],
                      },
                      100,
                    ],
                  },
                ],
              },
            },
          },
        },
      ]),

      // For charts
      Listing.find(listingFilter)
        .select("propertyType status price createdAt")
        .lean(),
      Client.find(clientFilter)
        .select("qualificationStatus type createdAt")
        .lean(),
    ]);

    // Financial history comes from recorded closings, including archived properties.
    const soldListingsForRevenue = closedTransactions.map((deal) => ({
      price: deal.closingDetails?.finalPrice ?? 0,
      updatedAt: deal.closedAt,
    }));
    // 4. Calculate revenue
    const totalRevenue = soldListingsForRevenue.reduce(
      (sum, listing) => sum + (listing.price || 0),
      0
    );

    const monthlyRevenue = soldListingsForRevenue
      .filter((l) => new Date(l.updatedAt) >= startOfMonth)
      .reduce((sum, listing) => sum + (listing.price || 0), 0);
    const totalGainedAmount = totalGainAggregation[0]?.amount ?? 0;
    const monthlyGainedAmount = monthlyGainAggregation[0]?.amount ?? 0;

    // 5. Calculate percentage changes
    const calculateChange = (current: number, previous: number) => {
      if (previous === 0) return current > 0 ? 100 : 0;
      return Math.round(((current - previous) / previous) * 100);
    };

    const listingsChange = calculateChange(
      listingsThisMonth,
      listingsLastMonth
    );
    const clientsChange = calculateChange(clientsThisMonth, clientsLastMonth);

    // 6. Get agent performance (admin/manager only)
    let agentPerformance: Array<{
      agent: { _id: string; name: string; profileImage?: string; role: string };
      listingsCount: number;
      activeListingsCount: number;
      clientsCount: number;
      qualifiedClientsCount: number;
      followUpsCount: number;
      overdueFollowUpsCount: number;
      salesCount: number;
    }> = [];

    if (isAdmin) {
      const agents = (await User.find({
        role: { $in: ["AGENT", "MANAGER", "ADMIN"] },
      }).select("name email profileImage role")) as User[];

      agentPerformance = await Promise.all(
        agents.map(async (agent) => {
          const [
            listingsCount,
            activeListingsCount,
            clientsCount,
            qualifiedClientsCount,
            followUpsCount,
            overdueFollowUpsCount,
            salesCount,
          ] =
            await Promise.all([
              Listing.countDocuments({ agent: agent._id, archived: { $ne: true } }),
              Listing.countDocuments({
                agent: agent._id,
                archived: { $ne: true },
                status: { $in: ["En Vente", "En Location"] },
              }),
              Client.countDocuments({ assignedAgent: agent._id, archived: { $ne: true }, $and: [listedClients] }),
              Client.countDocuments({
                assignedAgent: agent._id,
                archived: { $ne: true },
                $and: [listedClients],
                qualificationStatus: { $in: ["QUALIFIED", "WARM", "HOT", "COLD"] },
              }),
              FollowUp.countDocuments({ agent: agent._id }),
              FollowUp.countDocuments({ agent: agent._id, ...lateFollowUp }),
              Negotiation.countDocuments({ agent: agent._id, status: "DEAL_DONE" }),
            ]);

          return {
            agent: {
              _id: agent._id.toString(),
              name: agent.name,
              profileImage: agent.profileImage,
              role: agent.role,
            },
            listingsCount,
            activeListingsCount,
            clientsCount,
            qualifiedClientsCount,
            followUpsCount,
            overdueFollowUpsCount,
            salesCount,
          };
        })
      );
    }

    // 6.5 Get today's events for agent dashboard
    interface TodayEvent {
      _id: string;
      type: string;
      reminderAt: Date;
      client?: { firstName: string; lastName: string; referenceCode?: string };
      listing?: { title: string };
    }

    const todayEvents = (await FollowUp.find({
      ...followUpFilter,
      reminderAt: { $gte: startOfDay, $lte: endOfDay },
    })
      .populate("client", "firstName lastName referenceCode")
      .populate("listing", "title")
      .sort({ reminderAt: 1 })
      .lean()) as unknown as TodayEvent[];

    const formattedTodayEvents = todayEvents.map((event) => ({
      id: event._id.toString(),
      title:
        event.listing?.title ||
        (event.client
          ? clientDisplayName(event.client)
          : event.type),
      time: new Date(event.reminderAt).toLocaleTimeString("fr-FR", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: ZONE,
      }),
      type: event.type === "VISIT" ? "visit" : "followup",
      clientName: event.client
        ? clientDisplayName(event.client)
        : undefined,
    }));

    // 6.6 Get completed today count
    const completedToday = await FollowUp.countDocuments({
      ...followUpFilter,
      ...doneBetween(startOfDay, endOfDay),
    });

    const [priorityClientsRaw, priorityListingsRaw] = await Promise.all([
      Client.find({ ...clientFilter, isFastTrack: true })
        .select("referenceCode firstName lastName fastTrackReason assignedAgent")
        .populate("assignedAgent", "firstname lastname")
        .sort({ fastTrackAt: -1 })
        .limit(10)
        .lean(),
      Listing.find({ ...listingFilter, isFastTrack: true })
        .select("referenceCode title fastTrackReason agent")
        .populate("agent", "firstname lastname")
        .sort({ fastTrackAt: -1 })
        .limit(10)
        .lean(),
    ]);
    const priorityOpportunities = {
      clients: priorityClientsRaw.map((item) => {
        const value = item as unknown as { _id: Types.ObjectId; referenceCode?: string; firstName?: string; lastName?: string; fastTrackReason?: string; assignedAgent?: { firstname?: string; lastname?: string } };
        return { _id: value._id.toString(), referenceCode: value.referenceCode, label: [value.firstName, value.lastName].filter(Boolean).join(" ") || value.referenceCode || "Client", reason: value.fastTrackReason, agentName: value.assignedAgent ? [value.assignedAgent.firstname, value.assignedAgent.lastname].filter(Boolean).join(" ") : undefined };
      }),
      listings: priorityListingsRaw.map((item) => {
        const value = item as unknown as { _id: Types.ObjectId; referenceCode?: string; title?: string; fastTrackReason?: string; agent?: { firstname?: string; lastname?: string } };
        return { _id: value._id.toString(), referenceCode: value.referenceCode, label: value.referenceCode || value.title || "Bien", reason: value.fastTrackReason, agentName: value.agent ? [value.agent.firstname, value.agent.lastname].filter(Boolean).join(" ") : undefined };
      }),
    };

    // 7. Get recent activities (scoped by role)
    const [recentListings, recentClients, recentFollowUps, recentSales] =
      await Promise.all([
        Listing.find(activityListingFilter)
          .sort({ createdAt: -1 })
          .limit(3)
          .populate("agent", "name profileImage")
          .lean(),
        Client.find(activityClientFilter)
          .sort({ createdAt: -1 })
          .limit(3)
          .populate("createdBy", "name profileImage")
          .lean(),
        FollowUp.find(activityFollowUpFilter)
          .sort({ createdAt: -1 })
          .limit(3)
          .populate("agent", "name profileImage")
          .populate("client", "firstName lastName referenceCode")
          .lean(),
        Negotiation.find({ ...negotiationFilter, status: "DEAL_DONE" })
          .sort({ closedAt: -1 })
          .limit(3)
          .populate("listing", "title status")
          .populate("agent", "name profileImage")
          .lean(),
      ]);

    // Check for late follow-ups (clients without follow-up within 30 minutes)
    const clientActivitiesWithLateCheck = await Promise.all(
      recentClients.map(async (c) => {
        const clientCreatedAt = new Date(c.createdAt);
        const thirtyMinutesLater = new Date(
          clientCreatedAt.getTime() + 30 * 60 * 1000
        );

        // Find if any follow-up was created within 30 minutes of client creation
        const followUpWithinTime = await FollowUp.findOne({
          client: c._id,
          createdAt: {
            $gte: clientCreatedAt,
            $lte: thirtyMinutesLater,
          },
        }).lean();

        return {
          type: "client" as const,
          entityId: String(c._id),
          title: "Nouveau client",
          description: `${clientDisplayName({ firstName: c.firstName, lastName: c.lastName, referenceCode: c.referenceCode })} - ${c.type}`,
          timestamp: c.createdAt,
          user: {
            name: c.createdBy?.name || "Agent",
            profileImage: c.createdBy?.profileImage,
          },
          isLate: !followUpWithinTime, // Mark as late if no follow-up within 30 min
        };
      })
    );

    const recentActivities = [
      ...recentListings.map((l) => ({
        type: "listing" as const,
        entityId: String(l._id),
        title: "Nouvelle annonce ajoutée",
        description: l.title || `${l.propertyType} à ${l.location.city}`,
        timestamp: l.createdAt,
        user: {
          name: l.agent?.name || "Agent",
          profileImage: l.agent?.profileImage,
        },
        isLate: false,
      })),
      ...clientActivitiesWithLateCheck,
      ...recentFollowUps.map((f) => ({
        type: "followup" as const,
        entityId: f.client?._id?.toString(),
        title: "Suivi créé",
        description: f.client
          ? `${clientDisplayName(f.client)} - ${f.type}`
          : `Suivi ${f.type}`,
        timestamp: f.createdAt,
        user: {
          name: f.agent?.name || "Agent",
          profileImage: f.agent?.profileImage,
        },
        isLate: false,
      })),
      ...recentSales.map((s) => ({
        type: "sale" as const,
        entityId: String(s.listing?._id ?? s.listing),
        title: s.listing?.status === "Loué" || s.closingSnapshot?.listingReference?.startsWith("L-") ? "Location conclue" : "Vente réalisée",
        description: s.listing?.title || "Affaire clôturée",
        timestamp: s.closedAt,
        user: {
          name: s.agent?.name || "Agent",
          profileImage: s.agent?.profileImage,
        },
        isLate: false,
      })),
    ]
      .sort(
        (a, b) =>
          new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      )
      .slice(0, 10);

    // 8. Prepare chart data

    // Sales trend (last 6 months)
    const salesData = [];
    for (let i = 5; i >= 0; i--) {
      const date = algiersMidnight(y, m - i, 1);
      const nextMonth = algiersMidnight(y, m - i + 1, 1);

      const sales = soldListingsForRevenue.filter((l) => {
        const updatedAt = new Date(l.updatedAt);
        return updatedAt >= date && updatedAt < nextMonth;
      });

      salesData.push({
        month: date.toLocaleDateString("fr-FR", { month: "short", timeZone: ZONE }),
        sales: sales.length,
        revenue: sales.reduce((sum, s) => sum + (s.price || 0), 0) / 1000000, // Convert to millions
      });
    }
    type PropertyType =
      | "Appartement"
      | "Maison"
      | "Villa"
      | "Studio"
      | "Terrain"
      | "Commercial";

    // Listings by property type
    type PropertyTypeWithOther = PropertyType | "Autre";

    const listingsByType = allListings.reduce<
      Partial<Record<PropertyTypeWithOther, number>>
    >((acc, listing) => {
      const type: PropertyTypeWithOther = listing.propertyType ?? "Autre";

      acc[type] = (acc[type] ?? 0) + 1;
      return acc;
    }, {});

    const propertyTypeData = Object.entries(listingsByType).map(
      ([type, count]) => ({
        type,
        count,
      })
    );

    // Clients by status
    // Clients by their own state (older qualification values read as these).
    const clientsByStatus = allClients.reduce<
      Partial<Record<ClientState, number>>
    >((acc, client) => {
      const status = toClientState(client.qualificationStatus);

      acc[status] = (acc[status] ?? 0) + 1;
      return acc;
    }, {});

    const clientStatusData = Object.entries(clientsByStatus).map(
      ([status, count]) => ({
        status,
        count,
      })
    );

    // 9. Return response
    return NextResponse.json({
      success: true,
      data: {
        stats: {
          totalListings,
          activeListings,
          soldListings,
          totalClients,
          newClients,
          qualifiedClients,
          totalBuyerRenterClients,
          qualifiedBuyerRenterThisMonth,
          buyerRenterClientsThisMonth,
          pendingFollowUps,
          overdueFollowUps,
          todayFollowUps,
          totalRevenue,
          monthlyRevenue,
          totalGainedAmount,
          monthlyGainedAmount,
          completedFollowUpsThisMonth,
          listingsChange,
          clientsChange,
          // For SectionCards
          listingsThisMonth,
          listingsLastMonth,
          clientsThisMonth,
          clientsLastMonth,
        },
        // Agent-specific stats
        agentStats: {
          myClients: totalClients,
          myListings: totalListings,
          myFollowUps: pendingFollowUps,
          completedToday,
          pendingToday: todayFollowUps,
          activeNegotiations,
          closedDeals,
          closedDealsThisMonth,
          totalGainedAmount,
          monthlyGainedAmount,
        },
        todayEvents: formattedTodayEvents,
        agentPerformance,
        priorityOpportunities,
        recentActivities,
        charts: {
          salesData,
          propertyTypeData,
          clientStatusData,
        },
      },
    });
  } catch (error) {
    console.error("Dashboard stats error:", error);
    return NextResponse.json(
      {
        success: false,
        error: { message: "Erreur lors du chargement des statistiques" },
      },
      { status: 500 }
    );
  }
}

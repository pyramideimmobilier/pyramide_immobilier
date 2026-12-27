"use server";

import { ArchiveRequest, Client, Demand, Listing, Negotiation, ReferenceCounter, User } from "@/models";
import { syncClientFromDemands } from "../demand-sync";
import { OPEN_DEMAND_STATUSES, OPEN_NEGOTIATION_STATUSES, isDemandType, toClientState } from "@/constants/demands";
import {
  IClient,
  QualificationStatus,
} from "@/models/client.model";

import {
  clientSchema,
  fetchClientsWithPipelineSchema,
  updateClientAgentSchema,
  updateClientSchema,
  phase1ApprovalSchema,
  phase1RejectionSchema,
  phase2ApprovalSchema,
  phase2RejectionSchema,
} from "../validators/client";
import action from "../handlers/action";
import { clientPrefix } from "../utils";
import { getUserBySessionEmail } from "../getUserBySessionEmail";
import handleError from "../handlers/error";
import {
  ClientFilters,
  ClientInput,
  ClientUpdateInput,
  Phase1ApprovalInput,
  Phase1RejectionInput,
  Phase2ApprovalInput,
  Phase2RejectionInput,
} from "@/types/client";
import { FilterQuery, Types } from "mongoose";
import { CLIENT_AGENT_ROLES, ClientQualification, canUseAssistantOperations, isElevatedRole } from "@/constants/values";
import dbConnect from "../mongoose";
import { buildPhoneKeys, phoneSearchVariants } from "../phone";

type DuplicateClientSummary = { _id: Types.ObjectId; referenceCode: string; firstName?: string; lastName?: string; archived?: boolean };

async function findClientWithPhone(phoneKeys: string[], excludeId?: string): Promise<DuplicateClientSummary | null> {
  if (!phoneKeys.length) return null;
  const variants = phoneKeys.flatMap(phoneSearchVariants);
  return await Client.findOne({
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    $or: [
      { phoneKeys: { $in: phoneKeys } },
      { phone: { $in: variants } },
      { phone2: { $in: variants } },
    ],
  }).select("referenceCode firstName lastName archived").lean() as unknown as DuplicateClientSummary | null;
}

export async function checkClientPhone(phone: string): Promise<ActionResponse<{ id: string; referenceCode: string; name: string } | null>> {
  try {
    const user = await getUserBySessionEmail();
    if (!user.data) return { success: false, error: { message: "Non autorisé" }, status: 401 };
    await dbConnect();
    const duplicate = await findClientWithPhone(buildPhoneKeys(phone));
    if (!duplicate) return { success: true, data: null };
    return { success: true, data: { id: duplicate._id.toString(), referenceCode: duplicate.referenceCode, name: [duplicate.firstName, duplicate.lastName].filter(Boolean).join(" ") } };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}
import { revalidatePath } from "next/cache";
import ROUTES from "@/constants/routes";
import { notify, notifyManagers } from "../notifications/notify";


type IDemandDoc = import("@/models/demand.model").IDemand;

/** Clients in one state, older qualification values included. */
function clientStateFilter(value?: string): FilterQuery<Client> | null {
  if (value === "NEW") return { qualificationStatus: { $in: ["NEW", "NEUTRAL", "NO_RESPONSE", null] } };
  if (value === "QUALIFIED") return { qualificationStatus: { $in: ["QUALIFIED", "WARM", "HOT", "COLD"] } };
  if (value === "NOT_RELEVANT") return { qualificationStatus: "NOT_RELEVANT" };
  if (value === "ARCHIVED") return { qualificationStatus: "ARCHIVED" };
  return null;
}


export async function createClient(
  params: ClientInput
): Promise<ActionResponse<Client>> {
  // 1️⃣ Validation + Authorization
  const validationResult = await action({
    params,
    schema: clientSchema,
    authorize: true,
  });

  if (validationResult instanceof Error) {
    return handleError(validationResult) as ErrorResponse;
  }

  // 2️⃣ Get current user (agent / assistant / admin)
  const user = await getUserBySessionEmail();

  if (!user?.data) {
    return {
      success: false,
      error: { message: "Utilisateur non autorisé" },
      status: 401,
    };
  }

  if (validationResult instanceof Error || !validationResult.params) {
    return handleError(validationResult) as ErrorResponse;
  }

  try {
    const { type, assignedAgent: providedAgent } = validationResult.params;
    const phoneKeys = buildPhoneKeys(validationResult.params.phone, validationResult.params.phone2);
    const duplicate = await findClientWithPhone(phoneKeys);
    if (duplicate) {
      return {
        success: false,
        error: { message: `Ce numéro est déjà enregistré sous la référence ${duplicate.referenceCode}${duplicate.archived ? " (archivée)" : ""}.` },
        status: 409,
      };
    }

    // 4️⃣ Determine assigned agent. Agent-created clients must be assigned in
    // the same database insert so they are never visible to admins as
    // unassigned. Elevated users may explicitly choose an agent.
    const isAdmin = isElevatedRole(user.data.role);
    const assignedAgent =
      user.data.role === "AGENT"
        ? user.data._id
        : isAdmin && providedAgent
          ? providedAgent
          : null;

    // Allocate by reference prefix: changing a client type does not free its code.
    const prefix = clientPrefix(type);
    const MAX_RETRIES = 5;
    let client = null;

    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      const [agg] = await Client.aggregate([
        { $match: { referenceCode: { $regex: `^${prefix}-[0-9]+$` } } },
        {
          $addFields: {
            codeNum: {
              $convert: {
                input: { $arrayElemAt: [{ $split: ["$referenceCode", "-"] }, 1] },
                to: "double",
                onError: 0,
                onNull: 0,
              },
            },
          },
        },
        { $sort: { codeNum: -1 } },
        { $limit: 1 },
        { $project: { codeNum: 1 } },
      ]);
      const lastNum = agg?.codeNum ?? 0;

      try {
        // Atomically reserve a number, healing missing/stale counters from all
        // existing codes, including archived clients and clients of other types.
        const counter = (await ReferenceCounter.findOneAndUpdate(
          { _id: `client:${prefix}` },
          [{
            $set: {
              prefix,
              sequence: {
                $add: [{ $max: [{ $ifNull: ["$sequence", 0] }, lastNum] }, 1],
              },
              updatedAt: "$$NOW",
              createdAt: { $ifNull: ["$createdAt", "$$NOW"] },
            },
          }],
          { upsert: true, new: true }
        ).lean()) as unknown as { sequence: number };
        const referenceCode = `${prefix}-${String(counter.sequence).padStart(5, "0")}`;

        client = await Client.create({
          ...withoutDemandCriteria(validationResult.params),
          referenceCode,
          qualificationStatus: "NEW",
          archived: false,
          createdBy: user.data._id,
          assignedAgent,
          phoneKeys,
        });
        break; // success — exit retry loop
      } catch (err: unknown) {
        // Retry a legacy writer collision or simultaneous counter initialization.
        const mongoErr = err as {
          code?: number;
          keyPattern?: Record<string, unknown>;
        };
        if (
          mongoErr?.code === 11000 &&
          (mongoErr?.keyPattern?.referenceCode || mongoErr?.keyPattern?._id) &&
          attempt < MAX_RETRIES - 1
        ) {
          continue;
        }
        throw err;
      }
    }

    if (!client) {
      throw new Error("Échec de la création du client");
    }

    // The criteria entered with the client become its first demand.
    if (isDemandType(type) && validationResult.params.profileKind !== "BROKER") {
      await Demand.create({
        ...demandCriteriaFrom(validationResult.params),
        type,
        client: client._id,
        agent: assignedAgent ?? user.data._id,
        createdBy: user.data._id,
        status: "COLD",
      });
      await syncClientFromDemands(client._id);
    }

    return {
      success: true,
      data: JSON.parse(JSON.stringify(client)),
      status: 201,
    };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

// What the client is looking for lives on its demands, not on the client.
const DEMAND_CRITERIA_KEYS = [
  "budgetMin", "budgetMax", "priceCurrency", "wantedArea", "wantedAreaMin", "city",
  "wantedPropertyType", "wantedLayoutNotation", "rooms", "roomsMax", "furnished",
  "floorMin", "floorMax", "preferredLocation",
] as const;

function demandCriteriaFrom(params: Record<string, unknown>) {
  return Object.fromEntries(
    DEMAND_CRITERIA_KEYS.filter((key) => params[key] !== undefined && params[key] !== "").map((key) => [key, params[key]])
  );
}

/** The client keeps its city (where it lives); the rest of the criteria go to the demand. */
function withoutDemandCriteria<T extends Record<string, unknown>>(params: T): T {
  const copy: Record<string, unknown> = { ...params };
  for (const key of DEMAND_CRITERIA_KEYS) if (key !== "city") delete copy[key];
  return copy as T;
}

// Clients listed in the agent view. Agents: the clients assigned to them or created by them. A manager in his
// agent profile creates and dispatches clients for the whole agency: there he sees only the clients assigned to
// him, and the ones he created that nobody is assigned to yet.
function ownClients(user: { _id: unknown; accountRole?: string }): FilterQuery<IClient>[] {
  if (user.accountRole === "MANAGER") return [{ assignedAgent: user._id }, { createdBy: user._id, assignedAgent: null }];
  return [{ assignedAgent: user._id }, { createdBy: user._id }];
}

export async function fetchClients(
  params: ClientFilters = {}
): Promise<ActionResponse<{ clients: Client[]; total: number }>> {
  // 1. Validate + authorize
  const validationResult = await action({
    params,
    schema: fetchClientsWithPipelineSchema,
    authorize: true,
  });

  if (validationResult instanceof Error || !validationResult.params) {
    return handleError(validationResult) as ErrorResponse;
  }

  // 2. Get current user
  const user = await getUserBySessionEmail();

  if (!user?.data) {
    return {
      success: false,
      error: { message: "Utilisateur non autorisé" },
      status: 401,
    };
  }

  try {
    const {
      type,
      qualificationStatus,
      pipelineStage: stage,
      clientTemperature,
      wantedPropertyType,
      agentId,
      leadSource,
      search,
      page = 1,
      limit = 10,
      archived,
      includeArchived,
    } = validationResult.params as ClientFilters;

    // 3. Build MongoDB filter. Owners appear in the clients list once they
    // have a demand of their own.
    const filter: FilterQuery<Client> = {
      $and: [{ $or: [{ type: { $ne: "SELLER" } }, { _id: { $in: await Demand.distinct("client") } }] }],
    };

    // Archive filtering: by default exclude archived clients
    if (includeArchived) {
      // Cross-status search intentionally covers active and archived records.
    } else if (archived === true) {
      filter.archived = true;
    } else {
      filter.archived = { $ne: true };
    }

    // Role-based filtering: AGENT only sees their own clients
    const isAdmin = isElevatedRole(user.data.role);
    if (!isAdmin) filter.$or = ownClients(user.data);

    // What a client is looking for lives on its demands: the type, the kind of
    // property, the rooms and the demand state filter through them.
    const demandQuery: FilterQuery<IDemandDoc> = { status: { $in: OPEN_DEMAND_STATUSES } };
    let filterOnDemands = false;
    const and: FilterQuery<Client>[] = [];

    if (type === "INTERMEDIARY") {
      filter.profileKind = "BROKER";
      delete filter.type;
    } else if (type === "SELLER") {
      // Owners: the clients with at least one listing.
      delete filter.type;
      const ownerIds = await Listing.distinct("sellerClient");
      and.push({ $or: [{ type: "SELLER" }, { _id: { $in: ownerIds } }] });
      filter.profileKind = { $ne: "BROKER" };
    } else if (type) {
      demandQuery.type = type;
      filterOnDemands = true;
      filter.profileKind = { $ne: "BROKER" };
    }

    // Client state: Nouveau, Qualifié, Non pertinent, Archivé (older values read as these).
    const state = clientStateFilter(stage ?? qualificationStatus);
    if (state) and.push(state);

    const demandStatus = stage && (OPEN_DEMAND_STATUSES as string[]).includes(stage) ? stage : undefined;
    if (demandStatus) {
      demandQuery.status = demandStatus;
      filterOnDemands = true;
    }
    if (wantedPropertyType) {
      demandQuery.wantedPropertyType = { $regex: wantedPropertyType.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
      filterOnDemands = true;
    }
    const roomMatch = search?.match(/^f(\d+)$/i);
    if (roomMatch) {
      const rooms = parseInt(roomMatch[1], 10);
      demandQuery.$or = [{ rooms }, { rooms: { $lte: rooms }, roomsMax: { $gte: rooms } }];
      filterOnDemands = true;
    }
    if (filterOnDemands) {
      and.push({ _id: { $in: await Demand.distinct("client", demandQuery) } });
    }
    if (and.length) filter.$and = [...(filter.$and ?? []), ...and];
    if (clientTemperature) filter.clientTemperature = clientTemperature;
    if (leadSource) filter.leadSource = leadSource;

    // Agent filter (admin/manager only)
    if (isAdmin && agentId) {
      // "unassigned" lists the clients not dispatched to any agent yet.
      filter.assignedAgent = agentId === "unassigned" ? null : agentId;
    }

    // Search (name, phone, email, reference; "f3" searches the demands' rooms, above)
    if (search && !roomMatch) {
      const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$and = [
        ...(filter.$and ?? []),
        {
          $or: [
            { firstName: { $regex: escapedSearch, $options: "i" } },
            { lastName: { $regex: escapedSearch, $options: "i" } },
            { phone: { $regex: escapedSearch, $options: "i" } },
            { email: { $regex: escapedSearch, $options: "i" } },
            { referenceCode: { $regex: escapedSearch, $options: "i" } },
          ],
        },
      ];
    }

    // 4. Query
    const skip = (page - 1) * limit;

    const [clients, total] = await Promise.all([
      Client.find(filter)
        .populate("createdBy", "firstname lastname role")
        .populate("assignedAgent", "firstname lastname role")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Client.countDocuments(filter),
    ]);

    const pendingArchiveRequests = clients.length
      ? await ArchiveRequest.find({
          entityType: "CLIENT",
          entityId: { $in: clients.map((client) => client._id) },
          status: "PENDING",
        })
          .select("entityId requestedBy")
          .lean()
      : [];
    const pendingArchiveRequestsByClientId = new Map(
      pendingArchiveRequests.map((request) => [
        request.entityId.toString(),
        request,
      ])
    );
    const canCancelAnyArchiveRequest =
      user.data.role === "ADMIN" ||
      user.data.role === "MANAGER" ||
      user.data.role === "DEVELOPER";
    const currentUserId = user.data._id.toString();
    // Each client's demands, open ones first and the most advanced first.
    const demandRank: Record<string, number> = { CLOSING: 6, IN_NEGOTIATION: 5, HOT: 4, LUKEWARM: 3, COLD: 2, WON: 1, ABANDONED: 0 };
    const clientDemands = clients.length
      ? await Demand.find({ client: { $in: clients.map((client) => client._id) } })
          .select("client type status budgetMin budgetMax priceCurrency city preferredLocation wantedPropertyType wantedLayoutNotation rooms roomsMax wantedArea wantedAreaMin furnished floorMin floorMax notes updatedAt")
          .lean<{ _id: Types.ObjectId; client: Types.ObjectId; status: string; updatedAt: Date }[]>()
      : [];
    // A demand in negotiation links to its negotiation.
    const negotiatedIds = clientDemands
      .filter((demand) => demand.status === "IN_NEGOTIATION" || demand.status === "CLOSING")
      .map((demand) => demand._id);
    const openNegotiations = negotiatedIds.length
      ? await Negotiation.find({ demand: { $in: negotiatedIds }, status: { $in: OPEN_NEGOTIATION_STATUSES } })
          .select("demand")
          .lean<{ _id: Types.ObjectId; demand: Types.ObjectId }[]>()
      : [];
    const negotiationByDemand = new Map(openNegotiations.map((n) => [String(n.demand), String(n._id)]));
    const demandsByClient = new Map<string, ((typeof clientDemands)[number] & { openNegotiationId?: string })[]>();
    for (const demand of clientDemands) {
      const list = demandsByClient.get(String(demand.client)) ?? [];
      list.push({ ...demand, openNegotiationId: negotiationByDemand.get(String(demand._id)) });
      demandsByClient.set(String(demand.client), list);
    }
    for (const list of demandsByClient.values()) {
      list.sort((x, y) => demandRank[y.status] - demandRank[x.status] || +new Date(y.updatedAt) - +new Date(x.updatedAt));
    }

    const clientsWithArchiveStatus = clients.map((client) => {
      const pendingRequest = pendingArchiveRequestsByClientId.get(
        String(client._id)
      );

      return {
        ...client,
        demands: demandsByClient.get(String(client._id)) ?? [],
        hasPendingArchiveRequest: Boolean(pendingRequest),
        canCancelPendingArchiveRequest: Boolean(
          pendingRequest &&
            (canCancelAnyArchiveRequest ||
              pendingRequest.requestedBy.toString() === currentUserId)
        ),
      };
    });

    return {
      success: true,
      data: {
        clients: JSON.parse(JSON.stringify(clientsWithArchiveStatus)),
        total,
      },
      status: 200,
    };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

export async function qualifyClient(
  clientId: string,
  status: QualificationStatus,
  notes?: string
) {
  await Client.findByIdAndUpdate(clientId, {
    qualificationStatus: status,
    qualificationNotes: notes,
    archived: status === "ARCHIVED" || status === "NOT_RELEVANT",
  });
}

export async function updateClientQualification(
  clientId: string,
  qualificationStatus: ClientQualification,
  archiveReason?: string
): Promise<ActionResponse> {
  const user = await getUserBySessionEmail();
  if (!user?.data) {
    return { success: false, error: { message: "Non autorisé" }, status: 401 };
  }

  if (!Types.ObjectId.isValid(clientId)) {
    return {
      success: false,
      error: { message: "ID client invalide" },
      status: 400,
    };
  }

  if (
    ![
      "NEW",
      "QUALIFIED",
      "WARM",
      "HOT",
      "COLD",
      "NO_RESPONSE",
      "NOT_RELEVANT",
      "ARCHIVED",
      "NEUTRAL",
    ].includes(qualificationStatus)
  ) {
    return {
      success: false,
      error: { message: "Statut invalide" },
      status: 400,
    };
  }

  const trimmedArchiveReason = archiveReason?.trim();
  if (
    qualificationStatus === "ARCHIVED" &&
    (!trimmedArchiveReason || trimmedArchiveReason.length < 5)
  ) {
    return {
      success: false,
      error: { message: "La raison doit contenir au moins 5 caractères" },
      status: 400,
    };
  }

  try {
    await dbConnect();

    const isAdmin = isElevatedRole(user.data.role);
    const filter: FilterQuery<IClient> = { _id: clientId };
    if (!isAdmin) {
      filter.$or = [
        { assignedAgent: user.data._id },
        { createdBy: user.data._id },
      ];
    }

    if (qualificationStatus === "ARCHIVED") {
      const client = await Client.findOne(filter).select("_id").lean();

      if (!client) {
        return {
          success: false,
          error: { message: "Client introuvable ou accès refusé" },
          status: 404,
        };
      }

      if (user.data.role === "ADMIN") {
        await Client.findByIdAndUpdate(clientId, {
          qualificationStatus: "ARCHIVED",
          pipelineStage: "ARCHIVED",
          archived: true,
          archivedAt: new Date(),
          archiveReason: trimmedArchiveReason,
        });

        revalidatePath(ROUTES.CLIENTS_DASHBOARD);
        revalidatePath(ROUTES.CLIENT_DETAIL(clientId));

        return { success: true, status: 200 };
      }

      const existing = await ArchiveRequest.findOne({
        entityType: "CLIENT",
        entityId: clientId,
        status: "PENDING",
      }).lean();

      if (existing) {
        return {
          success: false,
          error: {
            message:
              "Une demande d'archivage est déjà en attente pour ce client",
          },
          status: 409,
        };
      }

      await ArchiveRequest.create({
        entityType: "CLIENT",
        entityId: clientId,
        requestedBy: user.data._id,
        reason: trimmedArchiveReason,
        status: "PENDING",
      });

      revalidatePath(ROUTES.CLIENTS_DASHBOARD);
      revalidatePath(ROUTES.CLIENT_DETAIL(clientId));

      await notifyManagers({
        type: "ARCHIVE_REQUESTED",
        title: "Demande d'archivage client",
        body: "Une demande d'archivage client nécessite votre validation.",
        link: ROUTES.CLIENT_ARCHIVE_REQUESTS,
        relatedEntity: { type: "CLIENT", id: clientId },
      });

      return { success: true, status: 201 };
    }

    // The client's own state; the temperature lives on each demand.
    const nextState = toClientState(qualificationStatus);
    const existing = await Client.findOne(filter).select("qualificationStatus").lean<{ qualificationStatus?: string }>();
    const wasNotRelevant = toClientState(existing?.qualificationStatus) === "NOT_RELEVANT";
    const update =
      nextState === "NOT_RELEVANT"
        ? { $set: { qualificationStatus: nextState, pipelineStage: "ARCHIVED", archived: true } }
        : wasNotRelevant
          ? { $set: { qualificationStatus: nextState, archived: false, pipelineStage: "LEAD" }, $unset: { archiveReason: "", archivedAt: "" } }
          : { $set: { qualificationStatus: nextState } };

    const client = await Client.findOneAndUpdate(filter, update, { new: true });

    if (!client) {
      return {
        success: false,
        error: { message: "Client introuvable ou accès refusé" },
        status: 404,
      };
    }
    if (wasNotRelevant && nextState !== "NOT_RELEVANT") await syncClientFromDemands(clientId);

    revalidatePath(ROUTES.CLIENTS_DASHBOARD);
    revalidatePath(ROUTES.CLIENT_DETAIL(clientId));

    return { success: true, status: 200 };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

export async function updateClientAssignedAgent(
  clientId: string,
  assignedAgent?: string
): Promise<ActionResponse> {
  const validationResult = await action({
    params: { clientId, assignedAgent: assignedAgent ?? "" },
    schema: updateClientAgentSchema,
    authorize: true,
  });

  if (validationResult instanceof Error || !validationResult.params) {
    return handleError(validationResult) as ErrorResponse;
  }

  const user = await getUserBySessionEmail();

  if (!user?.data) {
    return {
      success: false,
      error: { message: "Utilisateur non autorise" },
      status: 401,
    };
  }

  const isAdmin =
    user.data.role === "ADMIN" ||
    user.data.role === "MANAGER" ||
    user.data.role === "DEVELOPER";
  if (!isAdmin) {
    return {
      success: false,
      error: { message: "Acces refuse" },
      status: 403,
    };
  }

  try {
    const { clientId: validatedClientId, assignedAgent: agentId } =
      validationResult.params;

    if (!Types.ObjectId.isValid(validatedClientId)) {
      return {
        success: false,
        error: { message: "ID client invalide" },
        status: 400,
      };
    }

    await dbConnect();

    const normalizedAgentId = agentId?.trim();

    if (normalizedAgentId) {
      if (!Types.ObjectId.isValid(normalizedAgentId)) {
        return {
          success: false,
          error: { message: "ID agent invalide" },
          status: 400,
        };
      }

      const agent = await User.findOne({
        _id: normalizedAgentId,
        role: { $in: CLIENT_AGENT_ROLES },
      }).select("_id");

      if (!agent) {
        return {
          success: false,
          error: { message: "Veuillez sélectionner un agent valide" },
          status: 400,
        };
      }
    }

    const update = {
      assignedAgent: normalizedAgentId ? normalizedAgentId : null,
    };

    const client = await Client.findByIdAndUpdate(validatedClientId, update, {
      new: true,
    });

    if (!client) {
      return {
        success: false,
        error: { message: "Client introuvable" },
        status: 404,
      };
    }

    revalidatePath(ROUTES.CLIENTS_DASHBOARD);
    revalidatePath(ROUTES.CLIENT_DETAIL(validatedClientId));

    return { success: true, status: 200 };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/* -------------------------------- Fetch by ID -------------------------------- */

export async function fetchClientById(
  clientId: string
): Promise<ActionResponse<Client>> {
  try {
    if (!Types.ObjectId.isValid(clientId)) {
      return {
        success: false,
        error: { message: "ID client invalide" },
        status: 400,
      };
    }

    await dbConnect();

    const [client, pendingArchiveRequest, approvedArchiveRequest, user] =
      await Promise.all([
      Client.findById(clientId)
        .populate("createdBy", "firstname lastname email role")
        .populate("assignedAgent", "firstname lastname email role")
        .lean(),
      ArchiveRequest.findOne({
        entityType: "CLIENT",
        entityId: clientId,
        status: "PENDING",
      })
        .select("requestedBy")
        .lean<{ requestedBy: Types.ObjectId }>(),
      ArchiveRequest.findOne({
        entityType: "CLIENT",
        entityId: clientId,
        status: "APPROVED",
      })
        .populate("requestedBy", "firstname lastname role")
        .sort({ reviewedAt: -1, createdAt: -1 })
        .select("requestedBy")
        .lean<{
          requestedBy: {
            _id: Types.ObjectId;
            firstname: string;
            lastname: string;
            role: string;
          };
        }>(),
      getUserBySessionEmail(),
    ]);

    if (!client) {
      return {
        success: false,
        error: { message: "Client introuvable" },
        status: 404,
      };
    }

    const canCancelAnyArchiveRequest =
      user.data?.role === "ADMIN" ||
      user.data?.role === "MANAGER" ||
      user.data?.role === "DEVELOPER";
    const canCancelPendingArchiveRequest = Boolean(
      pendingArchiveRequest &&
        (canCancelAnyArchiveRequest ||
          pendingArchiveRequest.requestedBy.toString() ===
            user.data?._id.toString())
    );
    const clientWithArchiveStatus = {
      ...client,
      archiveRequestedBy: !Array.isArray(client) && client.archiveReason
        ? approvedArchiveRequest?.requestedBy
        : undefined,
      hasPendingArchiveRequest: Boolean(pendingArchiveRequest),
      canCancelPendingArchiveRequest,
    };

    return {
      success: true,
      data: JSON.parse(JSON.stringify(clientWithArchiveStatus)),
      status: 200,
    };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/* -------------------------------- Update -------------------------------- */

export async function updateClient(
  clientId: string,
  params: ClientUpdateInput
): Promise<ActionResponse<Client>> {
  const validationResult = await action({
    params,
    schema: updateClientSchema,
    authorize: true,
  });

  if (validationResult instanceof Error) {
    return handleError(validationResult) as ErrorResponse;
  }

  const user = await getUserBySessionEmail();

  if (!user?.data) {
    return {
      success: false,
      error: { message: "Utilisateur non autorisé" },
      status: 401,
    };
  }

  try {
    if (!Types.ObjectId.isValid(clientId)) {
      return {
        success: false,
        error: { message: "ID client invalide" },
        status: 400,
      };
    }

    const existingClient = await Client.findById(clientId)
      .select("qualificationStatus clientTemperature assignedAgent createdBy firstName lastName referenceCode")
      .lean<IClient>();
    const qualificationStatus = validationResult.params?.qualificationStatus;
    const phoneKeys = buildPhoneKeys(validationResult.params?.phone, validationResult.params?.phone2);
    const duplicate = await findClientWithPhone(phoneKeys, clientId);
    if (duplicate) {
      return {
        success: false,
        error: { message: `Ce numéro est déjà utilisé par le contact ${duplicate.referenceCode}${duplicate.archived ? " (archivé)" : ""}.` },
        status: 409,
      };
    }
    // The client's own state: Nouveau, Qualifié or Non pertinent (which also
    // takes it out of the active list). Archiving goes through the archive
    // request; the temperature lives on each demand.
    const requestedState = toClientState(qualificationStatus);
    const nextState = requestedState === "ARCHIVED" ? toClientState(existingClient?.qualificationStatus) : requestedState;
    const wasNotRelevant = toClientState(existingClient?.qualificationStatus) === "NOT_RELEVANT";
    const stateUpdate =
      nextState === "NOT_RELEVANT"
        ? { qualificationStatus: nextState, pipelineStage: "ARCHIVED", archived: true }
        : wasNotRelevant
          ? { qualificationStatus: nextState, archived: false, pipelineStage: "LEAD" }
          : { qualificationStatus: nextState };

    const client = await Client.findByIdAndUpdate(
      clientId,
      {
        $set: {
          ...withoutDemandCriteria(validationResult.params as unknown as Record<string, unknown>),
          ...stateUpdate,
          phoneKeys,
        },
      },
      { new: true }
    )
      .populate("createdBy", "firstname lastname email role")
      .populate("assignedAgent", "firstname lastname email role")
      .lean();
    if (client && wasNotRelevant && nextState !== "NOT_RELEVANT") await syncClientFromDemands(clientId);

    if (!client) {
      return {
        success: false,
        error: { message: "Client introuvable" },
        status: 404,
      };
    }

    revalidatePath(ROUTES.CLIENTS_DASHBOARD);
    revalidatePath(ROUTES.CLIENT_DETAIL(clientId));

    return {
      success: true,
      data: JSON.parse(JSON.stringify(client)),
      status: 200,
    };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/* -------------------------------- Update Notes -------------------------------- */

export async function updateClientNotes(
  clientId: string,
  extraNotes: string,
  /** Left as it is when not given. */
  qualificationNotes?: string
): Promise<ActionResponse> {
  const user = await getUserBySessionEmail();

  if (!user?.data) {
    return {
      success: false,
      error: { message: "Utilisateur non autorisé" },
      status: 401,
    };
  }

  try {
    if (!Types.ObjectId.isValid(clientId)) {
      return {
        success: false,
        error: { message: "ID client invalide" },
        status: 400,
      };
    }

    await dbConnect();

    const client = await Client.findByIdAndUpdate(clientId, {
      extraNotes,
      ...(qualificationNotes !== undefined ? { qualificationNotes } : {}),
    });

    if (!client) {
      return {
        success: false,
        error: { message: "Client introuvable" },
        status: 404,
      };
    }

    revalidatePath(ROUTES.CLIENTS_DASHBOARD);
    revalidatePath(ROUTES.CLIENT_DETAIL(clientId));

    return { success: true, status: 200 };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/* -------------------------------- Pièce d'identité -------------------------------- */

export type ClientIdentityDocumentInput = {
  publicId: string;
  url: string;
  secureUrl?: string;
  originalFilename?: string;
  format?: string;
  resourceType?: string;
  bytes?: number;
};

type ClientIdentityDocuments = NonNullable<Client["identityDocuments"]>;

export async function addClientIdentityDocuments(
  clientId: string,
  documents: ClientIdentityDocumentInput[]
): Promise<ActionResponse<ClientIdentityDocuments>> {
  try {
    if (!Types.ObjectId.isValid(clientId)) {
      return { success: false, error: { message: "ID client invalide" }, status: 400 };
    }
    if (!documents.length) {
      return { success: false, error: { message: "Aucun document à ajouter" }, status: 400 };
    }

    const user = await getUserBySessionEmail();
    if (!user?.data) {
      return { success: false, error: { message: "Utilisateur non autorisé" }, status: 401 };
    }

    await dbConnect();

    const uploadedBy = user.data._id;
    const uploadedAt = new Date();
    const client = await Client.findByIdAndUpdate(
      clientId,
      {
        $push: {
          identityDocuments: {
            $each: documents.map((document) => ({
              publicId: document.publicId,
              url: document.url,
              secureUrl: document.secureUrl,
              originalFilename: document.originalFilename,
              format: document.format,
              resourceType: document.resourceType,
              bytes: document.bytes,
              uploadedBy,
              uploadedAt,
            })),
          },
        },
      },
      { new: true }
    )
      .select("identityDocuments")
      .lean<{ identityDocuments?: unknown[] }>();

    if (!client) {
      return { success: false, error: { message: "Client introuvable" }, status: 404 };
    }

    revalidatePath(ROUTES.CLIENT_DETAIL(clientId));

    return {
      success: true,
      data: JSON.parse(JSON.stringify(client.identityDocuments ?? [])),
      status: 200,
    };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

export async function removeClientIdentityDocument(
  clientId: string,
  documentId: string
): Promise<ActionResponse<ClientIdentityDocuments>> {
  try {
    if (!Types.ObjectId.isValid(clientId) || !Types.ObjectId.isValid(documentId)) {
      return { success: false, error: { message: "ID invalide" }, status: 400 };
    }

    const user = await getUserBySessionEmail();
    if (!user?.data) {
      return { success: false, error: { message: "Utilisateur non autorisé" }, status: 401 };
    }

    await dbConnect();

    const client = await Client.findByIdAndUpdate(
      clientId,
      { $pull: { identityDocuments: { _id: new Types.ObjectId(documentId) } } },
      { new: true }
    )
      .select("identityDocuments")
      .lean<{ identityDocuments?: unknown[] }>();

    if (!client) {
      return { success: false, error: { message: "Client introuvable" }, status: 404 };
    }

    revalidatePath(ROUTES.CLIENT_DETAIL(clientId));

    return {
      success: true,
      data: JSON.parse(JSON.stringify(client.identityDocuments ?? [])),
      status: 200,
    };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/* -------------------------------- Archive / Restore -------------------------------- */

export async function archiveClient(
  clientId: string,
  archiveReason: string
): Promise<ActionResponse> {
  const user = await getUserBySessionEmail();

  if (!user?.data) {
    return {
      success: false,
      error: { message: "Utilisateur non autorisé" },
      status: 401,
    };
  }

  if (!canUseAssistantOperations(user.data.role)) return { success: false, error: { message: "Accès refusé" }, status: 403 };

  try {
    if (!Types.ObjectId.isValid(clientId)) {
      return {
        success: false,
        error: { message: "ID client invalide" },
        status: 400,
      };
    }

    const trimmedArchiveReason = archiveReason.trim();
    if (trimmedArchiveReason.length < 5) {
      return {
        success: false,
        error: { message: "La raison doit contenir au moins 5 caractères" },
        status: 400,
      };
    }

    await dbConnect();

    const client = await Client.findOne({ _id: clientId,
      ...(isElevatedRole(user.data.role) ? {} : user.data.role === "ASSISTANT"
        ? { $or: [{ assignedAgent: user.data._id }, { createdBy: user.data._id }] }
        : { assignedAgent: user.data._id }),
    }).select("_id archived").lean<{ _id: Types.ObjectId; archived?: boolean }>();

    if (!client) {
      return {
        success: false,
        error: { message: "Client introuvable" },
        status: 404,
      };
    }

    if (client.archived) return { success: false, error: { message: "Ce client est déjà archivé" }, status: 409 };

    if (user.data.role === "ADMIN") {
      await Client.findByIdAndUpdate(clientId, {
        archived: true,
        archivedAt: new Date(),
        archiveReason: trimmedArchiveReason,
        qualificationStatus: "ARCHIVED",
        pipelineStage: "ARCHIVED",
      });

      revalidatePath(ROUTES.CLIENTS_DASHBOARD);
      revalidatePath(ROUTES.CLIENT_DETAIL(clientId));

      return { success: true, status: 200 };
    }

    const existing = await ArchiveRequest.findOne({
      entityType: "CLIENT",
      entityId: clientId,
      status: "PENDING",
    }).lean();

    if (existing) {
      return {
        success: false,
        error: {
          message: "Une demande d'archivage est déjà en attente pour ce client",
        },
        status: 409,
      };
    }

    await ArchiveRequest.create({
      entityType: "CLIENT",
      entityId: clientId,
      requestedBy: user.data._id,
      reason: trimmedArchiveReason,
      status: "PENDING",
    });

    revalidatePath(ROUTES.CLIENTS_DASHBOARD);
    revalidatePath(ROUTES.CLIENT_DETAIL(clientId));

    await notifyManagers({
      type: "ARCHIVE_REQUESTED",
      title: "Demande d'archivage client",
      body: "Une demande d'archivage client nécessite votre validation.",
      link: ROUTES.CLIENT_ARCHIVE_REQUESTS,
      relatedEntity: { type: "CLIENT", id: clientId },
    });

    return { success: true, status: 201 };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

export async function restoreClient(clientId: string): Promise<ActionResponse> {
  const user = await getUserBySessionEmail();

  if (!user?.data) {
    return {
      success: false,
      error: { message: "Utilisateur non autorisé" },
      status: 401,
    };
  }

  try {
    if (!Types.ObjectId.isValid(clientId)) {
      return {
        success: false,
        error: { message: "ID client invalide" },
        status: 400,
      };
    }

    await dbConnect();

    const client = await Client.findByIdAndUpdate(clientId, {
      $set: {
        archived: false,
        qualificationStatus: "NEW",
        pipelineStage: "LEAD",
      },
      $unset: { archiveReason: 1, archivedAt: 1 },
    });

    if (!client) {
      return {
        success: false,
        error: { message: "Client introuvable" },
        status: 404,
      };
    }

    revalidatePath(ROUTES.CLIENTS_DASHBOARD);
    revalidatePath(ROUTES.CLIENT_DETAIL(clientId));

    return { success: true, status: 200 };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/* ─────────────────────── Pipeline: Phase 1 ─────────────────────── */

export async function approvePhase1(
  params: Phase1ApprovalInput
): Promise<ActionResponse> {
  const validationResult = await action({
    params,
    schema: phase1ApprovalSchema,
    authorize: true,
  });

  if (validationResult instanceof Error || !validationResult.params) {
    return handleError(validationResult) as ErrorResponse;
  }

  const user = await getUserBySessionEmail();
  if (!user?.data) {
    return { success: false, error: { message: "Non autorisé" }, status: 401 };
  }

  const isManager = isElevatedRole(user.data.role);
  if (!isManager) {
    return {
      success: false,
      error: { message: "Seul le gérant peut valider la Phase 1" },
      status: 403,
    };
  }

  const { clientId, phase2AgentId, notes } = validationResult.params;

  if (
    !Types.ObjectId.isValid(clientId) ||
    !Types.ObjectId.isValid(phase2AgentId)
  ) {
    return { success: false, error: { message: "ID invalide" }, status: 400 };
  }

  try {
    const client = await Client.findByIdAndUpdate(
      clientId,
      {
        pipelineStage: "PHASE_2_REVIEW",
        qualificationStatus: "QUALIFIED",
        phase1ApprovedBy: user.data._id,
        phase1ApprovedAt: new Date(),
        phase1Notes: notes,
        phase2Agent: phase2AgentId,
        assignedAgent: phase2AgentId,
      },
      { new: true }
    );

    if (!client) {
      return {
        success: false,
        error: { message: "Client introuvable" },
        status: 404,
      };
    }

    revalidatePath(ROUTES.CLIENTS_DASHBOARD);
    revalidatePath(ROUTES.CLIENT_DETAIL(clientId));

    await notifyManagers({
      type: "CLIENT_PHASE1_APPROVED",
      title: "Client qualifié — Phase 2 en attente",
      body: "Un client a été approuvé en Phase 1 et attend la validation Phase 2.",
      link: ROUTES.CLIENT_DETAIL(clientId),
      relatedEntity: { type: "CLIENT", id: clientId },
    });

    await notify({
      recipientId: phase2AgentId,
      type: "CLIENT_PHASE1_APPROVED",
      title: "Client assigné — Phase 2 à valider",
      body: "Un client vous a été assigné pour la validation Phase 2.",
      link: ROUTES.CLIENT_DETAIL(clientId),
      relatedEntity: { type: "CLIENT", id: clientId },
    });

    return { success: true, status: 200 };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

export async function rejectPhase1(
  params: Phase1RejectionInput
): Promise<ActionResponse> {
  const validationResult = await action({
    params,
    schema: phase1RejectionSchema,
    authorize: true,
  });

  if (validationResult instanceof Error || !validationResult.params) {
    return handleError(validationResult) as ErrorResponse;
  }

  const user = await getUserBySessionEmail();
  if (!user?.data) {
    return { success: false, error: { message: "Non autorisé" }, status: 401 };
  }

  const isManager = isElevatedRole(user.data.role);
  if (!isManager) {
    return {
      success: false,
      error: { message: "Seul le gérant peut rejeter la Phase 1" },
      status: 403,
    };
  }

  const { clientId, notes } = validationResult.params;

  if (!Types.ObjectId.isValid(clientId)) {
    return {
      success: false,
      error: { message: "ID client invalide" },
      status: 400,
    };
  }

  try {
    const client = await Client.findByIdAndUpdate(
      clientId,
      {
        pipelineStage: "ARCHIVED",
        qualificationStatus: "NOT_RELEVANT",
        archived: true,
        phase1Notes: notes,
        phase1ApprovedBy: user.data._id,
        phase1ApprovedAt: new Date(),
      },
      { new: true }
    );

    if (!client) {
      return {
        success: false,
        error: { message: "Client introuvable" },
        status: 404,
      };
    }

    revalidatePath(ROUTES.CLIENTS_DASHBOARD);
    revalidatePath(ROUTES.CLIENT_DETAIL(clientId));

    await notify({
      recipientId: client.createdBy.toString(),
      type: "CLIENT_PHASE1_REJECTED",
      title: "Client rejeté — Phase 1",
      body: "Le client a été rejeté lors de la validation Phase 1.",
      link: ROUTES.CLIENT_DETAIL(clientId),
      relatedEntity: { type: "CLIENT", id: clientId },
    });

    return { success: true, status: 200 };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/* ─────────────────────── Pipeline: Phase 2 ─────────────────────── */

export async function approvePhase2(
  params: Phase2ApprovalInput
): Promise<ActionResponse> {
  const validationResult = await action({
    params,
    schema: phase2ApprovalSchema,
    authorize: true,
  });

  if (validationResult instanceof Error || !validationResult.params) {
    return handleError(validationResult) as ErrorResponse;
  }

  const user = await getUserBySessionEmail();
  if (!user?.data) {
    return { success: false, error: { message: "Non autorisé" }, status: 401 };
  }

  const { clientId, temperature, notes } = validationResult.params;

  if (!Types.ObjectId.isValid(clientId)) {
    return {
      success: false,
      error: { message: "ID client invalide" },
      status: 400,
    };
  }

  try {
    // Verify the caller is the assigned Phase 2 agent (or a manager)
    const existing = await Client.findById(clientId).lean<IClient>();
    if (!existing) {
      return {
        success: false,
        error: { message: "Client introuvable" },
        status: 404,
      };
    }

    const isManager =
      user.data.role === "MANAGER" ||
      user.data.role === "ADMIN" ||
      user.data.role === "DEVELOPER";
    const isAssignedAgent =
      existing.phase2Agent?.toString() === user.data._id?.toString();

    if (!isManager && !isAssignedAgent) {
      return {
        success: false,
        error: { message: "Vous n'êtes pas l'agent assigné à cette Phase 2" },
        status: 403,
      };
    }

    // HOT → ACTIVE_SEARCH, WARM/COLD → FOLLOW_UP
    const nextStage = temperature === "HOT" ? "ACTIVE_SEARCH" : "FOLLOW_UP";
    const nextQualification =
      temperature === "HOT"
        ? "HOT"
        : temperature === "COLD"
          ? "COLD"
          : "QUALIFIED";

    const client = await Client.findByIdAndUpdate(
      clientId,
      {
        pipelineStage: nextStage,
        clientTemperature: temperature,
        qualificationStatus: nextQualification,
        phase2ApprovedBy: user.data._id,
        phase2ApprovedAt: new Date(),
        phase2Notes: notes,
        lastContactedAt: new Date(),
      },
      { new: true }
    );

    if (!client) {
      return {
        success: false,
        error: { message: "Client introuvable" },
        status: 404,
      };
    }

    revalidatePath(ROUTES.CLIENTS_DASHBOARD);
    revalidatePath(ROUTES.CLIENT_DETAIL(clientId));

    await notifyManagers({
      type: "CLIENT_PHASE2_APPROVED",
      title: "Client qualifié — Phase 2 validée",
      body: "Un client a été qualifié avec succès et rejoint le pipeline actif.",
      link: ROUTES.CLIENT_DETAIL(clientId),
      relatedEntity: { type: "CLIENT", id: clientId },
    });

    return { success: true, status: 200 };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

export async function rejectPhase2(
  params: Phase2RejectionInput
): Promise<ActionResponse> {
  const validationResult = await action({
    params,
    schema: phase2RejectionSchema,
    authorize: true,
  });

  if (validationResult instanceof Error || !validationResult.params) {
    return handleError(validationResult) as ErrorResponse;
  }

  const user = await getUserBySessionEmail();
  if (!user?.data) {
    return { success: false, error: { message: "Non autorisé" }, status: 401 };
  }

  const { clientId, notes } = validationResult.params;

  if (!Types.ObjectId.isValid(clientId)) {
    return {
      success: false,
      error: { message: "ID client invalide" },
      status: 400,
    };
  }

  try {
    const existing = await Client.findById(clientId).lean<IClient>();
    if (!existing) {
      return {
        success: false,
        error: { message: "Client introuvable" },
        status: 404,
      };
    }

    const isManager =
      user.data.role === "MANAGER" ||
      user.data.role === "ADMIN" ||
      user.data.role === "DEVELOPER";
    const isAssignedAgent =
      existing.phase2Agent?.toString() === user.data._id?.toString();

    if (!isManager && !isAssignedAgent) {
      return {
        success: false,
        error: { message: "Vous n'êtes pas l'agent assigné à cette Phase 2" },
        status: 403,
      };
    }

    const client = await Client.findByIdAndUpdate(
      clientId,
      {
        pipelineStage: "ARCHIVED",
        qualificationStatus: "NOT_RELEVANT",
        archived: true,
        phase2Notes: notes,
        phase2ApprovedBy: user.data._id,
        phase2ApprovedAt: new Date(),
      },
      { new: true }
    );

    if (!client) {
      return {
        success: false,
        error: { message: "Client introuvable" },
        status: 404,
      };
    }

    revalidatePath(ROUTES.CLIENTS_DASHBOARD);
    revalidatePath(ROUTES.CLIENT_DETAIL(clientId));

    await notifyManagers({
      type: "CLIENT_PHASE2_REJECTED",
      title: "Client rejeté — Phase 2",
      body: "Un client a été rejeté lors de la validation Phase 2.",
      link: ROUTES.CLIENT_DETAIL(clientId),
      relatedEntity: { type: "CLIENT", id: clientId },
    });

    return { success: true, status: 200 };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/* ──────────── Pipeline: Submit to Phase 1 Review ──────────── */

export async function submitToPhase1(
  clientId: string
): Promise<ActionResponse> {
  const user = await getUserBySessionEmail();
  if (!user?.data) {
    return { success: false, error: { message: "Non autorisé" }, status: 401 };
  }

  if (!Types.ObjectId.isValid(clientId)) {
    return {
      success: false,
      error: { message: "ID client invalide" },
      status: 400,
    };
  }

  try {
    await dbConnect();

    const client = await Client.findByIdAndUpdate(
      clientId,
      { pipelineStage: "PHASE_1_REVIEW" },
      { new: true }
    );

    if (!client) {
      return {
        success: false,
        error: { message: "Client introuvable" },
        status: 404,
      };
    }

    revalidatePath(ROUTES.CLIENTS_DASHBOARD);
    revalidatePath(ROUTES.CLIENT_DETAIL(clientId));

    await notifyManagers({
      type: "CLIENT_PHASE1_SUBMITTED",
      title: "Client en attente de validation",
      body: "Un nouveau client a été soumis pour validation Phase 1.",
      link: ROUTES.CLIENT_DETAIL(clientId),
      relatedEntity: { type: "CLIENT", id: clientId },
    });

    return { success: true, status: 200 };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}



export async function fetchClientPipelineCounts(): Promise<
  ActionResponse<{ stage: string; count: number }[]>
> {
  const user = await getUserBySessionEmail();
  if (!user?.data) {
    return { success: false, error: { message: "Non autorisé" }, status: 401 };
  }

  try {
    await dbConnect();

    const baseFilter: FilterQuery<IClient> = {
      archived: { $ne: true },
      profileKind: { $ne: "BROKER" },
    };
    if (!isElevatedRole(user.data.role)) baseFilter.$or = ownClients(user.data);

    // Client states count clients; demand states count the clients with an open demand in that state.
    const clientIds = await Client.distinct("_id", baseFilter);
    const withDemand = await Demand.distinct("client", { client: { $in: clientIds } });
    const visible = { ...baseFilter, $and: [{ $or: [{ type: { $ne: "SELLER" } }, { _id: { $in: withDemand } }] }] };

    const [openDemands, total, fresh, qualified, ...byDemand] = await Promise.all([
      Demand.countDocuments({ client: { $in: clientIds }, status: { $in: OPEN_DEMAND_STATUSES } }),
      Client.countDocuments(visible),
      Client.countDocuments({ ...visible, ...clientStateFilter("NEW") }),
      Client.countDocuments({ ...visible, ...clientStateFilter("QUALIFIED") }),
      ...OPEN_DEMAND_STATUSES.map((status) =>
        Demand.distinct("client", { client: { $in: clientIds }, status }).then((ids) => ids.length)
      ),
    ]);

    return {
      success: true,
      data: [
        { stage: "TOTAL", count: total },
        { stage: "DEMANDS", count: openDemands },
        { stage: "NEW", count: fresh },
        { stage: "QUALIFIED", count: qualified },
        ...OPEN_DEMAND_STATUSES.map((stage, i) => ({ stage, count: byDemand[i] })),
      ],
      status: 200,
    };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

"use server";

import { revalidatePath } from "next/cache";
import { FilterQuery, Types } from "mongoose";

import { Client, Demand, Negotiation } from "@/models";
import type { IClient } from "@/models/client.model";
import type { IDemand } from "@/models/demand.model";
import ROUTES from "@/constants/routes";
import { isElevatedRole } from "@/constants/values";
import { MANUAL_DEMAND_STATUSES, type DemandStatus } from "@/constants/demands";
import dbConnect from "../mongoose";
import handleError from "../handlers/error";
import { getUserBySessionEmail } from "../getUserBySessionEmail";
import { syncClientFromDemands } from "../demand-sync";
import { notify, notifyManagers } from "../notifications/notify";
import {
  createDemandSchema,
  updateDemandSchema,
  type CreateDemandInput,
  type UpdateDemandInput,
} from "../validators/demand";

export type ClientDemand = Omit<IDemand, "client" | "agent" | "createdBy"> & {
  _id: string;
  client: string;
  agent?: { _id: string; firstname?: string; lastname?: string };
  createdBy?: string;
  /** An open negotiation on this demand, if any. */
  openNegotiationId?: string;
};

type SessionUser = { _id: Types.ObjectId; role: string; accountRole?: string };

/** The clients a user may work on: all for the gérant, their own otherwise. */
function accessibleClientFilter(user: SessionUser, clientId: string): FilterQuery<IClient> {
  if (isElevatedRole(user.role)) return { _id: clientId };
  return { _id: clientId, $or: [{ assignedAgent: user._id }, { createdBy: user._id }] };
}

async function currentUser(): Promise<SessionUser | null> {
  const user = await getUserBySessionEmail();
  return (user?.data as unknown as SessionUser) ?? null;
}

function revalidateClient(clientId: string) {
  revalidatePath(ROUTES.CLIENTS_DASHBOARD);
  revalidatePath(ROUTES.CLIENT_DETAIL(clientId));
  revalidatePath(ROUTES.MATCHING);
}

/** Empty strings from the form are stored as "not set". */
function cleanCriteria<T extends Record<string, unknown>>(input: T) {
  const set: Record<string, unknown> = {};
  const unset: Record<string, ""> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || value === "" || (typeof value === "number" && Number.isNaN(value))) unset[key] = "";
    else set[key] = value;
  }
  return { set, unset };
}

const CRITERIA_KEYS = [
  "type", "budgetMin", "budgetMax", "priceCurrency", "wantedArea", "wantedAreaMin", "city",
  "wantedPropertyType", "wantedLayoutNotation", "rooms", "roomsMax", "furnished",
  "floorMin", "floorMax", "preferredLocation", "notes",
] as const;

function pickCriteria(input: Record<string, unknown>) {
  return Object.fromEntries(CRITERIA_KEYS.map((key) => [key, input[key]]));
}

export async function fetchClientDemands(clientId: string): Promise<ActionResponse<ClientDemand[]>> {
  const user = await currentUser();
  if (!user) return { success: false, error: { message: "Non autorisé" }, status: 401 };
  if (!Types.ObjectId.isValid(clientId)) return { success: false, error: { message: "ID client invalide" }, status: 400 };

  try {
    await dbConnect();
    const client = await Client.exists(accessibleClientFilter(user, clientId));
    if (!client) return { success: false, error: { message: "Client introuvable ou accès refusé" }, status: 404 };

    const [demands, negotiations] = await Promise.all([
      Demand.find({ client: clientId })
        .populate("agent", "firstname lastname")
        .sort({ closedAt: 1, updatedAt: -1 })
        .lean(),
      Negotiation.find({
        client: clientId,
        demand: { $exists: true },
        status: { $in: ["PENDING_VERIFICATION", "ACTIVE", "CLOSING", "CLOSING_DEPOSIT", "CLOSING_FINALISATION"] },
      })
        .select("demand")
        .lean<{ _id: Types.ObjectId; demand: Types.ObjectId }[]>(),
    ]);
    const negotiationByDemand = new Map(negotiations.map((n) => [String(n.demand), String(n._id)]));
    const data = demands.map((d) => ({ ...d, openNegotiationId: negotiationByDemand.get(String(d._id)) }));
    return { success: true, data: JSON.parse(JSON.stringify(data)), status: 200 };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

export async function createDemand(params: CreateDemandInput): Promise<ActionResponse<{ _id: string }>> {
  const user = await currentUser();
  if (!user) return { success: false, error: { message: "Non autorisé" }, status: 401 };
  const parsed = createDemandSchema.safeParse(params);
  if (!parsed.success) return { success: false, error: { message: parsed.error.issues[0]?.message ?? "Demande invalide" }, status: 400 };
  const { clientId, status, ...criteria } = parsed.data;
  if (!Types.ObjectId.isValid(clientId)) return { success: false, error: { message: "ID client invalide" }, status: 400 };

  try {
    await dbConnect();
    const client = await Client.findOne(accessibleClientFilter(user, clientId))
      .select("assignedAgent archived")
      .lean<{ _id: Types.ObjectId; assignedAgent?: Types.ObjectId; archived?: boolean }>();
    if (!client) return { success: false, error: { message: "Client introuvable ou accès refusé" }, status: 404 };
    if (client.archived) return { success: false, error: { message: "Restaurez le client avant d’ajouter une demande" }, status: 409 };

    const { set } = cleanCriteria(pickCriteria(criteria));
    const demand = await Demand.create({
      ...set,
      client: clientId,
      agent: client.assignedAgent ?? user._id,
      createdBy: user._id,
      status: status ?? "COLD",
    });
    await syncClientFromDemands(clientId);
    revalidateClient(clientId);
    return { success: true, data: { _id: String(demand._id) }, status: 201 };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

async function findAccessibleDemand(user: SessionUser, demandId: string) {
  if (!Types.ObjectId.isValid(demandId)) return null;
  const demand = await Demand.findById(demandId).lean<{ _id: Types.ObjectId; client: Types.ObjectId; status: DemandStatus }>();
  if (!demand) return null;
  const client = await Client.exists(accessibleClientFilter(user, String(demand.client)));
  return client ? demand : null;
}

export async function updateDemand(params: UpdateDemandInput): Promise<ActionResponse> {
  const user = await currentUser();
  if (!user) return { success: false, error: { message: "Non autorisé" }, status: 401 };
  const parsed = updateDemandSchema.safeParse(params);
  if (!parsed.success) return { success: false, error: { message: parsed.error.issues[0]?.message ?? "Demande invalide" }, status: 400 };
  const { demandId, ...criteria } = parsed.data;

  try {
    await dbConnect();
    const demand = await findAccessibleDemand(user, demandId);
    if (!demand) return { success: false, error: { message: "Demande introuvable ou accès refusé" }, status: 404 };
    const { set, unset } = cleanCriteria(pickCriteria(criteria));
    await Demand.updateOne({ _id: demandId }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) });
    revalidateClient(String(demand.client));
    return { success: true, status: 200 };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/**
 * Froid, tiède, chaud are set by hand. Abandonnée closes the demand (with a
 * reason). Negotiation states follow the negotiation and cannot be set here.
 */
export async function setDemandStatus(
  demandId: string,
  status: DemandStatus,
  reason?: string
): Promise<ActionResponse> {
  const user = await currentUser();
  if (!user) return { success: false, error: { message: "Non autorisé" }, status: 401 };
  if (![...MANUAL_DEMAND_STATUSES, "ABANDONED"].includes(status)) {
    return { success: false, error: { message: "Cet état suit la négociation du bien" }, status: 400 };
  }

  try {
    await dbConnect();
    const demand = await findAccessibleDemand(user, demandId);
    if (!demand) return { success: false, error: { message: "Demande introuvable ou accès refusé" }, status: 404 };
    if (demand.status === "IN_NEGOTIATION" || demand.status === "CLOSING") {
      return { success: false, error: { message: "Cette demande est en négociation : son état suit la négociation" }, status: 409 };
    }
    await Demand.updateOne(
      { _id: demandId },
      status === "ABANDONED"
        ? { $set: { status, closedAt: new Date(), ...(reason?.trim() ? { closeReason: reason.trim() } : {}) } }
        : { $set: { status }, $unset: { closedAt: "", closeReason: "" } }
    );
    await syncClientFromDemands(demand.client);
    if (status === "HOT" && demand.status !== "HOT") await alertHotDemand(String(demand.client));
    revalidateClient(String(demand.client));
    return { success: true, status: 200 };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/** A demand that turns hot is a priority: tell its agent and the gérant. */
async function alertHotDemand(clientId: string) {
  const client = await Client.findById(clientId)
    .select("firstName lastName referenceCode assignedAgent createdBy")
    .lean<{ firstName?: string; lastName?: string; referenceCode: string; assignedAgent?: Types.ObjectId; createdBy?: Types.ObjectId }>();
  if (!client) return;
  const name = [client.firstName, client.lastName].filter(Boolean).join(" ") || client.referenceCode;
  const notification = {
    type: "HOT_CLIENT_PRIORITY" as const,
    title: "Nouvelle demande chaude prioritaire",
    body: `La demande de ${name} vient de passer en chaud et doit être prise en charge rapidement.`,
    link: ROUTES.CLIENT_DETAIL(clientId),
    relatedEntity: { type: "CLIENT" as const, id: clientId },
  };
  const responsible = client.assignedAgent ?? client.createdBy;
  if (responsible) await notify({ recipientId: String(responsible), ...notification });
  await notifyManagers(notification);
}

/** An open demand with its client's identity, for the matching page. _id is the demand's. */
export type DemandRow = Client & { clientId: string; status: DemandStatus };

/** The open demands of one agent's clients (the current agent, or any agent for the gérant). */
export async function fetchOpenDemandsForAgent(agentId: string): Promise<ActionResponse<DemandRow[]>> {
  const user = await currentUser();
  if (!user) return { success: false, error: { message: "Non autorisé" }, status: 401 };
  const effectiveAgent = isElevatedRole(user.role) ? agentId : String(user._id);
  if (!Types.ObjectId.isValid(effectiveAgent)) return { success: false, error: { message: "Agent invalide" }, status: 400 };

  try {
    await dbConnect();
    const clients = await Client.find({ assignedAgent: effectiveAgent, archived: { $ne: true } })
      .select("referenceCode firstName lastName phone")
      .lean<{ _id: Types.ObjectId; referenceCode: string; firstName?: string; lastName?: string; phone: string }[]>();
    const byId = new Map(clients.map((c) => [String(c._id), c]));
    const demands = await Demand.find({
      client: { $in: clients.map((c) => c._id) },
      status: { $in: ["COLD", "LUKEWARM", "HOT", "IN_NEGOTIATION", "CLOSING"] },
    })
      .sort({ updatedAt: -1 })
      .lean<(IDemand & { _id: Types.ObjectId })[]>();
    const rows = demands.map((d) => {
      const c = byId.get(String(d.client))!;
      return {
        ...d,
        _id: String(d._id),
        clientId: String(c._id),
        referenceCode: c.referenceCode,
        firstName: c.firstName,
        lastName: c.lastName,
        phone: c.phone,
      };
    });
    return { success: true, data: JSON.parse(JSON.stringify(rows)), status: 200 };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

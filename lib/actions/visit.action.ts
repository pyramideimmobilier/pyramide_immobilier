"use server";

import { createVisitInSlot, VisitSlotConflict, withVisitSlotLock } from "@/lib/visit-slot";
import { CalendarEvent, Visit, Listing, Client, User, FollowUp, Notification, Demand } from "@/models";
import { findDemandForNegotiation, syncClientFromDemands } from "../demand-sync";
import { createHash } from "node:crypto";
import { IVisit } from "@/models/visit.model";
import { IClient } from "@/models/client.model";
import { getUserBySessionEmail } from "../getUserBySessionEmail";
import handleError from "../handlers/error";
import action from "../handlers/action";
import {
  scheduleVisitSchema,
  completeVisitSchema,
  cancelVisitSchema,
  visitFiltersSchema,
  ScheduleVisitInput,
  CompleteVisitInput,
  CancelVisitInput,
} from "../validators/visit";
import { VisitFilters, PopulatedVisit, VisitStats } from "@/types/visit";
import { canManageAgentVisits, canUseAssistantOperations, isElevatedRole } from "@/constants/values";
import { Types, FilterQuery } from "mongoose";
import { startOfDay, endOfDay, endOfWeek } from "date-fns";
import dbConnect from "../mongoose";
import { revalidatePath } from "next/cache";
import ROUTES from "@/constants/routes";
import { notify } from "../notifications/notify";
import { buildVisitMessage, type VisitMessageDraft } from "../assistant-visit-message";
import {
  createCalendarEventFromVisit,
  deleteEventFromGoogle,
} from "../googleCalendar/syncService";

/* ─────────────────────── Schedule Visit ─────────────────────── */

export async function scheduleVisit(
  params: ScheduleVisitInput
): Promise<ActionResponse<IVisit>> {
  const validationResult = await action({
    params,
    schema: scheduleVisitSchema,
    authorize: true,
  });

  if (validationResult instanceof Error || !validationResult.params) {
    return handleError(validationResult) as ErrorResponse;
  }

  const user = await getUserBySessionEmail();
  if (!user?.data) {
    return { success: false, error: { message: "Non autorisé" }, status: 401 };
  }
  if (!canUseAssistantOperations(user.data.role)) {
    return { success: false, error: { message: "Accès refusé pour ce profil" }, status: 403 };
  }

  const {
    listingId,
    clientId,
    demandId,
    isExternalListing,
    externalListingRef,
    externalProperty,
    scheduledAt,
    status,
    notes,
    deduplicate,
    assignedAgentId,
  } = validationResult.params;
  const visitStatus = status ?? "SCHEDULED";

  if (!Types.ObjectId.isValid(clientId)) {
    return {
      success: false,
      error: { message: "ID client invalide" },
      status: 400,
    };
  }

  if (!isExternalListing && listingId && !Types.ObjectId.isValid(listingId)) {
    return {
      success: false,
      error: { message: "ID annonce invalide" },
      status: 400,
    };
  }

  try {
    if (user.data.role === "ASSISTANT" && !assignedAgentId) {
      return { success: false, error: { message: "Choisissez l’agent responsable de cette visite" }, status: 403 };
    }
    const accessibleClient = await Client.exists({
      _id: clientId, archived: { $ne: true },
      ...(isElevatedRole(user.data.role) ? {} : user.data.role === "ASSISTANT"
        ? { $or: [{ assignedAgent: user.data._id }, { createdBy: user.data._id }] }
        : { assignedAgent: user.data._id }),
    });
    if (!accessibleClient) return { success: false, error: { message: "Client introuvable dans vos dossiers accessibles" }, status: 404 };
    if (demandId && !(await Demand.exists({ _id: demandId, client: clientId }))) {
      return { success: false, error: { message: "Demande introuvable pour ce client" }, status: 404 };
    }
    if (assignedAgentId) {
      // Another agency's property can be assigned once its agency and address are known.
      if (visitStatus !== "SCHEDULED" || (isExternalListing && !(externalProperty?.agency && externalProperty.address)) || scheduledAt <= new Date()) {
        return { success: false, error: { message: "Affectation de visite non autorisée" }, status: 403 };
      }
      const agent = await User.exists({ _id: assignedAgentId, role: { $in: ["AGENT", "MANAGER", "ADMIN", "DEVELOPER"] } });
      if (!agent) return { success: false, error: { message: "Agent indisponible pour cette visite" }, status: 404 };
    }

    // Hard block check — only applies to internal listings
    if (!isExternalListing && listingId) {
      const listing = await Listing.findById(listingId)
        .select("pipelineStatus blockedUntil keyAvailable isValidated validationStatus archived status agent")
        .lean<{
          pipelineStatus: string;
          blockedUntil?: Date;
          keyAvailable: boolean;
          isValidated?: boolean;
          archived?: boolean;
          validationStatus?: string;
          status?: string;
          agent?: Types.ObjectId;
        }>();

      if (!listing) {
        return {
          success: false,
          error: { message: "Annonce introuvable" },
          status: 404,
        };
      }

      if (listing.archived || !["En Vente", "En Location"].includes(listing.status ?? "")) {
        return { success: false, error: { message: "Ce bien n’est pas disponible pour les visites" }, status: 409 };
      }
      const ownListing = String(listing.agent) === String(user.data._id);
      const approvedCatalogueListing = listing.isValidated && listing.validationStatus === "VALIDATED";
      if (!isElevatedRole(user.data.role) && !approvedCatalogueListing && !(user.data.role === "AGENT" && ownListing)) {
        return { success: false, error: { message: "Bien introuvable dans votre catalogue accessible" }, status: 404 };
      }
      const isNeutreListing = !listing.isValidated && !listing.archived;

      if (!isNeutreListing) {
        if (listing.pipelineStatus === "UNDER_NEGOTIATION") {
          return {
            success: false,
            error: {
              message:
                "Ce bien est en cours de négociation et ne peut pas être visité",
            },
            status: 409,
          };
        }

        if (listing.blockedUntil && listing.blockedUntil > new Date()) {
          return {
            success: false,
            error: { message: "Ce bien est temporairement bloqué" },
            status: 409,
          };
        }

        if (
          listing.pipelineStatus !== "ACTIVE" &&
          listing.pipelineStatus !== "PHOTO_VISIT_PENDING"
        ) {
          return {
            success: false,
            error: { message: "Ce bien n'est pas disponible pour les visites" },
            status: 409,
          };
        }
      }
    }

    const visitData = {
      listing: !isExternalListing && listingId ? listingId : undefined,
      client: clientId,
      demand: demandId,
      agent: assignedAgentId ?? user.data._id,
      isExternalListing: isExternalListing ?? false,
      // Another agency's property: shown everywhere as "Agence <nom> · <adresse>".
      externalListingRef: isExternalListing ? externalListingRef?.trim() || externalLabel(externalProperty) : undefined,
      externalProperty: isExternalListing && externalProperty?.agency ? externalProperty : undefined,
      scheduledAt,
      notes,
      status: visitStatus,
      completedAt: visitStatus === "COMPLETED" ? new Date() : undefined,
    };
    const visit = await createVisitInSlot(visitData, deduplicate);
    if (visit.calendarEventId) return { success: true, data: JSON.parse(JSON.stringify(visit)), status: 200 };

    await Client.findByIdAndUpdate(clientId, { lastContactedAt: new Date() });

    try {
      const calendarResult = await createCalendarEventFromVisit(
        visit._id.toString()
      );
      if (!calendarResult.success) {
        console.error(
          "Failed to add visit to Google Calendar:",
          calendarResult.error
        );
      }
    } catch (err) {
      console.error("Failed to sync visit to Google Calendar:", err);
    }

    if (visitStatus === "SCHEDULED") await recordScheduledVisit(visit._id.toString());

    revalidatePath(ROUTES.VISITS);
    revalidatePath(ROUTES.SCHEDULE);
    revalidatePath(ROUTES.CLIENT_DETAIL(clientId));
    revalidatePath(ROUTES.MES_BIENS);

    return {
      success: true,
      data: JSON.parse(JSON.stringify(visit)),
      status: 201,
    };
  } catch (error) {
    if (error instanceof VisitSlotConflict) return { success: false, error: { message: error.message }, status: 409 };
    return handleError(error) as ErrorResponse;
  }
}

const externalLabel = (property?: { agency?: string; address?: string }) =>
  [property?.agency ? `Agence ${property.agency}` : "", property?.address].filter(Boolean).join(" · ") || undefined;

/**
 * A visit just planned (from the app or the assistant): a follow-up on the client's record
 * ("Visite prévue le … avec <agent> — bien <ref>") and one in-app notification to the agent,
 * which opens the bon de visite already filled for this client, property and date. No email.
 */
async function recordScheduledVisit(visitId: string) {
  try {
    const visit = await Visit.findById(visitId)
      .populate("client", "firstName lastName referenceCode")
      .populate("listing", "title referenceCode")
      .populate("agent", "firstname lastname")
      .lean<{
        _id: Types.ObjectId; demand?: Types.ObjectId; scheduledAt: Date; externalListingRef?: string; externalProperty?: { agency?: string; address?: string };
        client?: { _id: Types.ObjectId; firstName?: string; lastName?: string; referenceCode?: string };
        listing?: { _id: Types.ObjectId; title?: string; referenceCode?: string };
        agent?: { _id: Types.ObjectId; firstname?: string; lastname?: string };
      }>();
    if (!visit?.client || !visit.agent) return;
    const day = new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Algiers", day: "2-digit", month: "2-digit", year: "numeric" }).format(visit.scheduledAt).replace(/\//g, "-");
    const hour = new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Algiers", hour: "2-digit", minute: "2-digit" }).format(visit.scheduledAt);
    const agentName = [visit.agent.firstname, visit.agent.lastname].filter(Boolean).join(" ");
    const clientName = [visit.client.firstName, visit.client.lastName].filter(Boolean).join(" ") || visit.client.referenceCode || "Client";
    const property = visit.listing ? [visit.listing.referenceCode, visit.listing.title].filter(Boolean).join(" · ")
      : visit.externalProperty?.agency ? `de l’agence ${visit.externalProperty.agency}${visit.externalProperty.address ? `, ${visit.externalProperty.address}` : ""}`
      : visit.externalListingRef || "bien externe";

    await FollowUp.create({
      client: visit.client._id, demand: visit.demand, agent: visit.agent._id, listing: visit.listing?._id,
      type: "WARM", context: "CLIENT", status: "DONE", completedAt: new Date(),
      title: "Visite prévue",
      note: `Visite prévue le ${day} à ${hour} avec ${agentName || "l’agent"} — bien ${property}`,
    });

    // One notification: the visit, and the bon de visite ready to prepare (client, property and visit date filled in).
    const bonDeVisite = visit.listing
      ? `/dashboard/documents?${new URLSearchParams({ modele: "bon-visite", client: String(visit.client._id), bien: String(visit.listing._id), visite: visitId })}`
      : ROUTES.SCHEDULE;
    await Notification.updateOne({ _id: createHash("sha256").update(`visit-scheduled:${visitId}:${visit.agent._id}`).digest("hex").slice(0, 24) }, { $setOnInsert: {
      recipient: visit.agent._id, type: "VISIT_SCHEDULED",
      // No bon de visite yet for another agency's property.
      title: visit.listing ? "Nouvelle visite · préparer le bon de visite ?" : "Nouvelle visite",
      body: `${clientName} – ${visit.listing ? property : `bien ${property}`} – ${day} à ${hour}.${visit.listing ? " Préparer le bon de visite ?" : ""}`,
      link: bonDeVisite, relatedEntity: { type: "VISIT", id: visitId }, read: false,
    } }, { upsert: true, runValidators: true, setDefaultsOnInsert: true });
  } catch (error) {
    console.error("Failed to record the scheduled visit (follow-up / notification)", error);
  }
}

/* ─────────────────────── Complete Visit ─────────────────────── */

export async function completeVisit(
  params: CompleteVisitInput,
  options?: { skipReportFollowUp?: boolean }
): Promise<ActionResponse> {
  const validationResult = await action({
    params,
    schema: completeVisitSchema,
    authorize: true,
  });

  if (validationResult instanceof Error || !validationResult.params) {
    return handleError(validationResult) as ErrorResponse;
  }

  const user = await getUserBySessionEmail();
  if (!user?.data) {
    return { success: false, error: { message: "Non autorisé" }, status: 401 };
  }
  if (!canManageAgentVisits(user.data.role)) {
    return { success: false, error: { message: "Accès refusé pour ce profil" }, status: 403 };
  }

  const { visitId, outcome, notes, interestLevel, clientFeedback, refusalReason, negotiable, nextAction, nextActionAt } = validationResult.params;

  if (!Types.ObjectId.isValid(visitId)) {
    return {
      success: false,
      error: { message: "ID visite invalide" },
      status: 400,
    };
  }

  const currentUser = user.data;
  try {
    return await withVisitSlotLock("feedback:" + visitId, async () => {
      const visit = await Visit.findById(visitId).lean<IVisit>();
      if (!visit) {
        return {
          success: false,
          error: { message: "Visite introuvable" },
          status: 404,
        };
      }

      if (visit.status !== "SCHEDULED" && !(visit.status === "COMPLETED" && visit.outcome === outcome)) {
        return {
          success: false,
          error: {
            message: "Seules les visites planifiées peuvent être complétées",
          },
          status: 409,
        };
      }

      const isManager = isElevatedRole(currentUser.role);
      const isVisitAgent = visit.agent?.toString() === currentUser._id?.toString();

      if (!isManager && !isVisitAgent) {
        return {
          success: false,
          error: {
            message: "Seul l'agent ayant planifié la visite peut la compléter",
          },
          status: 403,
        };
      }

      const clientId = visit.client.toString();

      // Determine next client pipeline stage based on outcome + temperature
      const client = await Client.findById(clientId)
        .select("clientTemperature pipelineStage")
        .lean<Pick<IClient, "clientTemperature" | "pipelineStage">>();

      // A client with demands: the visit warms the demand it answers, and the
      // client's stage follows its demands. Older records keep the stage rule.
      const hasDemands = Boolean(await Demand.exists({ client: clientId }));
      const nextClientStage = hasDemands ? undefined : (() => {
        if (client?.pipelineStage === "CLOSED") return "CLOSED";
        if (outcome === "INTERESTED") return "IN_NEGOTIATION";
        if (outcome === "NOT_INTERESTED") {
          return client?.clientTemperature === "HOT"
            ? "ACTIVE_SEARCH"
            : "FOLLOW_UP";
        }
        return "FOLLOW_UP";
      })();

      const completed = await Visit.findOneAndUpdate({ _id: visitId, status: visit.status }, {
          status: "COMPLETED",
          outcome,
          ...(notes ? { notes } : {}),
          interestLevel, clientFeedback, refusalReason, negotiable, nextAction, nextActionAt,
          completedAt: visit.completedAt ?? new Date(),
        }, { new: true });
      if (!completed) return { success: false, error: { message: "La visite a changé. Vérifiez son état actuel." }, status: 409 };
      await Client.updateOne({
        _id: clientId,
        pipelineStage: { $ne: "CLOSED" },
        ...(visit.status === "COMPLETED" ? { $or: [{ lastContactedAt: { $lt: completed.completedAt } }, { lastContactedAt: { $exists: false } }] } : {}),
      }, {
        lastContactedAt: completed.completedAt,
        ...(nextClientStage ? { pipelineStage: nextClientStage } : {}),
      });
      if (hasDemands && outcome === "INTERESTED") {
        const demandId = visit.demand?.toString() ?? await findDemandForNegotiation({ client: clientId, listing: visit.listing?.toString() });
        if (demandId) {
          await Demand.updateOne({ _id: demandId, status: { $in: ["COLD", "LUKEWARM"] } }, { $set: { status: "HOT" } });
          await syncClientFromDemands(clientId);
        }
      }
      if (visit.status === "SCHEDULED" && !options?.skipReportFollowUp) {
        await FollowUp.create({
          listing: visit.listing,
          client: visit.client,
          demand: visit.demand,
          agent: visit.agent,
          type: outcome === "INTERESTED" ? "HOT" : "CUSTOM",
          context: "CLIENT",
          title: nextAction,
          note: `Relance créée depuis le compte rendu de visite : ${clientFeedback}`,
          reminderAt: nextActionAt,
          channel: "CALL",
          status: "PENDING",
        });
      }

      revalidatePath(ROUTES.SCHEDULE);
      revalidatePath(ROUTES.VISITS);
      revalidatePath(ROUTES.CLIENT_DETAIL(clientId));
      revalidatePath(ROUTES.MES_BIENS);

      return { success: true, status: 200 };
    });
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/* ─────────────────────── Cancel Visit ─────────────────────── */

export async function cancelVisit(
  params: CancelVisitInput
): Promise<ActionResponse> {
  const validationResult = await action({
    params,
    schema: cancelVisitSchema,
    authorize: true,
  });

  if (validationResult instanceof Error || !validationResult.params) {
    return handleError(validationResult) as ErrorResponse;
  }

  const user = await getUserBySessionEmail();
  if (!user?.data) {
    return { success: false, error: { message: "Non autorisé" }, status: 401 };
  }
  if (!canManageAgentVisits(user.data.role)) {
    return { success: false, error: { message: "Accès refusé pour ce profil" }, status: 403 };
  }

  const { visitId, notes, expectedScheduledAt } = validationResult.params;

  if (!Types.ObjectId.isValid(visitId)) {
    return {
      success: false,
      error: { message: "ID visite invalide" },
      status: 400,
    };
  }

  try {
    const visit = await Visit.findById(visitId).lean<IVisit>();
    if (!visit) {
      return {
        success: false,
        error: { message: "Visite introuvable" },
        status: 404,
      };
    }

    if (visit.status !== "SCHEDULED" && visit.status !== "COMPLETED") {
      return {
        success: false,
        error: {
          message:
            "Seules les visites planifiées ou complétées peuvent être annulées",
        },
        status: 409,
      };
    }

    const isManager = isElevatedRole(user.data.role);
    const isVisitAgent = visit.agent?.toString() === user.data._id?.toString();

    if (!isManager && !isVisitAgent) {
      return {
        success: false,
        error: {
          message: "Seul l'agent ayant planifié la visite peut l'annuler",
        },
        status: 403,
      };
    }

    const cancelled = await Visit.findOneAndUpdate({
      _id: visitId,
      status: expectedScheduledAt ? "SCHEDULED" : visit.status,
      ...(expectedScheduledAt ? { scheduledAt: new Date(expectedScheduledAt) } : {}),
      ...(!isManager ? { agent: user.data._id } : {}),
    }, {
      status: "CANCELLED",
      ...(notes !== undefined ? { notes } : {}),
      cancelledAt: new Date(),
    });
    if (!cancelled) return { success: false, error: { message: "La visite a changé. Consultez votre planning." }, status: 409 };

    if (visit.calendarEventId) {
      await deleteEventFromGoogle(visit.calendarEventId.toString()).catch(() => undefined);
    }
    await CalendarEvent.updateMany({
      sourceType: "VISIT",
      sourceId: visitId,
      agent: visit.agent,
    }, { $set: { syncStatus: "DELETED" } });

    revalidatePath(ROUTES.SCHEDULE);
    revalidatePath(ROUTES.VISITS);
    revalidatePath(ROUTES.CLIENT_DETAIL(visit.client.toString()));
    revalidatePath(ROUTES.MES_BIENS);

    // Notify the visit agent if a manager is doing the cancellation
    if (isManager && visit.agent && !isVisitAgent) {
      await notify({
        recipientId: visit.agent.toString(),
        type: "VISIT_CANCELLED",
        title: "Visite annulée",
        body: "Une de vos visites planifiées a été annulée par le gérant.",
        link: ROUTES.VISITS,
        relatedEntity: { type: "VISIT", id: visitId },
      });
    }

    return { success: true, status: 200 };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/* ─────────────────────── Mark No-Show ─────────────────────── */

export async function markVisitNoShow(
  visitId: string
): Promise<ActionResponse> {
  const user = await getUserBySessionEmail();
  if (!user?.data) {
    return { success: false, error: { message: "Non autorisé" }, status: 401 };
  }
  if (!canManageAgentVisits(user.data.role)) {
    return { success: false, error: { message: "Accès refusé pour ce profil" }, status: 403 };
  }

  if (!Types.ObjectId.isValid(visitId)) {
    return {
      success: false,
      error: { message: "ID visite invalide" },
      status: 400,
    };
  }

  try {
    await dbConnect();

    const visit = await Visit.findById(visitId).lean<IVisit>();
    if (!visit) {
      return {
        success: false,
        error: { message: "Visite introuvable" },
        status: 404,
      };
    }

    if (visit.status !== "SCHEDULED") {
      return {
        success: false,
        error: {
          message: "Seules les visites planifiées peuvent être marquées absent",
        },
        status: 409,
      };
    }

    const isManager = isElevatedRole(user.data.role);
    const isVisitAgent = visit.agent?.toString() === user.data._id?.toString();

    if (!isManager && !isVisitAgent) {
      return {
        success: false,
        error: { message: "Accès refusé" },
        status: 403,
      };
    }

    await Visit.findByIdAndUpdate(visitId, { status: "NO_SHOW" });

    revalidatePath(ROUTES.VISITS);
    revalidatePath(ROUTES.CLIENT_DETAIL(visit.client.toString()));
    revalidatePath(ROUTES.MES_BIENS);

    return { success: true, status: 200 };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/* ─────────────────────── Fetch Visits ─────────────────────── */

export async function fetchVisitsByClient(
  clientId: string,
  page = 1,
  limit = 20
): Promise<ActionResponse<{ visits: PopulatedVisit[]; total: number }>> {
  const user = await getUserBySessionEmail();
  if (!user?.data) {
    return { success: false, error: { message: "Non autorisé" }, status: 401 };
  }
  if (!canUseAssistantOperations(user.data.role)) {
    return { success: false, error: { message: "Accès refusé pour ce profil" }, status: 403 };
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

    const filter = { client: clientId, ...(isElevatedRole(user.data.role) ? {} : { agent: user.data._id }) };
    const skip = (page - 1) * limit;

    const [visits, total] = await Promise.all([
      Visit.find(filter)
        .populate(
          "listing",
          "referenceCode title location status pipelineStatus"
        )
        .populate("agent", "firstname lastname role")
        .sort({ scheduledAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Visit.countDocuments(filter),
    ]);

    return {
      success: true,
      data: { visits: JSON.parse(JSON.stringify(visits)), total },
      status: 200,
    };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

export async function fetchVisitsByListing(
  listingId: string,
  page = 1,
  limit = 20
): Promise<ActionResponse<{ visits: PopulatedVisit[]; total: number }>> {
  const user = await getUserBySessionEmail();
  if (!user?.data) {
    return { success: false, error: { message: "Non autorisé" }, status: 401 };
  }
  if (!canUseAssistantOperations(user.data.role)) {
    return { success: false, error: { message: "Accès refusé pour ce profil" }, status: 403 };
  }

  if (!Types.ObjectId.isValid(listingId)) {
    return {
      success: false,
      error: { message: "ID annonce invalide" },
      status: 400,
    };
  }

  try {
    await dbConnect();

    const filter = { listing: listingId, ...(isElevatedRole(user.data.role) ? {} : { agent: user.data._id }) };
    const skip = (page - 1) * limit;

    const [visits, total] = await Promise.all([
      Visit.find(filter)
        .populate(
          "client",
          "referenceCode firstName lastName phone pipelineStage clientTemperature"
        )
        .populate("agent", "firstname lastname role")
        .sort({ scheduledAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Visit.countDocuments(filter),
    ]);

    return {
      success: true,
      data: { visits: JSON.parse(JSON.stringify(visits)), total },
      status: 200,
    };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

export async function fetchVisits(
  params: VisitFilters = {}
): Promise<ActionResponse<{ visits: PopulatedVisit[]; total: number }>> {
  const validationResult = await action({
    params,
    schema: visitFiltersSchema,
    authorize: true,
  });

  if (validationResult instanceof Error || !validationResult.params) {
    return handleError(validationResult) as ErrorResponse;
  }

  const user = await getUserBySessionEmail();
  if (!user?.data) {
    return { success: false, error: { message: "Non autorisé" }, status: 401 };
  }
  if (!canUseAssistantOperations(user.data.role)) {
    return { success: false, error: { message: "Accès refusé pour ce profil" }, status: 403 };
  }

  const {
    clientId,
    listingId,
    agentId,
    status,
    dateFrom,
    dateTo,
    search,
    page = 1,
    limit = 20,
  } = validationResult.params as VisitFilters;

  try {
    const filter: FilterQuery<IVisit> = {};

    // Non-managers only see their own visits
    if (!isElevatedRole(user.data.role)) {
      filter.agent = user.data._id;
    } else if (agentId) {
      filter.agent = agentId;
    }

    if (clientId) filter.client = clientId;
    if (listingId) filter.listing = listingId;
    if (status) filter.status = status;

    if (dateFrom || dateTo) {
      filter.scheduledAt = {
        ...(dateFrom ? { $gte: startOfDay(new Date(dateFrom)) } : {}),
        ...(dateTo ? { $lte: endOfDay(new Date(dateTo)) } : {}),
      };
    }

    // Search by client (name, reference code, phone) or listing (reference
    // code, title), plus external listing reference
    if (search) {
      const regex = { $regex: search, $options: "i" };

      const [matchingClients, matchingListings] = await Promise.all([
        Client.find({
          $or: [
            { referenceCode: regex },
            { firstName: regex },
            { lastName: regex },
            { phone: regex },
          ],
        })
          .select("_id")
          .lean(),
        Listing.find({
          $or: [{ referenceCode: regex }, { title: regex }],
        })
          .select("_id")
          .lean(),
      ]);

      filter.$or = [
        { externalListingRef: regex },
        ...(matchingClients.length
          ? [{ client: { $in: matchingClients.map((c) => c._id) } }]
          : []),
        ...(matchingListings.length
          ? [{ listing: { $in: matchingListings.map((l) => l._id) } }]
          : []),
      ];
    }

    const skip = (page - 1) * limit;

    const [visits, total] = await Promise.all([
      Visit.find(filter)
        .populate(
          "listing",
          "referenceCode title location status pipelineStatus"
        )
        .populate("client", "referenceCode firstName lastName phone")
        .populate("agent", "firstname lastname role")
        .sort({ scheduledAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Visit.countDocuments(filter),
    ]);

    return {
      success: true,
      data: { visits: JSON.parse(JSON.stringify(visits)), total },
      status: 200,
    };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/* ─────────────────────── Visit Stats ─────────────────────── */

export async function fetchVisitStats(): Promise<ActionResponse<VisitStats>> {
  const user = await getUserBySessionEmail();
  if (!user?.data) {
    return { success: false, error: { message: "Non autorisé" }, status: 401 };
  }
  if (!canUseAssistantOperations(user.data.role)) {
    return { success: false, error: { message: "Accès refusé pour ce profil" }, status: 403 };
  }

  try {
    await dbConnect();

    const baseFilter: FilterQuery<IVisit> = {};
    if (!isElevatedRole(user.data.role)) {
      baseFilter.agent = user.data._id;
    }

    const now = new Date();
    const todayStart = startOfDay(now);
    const todayEnd = endOfDay(now);
    const weekEnd = endOfWeek(now, { weekStartsOn: 1 });

    const [today, week, upcoming, overdue] = await Promise.all([
      Visit.countDocuments({
        ...baseFilter,
        scheduledAt: { $gte: todayStart, $lte: todayEnd },
      }),
      Visit.countDocuments({
        ...baseFilter,
        scheduledAt: { $gte: todayStart, $lte: weekEnd },
      }),
      Visit.countDocuments({
        ...baseFilter,
        status: "SCHEDULED",
        scheduledAt: { $gt: todayEnd },
      }),
      Visit.countDocuments({
        ...baseFilter,
        status: "SCHEDULED",
        scheduledAt: { $lt: todayStart },
      }),
    ]);

    return {
      success: true,
      data: { today, week, upcoming, overdue },
      status: 200,
    };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/** The confirmation message for the client of a visit just planned, ready to copy or open in WhatsApp / SMS. Nothing is sent. */
export async function fetchVisitClientMessage(visitId: string): Promise<ActionResponse<VisitMessageDraft & { bonDeVisiteHref?: string }>> {
  try {
    const user = await getUserBySessionEmail();
    if (!user?.data) return { success: false, error: { message: "Non autorisé" }, status: 401 };
    if (!Types.ObjectId.isValid(visitId)) return { success: false, error: { message: "Visite introuvable" }, status: 404 };
    await dbConnect();
    const visit = await Visit.findById(visitId).select("client listing agent scheduledAt isExternalListing externalProperty createdBy")
      .lean<{ client: unknown; listing?: unknown; agent?: unknown; scheduledAt: Date; isExternalListing?: boolean; externalProperty?: { agency?: string; address?: string; propertyType?: string } }>();
    if (!visit || (!isElevatedRole(user.data.role) && ![visit.agent].map(String).includes(String(user.data._id)) && user.data.role !== "ASSISTANT")) {
      return { success: false, error: { message: "Visite introuvable" }, status: 404 };
    }
    const [client, listing, agent] = await Promise.all([
      Client.findById(visit.client).select("firstName lastName phone phone2").lean<{ firstName?: string; lastName?: string; phone?: string; phone2?: string }>(),
      visit.listing ? Listing.findById(visit.listing).select("title referenceCode").lean<{ title?: string; referenceCode?: string }>() : null,
      visit.agent ? User.findById(visit.agent).select("firstname lastname phone").lean<{ firstname?: string; lastname?: string; phone?: string }>() : null,
    ]);
    const property = listing ? listing.title || listing.referenceCode || "Bien immobilier"
      : [visit.externalProperty?.propertyType, visit.externalProperty?.address].filter(Boolean).join(", ") || "Bien immobilier";
    // The bon de visite is offered for our own properties (another agency's: later).
    const { bonDeVisiteHref } = await import("../bon-de-visite");
    const message = buildVisitMessage("confirmed", client ? { ...client, firstName: client.firstName || client.lastName } : undefined, property, new Date(visit.scheduledAt),
      agent ? { name: [agent.firstname, agent.lastname].filter(Boolean).join(" "), phone: agent.phone } : undefined);
    return { success: true, data: { ...message, ...(visit.listing ? { bonDeVisiteHref: await bonDeVisiteHref(String(visit.client), String(visit.listing), visitId) } : {}) } };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

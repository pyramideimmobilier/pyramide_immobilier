"use server";

import { canUseAssistantOperations, isElevatedRole } from "@/constants/values";
import { ArchiveRequest, Client, Listing } from "@/models";
import { getUserBySessionEmail } from "../getUserBySessionEmail";
import handleError from "../handlers/error";
import action from "../handlers/action";
import {
  archiveRequestSchema,
  archiveReviewSchema,
} from "../validators/client";
import { ArchiveRequestInput, ArchiveReviewInput } from "@/types/client";
import { Types } from "mongoose";
import dbConnect from "../mongoose";
import { revalidatePath } from "next/cache";
import ROUTES from "@/constants/routes";
import { notify, notifyManagers } from "../notifications/notify";

function canReviewArchiveRequests(role: string): boolean {
  return role === "ADMIN" || role === "MANAGER" || role === "DEVELOPER";
}

function revalidateListingArchive(id: string) {
  revalidatePath(ROUTES.LISTINGS_DASHBOARD);
  revalidatePath(ROUTES.LISTING_DETAIL_DASHBOARD(id));
  revalidatePath(ROUTES.MES_BIENS);
  revalidatePath(ROUTES.LISTINGS);
  revalidatePath(ROUTES.LISTING_DETAIL(id));
}

export async function cancelClientArchiveRequest(clientId: string): Promise<ActionResponse> {
  return cancelArchiveRequest(clientId, "CLIENT");
}

export async function cancelListingArchiveRequest(listingId: string): Promise<ActionResponse> {
  return cancelArchiveRequest(listingId, "LISTING");
}

/* ─────────────────────── Cancel Archive Request ─────────────────────── */

async function cancelArchiveRequest(
  entityId: string,
  entityType: "CLIENT" | "LISTING"
): Promise<ActionResponse> {
  const user = await getUserBySessionEmail();
  if (!user?.data) {
    return { success: false, error: { message: "Non autorisé" }, status: 401 };
  }

  if (!Types.ObjectId.isValid(entityId)) {
    return {
      success: false,
      error: { message: "ID invalide" },
      status: 400,
    };
  }

  try {
    await dbConnect();

    const filter = {
      entityType,
      entityId: entityId,
      status: "PENDING" as const,
      ...(canReviewArchiveRequests(user.data.role)
        ? {}
        : { requestedBy: user.data._id }),
    };

    const request = await ArchiveRequest.findOneAndUpdate(
      filter,
      { $set: { status: "CANCELLED" } },
      { new: true }
    );

    if (!request) {
      return {
        success: false,
        error: {
          message:
            "Demande introuvable, déjà traitée, ou vous ne pouvez pas l'annuler",
        },
        status: 404,
      };
    }

    revalidatePath(ROUTES.CLIENTS_DASHBOARD);
    revalidatePath(ROUTES.CLIENT_DETAIL(entityId));
    revalidateListingArchive(entityId);

    return { success: true, status: 200 };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/* ─────────────────────── Request Archive ─────────────────────── */

export async function requestArchive(
  params: ArchiveRequestInput
): Promise<ActionResponse> {
  const validationResult = await action({
    params,
    schema: archiveRequestSchema,
    authorize: true,
  });

  if (validationResult instanceof Error || !validationResult.params) {
    return handleError(validationResult) as ErrorResponse;
  }

  const user = await getUserBySessionEmail();
  if (!user?.data) {
    return { success: false, error: { message: "Non autorisé" }, status: 401 };
  }

  if (!canUseAssistantOperations(user.data.role)) return { success: false, error: { message: "Accès refusé" }, status: 403 };

  const { entityType, entityId, reason } = validationResult.params;

  if (!Types.ObjectId.isValid(entityId)) {
    return { success: false, error: { message: "ID invalide" }, status: 400 };
  }

  try {
    const agency = isElevatedRole(user.data.role);
    const entity = entityType === "CLIENT"
      ? await Client.findOne({ _id: entityId, ...(agency ? {} : user.data.role === "ASSISTANT" ? { $or: [{ assignedAgent: user.data._id }, { createdBy: user.data._id }] } : { assignedAgent: user.data._id }) }).select("archived")
      : await Listing.findOne({ _id: entityId, ...(agency ? {} : { agent: user.data._id }) }).select("archived");
    if (!entity) {
      return { success: false, error: { message: "Élément introuvable" }, status: 404 };
    }
    if (entity.archived) {
      return { success: false, error: { message: "Cet élément est déjà archivé" }, status: 409 };
    }

    if (user.data.role === "ADMIN") {
      const archivedAt = new Date();
      const entityUpdate = entityType === "CLIENT"
        ? Client.findByIdAndUpdate(entityId, {
            archived: true,
            archivedAt,
            archiveReason: reason,
            qualificationStatus: "ARCHIVED",
            pipelineStage: "ARCHIVED",
          })
        : Listing.findByIdAndUpdate(entityId, {
            archived: true,
            archivedAt,
            archiveReason: reason,
            pipelineStatus: "ARCHIVED",
            isValidated: false,
            isPublished: false,
            $unset: { validatedAt: 1, validatedBy: 1, publishedAt: 1 },
          });

      await entityUpdate;
      revalidatePath(ROUTES.CLIENTS_DASHBOARD);
      if (entityType === "CLIENT") {
        revalidatePath(ROUTES.CLIENT_DETAIL(entityId));
      } else {
        revalidateListingArchive(entityId);
      }

      return { success: true, status: 200 };
    }

    // Prevent duplicate pending requests for the same entity
    const existing = await ArchiveRequest.findOne({
      entityType,
      entityId,
      status: "PENDING",
    });

    if (existing) {
      return {
        success: false,
        error: { message: "Une demande d'archivage est déjà en attente pour cet élément" },
        status: 409,
      };
    }

    await ArchiveRequest.create({
      entityType,
      entityId,
      requestedBy: user.data._id,
      reason,
      status: "PENDING",
    });

    revalidatePath(ROUTES.CLIENTS_DASHBOARD);
    revalidateListingArchive(entityId);

    await notifyManagers({
      type: "ARCHIVE_REQUESTED",
      title: "Demande d'archivage en attente",
      body: "Une demande d'archivage nécessite votre validation.",
      link: entityType === "CLIENT" ? ROUTES.CLIENT_ARCHIVE_REQUESTS : ROUTES.LISTING_ARCHIVE_REQUESTS,
      relatedEntity: {
        type: entityType === "CLIENT" ? "CLIENT" : "LISTING",
        id: entityId,
      },
    });

    return { success: true, status: 201 };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/* ─────────────────────── Approve Archive ─────────────────────── */

export async function approveArchiveRequest(
  params: ArchiveReviewInput
): Promise<ActionResponse> {
  const validationResult = await action({
    params,
    schema: archiveReviewSchema,
    authorize: true,
  });

  if (validationResult instanceof Error || !validationResult.params) {
    return handleError(validationResult) as ErrorResponse;
  }

  const user = await getUserBySessionEmail();
  if (!user?.data) {
    return { success: false, error: { message: "Non autorisé" }, status: 401 };
  }

  const isManager = canReviewArchiveRequests(user.data.role);
  if (!isManager) {
    return {
      success: false,
      error: { message: "Seul le gérant peut approuver une demande d'archivage" },
      status: 403,
    };
  }

  const { requestId, managerNote } = validationResult.params;

  if (!Types.ObjectId.isValid(requestId)) {
    return { success: false, error: { message: "ID de demande invalide" }, status: 400 };
  }

  try {
    const archiveRequest = await ArchiveRequest.findById(requestId);
    if (!archiveRequest) {
      return { success: false, error: { message: "Demande introuvable" }, status: 404 };
    }

    if (archiveRequest.status !== "PENDING") {
      return {
        success: false,
        error: { message: "Cette demande a déjà été traitée" },
        status: 409,
      };
    }

    const reviewFields = {
      status: "APPROVED" as const,
      reviewedBy: user.data._id,
      reviewedAt: new Date(),
      managerNote,
    };

    const entityUpdate =
      archiveRequest.entityType === "CLIENT"
        ? Client.findByIdAndUpdate(archiveRequest.entityId, {
            archived: true,
            archivedAt: new Date(),
            archiveReason: archiveRequest.reason,
            qualificationStatus: "ARCHIVED",
            pipelineStage: "ARCHIVED",
          })
        : Listing.findByIdAndUpdate(archiveRequest.entityId, {
            archived: true,
            archivedAt: new Date(),
            pipelineStatus: "ARCHIVED",
            archiveReason: archiveRequest.reason,
            isValidated: false,
            isPublished: false,
            $unset: { validatedAt: 1, validatedBy: 1, publishedAt: 1 },
          });

    // Only one review can win, even when two managers decide concurrently.
    const claimed = await ArchiveRequest.updateOne({ _id: requestId, status: "PENDING" }, { $set: reviewFields });
    if (!claimed.matchedCount) return { success: false, error: { message: "Cette demande a déjà été traitée" }, status: 409 };
    try {
      const archivedEntity = await entityUpdate;
      if (!archivedEntity) throw new Error("Élément à archiver introuvable");
    } catch (error) {
      await ArchiveRequest.updateOne({ _id: requestId, status: "APPROVED", reviewedAt: reviewFields.reviewedAt, reviewedBy: user.data._id }, {
        $set: { status: "PENDING" }, $unset: { reviewedBy: 1, reviewedAt: 1, managerNote: 1 },
      });
      throw error;
    }

    if (archiveRequest.entityType === "CLIENT") {
      revalidatePath(ROUTES.CLIENTS_DASHBOARD);
      revalidatePath(ROUTES.CLIENT_DETAIL(archiveRequest.entityId.toString()));
    } else {
      revalidateListingArchive(archiveRequest.entityId.toString());
    }

    await notify({
      recipientId: archiveRequest.requestedBy.toString(),
      type: "ARCHIVE_APPROVED",
      title: "Demande d'archivage approuvée",
      body: "Votre demande d'archivage a été approuvée.",
      link:
        archiveRequest.entityType === "CLIENT"
          ? ROUTES.CLIENT_DETAIL(archiveRequest.entityId.toString())
          : ROUTES.LISTINGS_DASHBOARD,
    });

    return { success: true, status: 200 };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/* ─────────────────────── Reject Archive ─────────────────────── */

export async function rejectArchiveRequest(
  params: ArchiveReviewInput
): Promise<ActionResponse> {
  const validationResult = await action({
    params,
    schema: archiveReviewSchema,
    authorize: true,
  });

  if (validationResult instanceof Error || !validationResult.params) {
    return handleError(validationResult) as ErrorResponse;
  }

  const user = await getUserBySessionEmail();
  if (!user?.data) {
    return { success: false, error: { message: "Non autorisé" }, status: 401 };
  }

  const isManager = canReviewArchiveRequests(user.data.role);
  if (!isManager) {
    return {
      success: false,
      error: { message: "Seul le gérant peut rejeter une demande d'archivage" },
      status: 403,
    };
  }

  const { requestId, managerNote } = validationResult.params;

  if (!Types.ObjectId.isValid(requestId)) {
    return { success: false, error: { message: "ID de demande invalide" }, status: 400 };
  }

  try {
    const archiveRequest = await ArchiveRequest.findById(requestId);
    if (!archiveRequest) {
      return { success: false, error: { message: "Demande introuvable" }, status: 404 };
    }

    if (archiveRequest.status !== "PENDING") {
      return {
        success: false,
        error: { message: "Cette demande a déjà été traitée" },
        status: 409,
      };
    }

    const reviewed = await ArchiveRequest.updateOne({ _id: requestId, status: "PENDING" }, {
      $set: { status: "REJECTED", reviewedBy: user.data._id, reviewedAt: new Date(), managerNote },
    });
    if (!reviewed.matchedCount) return { success: false, error: { message: "Cette demande a déjà été traitée" }, status: 409 };
    revalidateListingArchive(archiveRequest.entityId.toString());

    revalidatePath(ROUTES.CLIENTS_DASHBOARD);

    await notify({
      recipientId: archiveRequest.requestedBy.toString(),
      type: "ARCHIVE_REJECTED",
      title: "Demande d'archivage refusée",
      body: managerNote
        ? `Votre demande d'archivage a été refusée : ${managerNote}`
        : "Votre demande d'archivage a été refusée.",
      link:
        archiveRequest.entityType === "CLIENT"
          ? ROUTES.CLIENT_DETAIL(archiveRequest.entityId.toString())
          : ROUTES.LISTINGS_DASHBOARD,
    });

    return { success: true, status: 200 };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/* ─────────────────────── Fetch Pending Requests ─────────────────────── */

export async function fetchPendingArchiveRequests(
  entityType?: "CLIENT" | "LISTING"
): Promise<
  ActionResponse<{ requests: IArchiveRequest[]; total: number }>
> {
  const user = await getUserBySessionEmail();
  if (!user?.data) {
    return { success: false, error: { message: "Non autorisé" }, status: 401 };
  }

  const isManager = canReviewArchiveRequests(user.data.role);
  if (!isManager) {
    return {
      success: false,
      error: { message: "Accès refusé" },
      status: 403,
    };
  }

  try {
    await dbConnect();

    const filter = { status: "PENDING", ...(entityType && { entityType }) };
    const [requests, total] = await Promise.all([
      ArchiveRequest.find(filter)
        .populate("requestedBy", "firstname lastname role")
        .sort({ createdAt: -1 })
        .lean(),
      ArchiveRequest.countDocuments(filter),
    ]);

    const clientIds = requests
      .filter((request) => request.entityType === "CLIENT")
      .map((request) => request.entityId);
    const listingIds = requests
      .filter((request) => request.entityType === "LISTING")
      .map((request) => request.entityId);

    const [clients, listings] = await Promise.all([
      Client.find({ _id: { $in: clientIds } })
        .select("referenceCode firstName lastName phone")
        .lean<
          {
            _id: Types.ObjectId;
            referenceCode?: string;
            firstName?: string;
            lastName?: string;
            phone?: string;
          }[]
        >(),
      Listing.find({ _id: { $in: listingIds } })
        .select("referenceCode title")
        .lean<
          { _id: Types.ObjectId; referenceCode?: string; title?: string }[]
        >(),
    ]);

    const clientMap = new Map(
      clients.map((client) => [client._id.toString(), client])
    );
    const listingMap = new Map(
      listings.map((listing) => [listing._id.toString(), listing])
    );
    const hydratedRequests = requests.map((request) => ({
      ...request,
      relatedClient:
        request.entityType === "CLIENT"
          ? clientMap.get(request.entityId.toString())
          : undefined,
      relatedListing:
        request.entityType === "LISTING"
          ? listingMap.get(request.entityId.toString())
          : undefined,
    }));

    return {
      success: true,
      data: {
        requests: JSON.parse(JSON.stringify(hydratedRequests)),
        total,
      },
      status: 200,
    };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

// Type alias for response typing
type IArchiveRequest = {
  _id: string;
  entityType: "CLIENT" | "LISTING";
  entityId: string;
  requestedBy: { firstname: string; lastname: string; role: string };
  relatedClient?: {
    _id: string;
    referenceCode?: string;
    firstName?: string;
    lastName?: string;
    phone?: string;
  };
  relatedListing?: {
    _id: string;
    referenceCode?: string;
    title?: string;
  };
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  reviewedBy?: string;
  reviewedAt?: Date;
  managerNote?: string;
  createdAt: Date;
};

import { Schema, model, models } from "mongoose";
import type { LeadSource } from "@/constants/values";

export type ClientType = "BUYER" | "SELLER" | "RENTER" | "INVESTOR" | "INTERMEDIARY";
export type QualificationStatus =
  | "NEUTRAL"
  | "NEW"
  | "QUALIFIED"
  | "WARM"
  | "HOT"
  | "COLD"
  | "NO_RESPONSE"
  | "NOT_RELEVANT"
  | "ARCHIVED";

export type ClientTemperature = "HOT" | "WARM" | "COLD";

export type PipelineStage =
  | "LEAD"
  | "PHASE_1_REVIEW"
  | "PHASE_2_REVIEW"
  | "ACTIVE_SEARCH"
  | "FOLLOW_UP"
  | "IN_NEGOTIATION"
  | "CLOSED"
  | "ARCHIVED";

export interface IClientIdentityDocument {
  publicId: string;
  url: string;
  secureUrl?: string;
  originalFilename?: string;
  format?: string;
  resourceType?: string;
  bytes?: number;
  uploadedBy?: Schema.Types.ObjectId;
  uploadedAt?: Date;
}

export interface IClient {
  referenceCode: string;
  profileKind: "INDIVIDUAL" | "BROKER";
  type: ClientType;

  firstName?: string;
  lastName?: string;
  phone: string;
  phone2?: string;
  phoneKeys?: string[];
  email?: string;
  address?: string;
  documentIdentity?: import("@/lib/documents/form-values").DocumentIdentity;
  /** Scans or photos of the client's pièce d'identité (CNI, passeport, permis). */
  identityDocuments?: IClientIdentityDocument[];

  budgetMin?: number;
  budgetMax?: number;
  priceCurrency?: "DZD" | "EUR" | "USD";
  wantedArea?: number;
  wantedAreaMin?: number;
  city?: string;
  wantedPropertyType?: string;
  wantedLayoutNotation?: "F" | "T";
  rooms?: number;
  /** With rooms: the client accepts rooms to roomsMax (F3 ou F4 = 3 to 4). Without it, rooms is exact. */
  roomsMax?: number;
  furnished?: boolean;
  floorMin?: number;
  floorMax?: number;
  preferredLocation?: string;
  extraNotes?: string;
  leadSource: LeadSource;
  leadSourceDetails?: string;

  qualificationStatus: QualificationStatus;
  qualificationNotes?: string;
  /** The state before the move to client states (kept by the migration). */
  legacyQualificationStatus?: string;

  // Pipeline fields
  pipelineStage: PipelineStage;
  clientTemperature?: ClientTemperature;

  // Phase 1 — manager qualification
  phase1ApprovedBy?: Schema.Types.ObjectId;
  phase1ApprovedAt?: Date;
  phase1Notes?: string;

  // Phase 2 — agent qualification (agent assigned at Phase 1 approval)
  phase2Agent?: Schema.Types.ObjectId;
  phase2ApprovedBy?: Schema.Types.ObjectId;
  phase2ApprovedAt?: Date;
  phase2Notes?: string;

  // Inactivity tracking for HOT client alerts
  lastContactedAt?: Date;
  isFastTrack: boolean;
  fastTrackReason?: string;
  fastTrackAt?: Date;
  fastTrackBy?: Schema.Types.ObjectId;

  createdBy: Schema.Types.ObjectId;
  assignedAgent?: Schema.Types.ObjectId;

  archived: boolean;
  archivedAt?: Date;
  archiveReason?: string;

  createdAt: Date;
  updatedAt: Date;
}

const clientSchema = new Schema<IClient>(
  {
    referenceCode: { type: String, unique: true },
    profileKind: { type: String, enum: ["INDIVIDUAL", "BROKER"], default: "INDIVIDUAL", index: true },
    type: {
      type: String,
      enum: ["BUYER", "SELLER", "RENTER", "INVESTOR", "INTERMEDIARY"],
      required: true,
    },

    firstName: { type: String },
    lastName: { type: String },
    phone: { type: String, required: true },
    phone2: String,
    phoneKeys: { type: [String], default: undefined },
    email: String,
    address: String,
    documentIdentity: {
      fullName: String, birthDate: String, birthPlace: String, birthAbroad: Boolean,
      commune: String, wilaya: String, idNumber: String, idDate: String, idPlace: String, quality: String,
    },
    identityDocuments: [
      {
        publicId: { type: String, required: true },
        url: { type: String, required: true },
        secureUrl: String,
        originalFilename: String,
        format: String,
        resourceType: String,
        bytes: Number,
        uploadedBy: { type: Schema.Types.ObjectId, ref: "User" },
        uploadedAt: { type: Date, default: Date.now },
      },
    ],

    budgetMin: Number,
    budgetMax: Number,
    priceCurrency: {
      type: String,
      enum: ["DZD", "EUR", "USD"],
      default: "DZD",
    },
    wantedArea: Number,
    wantedAreaMin: Number,
    city: String,
    wantedPropertyType: String,
    wantedLayoutNotation: { type: String, enum: ["F", "T"] },
    rooms: Number,
    roomsMax: Number,
    furnished: Boolean,
    floorMin: Number,
    floorMax: Number,
    preferredLocation: String,
    extraNotes: String,
    leadSource: {
      type: String,
      enum: ["TIKTOK", "FACEBOOK", "INSTAGRAM", "OUEDKNISS", "REFERRAL", "DIRECT_CALL", "WALK_IN", "WEBSITE", "OTHER", "UNKNOWN"],
      default: "UNKNOWN",
      index: true,
    },
    leadSourceDetails: { type: String, trim: true },

    qualificationStatus: {
      type: String,
      enum: [
        "NEUTRAL",
        "NEW",
        "QUALIFIED",
        "WARM",
        "HOT",
        "COLD",
        "NO_RESPONSE",
        "NOT_RELEVANT",
        "ARCHIVED",
      ],
      default: "NEW",
    },
    qualificationNotes: String,
    legacyQualificationStatus: String,

    // Pipeline
    pipelineStage: {
      type: String,
      enum: [
        "LEAD",
        "PHASE_1_REVIEW",
        "PHASE_2_REVIEW",
        "ACTIVE_SEARCH",
        "FOLLOW_UP",
        "IN_NEGOTIATION",
        "CLOSED",
        "ARCHIVED",
      ],
      default: "LEAD",
    },
    clientTemperature: {
      type: String,
      enum: ["HOT", "WARM", "COLD"],
    },

    // Phase 1
    phase1ApprovedBy: { type: Schema.Types.ObjectId, ref: "User" },
    phase1ApprovedAt: Date,
    phase1Notes: String,

    // Phase 2
    phase2Agent: { type: Schema.Types.ObjectId, ref: "User" },
    phase2ApprovedBy: { type: Schema.Types.ObjectId, ref: "User" },
    phase2ApprovedAt: Date,
    phase2Notes: String,

    lastContactedAt: Date,
    isFastTrack: { type: Boolean, default: false, index: true },
    fastTrackReason: { type: String, trim: true },
    fastTrackAt: Date,
    fastTrackBy: { type: Schema.Types.ObjectId, ref: "User" },

    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    assignedAgent: {
      type: Schema.Types.ObjectId,
      ref: "User",
    },

    archived: { type: Boolean, default: false },
    archivedAt: Date,
    archiveReason: String,
  },
  { timestamps: true }
);

clientSchema.index({ phoneKeys: 1 }, { unique: true, sparse: true, name: "unique_client_phone" });

const Client = models.Client || model<IClient>("Client", clientSchema);

export default Client;

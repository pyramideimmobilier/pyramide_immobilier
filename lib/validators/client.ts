import { z } from "zod";

const leadSourceSchema = z.enum(["TIKTOK", "FACEBOOK", "INSTAGRAM", "OUEDKNISS", "REFERRAL", "DIRECT_CALL", "WALK_IN", "WEBSITE", "OTHER", "UNKNOWN"]);

const qualificationStatusSchema = z.enum([
  "NEUTRAL",
  "NEW",
  "QUALIFIED",
  "WARM",
  "HOT",
  "COLD",
  "NO_RESPONSE",
  "NOT_RELEVANT",
  "ARCHIVED",
]);

export const clientSchema = z.object({
  profileKind: z.enum(["INDIVIDUAL", "BROKER"]),
  type: z.enum(["BUYER", "SELLER", "RENTER", "INVESTOR", "INTERMEDIARY"]),

  firstName: z.string().optional(),
  lastName: z.string().optional(),
  phone: z
    .string()
    .regex(/^\+\d{1,3}\d{7,12}$/, "Numéro invalide (ex: +213XXXXXXXXX)"),
  phone2: z
    .union([
      z
        .string()
        .regex(/^\+\d{1,3}\d{7,12}$/, "Numéro invalide (ex: +213XXXXXXXXX)"),
      z.literal(""),
    ])
    .optional(),
  email: z.union([z.string().email(), z.literal("")]).optional(),

  city: z.string().optional(),
  budgetMin: z.number().optional(),
  budgetMax: z.number().optional(),
  priceCurrency: z.enum(["DZD", "EUR", "USD"]).optional(),
  wantedArea: z.number().min(0).optional(),
  wantedAreaMin: z.number().min(0).optional(),
  wantedPropertyType: z.string().optional(),
  wantedLayoutNotation: z.enum(["F", "T"]).optional(),
  rooms: z.number().min(0).optional(),
  roomsMax: z.number().min(0).optional(),
  furnished: z.boolean().optional(),
  floorMin: z.number().min(0).optional(),
  floorMax: z.number().min(0).optional(),
  preferredLocation: z.string().optional(),
  extraNotes: z.string().optional(),
  leadSource: leadSourceSchema,
  leadSourceDetails: z.string().trim().max(200).optional(),

  qualificationNotes: z.string().optional(),
  assignedAgent: z.string().optional(),
}).superRefine((data, ctx) => {
  if (data.profileKind === "INDIVIDUAL" && data.type === "INTERMEDIARY") ctx.addIssue({ code: "custom", path: ["type"], message: "Sélectionnez le profil courtier" });
});

export const fetchClientsSchema = z.object({
  type: z.enum(["BUYER", "SELLER", "RENTER", "INVESTOR", "INTERMEDIARY"]).optional(),
  qualificationStatus: qualificationStatusSchema.optional(),
  wantedPropertyType: z.string().optional(),
  agentId: z.string().optional(),
  leadSource: leadSourceSchema.optional(),
  search: z.string().min(1).optional(),
  page: z.number().min(1).optional(),
  limit: z.number().min(1).max(100).optional(),
  archived: z.boolean().optional(),
  includeArchived: z.boolean().optional(),
});

export const updateClientSchema = z.object({
  profileKind: z.enum(["INDIVIDUAL", "BROKER"]),
  type: z.enum(["BUYER", "SELLER", "RENTER", "INVESTOR", "INTERMEDIARY"]),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  phone: z
    .string()
    .regex(/^\+\d{1,3}\d{7,12}$/, "Numéro invalide (ex: +213XXXXXXXXX)"),
  phone2: z
    .union([
      z
        .string()
        .regex(/^\+\d{1,3}\d{7,12}$/, "Numéro invalide (ex: +213XXXXXXXXX)"),
      z.literal(""),
    ])
    .optional(),
  email: z.union([z.string().email(), z.literal("")]).optional(),
  city: z.string().optional(),
  budgetMin: z.number().optional(),
  budgetMax: z.number().optional(),
  priceCurrency: z.enum(["DZD", "EUR", "USD"]).optional(),
  wantedArea: z.number().min(0).optional(),
  wantedAreaMin: z.number().min(0).optional(),
  wantedPropertyType: z.string().optional(),
  wantedLayoutNotation: z.enum(["F", "T"]).optional(),
  preferredLocations: z.array(z.string()).optional(),
  rooms: z.number().min(0).optional(),
  roomsMax: z.number().min(0).optional(),
  furnished: z.boolean().optional(),
  floorMin: z.number().min(0).optional(),
  floorMax: z.number().min(0).optional(),
  preferredLocation: z.string().optional(),
  extraNotes: z.string().optional(),
  leadSource: leadSourceSchema,
  leadSourceDetails: z.string().trim().max(200).optional(),
  qualificationStatus: qualificationStatusSchema,
  qualificationNotes: z.string().optional(),
  assignedAgent: z.string().optional(),
}).superRefine((data, ctx) => {
  if (data.profileKind === "INDIVIDUAL" && data.type === "INTERMEDIARY") ctx.addIssue({ code: "custom", path: ["type"], message: "Sélectionnez le profil courtier" });
});

export const updateClientAgentSchema = z.object({
  clientId: z.string().min(1),
  assignedAgent: z.union([z.string().min(1), z.literal("")]).optional(),
});

export const fetchClientsWithPipelineSchema = fetchClientsSchema.extend({
  // A client state (NEW, QUALIFIED) or a demand state (COLD … CLOSING); the old stages are still accepted.
  pipelineStage: z
    .enum([
      "NEW",
      "QUALIFIED",
      "COLD",
      "LUKEWARM",
      "HOT",
      "CLOSING",
      "LEAD",
      "PHASE_1_REVIEW",
      "PHASE_2_REVIEW",
      "ACTIVE_SEARCH",
      "FOLLOW_UP",
      "IN_NEGOTIATION",
      "CLOSED",
      "ARCHIVED",
    ])
    .optional(),
  clientTemperature: z.enum(["HOT", "WARM", "COLD"]).optional(),
});

export const phase1ApprovalSchema = z.object({
  clientId: z.string().min(1),
  phase2AgentId: z.string().min(1, "L'agent Phase 2 est requis"),
  notes: z.string().optional(),
});

export const phase1RejectionSchema = z.object({
  clientId: z.string().min(1),
  notes: z.string().optional(),
});

export const phase2ApprovalSchema = z.object({
  clientId: z.string().min(1),
  temperature: z.enum(["HOT", "WARM", "COLD"], {
    required_error: "La température client est requise",
  }),
  notes: z.string().optional(),
});

export const phase2RejectionSchema = z.object({
  clientId: z.string().min(1),
  notes: z.string().optional(),
});

export const archiveRequestSchema = z.object({
  entityType: z.enum(["CLIENT", "LISTING"]),
  entityId: z.string().min(1),
  reason: z.string().trim().min(5, "La raison doit contenir au moins 5 caractères"),
});

export const archiveReviewSchema = z.object({
  requestId: z.string().min(1),
  managerNote: z.string().optional(),
});

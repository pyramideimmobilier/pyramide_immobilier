import { z } from "zod";

export const scheduleVisitSchema = z
  .object({
    listingId: z.string().optional(),
    clientId: z.string().min(1, "Client requis"),
    demandId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
    isExternalListing: z.boolean().default(false),
    externalListingRef: z.string().trim().optional(),
    // A property of another agency: the agency and the address are required, the rest is optional.
    externalProperty: z.object({
      agency: z.string().trim().max(120).optional(),
      agencyPhone: z.string().trim().max(40).optional(),
      address: z.string().trim().max(200).optional(),
      propertyType: z.string().trim().max(60).optional(),
      price: z.string().trim().max(60).optional(),
      notes: z.string().trim().max(500).optional(),
    }).optional(),
    scheduledAt: z.coerce.date({ required_error: "Date de visite requise" }),
    status: z.enum(["SCHEDULED", "COMPLETED"]).default("SCHEDULED"),
    notes: z.string().optional(),
    deduplicate: z.boolean().optional(),
    assignedAgentId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.isExternalListing && !data.listingId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "L'annonce est requise pour une visite interne",
        path: ["listingId"],
      });
    }
    if (data.isExternalListing && !data.externalListingRef?.trim()) {
      // Another agency's property: its agency and address describe it (older visits use a free-text reference).
      if (!data.externalProperty?.agency?.trim()) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Le nom de l’agence est requis", path: ["externalProperty", "agency"] });
      }
      if (!data.externalProperty?.address?.trim()) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "L’adresse du bien est requise", path: ["externalProperty", "address"] });
      }
    }
  });

export const completeVisitSchema = z.object({
  visitId: z.string().min(1),
  outcome: z.enum(["INTERESTED", "NOT_INTERESTED", "UNDECIDED"], {
    required_error: "Le résultat de la visite est requis",
  }),
  interestLevel: z.coerce.number().int().min(1).max(5),
  clientFeedback: z.string().trim().min(2, "L’avis du client est requis"),
  refusalReason: z.string().trim().optional(),
  negotiable: z.boolean(),
  nextAction: z.string().trim().min(2, "La prochaine action est requise"),
  nextActionAt: z.coerce.date({ required_error: "La date de relance est requise" }),
  notes: z.string().optional(),
}).superRefine((data, ctx) => {
  if (data.outcome === "NOT_INTERESTED" && !data.refusalReason) {
    ctx.addIssue({ code: "custom", path: ["refusalReason"], message: "Le motif de refus est requis" });
  }
});

export const cancelVisitSchema = z.object({
  expectedScheduledAt: z.string().datetime().optional(),
  visitId: z.string().min(1),
  notes: z.string().optional(),
});

export const visitFiltersSchema = z.object({
  clientId: z.string().optional(),
  listingId: z.string().optional(),
  agentId: z.string().optional(),
  status: z.enum(["SCHEDULED", "COMPLETED", "CANCELLED", "NO_SHOW"]).optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  search: z.string().optional(),
  page: z.number().min(1).optional(),
  limit: z.number().min(1).max(100).optional(),
});

export type ScheduleVisitInput = z.infer<typeof scheduleVisitSchema>;
export type CompleteVisitInput = z.infer<typeof completeVisitSchema>;
export type CancelVisitInput = z.infer<typeof cancelVisitSchema>;

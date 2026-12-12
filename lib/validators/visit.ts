import { z } from "zod";

export const scheduleVisitSchema = z
  .object({
    listingId: z.string().optional(),
    clientId: z.string().min(1, "Client requis"),
    isExternalListing: z.boolean().default(false),
    externalListingRef: z.string().trim().optional(),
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
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "La référence du bien externe est requise",
        path: ["externalListingRef"],
      });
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

import { z } from "zod";

const optionalNumber = z.number().min(0).optional();

/** The search criteria of one demand. */
export const demandCriteriaSchema = z.object({
  type: z.enum(["BUYER", "RENTER", "INVESTOR"]),
  budgetMin: optionalNumber,
  budgetMax: optionalNumber,
  priceCurrency: z.enum(["DZD", "EUR", "USD"]).optional(),
  wantedArea: optionalNumber,
  wantedAreaMin: optionalNumber,
  city: z.string().trim().optional(),
  wantedPropertyType: z.string().trim().optional(),
  wantedLayoutNotation: z.enum(["F", "T"]).optional(),
  rooms: optionalNumber,
  roomsMax: optionalNumber,
  furnished: z.boolean().optional(),
  floorMin: optionalNumber,
  floorMax: optionalNumber,
  preferredLocation: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

export const createDemandSchema = demandCriteriaSchema.extend({
  clientId: z.string().min(1),
  status: z.enum(["COLD", "LUKEWARM", "HOT"]).optional(),
});

export const updateDemandSchema = demandCriteriaSchema.extend({
  demandId: z.string().min(1),
});

export type DemandCriteriaInput = z.infer<typeof demandCriteriaSchema>;
export type CreateDemandInput = z.infer<typeof createDemandSchema>;
export type UpdateDemandInput = z.infer<typeof updateDemandSchema>;

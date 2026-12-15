import { z } from "zod";
import { PROPERTY_TYPES } from "@/constants/values";
import { filledCount, roomFieldsRule } from "@/lib/listing-fields";

/** An empty number field (empty text, null or not a number) counts as not filled. */
const emptyToUndefined = (value: unknown) =>
  value === "" || value === null || (typeof value === "number" && Number.isNaN(value)) ? undefined : value;

/* ---------------------------------
   Reusable Enums
----------------------------------*/
export const ListingStatusEnum = z.enum([
  "En Vente",
  "En Location",
  "Vendu",
  "Loué",
  "Retiré",
]);

export const PropertyTypeEnum = z.enum(PROPERTY_TYPES);

/* ---------------------------------
   Listing Schema
----------------------------------*/
export const listingSchema = z
  .object({
    title: z.string().min(5, "Titre trop court").max(120),

    description: z.string().optional(),

    price: z.number().optional(),

    priceLabel: z.string().optional(),
    offeredPrice: z
      .number()
      .positive("Le prix offert doit être positif")
      .optional(),

    status: ListingStatusEnum,

    propertyType: PropertyTypeEnum,
    propertyTypeCustom: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .optional()
      .or(z.literal("")),

    location: z.object({
      city: z.string().min(2, "Ville requise"),
      district: z.string().optional(),
      address: z.string().optional(),

      coordinates: z
        .object({
          lat: z.number().min(-90).max(90),
          lng: z.number().min(-180).max(180),
        })
        .optional(),
    }),

    features: z.object({
      bedrooms: z.coerce.number().min(0).max(20),
      layoutNotation: z.enum(["F", "T"]).optional(),
      roomCount: z.preprocess(emptyToUndefined, z.coerce.number().min(1).max(20).optional()),
      // Required for an apartment only (see below); a villa may leave it empty, land and premises have none.
      bathrooms: z.preprocess(emptyToUndefined, z.coerce.number().min(0).max(20).optional()),
      facade: z.preprocess(
        (value) => (value === "" ? undefined : value),
        z.coerce.number().min(1).max(4).optional()
      ),
      area: z.coerce.number().positive("Surface invalide"),
      etage: z.coerce.number().optional(),
      nombreEtages: z.coerce.number().min(1).optional(),

      furnished: z.boolean().optional(),
      parking: z.boolean().optional(),
      balcony: z.boolean().optional(),
      garden: z.boolean().optional(),
      pool: z.boolean().optional(),
      elevator: z.boolean().optional(),
    }),

    evaluation: z.object({
      positives: z.array(z.object({ value: z.string() })).default([]),
      negatives: z.array(z.object({ value: z.string() })).default([]),
      idealBuyerType: z.string().optional(),
      priceQualityOpinion: z.string().optional(),
      finalScore: z.number().min(0).max(10).optional(),
      evaluatedBy: z.string().optional(),
      evaluatedAt: z.date().optional(),
    }),

    images: z
      .array(
        z.object({
          url: z.string().url("URL image invalide"),
          isPublic: z.boolean().default(true),
        })
      )
      .optional(),

    documents: z
      .array(
        z.object({
          publicId: z.string().min(1),
          url: z.string().url("URL document invalide"),
          secureUrl: z.string().url().optional(),
          originalFilename: z.string().optional(),
          format: z.string().optional(),
          resourceType: z.string().optional(),
          bytes: z.number().optional(),
          uploadedAt: z.union([z.string(), z.date()]).optional(),
        })
      )
      .optional(),

    coverImage: z.string().url().optional(),

    isPublished: z.boolean(),
    isFeatured: z.boolean().optional(),
    isPremium: z.boolean().optional(),

    // Seller information
    sellerFirstName: z.string().optional(),
    sellerLastName: z.string().optional(),
    sellerPhone: z.string().regex(/^\+\d{1,3}\d{7,12}$/, "Numéro invalide (ex: +213XXXXXXXXX)").or(z.literal("")),
    sellerPhone2: z.string().regex(/^\+\d{1,3}\d{7,12}$/, "Numéro invalide (ex: +213XXXXXXXXX)").or(z.literal("")).optional(),
    sellerEmail: z
      .string()
      .email("Email invalide")
      .or(z.literal(""))
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.propertyType === "Autre" && !data.propertyTypeCustom) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Type de bien personnalisé requis",
        path: ["propertyTypeCustom"],
      });
    }
    if (roomFieldsRule(data.propertyType) === "required") {
      if (!filledCount(data.features.bathrooms)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Nombre de salles de bain requis",
          path: ["features", "bathrooms"],
        });
      }
    }
    if (data.propertyType === "Appartement") {
      if (!data.features.layoutNotation) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Nomenclature F ou T requise",
          path: ["features", "layoutNotation"],
        });
      }
      if (!data.features.roomCount) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Nombre de pièces requis",
          path: ["features", "roomCount"],
        });
      }
    }
  });

export const listingCreateSchema = listingSchema.superRefine((data, ctx) => {
  if (!data.sellerPhone) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Téléphone du vendeur requis",
      path: ["sellerPhone"],
    });
  }
});

/* ---------------------------------
   Photo Visit
----------------------------------*/
export const photoVisitScheduleSchema = z.object({
  listingId: z.string().min(1),
  scheduledAt: z.coerce.date({ required_error: "Date de visite requise" }),
});

export const photoVisitCompleteSchema = z.object({
  listingId: z.string().min(1),
  sellerMotivation: z.enum(["LOW", "MEDIUM", "HIGH"], {
    required_error: "La motivation vendeur est requise",
  }),
  listingAgentEvalPrice: z.number().positive().optional(),
  photoVisitNotes: z.string().optional(),
});

/* ---------------------------------
   Key Availability
----------------------------------*/
export const keyAvailabilitySchema = z.object({
  listingId: z.string().min(1),
  keyAvailable: z.boolean(),
});

/* ---------------------------------
   Pipeline Status
----------------------------------*/
export const listingPipelineStatusSchema = z.object({
  listingId: z.string().min(1),
  pipelineStatus: z.enum([
    "DRAFT",
    "PENDING_VALIDATION",
    "PHOTO_VISIT_PENDING",
    "ACTIVE",
    "UNDER_NEGOTIATION",
    "CLOSING",
    "SOLD",
    "ARCHIVED",
  ]),
});

/* ---------------------------------
   Types
----------------------------------*/
export type ListingInput = z.infer<typeof listingSchema>;
export type PhotoVisitScheduleInput = z.infer<typeof photoVisitScheduleSchema>;
export type PhotoVisitCompleteInput = z.infer<typeof photoVisitCompleteSchema>;
export type KeyAvailabilityInput = z.infer<typeof keyAvailabilitySchema>;

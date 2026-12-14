"use server";

import fs from "fs/promises";
import path from "path";
import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";
import dbConnect from "@/lib/mongoose";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";
import handleError from "@/lib/handlers/error";
import { formatError, getTemplateById, todayForDocuments } from "../documents/template-config";
import { MANDATE_DURATION, SIGN_PLACE } from "../documents/agency-model-templates";
import { amountInWords } from "../documents/amount-words";
import { Types } from "mongoose";
import { Client, DocumentCounter, GeneratedDocument, Listing, Visit } from "@/models";
import { canSeeDocumentRegister } from "@/constants/values";

type DocumentDataValue = string | number | boolean | Date | undefined;

interface GenerateDocumentParams {
  templateId: string;
  data: Record<string, DocumentDataValue>;
  clientId?: string;
  listingId?: string;
  /** Bon de visite prepared for a visit of the planning: its date is the visit's date. */
  visitId?: string;
  /** Bon de visite: every property visited (the first one is listingId). */
  listingIds?: string[];
}

export interface GenerateDocumentResult {
  filename: string;
  /** Mandate register number, for mandates. */
  number?: string;
  documentId: string;
  /** The filled .docx, base64 encoded, so it can be downloaded or printed without a file on the server. */
  docxBase64: string;
}

export interface GeneratedDocumentRecord {
  _id: string;
  templateId: string;
  templateName: string;
  filename: string;
  docxPath: string;
  agentId: string;
  agentName: string;
  clientId?: string;
  clientName?: string;
  listingId?: string;
  listingTitle?: string;
  createdAt: Date;
}

// Types for select options
export interface SelectOption {
  value: string;
  label: string;
}

export interface ClientOption extends SelectOption {
  phone?: string;
  phone2?: string;
  address?: string;
  referenceCode?: string;
}

export interface ListingOption extends SelectOption {
  address?: string;
  type?: string;
  referenceCode?: string;
  status?: string;
  district?: string;
  city?: string;
  ownerPhone?: string;
}

/**
 * Fetch clients for select dropdown
 */
export async function fetchClientsForSelect(): Promise<
  ActionResponse<ClientOption[]>
> {
  try {
    const user = await getUserBySessionEmail();
    if (!user?.data) {
      return {
        success: false,
        error: { message: "Non autorisé" },
        status: 401,
      };
    }

    await dbConnect();

    const clients = await Client.find()
      .select("firstName lastName phone phone2 address referenceCode")
      .sort({ createdAt: -1, _id: -1 }) // newest first
      .lean();

    const options: ClientOption[] = clients.map((client) => ({
      value: (client._id as string).toString(),
      label: [client.firstName, client.lastName].filter(Boolean).join(" ") || client.referenceCode || "Client sans nom",
      phone: client.phone,
      phone2: client.phone2,
      address: client.address,
      referenceCode: client.referenceCode,
    }));

    return { success: true, data: options };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/**
 * Fetch listings for select dropdown
 */
export async function fetchListingsForSelect(): Promise<
  ActionResponse<ListingOption[]>
> {
  try {
    const user = await getUserBySessionEmail();
    if (!user?.data) {
      return {
        success: false,
        error: { message: "Non autorisé" },
        status: 401,
      };
    }

    await dbConnect();

    const listings = await Listing.find({ status: { $ne: "ARCHIVED" } })
      .select("title location.address location.district location.city propertyType referenceCode status sellerClient")
      .populate({ path: "sellerClient", select: "phone" })
      .sort({ createdAt: -1, _id: -1 }) // newest first
      .lean<Array<{ _id: unknown; title: string; location?: { address?: string; district?: string; city?: string }; propertyType?: string; referenceCode?: string; status?: string; sellerClient?: { phone?: string } | null }>>();

    const options: ListingOption[] = listings.map((listing) => ({
      value: (listing._id as string).toString(),
      label: listing.title,
      address: listing.location?.address || "",
      type: listing.propertyType,
      referenceCode: listing.referenceCode,
      status: listing.status,
      district: listing.location?.district,
      city: listing.location?.city,
      ownerPhone: listing.sellerClient?.phone,
    }));

    return { success: true, data: options };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/**
 * Fetch client details by reference code for autofill
 */
export async function fetchClientByReferenceCode(
  referenceCode: string
): Promise<ActionResponse<Client>> {
  try {
    const user = await getUserBySessionEmail();
    if (!user?.data) {
      return {
        success: false,
        error: { message: "Non autorisé" },
        status: 401,
      };
    }

    await dbConnect();

    const client = await Client.findOne({ referenceCode })
      .select("firstName lastName phone phone2 email address city referenceCode type preferredLocation budgetMin budgetMax priceCurrency wantedPropertyType wantedLayoutNotation rooms wantedArea")
      .lean();

    if (!client) {
      return {
        success: false,
        error: { message: "Client non trouvé" },
        status: 404,
      };
    }

    return { success: true, data: JSON.parse(JSON.stringify(client)) };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/**
 * Fetch listing details by reference code for autofill
 */
export type ListingForDocument = Listing & {
  /** The owner recorded for the listing, to fill the client side of a sale or rental mandate. */
  sellerClientReference?: string;
  /** Number of the last mandate issued for this listing, for the bon de visite. */
  mandateNumber?: string;
};

export async function fetchListingByReferenceCode(
  referenceCode: string
): Promise<ActionResponse<ListingForDocument>> {
  try {
    const user = await getUserBySessionEmail();
    if (!user?.data) {
      return {
        success: false,
        error: { message: "Non autorisé" },
        status: 401,
      };
    }

    await dbConnect();

    const listing = await Listing.findOne({ referenceCode })
      .select(
        "title referenceCode location.address location.city location.district propertyType propertyTypeCustom price priceLabel status features description sellerClient"
      )
      .populate({ path: "sellerClient", select: "referenceCode" })
      .lean<Listing & { _id: unknown; sellerClient?: { referenceCode?: string } | null }>();

    if (!listing) {
      return {
        success: false,
        error: { message: "Bien non trouvé" },
        status: 404,
      };
    }

    const lastMandate = await GeneratedDocument.findOne({ listing: listing._id, number: { $exists: true } })
      .sort({ createdAt: -1 }).select("number").lean<{ number?: string }>();
    const { sellerClient, ...rest } = listing;
    const data: ListingForDocument = {
      ...(JSON.parse(JSON.stringify(rest)) as Listing),
      sellerClientReference: sellerClient?.referenceCode,
      mandateNumber: lastMandate?.number,
    };
    return { success: true, data };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/**
 * Next mandate number, shown in the form as a preview. The real number is reserved only when the
 * document is generated (atomic $inc), so two agents never get the same one.
 */
export async function fetchNextMandateNumber(): Promise<ActionResponse<string>> {
  try {
    const user = await getUserBySessionEmail();
    if (!user?.data) return { success: false, error: { message: "Non autorisé" }, status: 401 };
    await dbConnect();
    const year = new Date().getFullYear();
    const counter = await DocumentCounter.findById(`MANDAT-${year}`).lean<{ sequence?: number }>();
    return { success: true, data: `${String((counter?.sequence ?? 0) + 1).padStart(4, "0")}/${year}` };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/**
 * Generate a document from a Word template by replacing placeholders
 * Uses docxtemplater for proper placeholder handling
 */
export async function generateDocument(
  params: GenerateDocumentParams
): Promise<ActionResponse<GenerateDocumentResult>> {
  try {
    // 1. Auth check
    const user = await getUserBySessionEmail();
    if (!user?.data) {
      return {
        success: false,
        error: { message: "Non autorisé" },
        status: 401,
      };
    }

    await dbConnect();

    const { templateId, data } = params;

    // 2. Get template configuration
    const template = getTemplateById(templateId);
    if (!template) {
      return {
        success: false,
        error: { message: "Template introuvable" },
        status: 404,
      };
    }

    const missingFields = template.variables
      .filter((variable) => variable.required)
      .filter((variable) => {
        const value = data[variable.key];
        return value === undefined || value === null || (typeof value === "string" && value.trim() === "");
      });
    if (missingFields.length > 0) {
      return {
        success: false,
        error: { message: `Champs obligatoires manquants : ${missingFields.map((field) => field.label).join(", ")}` },
        status: 400,
      };
    }

    // Dates JJ-MM-AAAA and the 18-digit ID card number are checked here too, whatever the form sent.
    const badFormat = template.variables
      .map((variable) => variable.format && typeof data[variable.key] === "string" ? formatError(variable.format, data[variable.key] as string) : null)
      .find(Boolean);
    if (badFormat) return { success: false, error: { message: badFormat }, status: 400 };

    // 3. Locate the model
    const templatesDir = path.join(process.cwd(), "public", "templates");
    const templatePath = path.join(templatesDir, template.filename);
    const safeName = template.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "");
    // Mandates take the next number of the register. findOneAndUpdate with $inc is atomic,
    // so two agents generating at the same time never get the same number.
    let number: string | undefined;
    if (template.autoNumber) {
      const year = new Date().getFullYear();
      const counter = await DocumentCounter.findOneAndUpdate(
        { _id: `MANDAT-${year}` },
        { $inc: { sequence: 1 } },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      ).lean<{ sequence: number }>();
      number = `${String(counter!.sequence).padStart(4, "0")}/${year}`;
    }
    const filename = `${number ? `${number.replace("/", "-")}_` : ""}${safeName}_${new Date().toISOString().slice(0, 10)}`;

    // 5. Read template file
    const templateContent = await fs.readFile(templatePath);

    // 6. Prepare data for docxtemplater (convert placeholders to simple keys)
    const templateData: Record<string, string> = {};
    const today = todayForDocuments();
    // A bon de visite prepared from a planned visit carries the date of that visit (read from the planning, not the form).
    const visit = template.id === "bon-visite" && params.visitId && Types.ObjectId.isValid(params.visitId)
      ? await Visit.findById(params.visitId).select("scheduledAt").lean<{ scheduledAt?: Date }>() : null;
    const visitDay = visit?.scheduledAt ? todayForDocuments(visit.scheduledAt) : undefined;
    for (const variable of template.variables) {
      // Document dates always come from the system clock, whatever the form sent.
      // Every document is signed in Oran.
      const rawValue = variable.key === "visitDate" && visitDay ? visitDay : variable.autoDate ? today : variable.key === "signPlace" ? SIGN_PLACE : variable.key === "mandateDuration" ? MANDATE_DURATION : data[variable.key];
      let formattedValue: string;

      if ((!rawValue && rawValue !== 0) || (typeof rawValue === "string" && !rawValue.trim())) {
        // Keep the model's dotted blank so the printed form can still be filled by hand.
        formattedValue = variable.blank ?? "";
      } else {
        formattedValue = String(rawValue);
      }
      // In the agency's models the value replaces a dotted blank glued to its label: add spaces around it.
      if (variable.blank !== undefined && formattedValue !== variable.blank) formattedValue = ` ${formattedValue.trim()} `;

      // Extract the key from placeholder (e.g., {{CLIENT_NAME}} -> CLIENT_NAME)
      const key = variable.placeholder.replace(/\{\{|\}\}/g, "");
      templateData[key] = formattedValue;
    }
    if (number) templateData.MANDATE_NUMBER = number;
    // Attestation de versement: the amount in words comes from the amount typed.
    if ("AMOUNT_WORDS" in templateData) {
      const words = typeof data.paymentAmount === "string" ? amountInWords(data.paymentAmount) : undefined;
      if (words) templateData.AMOUNT_WORDS = ` ${words} `;
    }
    // Bon de visite: the visitor of the table is the client who signs above.
    if (template.id === "bon-visite" && "VISIT_VISITOR" in templateData) templateData.VISIT_VISITOR = templateData.CLIENT_FULLNAME ?? "";
    // Bon de visite: rows 2 to 4 of the table repeat the date and the visitor for each extra property.
    for (const n of [2, 3, 4]) {
      if (!(`VISIT_DESIGNATION_${n}` in templateData)) continue;
      const used = Boolean(templateData[`VISIT_DESIGNATION_${n}`]?.trim());
      templateData[`VISIT_DATE_${n}`] = used ? templateData.VISIT_DATE ?? "" : "";
      templateData[`VISIT_VISITOR_${n}`] = used ? templateData.VISIT_VISITOR ?? "" : "";
    }

    // Bon de visite: the properties visited are listed under the declaration the client signs, one per line.
    if (template.id === "bon-visite") {
      const visited = ["VISIT_DESIGNATION", "VISIT_DESIGNATION_2", "VISIT_DESIGNATION_3", "VISIT_DESIGNATION_4"]
        .map((key) => templateData[key]?.trim()).filter((value): value is string => Boolean(value));
      templateData.VISIT_LIST = visited.map((value) => `• ${value}`).join("\n");
    }

    // 7. Process template with docxtemplater
    const zip = new PizZip(templateContent);
    // The model keeps its own colours; only the values typed into it are printed in black.
    for (const name of Object.keys(zip.files).filter((file) => /^word\/(document|header\d*|footer\d*)\.xml$/.test(file))) {
      zip.file(name, blackenPlaceholders(zip.file(name)!.asText()));
    }
    const doc = new Docxtemplater(zip, {
      paragraphLoop: true,
      linebreaks: true,
      nullGetter: () => "",
      delimiters: { start: "{{", end: "}}" },
    });

    doc.render(templateData);

    const unresolved = doc.getFullText().match(/\{\{[^}]+\}\}/g);
    if (unresolved?.length) {
      return {
        success: false,
        error: { message: `Le modèle contient des champs non résolus : ${unresolved.join(", ")}` },
        status: 422,
      };
    }

    const zipOut = doc.getZip();

    // 8. Generate output file
    const buffer = zipOut.generate({
      type: "nodebuffer",
      compression: "DEFLATE",
    });

    // 9. Keep a trace of the document, with the file, then return it.
    const listingIds = [...new Set([params.listingId, ...(params.listingIds ?? [])].filter((id): id is string => Boolean(id) && Types.ObjectId.isValid(id!)))].slice(0, 4);
    const [client, visited] = await Promise.all([
      params.clientId ? Client.findById(params.clientId).select("firstName lastName referenceCode").lean<{ firstName?: string; lastName?: string; referenceCode?: string }>() : null,
      listingIds.length ? Listing.find({ _id: { $in: listingIds } }).select("title referenceCode").lean<Array<{ _id: unknown; title?: string; referenceCode?: string }>>() : [],
    ]);
    // The register keeps every property, in the order they were chosen.
    const ordered = listingIds.map((id) => visited.find((item) => String(item._id) === id)).filter((item): item is NonNullable<typeof item> => Boolean(item));
    const listing = ordered[0];
    const values = Object.fromEntries(Object.entries(templateData).filter(([key, value]) => value && !template.variables.some((v) => v.placeholder === `{{${key}}}` && v.blank === value)));
    const record = await GeneratedDocument.create({
      number,
      templateId: template.id,
      templateName: template.name,
      filename,
      file: Buffer.from(buffer),
      client: client ? params.clientId : undefined,
      clientName: client ? [client.lastName, client.firstName].filter(Boolean).join(" ") || client.referenceCode : (templateData.CLIENT_FULLNAME && templateData.CLIENT_FULLNAME !== template.variables.find((v) => v.key === "clientFullName")?.blank ? templateData.CLIENT_FULLNAME : [templateData.CLIENT_LASTNAME, templateData.CLIENT_FIRSTNAME].filter((v) => v && !/^[.…\s]+$/.test(v)).join(" ") || undefined),
      listing: listing ? String(listing._id) : undefined,
      listings: ordered.map((item) => String(item._id)),
      listingLabel: ordered.length ? ordered.map((item) => [item.referenceCode, item.title].filter(Boolean).join(" · ")).join(" ; ") : undefined,
      createdBy: user.data._id,
      createdByName: [user.data.firstname, user.data.lastname].filter(Boolean).join(" ") || user.data.email,
      values,
    });
    const result: GenerateDocumentResult = {
      filename,
      number,
      documentId: String(record._id),
      docxBase64: Buffer.from(buffer).toString("base64"),
    };

    return {
      success: true,
      data: result,
      status: 200,
    };
  } catch (error) {
    console.error("Document generation error:", error);
    return handleError(error) as ErrorResponse;
  }
}

/** Suivi des visites of a property: every bon de visite that lists it (date, visitor, client). */
export interface ListingVisitSlip { id: string; date: string; visitor?: string; clientId?: string; number?: string }

export async function fetchListingVisitSlips(listingId: string): Promise<ActionResponse<ListingVisitSlip[]>> {
  try {
    const user = await getUserBySessionEmail();
    if (!user?.data) return { success: false, error: { message: "Non autorisé" }, status: 401 };
    if (!Types.ObjectId.isValid(listingId)) return { success: true, data: [] };
    await dbConnect();
    const rows = await GeneratedDocument.find({ templateId: "bon-visite", $or: [{ listings: listingId }, { listing: listingId }] })
      .select("createdAt clientName client number values.VISIT_VISITOR").sort({ createdAt: -1 }).limit(50)
      .lean<Array<{ _id: unknown; createdAt: Date; clientName?: string; client?: unknown; number?: string; values?: Record<string, string> }>>();
    return {
      success: true,
      data: rows.map((row) => ({
        id: String(row._id), date: new Date(row.createdAt).toISOString(),
        visitor: row.values?.VISIT_VISITOR?.trim() || row.clientName, clientId: row.client ? String(row.client) : undefined, number: row.number,
      })),
    };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

export interface GeneratedDocumentRow {
  id: string;
  number?: string;
  templateId: string;
  templateName: string;
  clientId?: string;
  clientName?: string;
  listingLabel?: string;
  createdByName?: string;
  createdAt: string;
}

/**
 * Register of generated documents: managers see every document, other users their own.
 */
export async function fetchGeneratedDocuments(filters: { templateId?: string; search?: string } = {}): Promise<ActionResponse<GeneratedDocumentRow[]>> {
  try {
    const user = await getUserBySessionEmail();
    if (!user?.data) return { success: false, error: { message: "Non autorisé" }, status: 401 };
    if (!canSeeDocumentRegister(user.data.role)) return { success: false, error: { message: "Le registre est réservé au gérant." }, status: 403 };
    await dbConnect();
    const search = filters.search?.trim();
    const rows = await GeneratedDocument.find({
      ...(filters.templateId ? { templateId: filters.templateId } : {}),
      ...(search ? { $or: ["number", "values.MANDATE_NUMBER", "clientName", "templateName", "listingLabel", "createdByName"].map((field) => ({ [field]: new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") })) } : {}),
    }).sort({ createdAt: -1 }).limit(2000).lean<Array<{ _id: unknown; number?: string; templateId: string; templateName: string; client?: unknown; clientName?: string; listingLabel?: string; createdByName?: string; createdAt: Date; values?: Record<string, string> }>>();
    return {
      success: true,
      data: rows.map((row) => ({
        // A bon de visite has no number of its own: show the number of the mandate it refers to.
        id: String(row._id), number: row.number ?? row.values?.MANDATE_NUMBER, templateId: row.templateId, templateName: row.templateName,
        clientId: row.client ? String(row.client) : undefined, clientName: row.clientName,
        listingLabel: row.listingLabel, createdByName: row.createdByName, createdAt: row.createdAt.toISOString(),
      })),
    };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

/**
 * Get list of generated documents
 */
// export async function fetchGeneratedDocuments(filters?: {
//   templateId?: string;
//   clientId?: string;
//   listingId?: string;
//   startDate?: Date;
//   endDate?: Date;
// }): Promise<ActionResponse<GeneratedDocumentRecord[]>> {
//   try {
//     const user = await getUserBySessionEmail();
//     if (!user?.data) {
//       return {
//         success: false,
//         error: { message: "Non autorisé" },
//         status: 401,
//       };
//     }

//     // TODO: Query GeneratedDocument model from database
//     return {
//       success: true,
//       data: [],
//       status: 200,
//     };
//   } catch (error) {
//     return handleError(error) as ErrorResponse;
//   }
// }

/**
 * Delete a generated document
 */
// export async function deleteGeneratedDocument(
//   documentId: string
// ): Promise<ActionResponse<void>> {
//   try {
//     const user = await getUserBySessionEmail();
//     if (!user?.data) {
//       return {
//         success: false,
//         error: { message: "Non autorisé" },
//         status: 401,
//       };
//     }

//     // TODO: Delete from database and filesystem
//     return {
//       success: true,
//       status: 200,
//     };
//   } catch (error) {
//     return handleError(error) as ErrorResponse;
//   }
// }

// Elements that come after <w:color> inside <w:rPr> (Word expects this order).
const AFTER_COLOR = /<w:(spacing|w|kern|position|sz|szCs|highlight|u|effect|bdr|shd|fitText|vertAlign|rtl|cs|em|lang|eastAsianLayout|specVanish|oMath)\b/;

/** Puts each {{PLACEHOLDER}} in a run of its own, same look as the text around it but black. */
function blackenPlaceholders(xml: string): string {
  // Innermost runs only (a run holding a drawing contains other runs).
  return xml.replace(/<w:r(?:\s[^>]*)?>(?:(?!<w:r[\s>]|<\/w:r>)[\s\S])*<\/w:r>/g, (run) => {
    const text = /^([\s\S]*?)<w:t(\s[^>]*)?>([^<]*)<\/w:t>([\s\S]*)$/.exec(run);
    if (!text || !/\{\{[A-Z0-9_]+\}\}/.test(text[3])) return run;
    const [, before, , content, after] = text;
    const open = /^<w:r(?:\s[^>]*)?>/.exec(before)![0];
    const rPr = /<w:rPr>[\s\S]*?<\/w:rPr>/.exec(before)?.[0] ?? "";
    const black = (() => {
      const inner = rPr ? rPr.slice(7, -8).replace(/<w:color\b[^>]*\/>/g, "") : "";
      const at = inner.search(AFTER_COLOR);
      const color = '<w:color w:val="000000"/>';
      return `<w:rPr>${at < 0 ? inner + color : inner.slice(0, at) + color + inner.slice(at)}</w:rPr>`;
    })();
    // Anything else in the run (a tab, a break) stays before the first piece or after the last one.
    const lead = before.slice(open.length).replace(rPr, "");
    const tail = after.replace(/<\/w:r>$/, "");
    const pieces = content.split(/(\{\{[A-Z0-9_]+\}\})/).filter(Boolean);
    return pieces.map((piece, index) => {
      const look = /^\{\{[A-Z0-9_]+\}\}$/.test(piece) ? black : rPr;
      return `${open}${look}${index === 0 ? lead : ""}<w:t xml:space="preserve">${piece}</w:t>${index === pieces.length - 1 ? tail : ""}</w:r>`;
    }).join("");
  });
}


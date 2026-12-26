"use server";

import fs from "fs/promises";
import { withMainDemandCriteria } from "@/lib/demand-sync";
import path from "path";
import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";
import dbConnect from "@/lib/mongoose";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";
import handleError from "@/lib/handlers/error";
import { formatError, getTemplateById, todayForDocuments } from "../documents/template-config";
import { LEASE_DURATION, MANDATE_DURATION, SIGN_PLACE } from "../documents/agency-model-templates";
import { amountInWords } from "../documents/amount-words";
import { Types } from "mongoose";
import { revalidatePath } from "next/cache";
import { birthPlaceLabels, clientDetailsPatch, documentClientQuality, nameCompletes } from "@/lib/documents/form-values";
import { nextDocumentNumber } from "@/lib/documents/numbering";
import { buildPhoneKeys, phoneSearchVariants } from "@/lib/phone";
import { hasPermission } from "@/lib/roleCheck";
import { isElevatedRole } from "@/constants/values";
import { Client, GeneratedDocument, Listing, Visit } from "@/models";
import { isMandate, MANDATE_TEMPLATE_IDS, OWNER_MANDATE_IDS, mandateEndLabel, mandateRenewalKey, mandateTerm, type MandateState } from "@/lib/mandates";
import { documentScope } from "@/lib/documents/signed";
import { recordedFormData, recordedListingRows, type DocumentEditData, type RecordedDocument } from "@/lib/documents/edit-values";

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
  /** The property of each row of the form, "" for a designation typed by hand (kept to open the form again). */
  listingRows?: string[];
  /** Corrects this document instead of issuing a new one: same number, same dates. Refused once it is signed. */
  documentId?: string;
}

type EditedRecord = RecordedDocument & {
  _id: unknown; number?: string; templateId: string; filename: string; client?: unknown; clientName?: string;
  listingLabel?: string; signedAt?: Date; createdAt: Date;
};
const ALREADY_SIGNED = "Ce document est déjà signé : il ne peut plus être modifié.";

export interface GenerateDocumentResult {
  filename: string;
  clientUpdated?: boolean;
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
      .select("firstName lastName phone phone2 email address city referenceCode type preferredLocation budgetMin budgetMax priceCurrency wantedPropertyType wantedLayoutNotation rooms wantedArea documentIdentity")
      .lean();

    if (!client) {
      return {
        success: false,
        error: { message: "Client non trouvé" },
        status: 404,
      };
    }

    // What the client looks for comes from its main demand.
    const [withCriteria] = await withMainDemandCriteria([client as { _id: unknown }]);
    return { success: true, data: JSON.parse(JSON.stringify(withCriteria)) };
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
export async function fetchNextMandateNumber(templateId = "mandat-vente"): Promise<ActionResponse<string>> {
  try {
    const user = await getUserBySessionEmail();
    if (!user?.data) return { success: false, error: { message: "Non autorisé" }, status: 401 };
    await dbConnect();
    if (!getTemplateById(templateId)?.autoNumber) return { success: false, error: { message: "Ce modèle n’a pas de numéro de mandat." }, status: 400 };
    const year = Number(todayForDocuments().slice(-4));
    return { success: true, data: await nextDocumentNumber(templateId, year, false) };
  } catch (error) {
    return handleError(error) as ErrorResponse;
  }
}

type MandateClient = { _id: unknown; firstName?: string; lastName?: string; referenceCode?: string; type?: string };

/**
 * The client file of a mandate filled without choosing a client: the one with the phone typed or, for an owner's
 * mandate, the owner of the property. A file under another name is somebody else's: it is left alone.
 */
async function findMandateClient(templateId: string, data: Record<string, unknown>, listingId: string | undefined, scope: Record<string, unknown>): Promise<MandateClient | null> {
  const fields = "firstName lastName referenceCode type";
  const phoneKeys = buildPhoneKeys(...String(data.clientPhone ?? "").split("/"));
  if (phoneKeys.length) {
    const variants = phoneKeys.flatMap(phoneSearchVariants);
    const byPhone = await Client.findOne({ $and: [scope, { $or: [{ phoneKeys: { $in: phoneKeys } }, { phone: { $in: variants } }, { phone2: { $in: variants } }] }] })
      .select(fields).lean<MandateClient>();
    if (byPhone) return nameCompletes(byPhone, data) ? byPhone : null;
  }
  if (!OWNER_MANDATE_IDS.includes(templateId) || !listingId || !Types.ObjectId.isValid(listingId)) return null;
  const listing = await Listing.findById(listingId).select("sellerClient").lean<{ sellerClient?: unknown }>();
  const owner = listing?.sellerClient ? await Client.findOne({ _id: listing.sellerClient, ...scope }).select(fields).lean<MandateClient>() : null;
  return owner && nameCompletes(owner, data) ? owner : null;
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

    const { templateId } = params;
    const data = { ...params.data };

    // 2. Get template configuration
    const template = getTemplateById(templateId);
    if (!template) {
      return {
        success: false,
        error: { message: "Template introuvable" },
        status: 404,
      };
    }

    let edited: EditedRecord | null = null;
    if (params.documentId) {
      edited = Types.ObjectId.isValid(params.documentId)
        ? await GeneratedDocument.findOne({ _id: params.documentId, ...documentScope(user.data) }).select("+formData").lean<EditedRecord>() : null;
      if (!edited || edited.templateId !== templateId) return { success: false, error: { message: "Document introuvable." }, status: 404 };
      if (edited.signedAt) return { success: false, error: { message: ALREADY_SIGNED }, status: 409 };
    }

    const birthplace = String(data.clientBirthPlace || data.clientCommune || "").trim();
    if (birthplace) {
      data.clientBirthPlace = birthplace;
      data.clientCommune = birthplace;
    }
    if (template.variables.some((variable) => variable.key === "clientQuality") && !String(data.clientQuality ?? "").trim()) {
      data.clientQuality = documentClientQuality(templateId);
    }
    let clientId = params.clientId;
    let linkedByMandate = false;
    let selectedClient: { _id: unknown; firstName?: string; lastName?: string; referenceCode?: string; type?: string } | null = null;
    const clientScope = isElevatedRole(user.data.role) ? {} : { $or: [{ assignedAgent: user.data._id }, { createdBy: user.data._id }] };
    // A correction may keep a client this user can no longer update: the document stays linked, the client file is left alone.
    const sameClient = Boolean(edited?.client && clientId === String(edited.client));
    if (clientId && sameClient) {
      if (hasPermission(user.data.role, "manage_clients")) selectedClient = await Client.findOne({ _id: clientId, ...clientScope }).select("firstName lastName referenceCode type").lean<{ _id: unknown; firstName?: string; lastName?: string; referenceCode?: string; type?: string }>();
    } else if (clientId) {
      if (!Types.ObjectId.isValid(clientId)) return { success: false, error: { message: "Client invalide." }, status: 400 };
      if (!hasPermission(user.data.role, "manage_clients")) return { success: false, error: { message: "Ce profil ne peut pas mettre à jour une fiche client." }, status: 403 };
      selectedClient = await Client.findOne({ _id: clientId, ...clientScope }).select("firstName lastName referenceCode type").lean<{ _id: unknown; firstName?: string; lastName?: string; referenceCode?: string; type?: string }>();
      if (!selectedClient) return { success: false, error: { message: "Client introuvable ou non accessible." }, status: 404 };
    } else if (isMandate(templateId) && hasPermission(user.data.role, "manage_clients")) {
      // A mandate typed by hand still belongs to a client file when there is one: its name is completed there.
      selectedClient = await findMandateClient(templateId, data, params.listingId, clientScope);
      if (selectedClient) { clientId = String(selectedClient._id); linkedByMandate = true; }
    }

    if (template.variables.some((variable) => variable.key === "clientQuality")) data.clientQuality = documentClientQuality(templateId, selectedClient?.type);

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

    // Validate typed values on the server as well as in the form.
    const badFormat = template.variables
      .map((variable) => variable.format && typeof data[variable.key] === "string" ? formatError(variable.format, data[variable.key] as string) : null)
      .find(Boolean);
    if (badFormat) return { success: false, error: { message: badFormat }, status: 400 };
    const badChoice = template.variables.find((variable) => variable.optionsOnly && (variable.required || data[variable.key]) && !variable.options?.includes(String(data[variable.key] ?? "")));
    if (badChoice) return { success: false, error: { message: `Choix invalide : ${badChoice.label}` }, status: 400 };

    // 3. Locate the model
    const templatesDir = path.join(process.cwd(), "public", "templates");
    const templatePath = path.join(templatesDir, template.filename);
    const safeName = template.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "");
    // Each mandate model has an independent annual series; existing numbers remain unchanged.
    // A corrected document keeps the number and the file name it was issued with.
    const number = edited ? edited.number : template.autoNumber ? await nextDocumentNumber(template.id, Number(todayForDocuments().slice(-4))) : undefined;
    const filename = edited ? edited.filename : `${number ? `${number.replace("/", "-")}_` : ""}${safeName}_${new Date().toISOString().slice(0, 10)}`;

    // 5. Read template file
    const templateContent = await fs.readFile(templatePath);

    // 6. Prepare data for docxtemplater (convert placeholders to simple keys)
    const templateData: Record<string, string> = {};
    const today = todayForDocuments();
    // A bon de visite prepared from a planned visit carries the date of that visit (read from the planning, not the form).
    const visit = !edited && template.id === "bon-visite" && params.visitId && Types.ObjectId.isValid(params.visitId)
      ? await Visit.findById(params.visitId).select("scheduledAt").lean<{ scheduledAt?: Date }>() : null;
    const visitDay = visit?.scheduledAt ? todayForDocuments(visit.scheduledAt) : undefined;
    for (const variable of template.variables) {
      // Document dates always come from the system clock, whatever the form sent.
      // Every document is signed in Oran.
      // A corrected document keeps its dates and terms: a mandate runs from the day it was issued.
      const placeholder = variable.placeholder.replace(/\{\{|\}\}/g, "");
      const issued = edited && (variable.autoDate || ["signPlace", "mandateDuration", "leaseDuration"].includes(variable.key))
        ? edited.values?.[placeholder]?.trim() || (variable.autoDate ? todayForDocuments(new Date(edited.createdAt)) : undefined) : undefined;
      const rawValue = issued ? issued : variable.key === "visitDate" && visitDay ? visitDay : variable.autoDate ? today : variable.key === "signPlace" ? SIGN_PLACE : variable.key === "mandateDuration" ? MANDATE_DURATION : variable.key === "leaseDuration" ? LEASE_DURATION : data[variable.key];
      let formattedValue: string;

      if ((!rawValue && rawValue !== 0) || (typeof rawValue === "string" && !rawValue.trim())) {
        // Keep the model's dotted blank so the printed form can still be filled by hand.
        formattedValue = variable.blank ?? "";
      } else {
        formattedValue = String(rawValue);
      }
      // In the agency's models the value replaces a dotted blank glued to its label: add spaces around it.
      if (variable.blank !== undefined && !variable.optionsOnly && formattedValue !== variable.blank) formattedValue = ` ${formattedValue.trim()} `;

      templateData[placeholder] = formattedValue;
    }
    if (number) templateData.MANDATE_NUMBER = number;
    // Attestation de versement: the amount in words comes from the amount typed.
    if ("AMOUNT_WORDS" in templateData) {
      const words = typeof data.paymentAmount === "string" ? amountInWords(data.paymentAmount) : undefined;
      if (words) templateData.AMOUNT_WORDS = ` ${words} `;
    }
    // Bon de visite: the visitor of the table is the name typed for it, or else the client who signs above.
    if (template.id === "bon-visite" && "VISIT_VISITOR" in templateData) {
      const typed = (value: unknown) => (typeof value === "string" ? value.trim() : "");
      templateData.VISIT_VISITOR = typed(data.visitVisitor) || typed(data.clientFullName);
    }
    // Bon de visite: rows 2 to 4 of the table repeat the date and the visitor for each extra property.
    for (const n of [2, 3, 4]) {
      if (!(`VISIT_DESIGNATION_${n}` in templateData)) continue;
      const used = Boolean(templateData[`VISIT_DESIGNATION_${n}`]?.trim());
      templateData[`VISIT_DATE_${n}`] = used ? templateData.VISIT_DATE ?? "" : "";
      templateData[`VISIT_VISITOR_${n}`] = used ? templateData.VISIT_VISITOR ?? "" : "";
    }

    // 7. Process template with docxtemplater
    const zip = new PizZip(templateContent);
    // The model keeps its own colours; only the values typed into it are printed in black.
    for (const name of Object.keys(zip.files).filter((file) => /^word\/(document|header\d*|footer\d*)\.xml$/.test(file))) {
      zip.file(name, blackenPlaceholders(birthPlaceLabels(zip.file(name)!.asText(), data.clientBirthAbroad === "true" || data.clientBirthAbroad === true)));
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
      Promise.resolve(selectedClient),
      listingIds.length ? Listing.find({ _id: { $in: listingIds } }).select("title referenceCode").lean<Array<{ _id: unknown; title?: string; referenceCode?: string }>>() : [],
    ]);
    // The register keeps every property, in the order they were chosen.
    const ordered = listingIds.map((id) => visited.find((item) => String(item._id) === id)).filter((item): item is NonNullable<typeof item> => Boolean(item));
    const listing = ordered[0];
    const values = Object.fromEntries(Object.entries(templateData).filter(([key, value]) => value && !template.variables.some((v) => v.placeholder === `{{${key}}}` && v.blank === value)));
    const userName = [user.data.firstname, user.data.lastname].filter(Boolean).join(" ") || user.data.email;
    const formData = {
      data: Object.fromEntries(template.variables.filter((v) => v.type === "text" && data[v.key] !== undefined && data[v.key] !== null).map((v) => [v.key, String(data[v.key])])),
      listingRows: (params.listingRows ?? listingIds).slice(0, 4).map((id) => (Types.ObjectId.isValid(id) ? id : "")),
    };
    const clientPatch = clientDetailsPatch(data);
    // Correcting an older document writes only what was changed: the client file may have been updated since.
    if (edited && sameClient) {
      const before = clientDetailsPatch(recordedFormData(template, edited));
      for (const key of Object.keys(clientPatch)) if (clientPatch[key] === before[key]) delete clientPatch[key];
    }
    // The same goes for an older document linked only now: the client file just receives the name.
    if (edited && linkedByMandate) {
      for (const key of Object.keys(clientPatch)) if (key !== "firstName" && key !== "lastName") delete clientPatch[key];
    }
    const clientUpdated = Boolean(client && Object.keys(clientPatch).length);
    const updateClient = async () => {
      if (!clientUpdated) return true;
      const saved = await Client.updateOne({ _id: clientId, ...clientScope }, { $set: clientPatch }, { runValidators: true });
      if (!saved.matchedCount) return false;
      revalidatePath("/dashboard/clients");
      revalidatePath(`/dashboard/clients/${clientId}`);
      for (const id of listingIds) revalidatePath(`/dashboard/listings/${id}`);
      return true;
    };
    const typedName = [data.clientLastName, data.clientFirstName].filter(Boolean).join(" ") || data.clientFullName;
    const recordedClientName = client ? [data.clientLastName || client.lastName, data.clientFirstName || client.firstName].filter(Boolean).join(" ") || data.clientFullName || client.referenceCode : undefined;
    const content = {
      file: Buffer.from(buffer),
      client: client || sameClient ? clientId : undefined,
      clientName: client ? recordedClientName : sameClient ? typedName || edited?.clientName : (templateData.CLIENT_FULLNAME && templateData.CLIENT_FULLNAME !== template.variables.find((v) => v.key === "clientFullName")?.blank ? templateData.CLIENT_FULLNAME : [templateData.CLIENT_LASTNAME, templateData.CLIENT_FIRSTNAME].filter((v) => v && !/^[.…\s]+$/.test(v)).join(" ") || undefined),
      listing: listing ? String(listing._id) : undefined,
      listings: ordered.map((item) => String(item._id)),
      listingLabel: ordered.length ? ordered.map((item) => [item.referenceCode, item.title].filter(Boolean).join(" · ")).join(" ; ") : undefined,
      values,
      formData,
    };
    let documentId: string;
    if (edited) {
      // The signature is checked again in the update itself: one added in the meantime is never overwritten.
      const change = { ...content, editedAt: new Date(), editedBy: user.data._id, editedByName: userName };
      const missing = Object.entries(change).filter(([, value]) => value === undefined).map(([key]) => [key, 1]);
      const saved = await GeneratedDocument.updateOne(
        { _id: edited._id, ...documentScope(user.data), signedAt: null },
        { $set: Object.fromEntries(Object.entries(change).filter(([, value]) => value !== undefined)), ...(missing.length ? { $unset: Object.fromEntries(missing) } : {}) },
      );
      if (!saved.matchedCount) return { success: false, error: { message: ALREADY_SIGNED }, status: 409 };
      if (!await updateClient()) return { success: false, error: { message: "Le document est corrigé, mais la fiche client n’est plus accessible." }, status: 409 };
      documentId = String(edited._id);
    } else {
      if (!await updateClient()) return { success: false, error: { message: "La fiche client n’est plus accessible. Réessayez." }, status: 409 };
      const record = await GeneratedDocument.create({
        number, templateId: template.id, templateName: template.name, filename, ...content,
        createdBy: user.data._id, createdByName: userName,
      });
      documentId = String(record._id);
    }
    const result: GenerateDocumentResult = {
      filename,
      number,
      clientUpdated,
      documentId,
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

/** The form of a document not signed yet, filled as it was, to correct its details. */
export async function fetchDocumentForEdit(id: string): Promise<ActionResponse<DocumentEditData>> {
  try {
    const user = await getUserBySessionEmail();
    if (!user?.data) return { success: false, error: { message: "Non autorisé" }, status: 401 };
    await dbConnect();
    const record = Types.ObjectId.isValid(id)
      ? await GeneratedDocument.findOne({ _id: id, ...documentScope(user.data) }).select("+formData").lean<EditedRecord>() : null;
    const template = record && getTemplateById(record.templateId);
    if (!record || !template) return { success: false, error: { message: "Document introuvable." }, status: 404 };
    if (record.signedAt) return { success: false, error: { message: ALREADY_SIGNED }, status: 409 };
    return { success: true, data: {
      id: String(record._id), number: record.number, templateId: record.templateId, data: recordedFormData(template, record),
      clientId: record.client ? String(record.client) : undefined, listingRows: recordedListingRows(record),
    } };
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
  /** When the signed and stamped version was added, and by whom; empty while it is missing. */
  signedAt?: string;
  signedByName?: string;
  /** Mandates only: « Expire le 12-03-2027 », and how close it is (the newest mandate of a property renews the older). */
  mandateEnd?: { label: string; state: MandateState | "renewed" };
}

/**
 * Register of generated documents: the gérant sees every document, the other users only their own.
 */
export async function fetchGeneratedDocuments(filters: { templateId?: string; search?: string } = {}): Promise<ActionResponse<GeneratedDocumentRow[]>> {
  try {
    const user = await getUserBySessionEmail();
    if (!user?.data) return { success: false, error: { message: "Non autorisé" }, status: 401 };
    await dbConnect();
    const search = filters.search?.trim();
    const rows = await GeneratedDocument.find({
      ...documentScope(user.data),
      ...(filters.templateId ? { templateId: filters.templateId } : {}),
      ...(search ? { $or: ["number", "values.MANDATE_NUMBER", "clientName", "templateName", "listingLabel", "createdByName"].map((field) => ({ [field]: new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") })) } : {}),
    }).sort({ createdAt: -1 }).limit(2000).lean<Array<{ _id: unknown; number?: string; templateId: string; templateName: string; client?: unknown; listing?: unknown; clientName?: string; listingLabel?: string; createdByName?: string; createdAt: Date; signedAt?: Date; signedByName?: string; values?: Record<string, string> }>>();
    // The newest mandate of a property (or client) is the one running, the older ones were renewed.
    // Looked up among every mandate: a colleague may have issued the renewal.
    const mandates = await GeneratedDocument.find({ templateId: { $in: MANDATE_TEMPLATE_IDS } })
      .select("templateId listing client").sort({ createdAt: -1 }).lean<Array<{ _id: unknown; templateId: string; listing?: unknown; client?: unknown }>>();
    const running = new Map<string, string>();
    for (const mandate of mandates) if (!running.has(mandateRenewalKey(mandate))) running.set(mandateRenewalKey(mandate), String(mandate._id));
    const mandateEnd = (row: (typeof rows)[number]): GeneratedDocumentRow["mandateEnd"] => {
      if (!isMandate(row.templateId)) return undefined;
      if (running.get(mandateRenewalKey(row)) !== String(row._id)) return { label: "Renouvelé", state: "renewed" };
      const term = mandateTerm(row);
      return { label: mandateEndLabel(term), state: term.state };
    };
    return {
      success: true,
      data: rows.map((row) => ({
        mandateEnd: mandateEnd(row),
        // A bon de visite has no number of its own: show the number of the mandate it refers to.
        id: String(row._id), number: row.number ?? row.values?.MANDATE_NUMBER, templateId: row.templateId, templateName: row.templateName,
        clientId: row.client ? String(row.client) : undefined, clientName: row.clientName,
        listingLabel: row.listingLabel, createdByName: row.createdByName, createdAt: row.createdAt.toISOString(),
        signedAt: row.signedAt?.toISOString(), signedByName: row.signedByName,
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


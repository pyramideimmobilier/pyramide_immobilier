import { z } from "zod";

import { interestingDemandNote } from "@/lib/assistant-memo";
import ROUTES from "@/constants/routes";
import { canUseAssistantOperations, isElevatedRole, PROPERTY_TYPES, UNIT_TYPES } from "@/constants/values";
import { checkClientPhone, createClient } from "@/lib/actions/client.action";
import { Client } from "@/models";
import { clientSearchSummary } from "@/lib/assistant-proposals";
import { createListing } from "@/lib/actions/listings.action";
import { createResidence } from "@/lib/actions/residence.action";
import { explicitPhoneIn } from "@/lib/assistant-client-lookup";
import { isAgencyScope, type AssistantScope } from "@/lib/assistant-access";
import { normalizePhoneKey } from "@/lib/phone";
import { clientSchema } from "@/lib/validators/client";
import { listingCreateSchema } from "@/lib/validators/listing";
import { residenceSchema } from "@/lib/validators/residence";

export const creationIntents = ["create_client", "create_listing", "create_residence"] as const;
type CreationIntent = typeof creationIntents[number];
type Language = "fr" | "en" | "ar" | "darija";

export type CreationDraft = {
  intent: CreationIntent;
  data: Record<string, unknown>;
};

export const creationInstructions = `
Use ${creationIntents.join(", ")} only for an explicit request to save a new CRM record or when providing fields for a pending creation. Questions about whether creation is possible, viewing or editing existing records, examples, and hypothetical scenarios are not authorization to create. Set creation to an object of fields supplied by the user. Never invent a phone, name, email, price, measurement, publication state, date or property feature. Do not mix the client's or seller's phone with anyone else's. Ask no questions yourself; return whatever is already supplied.
- create_client: firstName and lastName are optional. Never require or invent them; a client needs their phone, type and leadSource. Extract leadSource only when stated and include creation.leadSourceEvidence as a short verbatim quote from the latest message that establishes the source; omit both when missing so the application asks. Never default it to UNKNOWN. Use UNKNOWN only when the user explicitly says they do not know the source. A reply giving only the source continues the pending creation and preserves all earlier criteria. Fields: firstName, lastName, phone, phone2, email, type (BUYER, SELLER, RENTER, INVESTOR, INTERMEDIARY), city, preferredLocation, wantedPropertyType, budgetMin, budgetMax, priceCurrency (DZD, EUR, USD), wantedArea, wantedAreaMin, rooms, roomsMax, furnished (true only when the client asks for furnished/meublé/mfarach), floorMin, floorMax, extraNotes, leadSource (TIKTOK, FACEBOOK, INSTAGRAM, OUEDKNISS, REFERRAL, DIRECT_CALL, WALK_IN, WEBSITE, OTHER, UNKNOWN), leadSourceDetails. In prose, a person described as looking to purchase/rent is a BUYER/RENTER. A single maximum budget maps to budgetMax. Always extract explicit area requirements even when units are omitted in a surface context. Minimum area maps to wantedAreaMin and wantedArea, in square metres. Keep minimum wording in extraNotes. Preserve all draft criteria when a later message only supplies a telephone. A requested F3 or T3 implies wantedPropertyType Appartement and rooms 3. Never invent a budget, area, floor or room count: only fill budgetMin/budgetMax when the message states an amount. "Budget ouvert", "budget libre", "sans budget" or no amount means leave budgetMin and budgetMax empty. "Zone ouverte", "n'importe où" or "toutes zones" means no location preference: leave preferredLocation empty. Do not add notes for an open budget or open zone.
- Interpret abbreviated client intake by meaning, including omitted verbs and punctuation. F3/T3 means Appartement and rooms 3. "max 1 etage" means floorMax 1; do not set floorMin. For Algerian real estate amounts expressed as "milliard" without an explicit currency, use the customary centime unit: 1 milliard centimes = 10,000,000 DZD. An explicitly specified currency or centime unit takes precedence; never reinterpret "1 milliard DA/DZD" as centimes. A bare budget is budgetMax. A rental budget written without a unit ("120 000") is in DZD per month. When the client accepts several typologies (F3 ou F4), set rooms to the smallest and roomsMax to the largest (3 and 4); for a single typology set rooms only. When each typology has its own budget (F3 up to 120 000, F4 up to 140 000), set budgetMax to the highest and put each typology with its own budget in extraNotes. A furnished requirement (meublé, mfarach, مفروش) sets furnished true. The rental duration goes in extraNotes. Store the user's original money expression and its DZD interpretation as one short note so the user can verify it. Several neighbourhood names indicate alternatives, not a single combined district. Keep every requested neighbourhood in preferredLocation separated by " / ", and note that they are alternatives. Only expand an abbreviation or correct a spelling when the intended place is clear; otherwise retain the original wording. Never silently drop an unfamiliar place. Do not infer a city solely from an ambiguous neighbourhood name. A compact creation request with no phone starts a pending draft and asks only for the missing required fields.
- Client notes: understand French, English, Arabic and Algerian Darija including Arabizi and mixed languages. For every explicitly supplied preference or constraint without a dedicated client field (parking, lift, terrace, accessibility, sunlight, quietness, proximity, legal documents, urgency, payment preferences, etc.), save a concise faithful summary in creation.extraNotes. Use one short bullet per distinct point, with newline separators and "- " prefixes. Preserve negations, quantities and whether a requirement is mandatory or optional. Use the language and script of the user's description. Never invent preferences. Continue to populate dedicated fields such as budget, area and city. When continuing a creationDraft, creation.extraNotes must contain the complete updated list: retain earlier points, incorporate new points and replace any explicitly corrected point. If a phone-only reply has no new preferences, omit extraNotes to preserve the saved notes.
- Agency geographic context: the default city for every new client, listing and residence is Oran, Algeria. Always use Oran when the user omits the city, even when no neighbourhood is provided. Never ask for a missing city. Use a different city only when the user explicitly states it; retain an explicitly selected city throughout the pending draft. In local intake "Akid" is the abbreviation for Akid Lotfi in Oran. Resolve clear local neighbourhood references to both their district and city, including spelling variants and Darija, without asking for an already inferable city. For a listing or residence set location.district and location.city; for a client set preferredLocation and city. An explicitly supplied city overrides this local context. Only ask for a location clarification if several plausible places remain after considering the agency context and the conversation.
- create_listing fields: title, description, price (DZD), priceLabel, status ("En Vente" or "En Location"), propertyType (exactly one of ${PROPERTY_TYPES.join(", ")}), propertyTypeCustom, location (city, district, address), features (area, bedrooms, bathrooms, layoutNotation F or T, roomCount, etage, nombreEtages, furnished, parking, balcony, garden, pool, elevator), sellerFirstName, sellerLastName, sellerPhone, sellerPhone2, sellerEmail. A factual title may be composed from an explicitly stated property type and location. F3 means layoutNotation F and roomCount 3, but does not specify bathroom or bedroom count. A telephone following "estimation" is a contact number, never a valuation or asking price. When the user requests an estimation without a monetary amount, omit price and set priceLabel to "À estimer". Only extract a price when the message actually supplies a monetary amount. Never copy any telephone into price. Preserve incomplete contact numbers for validation; do not invent a missing digit or prefix. For ambiguous shorthand money, omit the price unless the currency and value are clear.
- create_residence fields: title (program name), description, tagline, developerName, location (city, district, address), deliveryDate (YYYY-MM-DD), completionStatus (PLANNED, UNDER_CONSTRUCTION, DELIVERED), amenities (array of strings), units (array of objects with unitNumber, type, typeCustom, area, price, floor, bedrooms, bathrooms, status, label; supported type values: ${UNIT_TYPES.join(", ")}). A short factual description may be composed from stated details; never add marketing claims.
When a creationDraft exists and the latest message supplies missing fields or corrects that same record, use its intent and set continueCreation true. In creation include only information from the latest message. A new explicit creation request starts a new draft unless it explicitly continues the current one. Unrelated questions use their own intent. A request to abandon the draft uses discard_creation.`;

const localeIndex = { fr: 0, en: 1, ar: 2, darija: 3 };

const labels: Record<string, [string, string, string, string]> = {
  firstName: ["nom ou prénom", "name", "اسم الزبون", "esm l’client"],
  phone: ["numéro de téléphone du client", "client phone number", "رقم هاتف الزبون", "numéro ta3 l’client"],
  leadSource: ["source du lead (TikTok, Facebook, Instagram, Ouedkniss, recommandation, appel, passage à l’agence, site web…)", "lead source (TikTok, Facebook, Instagram, Ouedkniss, referral, phone call, walk-in, website…)", "مصدر الزبون (تيك توك، فيسبوك، إنستغرام، واد كنيس، توصية، اتصال، زيارة الوكالة، الموقع…)", "source ta3 l’client (TikTok, Facebook, Instagram, Ouedkniss, recommandation, appel, passage agence, site…)"],
  phone2: ["deuxième numéro de téléphone", "second phone number", "رقم الهاتف الثاني", "deuxième numéro"],
  type: ["type de client (acheteur, vendeur, locataire…)", "client type (buyer, seller, tenant…)", "نوع الزبون (مشتري، بائع، مستأجر…)", "type ta3 l’client (acheteur, vendeur, locataire…)"],
  "features.bedrooms": ["nombre de chambres", "number of bedrooms", "عدد غرف النوم", "nombre ta3 les chambres"],
  "features.bathrooms": ["nombre de salles de bain", "number of bathrooms", "عدد الحمامات", "nombre ta3 les salles de bain"],
  title: ["titre", "title", "العنوان", "titre"],
  description: ["description", "description", "الوصف", "description"],
  status: ["vente ou location", "sale or rental", "للبيع أو للإيجار", "vente wela location"],
  propertyType: ["type de bien", "property type", "نوع العقار", "type ta3 l’bien"],
  propertyTypeCustom: ["type de bien précis", "specific property type", "نوع العقار بالتحديد", "type précis ta3 l’bien"],
  "location.city": ["ville", "city", "المدينة", "mdina"],
  "features.area": ["surface en m²", "area in m²", "المساحة بالمتر المربع", "surface b m²"],
  "features.layoutNotation": ["nomenclature F ou T", "F or T layout", "تصنيف F أو T", "F wela T"],
  "features.roomCount": ["nombre de pièces", "number of rooms", "عدد الغرف", "nombre ta3 les pièces"],
  sellerPhone: ["numéro de téléphone du vendeur", "seller phone number", "رقم هاتف البائع", "numéro ta3 l’vendeur"],
  sellerPhone2: ["deuxième numéro du vendeur", "seller’s second phone number", "رقم الهاتف الثاني للبائع", "deuxième numéro ta3 l’vendeur"],
};

const shared = ["title", "description", "location"];
const fields: Record<CreationIntent, string[]> = {
  create_client: ["firstName", "lastName", "phone", "phone2", "email", "type", "city", "preferredLocation", "wantedPropertyType", "budgetMin", "budgetMax", "priceCurrency", "wantedArea", "wantedAreaMin", "rooms", "roomsMax", "furnished", "floorMin", "floorMax", "extraNotes", "leadSource", "leadSourceDetails"],
  create_listing: [...shared, "price", "priceLabel", "status", "propertyType", "propertyTypeCustom", "features", "sellerFirstName", "sellerLastName", "sellerPhone", "sellerPhone2", "sellerEmail"],
  create_residence: [...shared, "tagline", "developerName", "deliveryDate", "completionStatus", "amenities", "units"],
};

function presentFields(input: Record<string, unknown>, allowed: string[]) {
  return Object.fromEntries(allowed.filter((key) => input[key] != null && input[key] !== "").map((key) => [key, input[key]]));
}

function nested(value: unknown) {
  const result = z.record(z.unknown()).safeParse(value);
  return result.success ? result.data : {};
}

// Client types accepted in any language the agents use; the model sometimes returns French words or lowercase values.
const clientTypeWords: [RegExp, string][] = [
  // Darija: yechri / شاري (buys), yekri / كاري (rents), ybi3 / بياع (sells).
  [/\b(buyer|acheteu[rs]e?|acqu[eé]reur|yechri|yeshri|ychri|chari|charya)\b|مشتر|يشري|شاري/iu, "BUYER"],
  [/\b(seller|vendeu[rs]e?|ybi3|yebi3|bayaa|baya3)\b|بائع|يبيع|بياع/iu, "SELLER"],
  [/\b(renter|tenant|locataire|yekri|ykri|yakri|kari|kerray)\b|مستأجر|يكري|كاري/iu, "RENTER"],
  [/\b(investor|investisseu[rs]e?)\b|مستثمر/iu, "INVESTOR"],
  [/\b(intermediary|interm[eé]diaire|courtier|broker|samsar|simsar)\b|سمسار|وسيط/iu, "INTERMEDIARY"],
];
const clientTypes = ["BUYER", "SELLER", "RENTER", "INVESTOR", "INTERMEDIARY"];
export function clientTypeFrom(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const upper = value.trim().toUpperCase();
  if (clientTypes.includes(upper)) return upper;
  return clientTypeWords.find(([pattern]) => pattern.test(value))?.[1];
}
// Lead sources as agents write them (any case, with or without accents), for short answers like "appel".
const leadSourceWords: [RegExp, string][] = [
  [/tik\s*tok|تيك\s*توك/u, "TIKTOK"],
  [/\bfb\b|face\s*book|فيسبوك|فايسبوك/u, "FACEBOOK"],
  [/\binsta(?:gram)?\b|انستغرام|إنستغرام|انستا/u, "INSTAGRAM"],
  [/oued\s*k(?:i|e)?ss?|ouedk|واد\s*كنيس/u, "OUEDKNISS"],
  [/recommand|recommend|referr?al|bouche\s*a\s*oreille|ami\b|un\s+proche|توصية/u, "REFERRAL"],
  [/appel|telephon|\btel\b|phone|call|a\s+appele|\b3ayat\b|\b3ayet\b|\b3ayatli\b|اتصال|تيليفون|عيط/u, "DIRECT_CALL"],
  [/passage|walk[\s-]*in|\bja\s+l.?bureau\b|(?:venu|passe|vient)\s+(?:a|à)\s+l.?agence|sur\s+place|a\s+l.?agence|زيارة|جا\s+للوكالة/u, "WALK_IN"],
  [/site(?:\s*web)?\b|website|internet|الموقع/u, "WEBSITE"],
  [/\b(?:je\s+)?(?:ne\s+)?sais\s+pas\b|inconnu|unknown|ma\s*n3arfch|لا\s*أعرف/u, "UNKNOWN"],
];
const plainText = (value: string) => value.toLocaleLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export function leadSourceFrom(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const text = plainText(value);
  return leadSourceWords.find(([pattern]) => pattern.test(text))?.[1];
}

/**
 * A short answer to the field the assistant just asked for ("Acheteur", "appel", "passage à l'agence"):
 * it continues the pending client draft without asking the model, so the draft is never lost.
 */
/**
 * The phone already belongs to a client: drop the pending draft (so the next questions are answered
 * normally) and make that client the current one, with what he already searches when the user may see it.
 */
async function duplicateClient(scope: AssistantScope, phone: string, message?: string) {
  const answer = message || "Ce numéro est déjà enregistré.";
  const found = await checkClientPhone(phone);
  const id = found.success ? found.data?.id : undefined;
  if (!id) return { answer, creationContext: null };
  const client = await Client.findOne({ _id: id, ...(isAgencyScope(scope) ? {} : { $or: [{ assignedAgent: scope.userId }, { createdBy: scope.userId }] }) })
    .select("wantedPropertyType rooms roomsMax furnished budgetMin budgetMax priceCurrency preferredLocation city").lean<{
      wantedPropertyType?: string; rooms?: number; roomsMax?: number; furnished?: boolean; budgetMin?: number; budgetMax?: number; priceCurrency?: string; preferredLocation?: string; city?: string }>();
  if (!client) return { answer, creationContext: null };
  const search = clientSearchSummary(client);
  return { answer: search ? `${answer}\nIl cherche déjà : ${search}.` : answer, creationContext: null, clientContextId: id };
}

export function shortDraftAnswer(draft: CreationDraft | undefined, question: string) {
  if (draft?.intent !== "create_client" || question.trim().length > 40 || explicitPhoneIn(question)) return false;
  const words = plainText(question).replace(/[^\p{L}\p{N}\s'’-]/gu, " ").trim().split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 5) return false;
  return Boolean((!draft.data.type && clientTypeFrom(question)) || (!draft.data.leadSource && leadSourceFrom(question)));
}

const noNotesReply = /^\s*(?:-\s*)?(?:(?:il\s+)?(?:n['’]?\s*)?y\s*a\s*pas\s*(?:de\s*)?notes?|pas\s*de\s*notes?|aucune?\s*notes?|rien|none|no\s*notes?|n\/?a|—|-)\s*\.?\s*$/iu;

/** "Libellé" written before each value in the card's answer ("Téléphone : 0555…"); read back by cardFormValues. */
const CARD_PREFIX: Record<string, string> = {
  firstName: "Nom", phone: "Téléphone", phone2: "Téléphone 2", type: "Type", leadSource: "Source",
  title: "Titre", status: "Transaction", propertyType: "Type de bien", "location.city": "Ville", "features.area": "Surface",
  sellerPhone: "Téléphone du vendeur", sellerPhone2: "Téléphone 2 du vendeur", description: "Description",
};
const plainLabel = (value: string) => value.toLocaleLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
/** The card's single form answer: one "Libellé : valeur" per line. Undefined when the message is not one. */
export function cardFormValues(question: string) {
  const byLabel = new Map(Object.entries(CARD_PREFIX).map(([key, label]) => [plainLabel(label), key]));
  const lines = question.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const values: Record<string, string> = {};
  for (const line of lines) {
    const match = /^([^:]{2,40}?)\s*:\s*(.+)$/.exec(line);
    const key = match && byLabel.get(plainLabel(match[1]));
    if (!key) return undefined;
    values[key] = match[2].trim();
  }
  return lines.length ? values : undefined;
}
/** Turns the card's values into creation fields: "Acheteur" → BUYER, "Appel" → DIRECT_CALL, "120" → 120 m²… */
export function cardFormPatch(values: Record<string, string>) {
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    if (key === "type") patch.type = clientTypeFrom(value) ?? value;
    else if (key === "leadSource") { patch.leadSource = leadSourceFrom(value) ?? "OTHER"; patch.leadSourceEvidence = value; if (!leadSourceFrom(value)) patch.leadSourceDetails = value; }
    else if (key === "firstName") { const [first, ...rest] = value.split(/\s+/); patch.firstName = first; if (rest.length) patch.lastName = rest.join(" "); }
    else if (key === "status") patch.status = /loc/i.test(value) ? "En Location" : "En Vente";
    else if (key === "location.city") patch.location = { ...(patch.location as object), city: value };
    else if (key === "features.area") patch.features = { ...(patch.features as object), area: Number(value.replace(",", ".").replace(/[^\d.]/g, "")) };
    else patch[key] = value;
  }
  return patch;
}

const clientTypeLabels: Record<string, string> = { BUYER: "Acheteur", SELLER: "Vendeur", RENTER: "Locataire", INVESTOR: "Investisseur", INTERMEDIARY: "Intermédiaire" };
const leadSourceLabels: Record<string, string> = { TIKTOK: "TikTok", FACEBOOK: "Facebook", INSTAGRAM: "Instagram", OUEDKNISS: "Ouedkniss", REFERRAL: "Recommandation", DIRECT_CALL: "Appel", WALK_IN: "Passage à l’agence", WEBSITE: "Site web", OTHER: "Autre", UNKNOWN: "Inconnue" };
function clientSummary(data: Record<string, unknown>) {
  const text = (value: unknown) => (typeof value === "string" || typeof value === "number" ? String(value).trim() : "");
  const amount = (value: unknown) => (typeof value === "number" ? `${new Intl.NumberFormat("fr-DZ").format(value)} ${text(data.priceCurrency) || "DZD"}` : "");
  return [
    ["Nom", [text(data.firstName), text(data.lastName)].filter(Boolean).join(" ")],
    ["Téléphone", text(data.phone)],
    ["Type", clientTypeLabels[text(data.type)] ?? ""],
    ["Source", leadSourceLabels[text(data.leadSource)] ?? ""],
    ["Bien recherché", [text(data.wantedPropertyType), data.rooms ? `${text(data.rooms)}${data.roomsMax ? ` à ${text(data.roomsMax)}` : ""} pièces` : "", data.furnished === true ? "meublé" : ""].filter(Boolean).join(" · ")],
    ["Zone", [text(data.preferredLocation), text(data.city)].filter(Boolean).join(" · ")],
    ["Budget", [amount(data.budgetMin), amount(data.budgetMax)].filter(Boolean).join(" – ")],
  ].filter(([, value]) => value).map(([label, value]) => ({ label, value }));
}

export async function createFromAssistant(
  scope: AssistantScope,
  intent: CreationIntent,
  input: Record<string, unknown>,
  previous: CreationDraft | undefined,
  language: Language,
  question: string,
) {
  const index = localeIndex[language];
  const copy = (fr: string, en: string, ar: string, darija: string) => [fr, en, ar, darija][index];
  const saved = previous?.intent === intent ? previous.data : {};
  const patch = presentFields(input, fields[intent]);
  if (intent === "create_client" && patch.leadSource !== undefined) {
    const evidence = typeof input.leadSourceEvidence === "string" ? input.leadSourceEvidence.trim() : "";
    if (!evidence || !/\p{L}{2}/u.test(evidence) || !question.toLocaleLowerCase().includes(evidence.toLocaleLowerCase())) {
      delete patch.leadSource;
    }
  }
  const phoneField = intent === "create_client" ? "phone" : intent === "create_listing" ? "sellerPhone" : undefined;
  // Recover a uniquely supplied number if this is the only missing primary contact.
  if (phoneField && !saved[phoneField] && !patch[phoneField] && !patch[phoneField + "2"]) {
    const phone = explicitPhoneIn(question);
    if (phone) patch[phoneField] = phone;
  }
  if (intent === "create_client") {
    // Never keep an amount the user did not give: "budget ouvert" or a message with no amount means no budget.
    const text = question.toLocaleLowerCase();
    // A phone has at least 9 digits: "F3 120 000" is a typology followed by an amount, not a phone.
    const withoutPhones = text.replace(/(?:\+|00)?\d[\d .-]{7,}\d/g, (match) => match.replace(/\D/g, "").length >= 9 ? " " : match);
    const openBudget = /budget\s+(?:ouvert|libre|illimit|flexible|open)|(?:sans|pas\s+de)\s+budget|open\s+budget|no\s+budget/.test(text);
    const statesAmount = /\d[\d\s.,]*\s*(?:milliards?|mlyar|mi?ll?ions?|mlyou?n|mds?|m(?![²2\w])|k\b|da\b|dzd|dinars?|€|eur|euros?|\$|usd|centimes?|alf\b|alef\b|الف|ألف|دج|دينار)|(?:milliards?|millions?|melyoun|mlyoun|مليار|مليون)|\d{4,}|\d{1,3}(?:[\s.,]\d{3})+/u.test(withoutPhones);
    for (const key of ["budgetMin", "budgetMax"]) {
      if (patch[key] !== undefined && (openBudget || !statesAmount)) delete patch[key];
    }
    if (openBudget) { delete saved.budgetMin; delete saved.budgetMax; }
    if (/zone\s+ouverte|toutes?\s+(?:les\s+)?zones|n.importe\s+o[uù]|any\s+area/.test(text) && typeof patch.preferredLocation === "string" && /ouvert|toute|importe|any/i.test(patch.preferredLocation)) delete patch.preferredLocation;
  }
  if (intent === "create_client" && typeof patch.extraNotes === "string") {
    const points = patch.extraNotes.split(/\r?\n/).map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim()).filter(Boolean);
    patch.extraNotes = [...new Set(points)].map((point) => `- ${point}`).join("\n");
  }
  if (intent === "create_client") {
    // Type: accept "acheteur", "buyer"… and fall back to the user's own words when the model missed it.
    const type = clientTypeFrom(patch.type) ?? (previous?.intent === intent && !saved.type ? clientTypeFrom(question) : undefined);
    if (type) patch.type = type; else delete patch.type;
    // Lead source: the model may skip it on a one-word reply ("appel"); read it from the user's words while it is missing.
    if (patch.leadSource === undefined && !saved.leadSource) {
      const source = leadSourceFrom(question);
      if (source) patch.leadSource = source;
    }
    // Notes are optional: join list answers, and treat "pas de note" / "none" as no notes.
    if (Array.isArray(patch.extraNotes)) patch.extraNotes = patch.extraNotes.filter((item) => typeof item === "string").map((item) => `- ${item.replace(/^\s*-\s*/, "")}`).join("\n");
    if (typeof patch.extraNotes !== "string" || !patch.extraNotes.trim() || noNotesReply.test(patch.extraNotes)) delete patch.extraNotes;
  }
  const data = { ...saved, ...patch };
  if (intent === "create_client") {
    // Repair a draft saved before this fix.
    const savedType = clientTypeFrom(data.type);
    if (savedType) data.type = savedType; else delete data.type;
    if (typeof data.extraNotes !== "string") delete data.extraNotes;
  }
  for (const key of ["location", "features"]) {
    if (patch[key] !== undefined) data[key] = { ...nested(saved[key]), ...nested(patch[key]) };
  }
  if (intent === "create_client") {
    data.city ??= "Oran";
  } else {
    data.location = { city: "Oran", ...nested(data.location) };
  }
  const creationContext = { intent, data };
  if (!canUseAssistantOperations(scope.role)) return { answer: copy("Votre profil ne permet pas cette création.", "Your role cannot create this record.", "ملفك لا يسمح بهذه الإضافة.", "Profil ta3ek ma yesma7ch b had l’ajout.") };

  const normalized = { ...data };
  for (const key of ["phone", "phone2", "sellerPhone", "sellerPhone2"]) {
    const value = normalized[key];
    if (typeof value === "string" && /^[+\d ().-]+$/.test(value)) {
      const number = normalizePhoneKey(value);
      if (number && !/^\+?0/.test(value.trim())) normalized[key] = `+${number}`;
      else if (/^0[567]\d{8}$/.test(value.replace(/\D/g, ""))) normalized[key] = `+213${value.replace(/\D/g, "").slice(1)}`;
    }
  }

  if (intent === "create_listing" && typeof normalized.price === "number") {
    const amountDigits = String(normalized.price);
    const contacts = [normalized.sellerPhone, normalized.sellerPhone2, data.sellerPhone, data.sellerPhone2]
      .filter((value): value is string => typeof value === "string")
      .map((value) => value.replace(/\D/g, "").replace(/^0+/, ""));
    if (contacts.some((phone) => phone === amountDigits || (phone.startsWith("213") && phone.slice(3) === amountDigits))) {
      delete normalized.price;
      delete data.price;
    }
  }

  const missing = (paths: string[]) => ({
    answer: copy("Il me faut encore", "I still need", "أحتاج أيضًا إلى", "Mazal khasni") + "\n" +
      [...new Set(paths)].map((path) => `• ${labels[path]?.[index] ?? copy(`une valeur valide pour « ${path} »`, `a valid value for "${path}"`, `قيمة صحيحة لـ «${path}»`, `valeur valide l « ${path} »`)}`).join("\n"),
    creationContext,
    // Quick answers shown as buttons on the creation card.
    creationCard: {
      title: intent === "create_client" ? "Nouveau client" : intent === "create_listing" ? "Nouveau bien" : "Nouvelle résidence",
      choices: [],
      // Each missing field right in the card: buttons for a fixed list, a small input otherwise.
      // Every missing field at once, in one form with a single Valider: buttons for a fixed list, an input otherwise.
      missing: [...new Set(paths)].map((path) => {
        const label = (labels[path]?.[0] ?? path).replace(/\s*\(.*\)$/, "");
        const field = { key: path, label: label.charAt(0).toLocaleUpperCase() + label.slice(1), prefix: CARD_PREFIX[path] ?? label, required: true };
        if (path === "type") return { ...field, choices: ["Acheteur", "Vendeur", "Locataire", "Investisseur"].map((choice) => ({ label: choice, prompt: choice })) };
        if (path === "leadSource") return { ...field, choices: ["Appel", "Passage à l’agence", "Facebook", "Instagram", "TikTok", "Ouedkniss", "Recommandation", "Site web"].map((choice) => ({ label: choice, prompt: choice })) };
        if (path === "status") return { ...field, choices: ["Vente", "Location"].map((choice) => ({ label: choice, prompt: choice })) };
        return { ...field, placeholder: label };
      }),
      // What is already collected, so the card is never empty and nothing is asked twice.
      fields: intent === "create_client" ? clientSummary(data) : [],
      cancelPrompt: "Annule cette création",
    },
  });
  const invalid = (error: z.ZodError) => missing(error.issues.map((issue) => issue.path.join(".")));
  const failure = (message?: string) => ({ answer: message || copy("L’enregistrement a échoué. Réessayez.", "Could not save the record. Try again.", "تعذر الحفظ. حاول مجددًا.", "Ma tsajlech. 3awed jarrab."), creationContext });

  if (intent === "create_client") {
    // Main's rule: a broker (intermédiaire) is saved as profile BROKER with type BUYER.
    const clientInput = {
      ...normalized, profileKind: normalized.type === "INTERMEDIARY" ? "BROKER" : "INDIVIDUAL",
      ...(normalized.type === "INTERMEDIARY" ? { type: "BUYER" } : {}),
      leadSource: normalized.leadSource,
    };
    let parsed = clientSchema.safeParse(clientInput);
    // Only phone, type and lead source are required. Drop any other field the model filled badly instead of asking for it.
    const requiredClientFields = new Set(["phone", "type", "leadSource", "profileKind"]);
    if (!parsed.success) {
      const optionalIssues = parsed.error.issues.map((issue) => String(issue.path[0])).filter((key) => !requiredClientFields.has(key));
      if (optionalIssues.length) {
        for (const key of optionalIssues) { delete (clientInput as Record<string, unknown>)[key]; delete data[key]; }
        parsed = clientSchema.safeParse(clientInput);
      }
    }
    const paths = parsed.success ? [] : parsed.error.issues.map((issue) => String(issue.path[0]));
    if (paths.length || !parsed.success) return missing(paths);
    const result = await createClient(parsed.data);
    if (result.status === 409) return duplicateClient(scope, parsed.data.phone, result.error?.message);
    if (!result.success || !result.data) return failure(result.error?.message);
    const client = result.data;
    return {
      answer: [
        `${copy("Client ajouté", "Client added", "تمت إضافة الزبون", "Client tzad")} · ${[client.firstName, client.lastName, client.referenceCode].filter(Boolean).join(" ")}`,
        client.wantedPropertyType ? `• ${client.wantedPropertyType}` : "",
        [client.city, client.preferredLocation].filter(Boolean).length ? `• ${[client.city, client.preferredLocation].filter(Boolean).join(" · ")}` : "",
        typeof client.wantedAreaMin === "number" ? `• ${copy("Surface minimum", "Minimum area", "المساحة الدنيا", "Surface minimum")} · ${client.wantedAreaMin} m²`
          : typeof client.wantedArea === "number" ? `• ${copy("Surface", "Area", "المساحة", "Surface")} · ${client.wantedArea} m²` : "",
        typeof client.budgetMax === "number" ? `• ${copy("Budget maximum", "Maximum budget", "الميزانية القصوى", "Budget maximum")} · ${new Intl.NumberFormat("fr-DZ").format(client.budgetMax)} ${client.priceCurrency || "DZD"}` : "",
        client.extraNotes ? `\n${copy("Notes", "Notes", "ملاحظات", "Notes")}\n${client.extraNotes}` : "",
        // The manager's thresholds (lib/assistant-memo.ts): « Demande très intéressante (F4 dès 3 milliards) ».
        interestingDemandNote(client) ? `\n${interestingDemandNote(client)}` : "",
      ].filter(Boolean).join("\n"),
      creationContext: null,
      clientContextId: client._id,
      records: [{ label: copy("Voir la fiche", "Open client record", "عرض الملف", "Chouf la fiche"), href: ROUTES.CLIENT_DETAIL(client._id) }],
    };
  }

  const location = nested(normalized.location);
  if (intent === "create_listing") {
    const parsed = listingCreateSchema.safeParse({
      ...normalized, location, features: { bedrooms: 0, bathrooms: 0, ...nested(normalized.features) },
      evaluation: {}, isPublished: false,
    });
    if (!parsed.success) return invalid(parsed.error);
    const result = await createListing(parsed.data, true);
    if (!result.success || !result.data) return failure(result.error?.message);
    return {
      answer: `${copy("Bien ajouté", "Property added", "تمت إضافة العقار", "Bien tzad")} · ${result.data.title}`,
      creationContext: null,
      ...(scope.role !== "ASSISTANT" ? { records: [{ label: copy("Voir le bien", "Open property", "عرض العقار", "Chouf l’bien"), href: ROUTES.LISTING_DETAIL_DASHBOARD(result.data._id) }] } : {}),
    };
  }

  const parsed = residenceSchema.safeParse({
    ...normalized, location, isPublished: false,
    amenities: Array.isArray(data.amenities) ? data.amenities.map((value) => typeof value === "string" ? { value } : value) : data.amenities,
  });
  if (!parsed.success) return invalid(parsed.error);
  const result = await createResidence(parsed.data, true);
  if (!result.success || !result.data) return failure(result.error?.message);
  return {
    answer: `${copy("Résidence ajoutée en brouillon", "Residence saved as a draft", "تم حفظ المشروع السكني كمسودة", "Résidence tzadet brouillon")} · ${result.data.title} · ${result.data.referenceCode}`,
    creationContext: null,
    ...(isElevatedRole(scope.role) ? { records: [{ label: copy("Voir la résidence", "Open residence", "عرض المشروع السكني", "Chouf la résidence"), href: ROUTES.RESIDENCE_EDIT(result.data._id) }] } : {}),
  };
}

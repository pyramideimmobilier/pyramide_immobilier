import { z } from "zod";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import dbConnect from "@/lib/mongoose";
import { Client, GeneratedDocument, Listing } from "@/models";
import { askModel } from "@/lib/assistant-model";
import type { AssistantScope } from "@/lib/assistant-access";
import { canSeeDocumentRegister } from "@/constants/values";
import { DOCUMENT_TEMPLATES } from "@/lib/documents/template-config";

// The AI assistant and the agency's documents: questions about the register (gérant only) and
// "prepare a document" requests, answered with a link that opens the generation form pre-filled.
// Nothing is generated from the chat: the person checks the fields and generates on the Documents page.

const timeZone = "Africa/Algiers";
const templateIds = DOCUMENT_TEMPLATES.map((template) => template.id) as [string, ...string[]];

// Rental mandates pick rentals, sale and purchase mandates pick properties for sale (same rule as the form).
const LISTING_STATUSES: Record<string, string[]> = {
  "mandat-mise-en-location": ["En Location", "Loué"],
  "mandat-recherche-location": ["En Location", "Loué"],
  "mandat-vente": ["En Vente", "Vendu"],
  "mandat-achat": ["En Vente", "Vendu"],
};

const normalize = (value?: string | null) => (value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Whether a question is about the agency's documents (mandates, bons de visite, the register). */
export function isDocumentQuestion(question: string): boolean {
  return /\b(mandats?|bons? de visite|bon visite|registre|documents?)\b/.test(normalize(question));
}

const planSchema = z.object({
  action: z.enum(["register", "prepare", "other"]),
  template: z.enum(templateIds).nullable().optional(),
  client: z.string().trim().min(1).nullable().optional(),
  listing: z.string().trim().min(1).nullable().optional(),
  number: z.string().trim().min(1).nullable().optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  countOnly: z.boolean().nullable().optional(),
});

const instructions = [
  "You read a question sent to a real-estate agency CRM about its documents. Return JSON with:",
  "action: register (a question about documents already generated: how many, which, who, latest, a client's documents, a mandate number), prepare (a request to make / prepare / generate / fill a new document), or other (anything else).",
  `template: one of ${templateIds.join(", ")} or null. mandat d'achat = mandat-achat; mandat de vente = mandat-vente; mandat de location / mise en location = mandat-mise-en-location; mandat de recherche (de location) = mandat-recherche-location; bon de visite = bon-visite. Null when the kind is not stated, or for "mandats" in general.`,
  "client: the client's name, phone or reference exactly as written, or null. listing: the property reference (e.g. V-0000001) or title exactly as written, or null.",
  "number: a mandate number like 0003/2026 (write it NNNN/YYYY) or null.",
  "from / to: an inclusive date range YYYY-MM-DD in Algiers time when a period is asked (ce mois, décembre, aujourd'hui, cette semaine, 2026), else null. A month without a year is the latest such month not after today.",
  "countOnly: true when only a number is asked (combien).",
  "Never invent values that are not in the question.",
].join("\n");

type Reply = { answer: string; records?: { label: string; detail?: string; href?: string; kind?: "document"; documentId?: string }[]; moreHref?: string; interpretation: "ai" };

/** Returns null when the question is not about documents after all: the normal assistant flow answers it. */
export async function answerDocumentQuestion(question: string, history: string[], access: AssistantScope): Promise<Reply | null> {
  const raw = await askModel(instructions, { latestQuestion: question, earlierQuestions: history.slice(-2), todayInAlgiers: formatInTimeZone(new Date(), timeZone, "yyyy-MM-dd") });
  const parsed = planSchema.safeParse(JSON.parse(raw));
  if (!parsed.success || parsed.data.action === "other") return null;
  const plan = parsed.data;
  await dbConnect();
  // "les mandats" without a kind means the four mandates, not the bons de visite.
  const mandatesOnly = !plan.template && /\bmandats?\b/.test(normalize(question)) && !/\bbons? de visite\b/.test(normalize(question));
  return plan.action === "register" ? registerAnswer(plan, access, mandatesOnly) : prepareAnswer(plan);
}

const templateName = (id?: string | null) => DOCUMENT_TEMPLATES.find((template) => template.id === id)?.name;
const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone });

const MANDATES = DOCUMENT_TEMPLATES.filter((template) => template.category === "contract").map((template) => template.id);
const tidy = (value?: string) => (value ?? "").replace(/\s+/g, " ").trim();

async function registerAnswer(plan: z.infer<typeof planSchema>, access: AssistantScope, mandatesOnly: boolean): Promise<Reply> {
  if (!canSeeDocumentRegister(access.role)) {
    return { answer: "Le registre des mandats et documents est réservé au gérant.", interpretation: "ai" };
  }
  const createdAt = plan.from || plan.to ? {
    ...(plan.from ? { $gte: fromZonedTime(`${plan.from}T00:00:00`, timeZone) } : {}),
    ...(plan.to ? { $lte: fromZonedTime(`${plan.to}T23:59:59.999`, timeZone) } : {}),
  } : undefined;
  const rows = await GeneratedDocument.find({
    ...(plan.template ? { templateId: plan.template } : mandatesOnly ? { templateId: { $in: MANDATES } } : {}),
    ...(createdAt ? { createdAt } : {}),
    ...(plan.number ? { $or: [{ number: plan.number }, { "values.MANDATE_NUMBER": plan.number }] } : {}),
  }).sort({ createdAt: -1 }).limit(2000)
    .select("number templateId templateName clientName listingLabel createdByName createdAt values.MANDATE_NUMBER")
    .lean<Array<{ _id: unknown; number?: string; templateName: string; clientName?: string; createdByName?: string; createdAt: Date; values?: Record<string, string> }>>();
  // Client names are compared without accents or case, word by word.
  const words = normalize(plan.client).split(/\s+/).filter(Boolean);
  const found = words.length ? rows.filter((row) => words.every((word) => normalize(row.clientName).includes(word))) : rows;

  // "mandat de vente" -> "mandats de vente"; "document" -> "documents".
  const what = (plural: boolean) => (templateName(plan.template)?.toLowerCase() ?? (mandatesOnly ? "mandat" : "document")).replace(/^(\S+)/, (word) => plural ? `${word}s` : word).replace("’", "'");
  const period = plan.from && plan.to ? ` du ${dateFormat.format(new Date(plan.from))} au ${dateFormat.format(new Date(plan.to))}` : "";
  const forClient = plan.client ? ` pour « ${plan.client} »` : "";
  if (!found.length) return { answer: `Aucun ${what(false)}${plan.number ? ` n° ${plan.number}` : ""}${forClient}${period} dans le registre.`, moreHref: "/dashboard/documents/history", interpretation: "ai" };
  const count = `${found.length} ${what(found.length > 1)}${forClient}${period}.`;
  if (plan.countOnly) return { answer: count, moreHref: "/dashboard/documents/history", interpretation: "ai" };
  return {
    answer: found.length > 10 ? `${count} Voici les 10 derniers :` : count,
    records: found.slice(0, 10).map((row) => ({
      kind: "document",
      documentId: String(row._id),
      label: [row.number ?? row.values?.MANDATE_NUMBER, row.templateName].filter(Boolean).join(" · "),
      detail: [tidy(row.clientName) || "Client non renseigné", dateFormat.format(row.createdAt), row.createdByName].filter(Boolean).join(" · "),
    })),
    moreHref: "/dashboard/documents/history",
    interpretation: "ai",
  };
}

// Accent-insensitive regular expression for one word typed by the person.
const looseWord = (word: string) => new RegExp(normalize(word).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  .replace(/a/g, "[aàâä]").replace(/e/g, "[eéèêë]").replace(/i/g, "[iîï]").replace(/o/g, "[oôö]").replace(/u/g, "[uùûü]").replace(/c/g, "[cç]"), "i");

async function prepareAnswer(plan: z.infer<typeof planSchema>): Promise<Reply> {
  if (!plan.template) {
    return { answer: "Quel document voulez-vous préparer : mandat d’achat, mandat de vente, mandat de mise en location, mandat de recherche de location ou bon de visite ?", interpretation: "ai" };
  }
  const template = DOCUMENT_TEMPLATES.find((item) => item.id === plan.template)!;
  const usesListing = template.variables.some((variable) => variable.type === "listing");
  const missing: string[] = [];
  const notes: string[] = [];

  let client: { _id: unknown; firstName?: string; lastName?: string; referenceCode?: string } | undefined;
  if (plan.client) {
    const words = plan.client.split(/\s+/).filter(Boolean);
    const matches = await Client.find({ $or: [{ referenceCode: plan.client.toUpperCase() }, { phone: plan.client.replace(/\s/g, "") },
      { $and: words.map((word) => ({ $or: [{ firstName: looseWord(word) }, { lastName: looseWord(word) }] })) }] })
      .select("firstName lastName referenceCode").limit(6).lean<Array<{ _id: unknown; firstName?: string; lastName?: string; referenceCode?: string }>>();
    if (matches.length === 1) client = matches[0];
    else if (matches.length > 1) {
      return {
        answer: `Plusieurs clients correspondent à « ${plan.client} ». Précisez lequel :`,
        records: matches.map((match) => ({ label: [match.firstName, match.lastName].filter(Boolean).join(" ") || "Client", detail: match.referenceCode })),
        interpretation: "ai",
      };
    } else notes.push(`aucun client « ${plan.client} » trouvé : vous pourrez saisir ses informations dans le formulaire`);
  } else missing.push("le client");

  let listing: { _id: unknown; title?: string; referenceCode?: string; status?: string } | undefined;
  if (usesListing && plan.listing) {
    const statuses = LISTING_STATUSES[template.id];
    const matches = await Listing.find({ status: { $ne: "ARCHIVED" }, $or: [{ referenceCode: plan.listing.toUpperCase() }, { title: looseWord(plan.listing) }] })
      .select("title referenceCode status").limit(6).lean<Array<{ _id: unknown; title?: string; referenceCode?: string; status?: string }>>();
    const fitting = matches.filter((match) => !statuses || statuses.includes(match.status ?? ""));
    if (fitting.length === 1) listing = fitting[0];
    else if (fitting.length > 1) {
      return {
        answer: `Plusieurs biens correspondent à « ${plan.listing} ». Précisez la référence :`,
        records: fitting.map((match) => ({ label: match.title || "Bien", detail: match.referenceCode })),
        interpretation: "ai",
      };
    } else if (matches.length) notes.push(`le bien « ${plan.listing} » est ${matches[0].status?.toLowerCase() ?? "d’un autre type"} : il ne convient pas à un ${template.name.toLowerCase()}`);
    else notes.push(`aucun bien « ${plan.listing} » trouvé : vous pourrez saisir ses informations dans le formulaire`);
  } else if (usesListing && template.propertyTitle !== "Bien recherché") missing.push("le bien");

  const params = new URLSearchParams({ modele: template.id });
  if (client) params.set("client", String(client._id));
  if (listing) params.set("bien", String(listing._id));
  const clientName = client ? [client.firstName, client.lastName].filter(Boolean).join(" ") : undefined;
  const parts = [
    `${template.name} prêt à compléter${clientName ? ` pour ${clientName}` : ""}${listing ? ` sur le bien ${listing.referenceCode ?? listing.title}` : ""}.`,
    missing.length ? `Non précisé : ${missing.join(" et ")} (à choisir ou saisir dans le formulaire).` : "",
    ...notes.map((note) => note.charAt(0).toUpperCase() + note.slice(1) + "."),
    "Vérifiez les champs obligatoires puis générez le document.",
  ].filter(Boolean);
  return {
    answer: parts.join(" "),
    records: [{ label: "Préparer le document", detail: [template.name, clientName, listing?.referenceCode].filter(Boolean).join(" · "), href: `/dashboard/documents?${params}` }],
    interpretation: "ai",
  };
}

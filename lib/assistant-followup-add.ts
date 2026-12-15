import { Client, FollowUp, Listing } from "@/models";
import { assistantNameCollation, clientIdentityFilter } from "@/lib/assistant-client-lookup";
import { isAgencyScope, type AssistantScope } from "@/lib/assistant-access";
import type { FollowUpNoteRequest } from "@/lib/assistant-stats-words";

type Copy = [fr: string, ar: string, darija: string];

/**
 * « Ajoute dans le suivi de +33… que j'ai proposé V-0000584 »: one DONE suivi entry on the client,
 * linked to the property. The client comes from the message (phone, reference, name), else from the
 * conversation (the client of the last card). Without a client, one short question.
 */
export async function addFollowUpNote(scope: AssistantScope, request: FollowUpNoteRequest, contextClientId?: string, contextListingId?: string) {
  const say = ([fr, ar, darija]: Copy) => ({ fr, ar, darija })[request.language];
  if (!["ADMIN", "MANAGER", "AGENT", "ASSISTANT", "DEVELOPER"].includes(scope.role)) {
    return { answer: say(["Votre profil ne permet pas cette action.", "صلاحياتك لا تسمح بهذا الإجراء.", "Profil ta3ek ma ykhalikch dir had action."]) };
  }
  if (!request.client && !contextClientId) {
    return { answer: say(["Pour quel client ? Donnez son nom, sa référence ou son numéro.", "لأي عميل؟ أرسل اسمه أو مرجعه أو رقمه.", "L chmen client ? A3tini esmo, référence wela numéro."]) };
  }
  const access = isAgencyScope(scope) ? {} : scope.role === "ASSISTANT"
    ? { $or: [{ assignedAgent: scope.userId }, { createdBy: scope.userId }] } : { assignedAgent: scope.userId };
  const clients = await Client.find({ $and: [request.client ? clientIdentityFilter(request.client) : { _id: contextClientId }, access, { archived: { $ne: true } }] })
    .collation(assistantNameCollation).select("firstName lastName referenceCode").limit(2)
    .lean<{ _id: string; firstName?: string; lastName?: string; referenceCode?: string }[]>();
  if (clients.length !== 1) {
    return { answer: clients.length
      ? say(["Plusieurs clients correspondent. Précisez la référence.", "يوجد عدة عملاء مطابقين. حدد المرجع.", "Kayen plusieurs clients, a3tini référence."])
      : say([`Client ${request.client ?? ""} introuvable dans vos dossiers.`.replace("  ", " "), "لم أجد العميل ضمن ملفاتك.", "Ma l9itch had client f les dossiers ta3ek."]) };
  }
  const client = clients[0];
  const clientName = [client.firstName, client.lastName].filter(Boolean).join(" ") || client.referenceCode || "client";

  // The property: its reference in the message (any case), else the one of the last proposal card.
  const listing = request.listing
    ? await Listing.findOne({ referenceCode: new RegExp(`^${request.listing}$`, "i") }).select("title referenceCode").lean<{ _id: string; title?: string; referenceCode?: string }>()
    : contextListingId && /^[a-f0-9]{24}$/i.test(contextListingId) && (request.proposed || request.visited)
      ? await Listing.findById(contextListingId).select("title referenceCode").lean<{ _id: string; title?: string; referenceCode?: string }>()
      : null;
  if (request.listing && !listing) {
    return { answer: say([`Bien ${request.listing} introuvable. Vérifiez la référence.`, `العقار ${request.listing} غير موجود. تحقق من المرجع.`, `Ma l9itch le bien ${request.listing}. Vérifi la référence.`]), clientContextId: String(client._id) };
  }
  const reference = listing?.referenceCode || listing?.title;
  const title = listing && request.proposed ? `Bien ${reference} proposé`
    : listing && request.visited ? `Bien ${reference} visité`
      : request.note ? request.note.slice(0, 120)
        : listing ? `Bien ${reference}` : "";
  if (!title) {
    return { answer: say(["Que dois-je noter dans le suivi ?", "ماذا أكتب في المتابعة؟", "Wach nekteb f suivi ?"]), clientContextId: String(client._id) };
  }

  // The same entry sent twice in a row (double tap, retry) is written once.
  const now = new Date();
  const existing = await FollowUp.findOne({ client: client._id, title, ...(listing ? { listing: listing._id } : {}), createdAt: { $gte: new Date(now.getTime() - 5 * 60 * 1000) } }).select("_id").lean();
  if (!existing) {
    await FollowUp.create({
      client: client._id, agent: scope.userId, ...(listing ? { listing: listing._id } : {}),
      type: "CUSTOM", context: "CLIENT", title, note: request.note || title,
      ...(request.channel ? { channel: request.channel } : {}),
      status: "DONE", completedAt: now, duration: 0,
    });
    await Client.updateOne({ _id: client._id }, { $set: { lastContactedAt: now } });
  }
  const what = listing && request.proposed ? `bien ${reference} proposé` : listing && request.visited ? `bien ${reference} visité` : title;
  return {
    answer: say([`Ajouté au suivi de ${clientName} : ${what}`, `تمت الإضافة إلى متابعة ${clientName}: ${what}`, `Tzad f suivi ta3 ${clientName} : ${what}`]),
    records: [
      { label: clientName, detail: say(["Fiche client", "ملف العميل", "Fiche client"]), href: `/dashboard/clients/${client._id}` },
      ...(listing ? [{ label: listing.referenceCode || listing.title || "Bien", detail: listing.title, href: `/dashboard/listings/${listing._id}` }] : []),
    ],
    clientContextId: String(client._id),
    ...(listing ? { listingContextId: String(listing._id) } : {}),
  };
}

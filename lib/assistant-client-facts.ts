import { formatInTimeZone } from "date-fns-tz";
import { Client } from "@/models";
import { assistantNameCollation, clientIdentityFilter } from "@/lib/assistant-client-lookup";
import { isAgencyScope, type AssistantScope } from "@/lib/assistant-access";

type Language = "fr" | "ar" | "darija";
type ClientLabel = { _id: string; firstName?: string; lastName?: string; referenceCode?: string };

const clientAccess = (scope: AssistantScope) => isAgencyScope(scope) ? {} : scope.role === "ASSISTANT"
  ? { $or: [{ assignedAgent: scope.userId }, { createdBy: scope.userId }] } : { assignedAgent: scope.userId };

export const clientLabel = (client: ClientLabel) =>
  [client.firstName, client.lastName].filter(Boolean).join(" ") || client.referenceCode || "client";

/** The client of the conversation (or named in the message), if this user may see it. */
export async function readContextClient(scope: AssistantScope, identity: string | undefined, contextId: string | undefined) {
  if (!identity && !contextId) return null;
  const clients = await Client.find({ $and: [identity ? clientIdentityFilter(identity) : { _id: contextId }, clientAccess(scope), { archived: { $ne: true } }] })
    .collation(assistantNameCollation).select("firstName lastName referenceCode").limit(2).lean<ClientLabel[]>();
  return clients.length === 1 ? clients[0] : null;
}

/**
 * « il préfère WhatsApp » about the client of the conversation: one dated line added to the client's notes
 * (the notes of the client page), then « Noté pour CLIENT : … ». Only the user's own words are written.
 */
export async function saveClientFact(client: ClientLabel, fact: string, language: Language) {
  const day = formatInTimeZone(new Date(), "Africa/Algiers", "dd/MM/yyyy");
  const line = `- ${fact} (${day})`;
  const current = await Client.findById(client._id).select("extraNotes").lean<{ extraNotes?: string }>();
  // The same fact sent twice is written once.
  if (!current?.extraNotes?.split("\n").includes(line)) {
    await Client.updateOne({ _id: client._id }, { $set: { extraNotes: current?.extraNotes ? `${current.extraNotes.trimEnd()}\n${line}` : line } });
  }
  const name = clientLabel(client);
  return {
    answer: { fr: `Noté pour ${name} : ${fact}`, ar: `سُجّل لـ ${name}: ${fact}`, darija: `Tsajlet l ${name} : ${fact}` }[language],
    records: [{ label: name, detail: { fr: "Notes du client", ar: "ملاحظات العميل", darija: "Notes ta3 l client" }[language], href: `/dashboard/clients/${client._id}` }],
    clientContextId: String(client._id),
  };
}

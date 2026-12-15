import dbConnect from "@/lib/mongoose";
import { memoPlain } from "@/lib/assistant-memo";
import { GeneratedDocument, Notification, User } from "@/models";
import { MANAGER_NOTIFICATION_ROLES, isElevatedRole } from "@/constants/values";
import { MANDATE_TEMPLATE_IDS, formatMandateDay, mandateEndLabel, mandateRenewalKey, mandateTerm, type MandateTerm } from "@/lib/mandates";

export type MandateRow = {
  id: string; number?: string; templateId: string; templateName: string;
  clientId?: string; clientName?: string; listingId?: string; listingLabel?: string;
  createdBy: string; createdByName?: string; term: MandateTerm;
};

type Stored = {
  _id: unknown; number?: string; templateId: string; templateName: string; client?: unknown; clientName?: string;
  listing?: unknown; listingLabel?: string; createdBy: unknown; createdByName?: string; values?: Record<string, string>; createdAt: Date;
};

/**
 * The mandates still worth watching: signed in the last 13 months, and not replaced by a newer mandate of the
 * same kind for the same property (or the same client when no property is linked), which renews it.
 * An agent only sees the mandates they generated.
 */
export async function currentMandates(scope?: { role?: string; userId?: string }, now = new Date()): Promise<MandateRow[]> {
  await dbConnect();
  const since = new Date(now.getTime() - 400 * 86_400_000);
  const own = scope && !isElevatedRole(scope.role ?? "") ? { createdBy: scope.userId } : {};
  const rows = await GeneratedDocument.find({ templateId: { $in: MANDATE_TEMPLATE_IDS }, createdAt: { $gte: since }, ...own })
    .select("number templateId templateName client clientName listing listingLabel createdBy createdByName values createdAt")
    .sort({ createdAt: -1 }).limit(2000).lean<Stored[]>();
  const seen = new Set<string>();
  const result: MandateRow[] = [];
  for (const row of rows) {
    const key = mandateRenewalKey(row);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      id: String(row._id), number: row.number ?? row.values?.MANDATE_NUMBER?.trim(), templateId: row.templateId, templateName: row.templateName,
      clientId: row.client ? String(row.client) : undefined, clientName: row.clientName?.trim() || undefined,
      listingId: row.listing ? String(row.listing) : undefined, listingLabel: row.listingLabel?.trim() || undefined,
      createdBy: String(row.createdBy), createdByName: row.createdByName, term: mandateTerm(row, now),
    });
  }
  return result;
}

/** Mandates ending within `days` days (today included), and those ended in the last `pastDays` days, soonest first. */
export async function expiringMandates(scope?: { role?: string; userId?: string }, days = 30, pastDays = 30, now = new Date()) {
  return (await currentMandates(scope, now))
    .filter(({ term }) => term.daysLeft <= days && term.daysLeft >= -pastDays)
    .sort((a, b) => a.term.daysLeft - b.term.daysLeft);
}

export const mandateSubject = (row: MandateRow) =>
  [row.templateName, row.number ? `N° ${row.number}` : "", row.clientName, row.listingLabel].filter(Boolean).join(" · ");

/**
 * The daily alert: the agent who generated the mandate and the managers are told once when it enters its last
 * 7 days, and once on its last day. In-app notifications only (no email, no SMS). Returns how many were sent.
 */
export async function sendMandateExpiryAlerts(now = new Date()) {
  const mandates = (await currentMandates(undefined, now)).filter(({ term }) => term.state === "soon" || term.state === "today");
  if (!mandates.length) return { checked: 0, sent: 0 };
  const already = await Notification.find({ type: { $in: ["MANDATE_EXPIRING", "MANDATE_EXPIRED"] }, "relatedEntity.id": { $in: mandates.map((row) => row.id) } })
    .select("type relatedEntity.id recipient").lean<Array<{ type: string; relatedEntity: { id: unknown }; recipient: unknown }>>();
  const sentKeys = new Set(already.map((item) => `${item.type}|${String(item.relatedEntity.id)}|${String(item.recipient)}`));
  const managers = await User.find({ role: { $in: MANAGER_NOTIFICATION_ROLES } }).select("_id role").lean<Array<{ _id: unknown; role: string }>>();
  const agents = await User.find({ _id: { $in: [...new Set(mandates.map((row) => row.createdBy))] } }).select("_id role").lean<Array<{ _id: unknown; role: string }>>();
  const roles = new Map([...managers, ...agents].map((user) => [String(user._id), user.role]));

  const payloads = [];
  for (const row of mandates) {
    const type = row.term.state === "today" ? "MANDATE_EXPIRED" : "MANDATE_EXPIRING";
    const day = formatMandateDay(row.term.end);
    const title = row.term.state === "today" ? "Mandat : dernier jour" : `Mandat : expire dans ${row.term.daysLeft} jour${row.term.daysLeft > 1 ? "s" : ""}`;
    const body = `${row.term.state === "today" ? "Expire aujourd’hui" : `Expire le ${day}`} · ${mandateSubject(row)}. Pensez à le renouveler ou à contacter le client.`;
    for (const recipient of new Set([row.createdBy, ...managers.map((user) => String(user._id))])) {
      if (sentKeys.has(`${type}|${row.id}|${recipient}`)) continue;
      // The register is the manager's; an agent opens the property or the client instead.
      const link = isElevatedRole(roles.get(recipient) ?? "") ? "/dashboard/documents/history"
        : row.listingId ? `/dashboard/listings/${row.listingId}` : row.clientId ? `/dashboard/clients/${row.clientId}` : "/dashboard/documents";
      payloads.push({ recipient, type, title, body, link, read: false, relatedEntity: { type: "DOCUMENT", id: row.id } });
    }
  }
  if (payloads.length) await Notification.insertMany(payloads);
  return { checked: mandates.length, sent: payloads.length };
}

/**
 * « mandats qui expirent bientôt », « quels mandats arrivent à échéance », « chkoun l mandats li qrab ykamlou »:
 * true for a question about mandates ending, never for one asking to make a mandate.
 */
export function mandateExpiryQuestion(question: string) {
  const text = memoPlain(question);
  if (!/ mandats? /u.test(text)) return false;
  if (/ (?:genere\w*|cree\w*|prepare\w*|fais|fait|redige\w*|dir|dirli|ajoute\w*|nouveau) /u.test(text)) return false;
  return / (?:expir\w*|echeance\w*|echu\w*|finissent|terminent|termine\w*|bientot|renouvel\w*|qrab|9rab|ykamlou|ykemlou|ykamel|yekmel|kmel\w*|salaw|ysaliw|ysali|wfaw|ofaw|li qrab) /u.test(text);
}

/** The answer of the assistant: the mandates ending in the next 30 days and those ended in the last 30, soonest first. */
export async function answerMandateExpiry(scope: { role?: string; userId?: string }, darija = false) {
  const rows = await expiringMandates(scope, 30, 30);
  const coming = rows.filter(({ term }) => term.daysLeft >= 0);
  const ended = rows.filter(({ term }) => term.daysLeft < 0);
  if (!rows.length) {
    return { answer: darija ? "Ma kayen 7atta mandat yekmel f had 30 youm." : "Aucun mandat n’expire dans les 30 prochains jours.", records: [] };
  }
  const line = (row: MandateRow) => `• ${mandateSubject(row)} · ${mandateEndLabel(row.term)}`;
  const answer = [
    coming.length ? `${darija ? "Mandats li qrab ykamlou (30 youm)" : "Mandats qui expirent dans les 30 prochains jours"} : ${coming.length}\n${coming.map(line).join("\n")}` : "",
    ended.length ? `${darija ? "Kemlou f had 30 youm" : "Expirés depuis moins de 30 jours"} : ${ended.length}\n${ended.map(line).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
  const records = rows.slice(0, 10).map((row) => ({
    label: `${row.number ? `N° ${row.number}` : row.templateName} · ${mandateEndLabel(row.term)}`,
    href: row.listingId ? `/dashboard/listings/${row.listingId}` : row.clientId ? `/dashboard/clients/${row.clientId}` : "/dashboard/documents/history",
  }));
  return { answer, records };
}

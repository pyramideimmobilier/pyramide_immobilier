// Mandates (vente, mise en location, achat, recherche de location) run from their signing date for a
// fixed duration (3 mois, lib/documents/agency-model-templates.ts). These helpers give the end date and
// how close it is, for the register, the property page, the daily alert and the assistant.

/** Templates that are mandates, as in lib/documents/agency-model-templates.ts. */
export const MANDATE_TEMPLATE_IDS = ["mandat-vente", "mandat-mise-en-location", "mandat-achat", "mandat-recherche-location"];
/** For these mandates the client is the owner of the property. */
export const OWNER_MANDATE_IDS = ["mandat-vente", "mandat-mise-en-location"];
export const isMandate = (templateId?: string) => Boolean(templateId && MANDATE_TEMPLATE_IDS.includes(templateId));

/** Days before the end when the agent and the manager are warned, and when the date shows in orange. */
export const MANDATE_WARNING_DAYS = 7;
const DEFAULT_MONTHS = 3;
const DAY = 86_400_000;

/** « 12/12/2026 » or « 12-12-2026 » → that day at noon UTC (a whole day in Algeria). */
function parseDay(text?: string) {
  const match = /(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(text ?? "");
  if (!match) return undefined;
  const date = new Date(Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1]), 12));
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** « 3 mois » → 3; « 1 an » → 12; the agency's 3 months otherwise. */
export function mandateMonths(duration?: string) {
  const text = (duration ?? "").toLowerCase();
  const number = Number(/(\d+)/.exec(text)?.[1]);
  if (!(number > 0)) return DEFAULT_MONTHS;
  return /\ban/.test(text) && !/mois/.test(text) ? number * 12 : number;
}

/** Adds whole months, keeping the day (31 jan + 1 month = 28/29 feb). */
function addMonths(date: Date, months: number) {
  const result = new Date(date);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const last = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, last));
  return result;
}

/** The day in Algeria (UTC+1), at noon UTC, so days can be counted without hours. */
function algiersDay(date: Date) {
  const shifted = new Date(date.getTime() + 3_600_000);
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate(), 12));
}

export type MandateState = "active" | "soon" | "today" | "expired";
export type MandateTerm = { start: Date; end: Date; daysLeft: number; state: MandateState };

/** Start (the signing date written in the mandate, or the day it was generated), end and days left. */
export function mandateTerm(doc: { createdAt: Date | string; values?: Record<string, string> }, now = new Date()): MandateTerm {
  const start = parseDay(doc.values?.SIGN_DATE) ?? algiersDay(new Date(doc.createdAt));
  const end = addMonths(start, mandateMonths(doc.values?.MANDATE_DURATION));
  const daysLeft = Math.round((end.getTime() - algiersDay(now).getTime()) / DAY);
  const state: MandateState = daysLeft < 0 ? "expired" : daysLeft === 0 ? "today" : daysLeft <= MANDATE_WARNING_DAYS ? "soon" : "active";
  return { start, end, daysLeft, state };
}

/** « 12-03-2027 », as the dates of the agency's documents. */
export const formatMandateDay = (date: Date) =>
  `${String(date.getUTCDate()).padStart(2, "0")}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${date.getUTCFullYear()}`;

/** « Expire le 12-03-2027 », « Expire dans 3 jours (12-03-2027) », « Expire aujourd’hui », « Expiré le … ». */
export function mandateEndLabel(term: MandateTerm) {
  const day = formatMandateDay(term.end);
  if (term.state === "expired") return `Expiré le ${day}`;
  if (term.state === "today") return "Expire aujourd’hui";
  if (term.state === "soon") return `Expire dans ${term.daysLeft} jour${term.daysLeft > 1 ? "s" : ""} (${day})`;
  return `Expire le ${day}`;
}

/** A newer mandate of the same kind for the same property (or client) renews the older one. */
export const mandateRenewalKey = (doc: { _id: unknown; templateId: string; listing?: unknown; client?: unknown }) =>
  `${doc.templateId}|${doc.listing ? `listing:${String(doc.listing)}` : doc.client ? `client:${String(doc.client)}` : `doc:${String(doc._id)}`}`;

// lib/documents/template-config.ts
import { AGENCY_MODEL_TEMPLATES } from "./agency-model-templates";

export interface TemplateVariable {
  key: string; // Variable name in code
  placeholder: string; // Text to replace in template
  label: string; // Form label
  /** "client" and "listing" are pickers that fill the other fields; everything else is a text field. */
  type: "text" | "client" | "listing";
  required: boolean;
  defaultValue?: string;
  description?: string;
  /** Text printed when the field is left empty (the dotted blank of the original model). */
  blank?: string;
  /** Where the field sits in the form: the property (left), the client (right) or the document itself (below). */
  section?: "property" | "client" | "document";
  /** Filled with today's date by the server; not shown in the form. */
  autoDate?: boolean;
  /** Filled by the system (place, dates, mandate number): not shown in the form. */
  hidden?: boolean;
  /** Typed with a mask and checked: a date JJ-MM-AAAA, or a numeric identity card number. */
  /** freedate: a date that may be in the future (the day a sold property is free of occupants). */
  /** count: a whole number of at least 1 (the keys handed over). */
  format?: "date" | "birthdate" | "freedate" | "cni" | "amount" | "count";
  /** Usual answers offered while typing; any other text is accepted. */
  options?: string[];
  /** Only the listed options are accepted: shown as buttons, nothing is typed. */
  optionsOnly?: boolean;
  /** Today's date (JJ-MM-AAAA) as the starting value; it can be changed. */
  todayDefault?: boolean;
}

export interface DocumentTemplate {
  id: string;
  name: string;
  filename: string;
  description: string;
  category: "attestation" | "contract" | "form" | "receipt" | "visit" | "keys" | "payment";
  variables: TemplateVariable[];
  icon: string;
  /** Mandates get the next number of the agency's mandate register automatically. */
  autoNumber?: boolean;
  /** Written as sentences with their own spaces: the values are printed without spaces around them. */
  sentences?: boolean;
  /** Title of the property column: the mandate's property, the property visited, or what the client looks for. */
  propertyTitle?: string;
}

// Only the agency's own Word models (public/templates) are offered.
export const DOCUMENT_TEMPLATES: DocumentTemplate[] = AGENCY_MODEL_TEMPLATES;

export function getTemplateById(id: string): DocumentTemplate | undefined {
  return DOCUMENT_TEMPLATES.find((t) => t.id === id);
}

export function getAllCategories(): string[] {
  return Array.from(new Set(DOCUMENT_TEMPLATES.map((t) => t.category)));
}

export const CATEGORY_LABELS: Record<string, string> = {
  attestation: "Attestations",
  contract: "Contrats",
  form: "Formulaires",
  receipt: "Reçus",
  visit: "Visites",
  keys: "Clés",
  payment: "Paiements",
};

/** Today's date in Algeria, as printed in the documents (DD/MM/YYYY). */
export function todayForDocuments(date = new Date()): string {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Algiers", day: "2-digit", month: "2-digit", year: "numeric" }).format(date);
}

const daysInMonth = (month: number, year?: number) =>
  month === 2 ? (year === undefined || (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)) ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31;

/** Whether one more digit can still lead to a real date JJ-MM-AAAA (day 01-31, month 01-12, year 19xx/20xx). */
function dateDigitFits(digits: string, digit: string): boolean {
  const d = Number(digit);
  switch (digits.length) {
    case 0: return d <= 3;
    case 1: return digits === "3" ? d <= 1 : digits === "0" ? d >= 1 : true;
    case 2: return d <= 1;
    case 3: {
      const month = Number(digits[2] + digit);
      return month >= 1 && month <= 12 && Number(digits.slice(0, 2)) <= daysInMonth(month);
    }
    case 4: return d === 1 || d === 2;
    case 5: return digits[4] === "1" ? d === 9 : d === 0;
    default: return digits.length < 8;
  }
}

/**
 * Formats what is typed into JJ-MM-AAAA: only digits are kept, a digit that cannot make a real date
 * is ignored, and the dashes appear by themselves ("12" -> "12-", "1203" -> "12-03-").
 * When the person is erasing (the value got shorter), no dash is added, so backspace goes over it.
 */
export function maskDate(value: string, previous = ""): string {
  let digits = "";
  for (const digit of value.replace(/\D/g, "")) if (dateDigitFits(digits, digit)) digits += digit;
  const text = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(Boolean).join("-");
  const erasing = value.length < previous.length;
  return !erasing && (digits.length === 2 || digits.length === 4) ? `${text}-` : text;
}

/** Error message for a value that does not match its field's format, or null when it is valid. */
export function formatError(format: TemplateVariable["format"], value: string): string | null {
  const text = value.trim();
  if (format === "count") return /^\d{1,3}$/.test(text) && Number(text) >= 1 ? null : "Indiquez un nombre de clés (1 ou plus).";
  if (format === "cni") return /^\d+$/.test(text) ? null : "Le N° de la carte d’identité doit contenir uniquement des chiffres.";
  if (format === "date" || format === "birthdate" || format === "freedate") {
    const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(text);
    if (!match) return "Saisissez la date au format JJ-MM-AAAA.";
    const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (month < 1 || month > 12) return "Le mois doit être entre 01 et 12.";
    if (day < 1 || day > 31) return "Le jour doit être entre 01 et 31.";
    if (day > daysInMonth(month, year)) return `Ce mois n’a que ${daysInMonth(month, year)} jours.`;
    if (year < 1900) return "L’année doit être 1900 ou après.";
    if (format !== "freedate" && Date.UTC(year, month - 1, day) > Date.now()) return "La date ne peut pas être dans le futur.";
    // The client signs the document: they must be of age (18 years).
    if (format === "birthdate" && Date.UTC(year + 18, month - 1, day) > Date.now()) return "Le client doit être majeur (18 ans minimum).";
  }
  return null;
}

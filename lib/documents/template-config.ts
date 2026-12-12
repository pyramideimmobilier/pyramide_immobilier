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
  /** Typed with a mask and checked: a date JJ-MM-AAAA, or a national ID card number of 18 digits. */
  format?: "date" | "cni";
}

export interface DocumentTemplate {
  id: string;
  name: string;
  filename: string;
  description: string;
  category: "attestation" | "contract" | "form" | "receipt" | "visit";
  variables: TemplateVariable[];
  icon: string;
  /** Mandates get the next number of the agency's mandate register automatically. */
  autoNumber?: boolean;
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
};

/** Today's date in Algeria, as printed in the documents (DD/MM/YYYY). */
export function todayForDocuments(date = new Date()): string {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Algiers", day: "2-digit", month: "2-digit", year: "numeric" }).format(date);
}

/** Keeps the digits a user typed and inserts the dashes of JJ-MM-AAAA as they type. */
export function maskDate(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(Boolean).join("-");
}

/** Error message for a value that does not match its field's format, or null when it is valid. */
export function formatError(format: TemplateVariable["format"], value: string): string | null {
  const text = value.trim();
  if (format === "cni") return /^\d{18}$/.test(text) ? null : "Le N° de la carte d’identité doit contenir exactement 18 chiffres.";
  if (format === "date") {
    const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(text);
    if (!match) return "Saisissez la date au format JJ-MM-AAAA.";
    const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const date = new Date(Date.UTC(year, month - 1, day));
    const valid = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
    if (!valid || year < 1900 || date.getTime() > Date.now()) return "Cette date n’existe pas ou est dans le futur.";
  }
  return null;
}

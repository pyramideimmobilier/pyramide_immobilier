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
  /** Filled with today's date by the server; shown read-only in the form. */
  autoDate?: boolean;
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

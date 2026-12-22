import type { DocumentTemplate } from "./template-config";
import { propertyDesignation } from "./form-values";

// Reopening the form of a document already generated, filled as it was.

/** What the generation form needs to show a document again. */
export interface DocumentEditData {
  id: string;
  number?: string;
  templateId: string;
  data: Record<string, string>;
  clientId?: string;
  /** The property of each row of the form ("" when its designation was typed by hand). */
  listingRows: string[];
}

export interface RecordedDocument {
  values?: Record<string, string>;
  formData?: { data?: Record<string, string>; listingRows?: string[] };
  listing?: unknown;
  listings?: unknown[];
}

const placeholderKey = (placeholder: string) => placeholder.replace(/\{\{|\}\}/g, "");

/** What was typed in the form. Documents older than `formData` are read back from the values printed. */
export function recordedFormData(template: DocumentTemplate, record: RecordedDocument): Record<string, string> {
  if (record.formData?.data) return { ...record.formData.data };
  const data: Record<string, string> = {};
  for (const variable of template.variables) {
    if (variable.type !== "text") continue;
    const value = record.values?.[placeholderKey(variable.placeholder)]?.trim();
    if (value) data[variable.key] = value;
  }
  // The designation is composed from the type, the area and the floor: when an older text is not, keep it whole.
  if (data.propertyDesignation) {
    const { area, floor } = designationParts(data.propertyDesignation);
    if (propertyDesignation(data.propertyNature ?? "", area, floor) !== data.propertyDesignation) data.propertyNature = data.propertyDesignation;
  }
  return data;
}

export function recordedListingRows(record: RecordedDocument): string[] {
  if (record.formData?.listingRows?.length) return [...record.formData.listingRows];
  const ids = record.listings?.length ? record.listings : record.listing ? [record.listing] : [];
  return ids.map(String);
}

/** « Appartement F3, d’une superficie de 45,5 m², situé au 2ème étage » → area "45.5", floor "2". */
export function designationParts(designation = "", nature = "") {
  const rest = nature && designation.startsWith(nature) ? designation.slice(nature.length) : designation;
  return {
    area: /d’une superficie de (\d+(?:,\d+)?) m²/.exec(rest)?.[1].replace(",", ".") ?? "",
    floor: /situé au rez-de-chaussée/.test(rest) ? "0" : /situé au (\d+)\S* étage/.exec(rest)?.[1] ?? "",
  };
}

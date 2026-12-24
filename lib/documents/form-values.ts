import { floorLabel } from "@/lib/listing-fields";

export type DocumentIdentity = {
  fullName?: string;
  birthDate?: string;
  birthPlace?: string;
  birthAbroad?: boolean;
  commune?: string;
  wilaya?: string;
  idNumber?: string;
  idDate?: string;
  idPlace?: string;
  quality?: string;
};

export function documentClientQuality(templateId: string, clientType?: string) {
  if (["mandat-vente", "mandat-mise-en-location", "reception-cles", "remise-cles"].includes(templateId)) return "Propriétaire";
  if (templateId === "mandat-achat") return "Acheteur";
  if (templateId === "mandat-recherche-location") return "Locataire";
  return ({ BUYER: "Acheteur", SELLER: "Propriétaire", RENTER: "Locataire", INVESTOR: "Investisseur", INTERMEDIARY: "Intermédiaire" } as Record<string, string>)[clientType ?? ""] ?? "Client";
}

export function propertyDesignation(nature: string, area: string, floor: string) {
  const parts = [nature.trim()];
  const surface = area.trim().replace(",", ".");
  if (surface && Number(surface) > 0) parts.push(`d’une superficie de ${surface.replace(".", ",")} m²`);
  if (floor.trim() && Number.isInteger(Number(floor)) && Number(floor) >= 0) {
    parts.push(Number(floor) === 0 ? "situé au rez-de-chaussée" : `situé au ${floorLabel(Number(floor))} étage`);
  }
  return parts.filter(Boolean).join(", ");
}

export function clientDetailsPatch(data: Record<string, unknown>) {
  const text = (key: string) => typeof data[key] === "string" ? (data[key] as string).trim() : "";
  const patch: Record<string, string | boolean> = {};
  for (const [key, path] of Object.entries({
    clientFirstName: "firstName", clientLastName: "lastName", clientAddress: "address",
    clientFullName: "documentIdentity.fullName", clientBirthDate: "documentIdentity.birthDate",
    clientBirthPlace: "documentIdentity.birthPlace", clientCommune: "documentIdentity.commune",
    clientWilaya: "documentIdentity.wilaya", clientIdNumber: "documentIdentity.idNumber",
    clientIdDate: "documentIdentity.idDate", clientIdPlace: "documentIdentity.idPlace",
  })) {
    const value = text(key);
    if (value) patch[path] = value;
  }
  if (data.clientBirthAbroad !== undefined) patch["documentIdentity.birthAbroad"] = data.clientBirthAbroad === "true" || data.clientBirthAbroad === true;
  return patch;
}

const nameWords = (...parts: unknown[]) => parts.filter((part) => typeof part === "string").join(" ")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** A client file with no name yet, or with part of the name typed (« Karim » for « BENALI Karim »): the same person. */
export function nameCompletes(client: { firstName?: string; lastName?: string }, data: Record<string, unknown>) {
  const typed = nameWords(data.clientLastName, data.clientFirstName);
  return typed.length > 0 && nameWords(client.lastName, client.firstName).every((word) => typed.includes(word));
}

export function birthPlaceLabels(xml: string, abroad: boolean) {
  return xml.replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g, (paragraph) => {
    if (!paragraph.includes("CLIENT_COMMUNE") && !paragraph.includes("CLIENT_WILAYA")) return paragraph;
    return paragraph.replace(/(<w:t\b[^>]*>)([\s\S]*?)(<\/w:t>)/g,
      (_, start: string, text: string, end: string) => start + text.replace(/Commune de\s*:\s*\{\{CLIENT_COMMUNE\}\}\s*/g, "").replace(/Wilaya de/g, abroad ? "Pays" : "Wilaya de") + end);
  });
}

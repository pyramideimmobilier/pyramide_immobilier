import { formatPriceAlgeria } from "@/lib/utils";
import type { ListingInput } from "@/lib/validators/listing";
import { filledCount, floorLabel, hasFloor, roomFieldsRule } from "@/lib/listing-fields";

const propertyWording: Record<
  string,
  { titleArticle: string; demonstrative: string; noun: string; agreement: string }
> = {
  Appartement: {
    titleArticle: "Un bel",
    demonstrative: "cet",
    noun: "appartement",
    agreement: "situé",
  },
  Maison: {
    titleArticle: "Une belle",
    demonstrative: "cette",
    noun: "maison",
    agreement: "située",
  },
  Villa: {
    titleArticle: "Une belle",
    demonstrative: "cette",
    noun: "villa",
    agreement: "située",
  },
  Studio: {
    titleArticle: "Un beau",
    demonstrative: "ce",
    noun: "studio",
    agreement: "situé",
  },
  Terrain: {
    titleArticle: "Un beau",
    demonstrative: "ce",
    noun: "terrain",
    agreement: "situé",
  },
  Commercial: {
    titleArticle: "Un beau",
    demonstrative: "ce",
    noun: "local commercial",
    agreement: "situé",
  },
  Duplex: {
    titleArticle: "Un beau",
    demonstrative: "ce",
    noun: "duplex",
    agreement: "situé",
  },
  Hangar: {
    titleArticle: "Un beau",
    demonstrative: "ce",
    noun: "hangar",
    agreement: "situé",
  },
  Penthouse: {
    titleArticle: "Un beau",
    demonstrative: "ce",
    noun: "penthouse",
    agreement: "situé",
  },
  "Local Commercial": {
    titleArticle: "Un beau",
    demonstrative: "ce",
    noun: "local commercial",
    agreement: "situé",
  },
};

type ClosingKind = "home" | "business" | "warehouse" | "land" | "other";

const closingKinds: Record<string, ClosingKind> = {
  Appartement: "home",
  Maison: "home",
  Villa: "home",
  Studio: "home",
  Duplex: "home",
  Penthouse: "home",
  Commercial: "business",
  "Local Commercial": "business",
  Hangar: "warehouse",
  Terrain: "land",
};

/**
 * The closing sentence fits what the property is for: nobody lives in commercial premises, a hangar or on
 * bare land, and a tenant is not making an investment. « Autre » is typed by hand, so it stays neutral.
 */
const closingSentences: Record<ClosingKind, { sale: string; rental: string }> = {
  home: {
    sale: "Une belle opportunité pour une résidence ou un investissement immobilier dans un secteur recherché.",
    rental: "Une belle opportunité pour vous loger dans un secteur recherché.",
  },
  business: {
    sale: "Une belle opportunité pour votre activité commerciale ou un investissement immobilier dans un secteur recherché.",
    rental: "Une belle opportunité pour lancer ou développer votre activité dans un secteur recherché.",
  },
  warehouse: {
    sale: "Une belle opportunité pour votre activité professionnelle, le stockage ou un investissement immobilier.",
    rental: "Une belle opportunité pour votre activité professionnelle ou vos besoins de stockage.",
  },
  land: {
    sale: "Une belle opportunité pour réaliser votre projet ou un investissement immobilier dans un secteur recherché.",
    rental: "Une belle opportunité pour réaliser votre projet dans un secteur recherché.",
  },
  other: {
    sale: "Une belle opportunité à saisir dans un secteur recherché.",
    rental: "Une belle opportunité à saisir dans un secteur recherché.",
  },
};

export function generateSocialPublicationDescription(
  listing: Pick<ListingInput, "status" | "propertyType" | "propertyTypeCustom" | "location" | "features" | "price"> & { priceLabel?: string; referenceCode?: string }
): string {
  const type = listing.propertyTypeCustom || listing.propertyType;
  const wording = propertyWording[type] || {
    titleArticle: "Un beau",
    demonstrative: "ce",
    noun: type.toLowerCase(),
    agreement: "situé",
  };
  // The property form only has Ville and Adresse: the place typed in Adresse is the neighbourhood, as in the title.
  const district = listing.location.district?.trim() || listing.location.address?.trim();
  const city = listing.location.city?.trim();
  const location = [district, city].filter(Boolean).join(" – ");
  const isRental = listing.status === "En Location" || listing.status === "Loué";
  const action = isRental ? "met en location" : "met en vente";
  const closing = closingSentences[closingKinds[listing.propertyType] ?? "other"][isRental ? "rental" : "sale"];
  // Only what is filled, and only what the type has: no rooms for land or commercial premises, no empty line or « 0 ».
  const rooms = roomFieldsRule(listing.propertyType) !== "hidden";
  const roomCount = rooms ? [listing.features.roomCount, listing.features.bedrooms].find(filledCount) : undefined;
  const bathrooms = rooms && filledCount(listing.features.bathrooms) ? listing.features.bathrooms : undefined;
  const layoutNotation = listing.features.layoutNotation ?? "F";
  const roomLabel = roomCount ? ` ${layoutNotation}${roomCount}` : "";
  const title = `${wording.titleArticle} ${wording.noun}${roomLabel} de ${listing.features.area} m² à ${location}`;
  const intro = `Découvrez ${wording.demonstrative} ${wording.noun} d’une superficie de ${listing.features.area} m², ${wording.agreement} à ${location}.`;
  const amenities = [
    listing.features.furnished ? "Meublé" : null,
    listing.features.parking ? "Parking" : null,
    listing.features.balcony ? "Balcon" : null,
    listing.features.garden ? "Jardin" : null,
    listing.features.pool ? "Piscine" : null,
    listing.features.elevator && listing.features.etage === undefined
      ? "Ascenseur"
      : null,
  ].filter(Boolean);
  const details = [
    `Type : ${type}`,
    roomCount ? `Nombre de pièces : ${layoutNotation}${roomCount}` : null,
    bathrooms ? `Salles de bain : ${bathrooms}` : null,
    `Superficie : ${listing.features.area} m²`,
    listing.features.facade ? `Façade : ${listing.features.facade} m` : null,
    listing.features.etage !== undefined && listing.features.etage !== null && hasFloor(listing.propertyType)
      ? `Étage : ${floorLabel(listing.features.etage)}${listing.features.elevator ? " avec ascenseur" : ""}`
      : null,
    listing.features.nombreEtages
      ? `Nombre d’étages : ${listing.features.nombreEtages}`
      : null,
    amenities.length > 0 ? `Commodités : ${amenities.join(", ")}` : null,
    `Localisation : ${location}`,
    listing.price ? `Prix demandé : ${listing.priceLabel || `${formatPriceAlgeria(listing.price)} DA`}` : null,
    listing.referenceCode ? `Référence : ${listing.referenceCode}` : null,
  ].filter(Boolean);

  return [
    `𝗣𝗬𝗥𝗔𝗠𝗜𝗗𝗘 𝗜𝗠𝗠𝗢𝗕𝗜𝗟𝗜𝗘𝗥 ${action}`,
    title,
    intro,
    details.join("\n"),
    closing,
    "Pour plus d’informations ou pour organiser une visite :\n0556 51 00 00 / 0779 07 97 06",
    "PYRAMIDE IMMOBILIER",
  ].join("\n\n");
}

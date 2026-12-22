// Generated from the agency's Word models (public/templates). Each placeholder replaces a
// dotted blank of the original; an empty field prints the original dots again.
import type { DocumentTemplate, TemplateVariable } from "./template-config";

// Dates are typed JJ-MM-AAAA; identity card numbers are numeric.
// Prices are typed in DA; the form shows the same amount in centimes below the field.
const FORMATS: Record<string, TemplateVariable["format"]> = { clientBirthDate: "birthdate", clientIdDate: "date", clientIdNumber: "cni", propertyPrice: "amount", propertyPriceMin: "amount", propertyFreeDate: "freedate", propertyKeysDate: "freedate", propertyKeysCount: "count", paymentAmount: "amount", paymentDate: "date", rentDeposit: "amount" };
// Every document is signed in Oran; mandates always run for 3 months (not asked in the form).
const DEFAULTS: Record<string, string> = { signPlace: "Oran", mandateDuration: "3 mois" };
export const SIGN_PLACE = "Oran";
export const MANDATE_DURATION = "3 mois";
// The rental contract itself always runs for one year (not asked in the form).
export const LEASE_DURATION = "1 an";

const field = (key: string, placeholder: string, label: string, blank: string, extra: Partial<TemplateVariable> = {}): TemplateVariable =>
  ({ key, placeholder: `{{${placeholder}}}`, label, type: "text", required: !extra.hidden && !extra.autoDate, blank, ...extra,
    ...(FORMATS[key] ? { format: FORMATS[key] } : {}), ...(DEFAULTS[key] !== undefined ? { defaultValue: DEFAULTS[key] } : {}) });

// Special clauses of both rental mandates. Without an amount, the deposit is printed as "aucun".
const RENTAL_TERMS: TemplateVariable[] = [
  field("rentAdvance", "RENT_ADVANCE", "Loyer payable d’avance", "", { section: "document", blank: undefined, options: ["6 mois", "1 an"], optionsOnly: true }),
  field("rentDeposit", "RENT_DEPOSIT", "Cautionnement", " aucun", { section: "document", required: false }),
  field("leaseDuration", "LEASE_DURATION", "Durée du contrat de location", "", { section: "document", blank: undefined, hidden: true, defaultValue: LEASE_DURATION }),
  // Optional: without a choice the model's own wording is printed.
  field("leaseRenewal", "LEASE_RENEWAL", "Contrat d’1 an", "renouvelable ou non renouvelable", { section: "document", required: false, options: ["renouvelable", "non renouvelable"], optionsOnly: true }),
];

const MODELS: DocumentTemplate[] = [
  {
    id: "mandat-achat", name: "Mandat d’achat", filename: "MANDAT ACHAT.docx", description: "Mandat d’achat signé par le client acheteur",
    category: "contract", icon: "FileSignature", autoNumber: true,
    variables: [
      { key: "clientPick", placeholder: "{{CLIENT_PICK}}", label: "Client", type: "client", required: false, description: "Choisissez le client pour remplir ses informations" },
      { key: "listingPick", placeholder: "{{LISTING_PICK}}", label: "Bien (facultatif)", type: "listing", required: false, description: "Choisissez le bien pour remplir sa nature, sa localisation et son prix" },
      field("clientLastName", "CLIENT_LASTNAME", "Nom du client", "……………………………….…."),
      field("clientFirstName", "CLIENT_FIRSTNAME", "Prénom du client", "…………...………….……."),
      field("clientPhone", "CLIENT_PHONE", "Téléphone du client", "........................................................"),
      field("clientAddress", "CLIENT_ADDRESS", "Adresse du client", "…………………………………………………………………...……"),
      field("clientBirthDate", "CLIENT_BIRTHDATE", "Date de naissance", "……………………………"),
      field("clientBirthPlace", "CLIENT_BIRTHPLACE", "Lieu de naissance", "………………………...…………….."),
      field("clientCommune", "CLIENT_COMMUNE", "Commune", "……………………………"),
      field("clientWilaya", "CLIENT_WILAYA", "Wilaya", "………………………"),
      field("clientIdNumber", "CLIENT_ID_NUMBER", "N° de la carte d’identité", "………………………….."),
      field("clientIdDate", "CLIENT_ID_DATE", "Carte délivrée le", "……………………………"),
      field("clientIdPlace", "CLIENT_ID_PLACE", "Carte délivrée par", "………………………………."),
      field("clientQuality", "CLIENT_QUALITY", "Agissant en qualité de", "………………………………………………"),
      field("propertyNature", "PROPERTY_NATURE", "Nature du bien", "......................................................................................................................................."),
      field("propertyLocation", "PROPERTY_LOCATION", "Localisation du bien", "....................................................................................................................................."),
      field("propertyDesignation", "PROPERTY_DESIGNATION", "Désignation du bien", "......................................................................................................................................"),
      field("propertyPrice", "PRICE", "Prix maximum", ".................................................................................................................................."),
      field("mandateDuration", "MANDATE_DURATION", "Durée du mandat", ".................", { hidden: true }),
      field("signPlace", "SIGN_PLACE", "Fait à", "..........................", { hidden: true }),
      field("signDate", "SIGN_DATE", "Le (date)", "..............................", { autoDate: true, hidden: true }),
    ],
  },
  {
    id: "mandat-vente", name: "Mandat de vente", filename: "MANDAT VENTE.docx", description: "Mandat de vente signé par le propriétaire vendeur",
    category: "contract", icon: "FileSignature", autoNumber: true,
    variables: [
      { key: "clientPick", placeholder: "{{CLIENT_PICK}}", label: "Client", type: "client", required: false, description: "Choisissez le client pour remplir ses informations" },
      { key: "listingPick", placeholder: "{{LISTING_PICK}}", label: "Bien (facultatif)", type: "listing", required: false, description: "Choisissez le bien pour remplir sa nature, sa localisation et son prix" },
      field("clientLastName", "CLIENT_LASTNAME", "Nom du client", "……………………………….…."),
      field("clientFirstName", "CLIENT_FIRSTNAME", "Prénom du client", "…………...………….……."),
      field("clientPhone", "CLIENT_PHONE", "Téléphone du client", "........................................................"),
      field("clientAddress", "CLIENT_ADDRESS", "Adresse du client", "…………………………………………………………………...……"),
      field("clientBirthDate", "CLIENT_BIRTHDATE", "Date de naissance", "……………………………"),
      field("clientBirthPlace", "CLIENT_BIRTHPLACE", "Lieu de naissance", "………………………...…………….."),
      field("clientCommune", "CLIENT_COMMUNE", "Commune", "……………………………"),
      field("clientWilaya", "CLIENT_WILAYA", "Wilaya", "………………………"),
      field("clientIdNumber", "CLIENT_ID_NUMBER", "N° de la carte d’identité", "………………………….."),
      field("clientIdDate", "CLIENT_ID_DATE", "Carte délivrée le", "……………………………"),
      field("clientIdPlace", "CLIENT_ID_PLACE", "Carte délivrée par", "………………………………."),
      field("clientQuality", "CLIENT_QUALITY", "Agissant en qualité de", "………………………………………………"),
      field("propertyNature", "PROPERTY_NATURE", "Nature du bien", "..........................................."),
      field("propertyLocation", "PROPERTY_LOCATION", "Localisation du bien", "...................................................................................................................................................................................................."),
      field("propertyDesignation", "PROPERTY_DESIGNATION", "Désignation du bien", "...................................................................................................................................."),
      field("propertyPrice", "PRICE", "Prix de la vente", "........................................................."),
      field("propertyPriceMin", "PRICE_MIN", "Prix minimal", "..................................................................", { required: false }),
      // "Jouissance : … les biens vendus seront libres le ……/……/…… de toute occupation"
      field("propertyFreeDate", "FREE_DATE", "Libre de toute occupation le", "......./......../.........", { todayDefault: true }),
      field("mandateDuration", "MANDATE_DURATION", "Durée du mandat", ".................", { hidden: true }),
      field("signPlace", "SIGN_PLACE", "Fait à", "...............................", { hidden: true }),
      field("signDate", "SIGN_DATE", "Le (date)", ".................................", { autoDate: true, hidden: true }),
    ],
  },
  {
    id: "mandat-mise-en-location", name: "Mandat de mise en location", filename: "MANDAT MISE EN LOCATION.docx", description: "Mandat de mise en location d’un bien immobilier",
    category: "contract", icon: "FileSignature", autoNumber: true,
    variables: [
      { key: "clientPick", placeholder: "{{CLIENT_PICK}}", label: "Client", type: "client", required: false, description: "Choisissez le client pour remplir ses informations" },
      { key: "listingPick", placeholder: "{{LISTING_PICK}}", label: "Bien (facultatif)", type: "listing", required: false, description: "Choisissez le bien pour remplir sa nature, sa localisation et son prix" },
      field("clientLastName", "CLIENT_LASTNAME", "Nom du client", "……………………………….…."),
      field("clientFirstName", "CLIENT_FIRSTNAME", "Prénom du client", "…………...………….……."),
      field("clientPhone", "CLIENT_PHONE", "Téléphone du client", "…....................................................."),
      field("clientAddress", "CLIENT_ADDRESS", "Adresse du client", "…………………………………………………………………...……"),
      field("clientBirthDate", "CLIENT_BIRTHDATE", "Date de naissance", "……………………………"),
      field("clientBirthPlace", "CLIENT_BIRTHPLACE", "Lieu de naissance", "………………………...…………….."),
      field("clientCommune", "CLIENT_COMMUNE", "Commune", "……………………………"),
      field("clientWilaya", "CLIENT_WILAYA", "Wilaya", "………………………"),
      field("clientIdNumber", "CLIENT_ID_NUMBER", "N° de la carte d’identité", "………………"),
      field("clientIdDate", "CLIENT_ID_DATE", "Carte délivrée le", "…………………"),
      field("clientIdPlace", "CLIENT_ID_PLACE", "Carte délivrée par", "…………"),
      field("clientQuality", "CLIENT_QUALITY", "Agissant en qualité de", "………………………………………………"),
      field("propertyNature", "PROPERTY_NATURE", "Nature du bien", "..........................................."),
      field("propertyLocation", "PROPERTY_LOCATION", "Localisation du bien", "...................................................................................................................................................................................................."),
      field("propertyDesignation", "PROPERTY_DESIGNATION", "Désignation du bien", "...................................................................................................................................."),
      field("propertyPrice", "PRICE", "Loyer mensuel demandé", "..............................................."),
      ...RENTAL_TERMS,
      field("mandateDuration", "MANDATE_DURATION", "Durée du mandat", ".................", { hidden: true }),
      field("signPlace", "SIGN_PLACE", "Fait à", "..............................", { hidden: true }),
      field("signDate", "SIGN_DATE", "Le (date)", "..................................", { autoDate: true, hidden: true }),
    ],
  },
  {
    id: "mandat-recherche-location", name: "Mandat de recherche de location", filename: "MANDAT RECHERCHE LOCATION.docx", description: "Mandat de recherche d’un bien à louer",
    category: "contract", icon: "FileSignature", autoNumber: true,
    variables: [
      { key: "clientPick", placeholder: "{{CLIENT_PICK}}", label: "Client", type: "client", required: false, description: "Choisissez le client pour remplir ses informations" },
      field("clientLastName", "CLIENT_LASTNAME", "Nom du client", "……………………………….…."),
      field("clientFirstName", "CLIENT_FIRSTNAME", "Prénom du client", "…………...………….……."),
      field("clientPhone", "CLIENT_PHONE", "Téléphone du client", "…"),
      field("clientAddress", "CLIENT_ADDRESS", "Adresse du client", "…………………………………………………………………...……"),
      field("clientBirthDate", "CLIENT_BIRTHDATE", "Date de naissance", "……………………………"),
      field("clientBirthPlace", "CLIENT_BIRTHPLACE", "Lieu de naissance", "………………………...…………….."),
      field("clientCommune", "CLIENT_COMMUNE", "Commune", "……………………………"),
      field("clientWilaya", "CLIENT_WILAYA", "Wilaya", "………………………"),
      field("clientIdNumber", "CLIENT_ID_NUMBER", "N° de la carte d’identité", "………………………….."),
      field("clientIdDate", "CLIENT_ID_DATE", "Carte délivrée le", "……………………………"),
      field("clientIdPlace", "CLIENT_ID_PLACE", "Carte délivrée par", "………………………………."),
      field("clientQuality", "CLIENT_QUALITY", "Agissant en qualité de", "………………………………………………"),
      field("propertyNature", "PROPERTY_NATURE", "Nature du bien", "..........................................."),
      field("propertyLocation", "PROPERTY_LOCATION", "Localisation du bien", "...................................................................................................................................................................................................."),
      field("propertyDesignation", "PROPERTY_DESIGNATION", "Désignation du bien", "...................................................................................................................................."),
      ...RENTAL_TERMS,
      field("mandateDuration", "MANDATE_DURATION", "Durée du mandat", ".................", { hidden: true }),
      field("signPlace", "SIGN_PLACE", "Fait à", "", { hidden: true }),
      field("signDate", "SIGN_DATE", "Le (date)", "", { autoDate: true, hidden: true }),
    ],
  },
  {
    id: "bon-visite", name: "Bon de visite", filename: "BON DE VISITE PYRAMIDE.docx", description: "Bon de visite Pyramide Immobilier signé par le visiteur",
    category: "visit", icon: "Home",
    variables: [
      { key: "clientPick", placeholder: "{{CLIENT_PICK}}", label: "Client", type: "client", required: false, description: "Choisissez le client pour remplir ses informations" },
      field("clientFullName", "CLIENT_FULLNAME", "Nom et prénom du client", "………………................"),
      { key: "listingPick", placeholder: "{{LISTING_PICK}}", label: "Bien (facultatif)", type: "listing", required: false, description: "Choisissez le bien pour remplir sa nature, sa localisation et son prix" },
      field("clientAddress", "CLIENT_ADDRESS", "Adresse du client", "...................................................................................................."),
      field("clientBirthDate", "CLIENT_BIRTHDATE", "Date de naissance", "…………."),
      field("clientBirthPlace", "CLIENT_BIRTHPLACE", "Lieu de naissance", "……………...."),
      field("clientIdNumber", "CLIENT_ID_NUMBER", "N° de la carte d’identité", "…………….."),
      field("clientIdDate", "CLIENT_ID_DATE", "Carte délivrée le", "......................."),
      field("clientIdPlace", "CLIENT_ID_PLACE", "Carte délivrée par", "........................"),
      field("visitDate", "VISIT_DATE", "Date de la visite", "", { autoDate: true, hidden: true }),
      // The table's visitor: the client's name by default, can be changed (another person visiting), not required.
      field("visitVisitor", "VISIT_VISITOR", "Nom et prénom du visiteur", "", { required: false }),
      field("propertyDesignationVisit", "VISIT_DESIGNATION", "Désignation du bien visité", ""),
      // One visit can cover up to 4 properties: rows 2 to 4 of the table (shown in the form only when added).
      ...[2, 3, 4].map((n) => field(`propertyDesignationVisit${n}`, `VISIT_DESIGNATION_${n}`, `Bien visité n° ${n}`, "", { hidden: true })),
      field("mandateNumber", "MANDATE_NUMBER", "N° du mandat visité", "..........", { hidden: true }),
      field("signPlace", "SIGN_PLACE", "Fait à", "..............", { hidden: true }),
      field("signDate", "SIGN_DATE", "Le (date)", ".............", { autoDate: true, hidden: true }),
    ],
  },
  // Keys handed over to the client, or received from them: same frames as the mandates, the Pyramide logo.
  ...(["remise", "reception"] as const).map((kind): DocumentTemplate => {
    const remise = kind === "remise";
    return {
      id: remise ? "remise-cles" : "reception-cles", name: remise ? "Remise des clés" : "Réception des clés",
      filename: remise ? "REMISE DES CLES.docx" : "RECEPTION DES CLES.docx",
      description: remise ? "Remise des clés d’un bien au client" : "Réception des clés d’un bien remises par le client",
      category: "keys", icon: "KeyRound", autoNumber: true,
      variables: [
        { key: "clientPick", placeholder: "{{CLIENT_PICK}}", label: "Client", type: "client", required: false, description: "Choisissez le client pour remplir ses informations" },
        { key: "listingPick", placeholder: "{{LISTING_PICK}}", label: "Bien (facultatif)", type: "listing", required: false, description: "Choisissez le bien pour remplir sa nature et sa localisation" },
        field("clientLastName", "CLIENT_LASTNAME", "Nom du client", "……………………………….…."),
        field("clientFirstName", "CLIENT_FIRSTNAME", "Prénom du client", "…………...………….……."),
        field("clientPhone", "CLIENT_PHONE", "Téléphone du client", "........................................................"),
        field("clientAddress", "CLIENT_ADDRESS", "Adresse du client", "…………………………………………………………………...……"),
        field("clientBirthDate", "CLIENT_BIRTHDATE", "Date de naissance", "……………………………"),
        field("clientBirthPlace", "CLIENT_BIRTHPLACE", "Lieu de naissance", "………………………...…………….."),
        field("clientCommune", "CLIENT_COMMUNE", "Commune", "……………………………"),
        field("clientWilaya", "CLIENT_WILAYA", "Wilaya", "………………………"),
        field("clientIdNumber", "CLIENT_ID_NUMBER", "N° de la carte d’identité", "………………………….."),
        field("clientIdDate", "CLIENT_ID_DATE", "Carte délivrée le", "……………………………"),
        field("clientIdPlace", "CLIENT_ID_PLACE", "Carte délivrée par", "………………………………."),
        field("clientQuality", "CLIENT_QUALITY", "Agissant en qualité de", "………………………………………………"),
        field("propertyNature", "PROPERTY_NATURE", "Nature du bien", "..........................................."),
        field("propertyLocation", "PROPERTY_LOCATION", "Localisation du bien", "....................................................."),
        field("propertyDesignation", "PROPERTY_DESIGNATION", "Désignation du bien", "....................................................."),
        field("propertyKeysDate", "KEYS_DATE", remise ? "Date de remise des clés" : "Date de réception des clés", "......./......../.........", { todayDefault: true }),
        field("propertyKeysCount", "KEYS_COUNT", remise ? "Nombre de clés remises" : "Nombre de clés reçues", "........"),
        field("signPlace", "SIGN_PLACE", "Fait à", "..........................", { hidden: true }),
        field("signDate", "SIGN_DATE", "Le (date)", ".................................", { autoDate: true, hidden: true }),
      ],
    };
  }),
  // A payment received from the client (reservation, deposit…): the conditions are printed for the client to read and sign.
  {
    id: "attestation-versement", name: "Attestation de versement", filename: "ATTESTATION DE VERSEMENT.docx",
    description: "Attestation d’un versement reçu du client (réservation, acompte…)",
    category: "payment", icon: "Banknote", autoNumber: true,
    variables: [
      { key: "clientPick", placeholder: "{{CLIENT_PICK}}", label: "Client", type: "client", required: false, description: "Choisissez le client pour remplir ses informations" },
      { key: "listingPick", placeholder: "{{LISTING_PICK}}", label: "Bien (facultatif)", type: "listing", required: false, description: "Choisissez le bien pour remplir sa nature et sa localisation" },
      field("clientLastName", "CLIENT_LASTNAME", "Nom du client", "……………………………….…."),
      field("clientFirstName", "CLIENT_FIRSTNAME", "Prénom du client", "…………...………….……."),
      field("clientPhone", "CLIENT_PHONE", "Téléphone du client", "........................................................"),
      field("clientAddress", "CLIENT_ADDRESS", "Adresse du client", "…………………………………………………………………...……"),
      field("clientBirthDate", "CLIENT_BIRTHDATE", "Date de naissance", "……………………………"),
      field("clientBirthPlace", "CLIENT_BIRTHPLACE", "Lieu de naissance", "………………………...…………….."),
      field("clientCommune", "CLIENT_COMMUNE", "Commune", "……………………………"),
      field("clientWilaya", "CLIENT_WILAYA", "Wilaya", "………………………"),
      field("clientIdNumber", "CLIENT_ID_NUMBER", "N° de la carte d’identité", "………………………….."),
      field("clientIdDate", "CLIENT_ID_DATE", "Carte délivrée le", "……………………………"),
      field("clientIdPlace", "CLIENT_ID_PLACE", "Carte délivrée par", "………………………………."),
      field("clientQuality", "CLIENT_QUALITY", "Agissant en qualité de", "………………………………………………"),
      field("propertyNature", "PROPERTY_NATURE", "Nature du bien", "..........................................."),
      field("propertyLocation", "PROPERTY_LOCATION", "Localisation du bien", "....................................................."),
      field("propertyDesignation", "PROPERTY_DESIGNATION", "Désignation du bien", "....................................................."),
      field("paymentAmount", "AMOUNT", "Montant versé", "..........................", { section: "property" }),
      // Written in words by the server from the amount.
      field("paymentAmountWords", "AMOUNT_WORDS", "Montant en lettres", "..................................................", { hidden: true }),
      field("paymentDate", "PAYMENT_DATE", "Date du versement", "......./......../.........", { section: "property", todayDefault: true }),
      field("paymentReason", "PAYMENT_REASON", "Motif", "....................", { section: "property", options: ["Réservation du bien", "Acompte", "Avance", "Honoraires"] }),
      field("paymentMode", "PAYMENT_MODE", "Mode de paiement", "....................", { section: "property", options: ["Espèces", "Chèque", "Virement"] }),
      field("signPlace", "SIGN_PLACE", "Fait à", "..........................", { hidden: true }),
      field("signDate", "SIGN_DATE", "Le (date)", ".................................", { autoDate: true, hidden: true }),
    ],
  },
];

// Left column: the property; right column: the client; below: the document itself (duration, place, date).
const PROPERTY_KEYS = new Set(["listingPick", "mandateNumber"]);
const DOCUMENT_KEYS = new Set(["mandateDuration", "signPlace", "signDate", "visitDate"]);
const sectionOf = (key: string): TemplateVariable["section"] =>
  PROPERTY_KEYS.has(key) || key.startsWith("property") ? "property" : DOCUMENT_KEYS.has(key) ? "document" : "client";

const PROPERTY_TITLES: Record<string, string> = {
  "mandat-achat": "Bien recherché",
  "mandat-vente": "Bien à vendre",
  "mandat-mise-en-location": "Bien à louer",
  "mandat-recherche-location": "Bien recherché",
  "bon-visite": "Bien visité",
  "remise-cles": "Bien concerné",
  "reception-cles": "Bien concerné",
  "attestation-versement": "Bien et versement",
};

export const AGENCY_MODEL_TEMPLATES: DocumentTemplate[] = MODELS.map((template) => ({
  ...template,
  propertyTitle: PROPERTY_TITLES[template.id],
  variables: [
    ...template.variables.map((variable) => ({ ...variable, section: variable.section ?? sectionOf(variable.key),
      ...(variable.key === "clientQuality" ? { hidden: true, required: false } : {}),
      ...(variable.key === "clientCommune" && template.variables.some((item) => item.key === "clientBirthPlace") ? { hidden: true, required: false } : {}),
    })),
    ...(template.variables.some((variable) => variable.key === "clientBirthPlace") ? [{ key: "clientBirthAbroad", placeholder: "{{CLIENT_BIRTH_ABROAD}}", label: "Né(e) à l’étranger", type: "text" as const, required: false, hidden: true, section: "client" as const, defaultValue: "false" }] : []),
  ],
}));

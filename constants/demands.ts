/** Demand (a client's search) and client states, shared by the server and the pages. */

export type DemandType = "BUYER" | "RENTER" | "INVESTOR";

/**
 * Where a demand stands. The first five are the working states; WON and
 * ABANDONED close it (deal concluded, or the client gave up this search).
 */
export type DemandStatus =
  | "COLD"
  | "LUKEWARM"
  | "HOT"
  | "IN_NEGOTIATION"
  | "CLOSING"
  | "WON"
  | "ABANDONED";

export const DEMAND_STATUSES: {
  value: DemandStatus;
  label: string;
  /** Badge classes */
  className: string;
  open: boolean;
}[] = [
  { value: "COLD", label: "Froid", className: "border-sky-200 bg-sky-50 text-sky-700", open: true },
  { value: "LUKEWARM", label: "Tiède", className: "border-amber-200 bg-amber-50 text-amber-700", open: true },
  { value: "HOT", label: "Chaud", className: "border-red-200 bg-red-50 text-red-700", open: true },
  { value: "IN_NEGOTIATION", label: "En négociation", className: "border-purple-200 bg-purple-50 text-purple-700", open: true },
  { value: "CLOSING", label: "Closing", className: "border-indigo-200 bg-indigo-50 text-indigo-700", open: true },
  { value: "WON", label: "Conclue", className: "border-emerald-200 bg-emerald-50 text-emerald-700", open: false },
  { value: "ABANDONED", label: "Abandonnée", className: "border-slate-200 bg-slate-50 text-slate-500", open: false },
];

export const DEMAND_STATUS_VALUES = DEMAND_STATUSES.map((s) => s.value);
export const OPEN_DEMAND_STATUSES = DEMAND_STATUSES.filter((s) => s.open).map((s) => s.value);
/** The states an agent sets by hand; negotiation states follow the negotiation. */
export const MANUAL_DEMAND_STATUSES: DemandStatus[] = ["COLD", "LUKEWARM", "HOT"];

/** The negotiations still running, among all negotiation statuses. */
export const OPEN_NEGOTIATION_STATUSES = [
  "PENDING_VERIFICATION",
  "ACTIVE",
  "CLOSING",
  "CLOSING_DEPOSIT",
  "CLOSING_FINALISATION",
];

export const getDemandStatus = (value?: string) =>
  DEMAND_STATUSES.find((s) => s.value === value) ?? DEMAND_STATUSES[0];

export const DEMAND_TYPES: { value: DemandType; label: string }[] = [
  { value: "BUYER", label: "Achat" },
  { value: "RENTER", label: "Location" },
  { value: "INVESTOR", label: "Investissement" },
];
export const getDemandTypeLabel = (value?: string) =>
  DEMAND_TYPES.find((t) => t.value === value)?.label ?? "Demande";

/** Same, short enough for a chip in a list. */
export const getDemandTypeShortLabel = (value?: string) =>
  value === "INVESTOR" ? "Invest." : getDemandTypeLabel(value);

export const isDemandType = (value?: string): value is DemandType =>
  value === "BUYER" || value === "RENTER" || value === "INVESTOR";

/** The client's own state, separate from the state of each demand. */
export type ClientState = "NEW" | "QUALIFIED" | "NOT_RELEVANT" | "ARCHIVED";
export const CLIENT_STATES: { value: ClientState; label: string; className: string }[] = [
  { value: "NEW", label: "Nouveau", className: "border-blue-200 bg-blue-50 text-blue-700" },
  { value: "QUALIFIED", label: "Qualifié", className: "border-green-200 bg-green-50 text-green-700" },
  { value: "NOT_RELEVANT", label: "Non pertinent", className: "border-yellow-200 bg-yellow-50 text-yellow-700" },
  { value: "ARCHIVED", label: "Archivé", className: "border-gray-200 bg-gray-50 text-gray-600" },
];

/** Old qualification values, kept in older records, read as the new client states. */
export function toClientState(value?: string): ClientState {
  if (value === "QUALIFIED" || value === "WARM" || value === "HOT" || value === "COLD") return "QUALIFIED";
  if (value === "NOT_RELEVANT") return "NOT_RELEVANT";
  if (value === "ARCHIVED") return "ARCHIVED";
  return "NEW";
}
export const getClientState = (value?: string) =>
  CLIENT_STATES.find((s) => s.value === toClientState(value))!;

/** A short line for a demand: "Achat · F3 Appartement · Oran · 12 000 000 – 15 000 000 DZD". */
export type DemandSummaryFields = {
  type: string;
  wantedPropertyType?: string;
  wantedLayoutNotation?: "F" | "T";
  rooms?: number;
  roomsMax?: number;
  city?: string;
  preferredLocation?: string;
  budgetMin?: number;
  budgetMax?: number;
  priceCurrency?: string;
};

export function describeDemandProperty(d: DemandSummaryFields): string {
  const notation = d.wantedLayoutNotation ?? "F";
  const rooms = d.rooms
    ? d.roomsMax && d.roomsMax > d.rooms
      ? `${notation}${d.rooms}–${notation}${d.roomsMax}`
      : `${notation}${d.rooms}`
    : "";
  return [rooms, d.wantedPropertyType].filter(Boolean).join(" ") || "Bien non précisé";
}

export function describeDemandBudget(d: DemandSummaryFields): string {
  const fmt = (n: number) => n.toLocaleString("fr-FR");
  const currency = d.priceCurrency ?? "DZD";
  if (d.budgetMin && d.budgetMax) return `${fmt(d.budgetMin)} – ${fmt(d.budgetMax)} ${currency}`;
  if (d.budgetMax) return `Maximum ${fmt(d.budgetMax)} ${currency}`;
  if (d.budgetMin) return `Minimum ${fmt(d.budgetMin)} ${currency}`;
  return "Budget à préciser";
}

/** "Étage 1 à 4", or nothing when the floor does not matter. */
export function describeDemandFloor(d: { floorMin?: number; floorMax?: number }): string {
  if (d.floorMin !== undefined && d.floorMax !== undefined) {
    return d.floorMin === d.floorMax ? `Étage ${d.floorMin}` : `Étage ${d.floorMin} à ${d.floorMax}`;
  }
  if (d.floorMin !== undefined) return `Étage ${d.floorMin} min`;
  if (d.floorMax !== undefined) return `Étage ${d.floorMax} max`;
  return "";
}

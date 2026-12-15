/**
 * Which room fields a property type shows. Never required: in the property form only the surface and the
 * seller's phone are. Left empty, they are not shown in the description nor on the property page.
 * - hidden: land and commercial premises have no rooms or bathrooms at all.
 * - optional: every other type shows them.
 */
export type RoomFieldsRule = "optional" | "hidden";

/** Types written F3 / T3: the notation is shown, never required. */
const LAYOUT_TYPES = ["Appartement", "Studio", "Duplex", "Penthouse"];
/** Land has no floor. */
const NO_FLOOR_TYPES = ["Terrain"];
const NO_ROOMS_TYPES = ["Terrain", "Local Commercial", "Commercial", "Hangar"];

export function roomFieldsRule(propertyType?: string): RoomFieldsRule {
  if (propertyType && NO_ROOMS_TYPES.includes(propertyType)) return "hidden";
  return "optional";
}

export const hasLayoutNotation = (propertyType?: string) => Boolean(propertyType && LAYOUT_TYPES.includes(propertyType));
export const hasFloor = (propertyType?: string) => !(propertyType && NO_FLOOR_TYPES.includes(propertyType));

/** A count worth showing: a number above zero (empty, 0 or not a number means "not filled"). */
export function filledCount(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/** Drops the room fields a type does not have, so a value typed before changing the type is not saved. */
export function withoutHiddenRoomFields<T extends { propertyType: string; features: { bedrooms?: number; roomCount?: number; bathrooms?: number; layoutNotation?: "F" | "T"; etage?: number } }>(data: T): T {
  const rule = roomFieldsRule(data.propertyType);
  const features = { ...data.features };
  if (rule === "hidden") Object.assign(features, { bedrooms: 0, roomCount: undefined, bathrooms: undefined });
  if (!hasLayoutNotation(data.propertyType)) features.layoutNotation = undefined;
  if (!hasFloor(data.propertyType)) features.etage = undefined;
  return { ...data, features };
}

/** « Rez-de-chaussée », « 1er », « 2ème », « 3ème »… for the description and the property page. */
export function floorLabel(etage: number) {
  if (etage === 0) return "Rez-de-chaussée";
  return etage === 1 ? "1er" : `${etage}ème`;
}

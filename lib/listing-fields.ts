/**
 * Which room fields a property type asks for.
 * - required: an apartment always has its number of rooms and bathrooms.
 * - hidden: land and commercial premises have no rooms or bathrooms at all.
 * - optional: a villa, a house, a studio… may have them; left empty they are simply not shown.
 */
export type RoomFieldsRule = "required" | "optional" | "hidden";

const REQUIRED_ROOMS_TYPES = ["Appartement"];
const NO_ROOMS_TYPES = ["Terrain", "Local Commercial", "Commercial", "Hangar"];

export function roomFieldsRule(propertyType?: string): RoomFieldsRule {
  if (propertyType && REQUIRED_ROOMS_TYPES.includes(propertyType)) return "required";
  if (propertyType && NO_ROOMS_TYPES.includes(propertyType)) return "hidden";
  return "optional";
}

/** A count worth showing: a number above zero (empty, 0 or not a number means "not filled"). */
export function filledCount(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/** Drops the room fields a type does not have, so a value typed before changing the type is not saved. */
export function withoutHiddenRoomFields<T extends { propertyType: string; features: { bedrooms?: number; roomCount?: number; bathrooms?: number; layoutNotation?: "F" | "T" } }>(data: T): T {
  const rule = roomFieldsRule(data.propertyType);
  if (rule === "hidden") {
    return { ...data, features: { ...data.features, bedrooms: 0, roomCount: undefined, bathrooms: undefined, layoutNotation: undefined } };
  }
  return data;
}

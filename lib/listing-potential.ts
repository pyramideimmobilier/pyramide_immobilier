export const LISTING_POTENTIAL_OPTIONS = [
  { value: 3, label: "Faible potentiel" },
  { value: 6, label: "Standard" },
  { value: 9, label: "Attractif" },
] as const;

export function getListingPotential(score: number) {
  if (score >= 8) return LISTING_POTENTIAL_OPTIONS[2];
  if (score >= 5) return LISTING_POTENTIAL_OPTIONS[1];
  return LISTING_POTENTIAL_OPTIONS[0];
}

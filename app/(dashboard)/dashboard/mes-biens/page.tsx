import {
  ListingsBrowser,
  type ListingsSectionProps,
} from "@/components/listings/ListingsBrowser";

/** Mes biens: the same table and tabs as Tous les biens, limited to the user's own listings. */
export default async function MesBiensPage({ searchParams }: ListingsSectionProps) {
  return <ListingsBrowser searchParams={searchParams} scope="mine" />;
}

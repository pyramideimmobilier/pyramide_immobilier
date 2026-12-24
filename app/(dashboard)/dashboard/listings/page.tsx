import {
  ListingsBrowser,
  type ListingsSectionProps,
} from "@/components/listings/ListingsBrowser";

export default async function ListingsPage({ searchParams }: ListingsSectionProps) {
  return <ListingsBrowser searchParams={searchParams} scope="agency" />;
}

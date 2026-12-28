import ListingForm from "@/components/forms/listing-form";
import React from "react";
import { fetchClientById } from "@/lib/actions/client.action";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";

const page = async ({ searchParams }: { searchParams: Promise<{ proprietaire?: string }> }) => {
  const { proprietaire } = await searchParams;
  const [user, owner] = await Promise.all([
    getUserBySessionEmail(),
    // Opened from a client: the owner's details are already filled in.
    proprietaire ? fetchClientById(proprietaire) : undefined,
  ]);
  const canManagePublication = user.data?.role === "ADMIN" || user.data?.role === "DEVELOPER";
  return (
    <div>
      <ListingForm client={owner?.data} canManagePublication={canManagePublication} />
    </div>
  );
};

export default page;

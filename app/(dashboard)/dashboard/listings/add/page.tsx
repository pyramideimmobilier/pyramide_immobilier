import ListingForm from "@/components/forms/listing-form";
import React from "react";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";

const page = async () => {
  const user = await getUserBySessionEmail();
  const canManagePublication = user.data?.role === "ADMIN" || user.data?.role === "DEVELOPER";
  return (
    <div>
      <ListingForm canManagePublication={canManagePublication} />
    </div>
  );
};

export default page;

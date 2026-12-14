import { redirect } from "next/navigation";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";
import UserForm from "@/components/users/UserForm";
import ROUTES from "@/constants/routes";

export default async function AddUserPage() {
  const user = await getUserBySessionEmail();
  const role = user.data?.role || "";
  const isAdmin = role === "ADMIN" || role === "MANAGER" || role === "DEVELOPER";

  if (!isAdmin) {
    redirect(ROUTES.DASHBOARD);
  }

  return (
    <main className="space-y-6">
      <UserForm mode="create" />
    </main>
  );
}

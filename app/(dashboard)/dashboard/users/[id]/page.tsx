import { redirect, notFound } from "next/navigation";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";
import { fetchUserById } from "@/lib/actions/users.action";
import UserForm from "@/components/users/UserForm";
import ROUTES from "@/constants/routes";

interface UserDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function UserDetailPage({ params }: UserDetailPageProps) {
  const { id } = await params;
  const currentUser = await getUserBySessionEmail();
  const role = currentUser.data?.role || "";
  const isAdmin = role === "ADMIN" || role === "MANAGER" || role === "DEVELOPER";

  if (!isAdmin) {
    redirect(ROUTES.DASHBOARD);
  }

  const userResult = await fetchUserById(id);

  if (!userResult.success || !userResult.data) {
    notFound();
  }

  return (
    <main className="space-y-6">
      <UserForm user={userResult.data} mode="edit" />
    </main>
  );
}

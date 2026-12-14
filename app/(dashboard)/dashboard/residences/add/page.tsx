import { redirect } from "next/navigation";
import ResidenceForm from "@/components/forms/residence-form";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";
import { fetchListingAssignees } from "@/lib/actions/users.action";
import ROUTES from "@/constants/routes";
import { canUseAssistantOperations, isElevatedRole } from "@/constants/values";

export default async function AddResidencePage() {
  const user = await getUserBySessionEmail();
  if (!user.data || !canUseAssistantOperations(user.data.role)) {
    redirect(ROUTES.DASHBOARD);
  }

  const assistantDraft = !isElevatedRole(user.data.role);
  const assigneesResult = assistantDraft ? undefined : await fetchListingAssignees();

  return (
    <div>
      <ResidenceForm agents={assigneesResult?.data ?? []} assistantDraft={assistantDraft} />
    </div>
  );
}

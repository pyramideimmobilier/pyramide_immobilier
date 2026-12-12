import { Suspense } from "react";
import DocumentTemplatesPage from "./DocumentTemplatePage";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";
import { canSeeDocumentRegister } from "@/constants/values";

export const metadata = {
  title: "Documents | Pyramide",
  description: "Générez vos documents immobiliers automatiquement",
};

export default async function DocumentsPage() {
  const { data: user } = await getUserBySessionEmail();
  return <Suspense><DocumentTemplatesPage canSeeRegister={canSeeDocumentRegister(user?.role)} /></Suspense>;
}

"use client";

import { ArrowLeft } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

/**
 * Dashboard pages that exist, so the fallback never sends to a 404
 * (e.g. /dashboard/residences/[id] has only an edit page).
 */
const PAGES = [
  "/dashboard/agents",
  "/dashboard/clients",
  "/dashboard/clients/:id",
  "/dashboard/documents",
  "/dashboard/follow-ups",
  "/dashboard/listings",
  "/dashboard/listings/:id",
  "/dashboard/negotiations",
  "/dashboard/residences",
  "/dashboard/users",
].map((page) => new RegExp(`^${page.replace(/:id/g, "[^/]+")}$`));

// Set once the user has moved between pages in this tab, so going back stays in the app.
let navigatedInApp = false;
let firstPath: string | null = null;

/** Where "back" goes when there is no earlier page in the app. */
function parentOf(pathname: string, hasAgent: boolean): string | null {
  if (pathname === "/dashboard/agents") return hasAgent ? pathname : null;
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length <= 2) return null;
  for (let i = segments.length - 1; i >= 2; i--) {
    const path = "/" + segments.slice(0, i).join("/");
    if (PAGES.some((page) => page.test(path))) return path;
  }
  return "/dashboard";
}

/** Shown on sub-pages (a fiche, an edit form, an agent's detail): returns to the previous screen. */
export function BackButton() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (firstPath === null) firstPath = pathname;
    else if (pathname !== firstPath) navigatedInApp = true;
  }, [pathname]);

  const parent = parentOf(pathname, searchParams.has("agentId"));
  if (!parent) return null;

  const goBack = () => {
    if (navigatedInApp && window.history.length > 1) router.back();
    else router.push(parent);
  };

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={goBack}
      aria-label="Retour"
      title="Retour"
      className="size-9 shrink-0"
    >
      <ArrowLeft className="size-5" />
    </Button>
  );
}

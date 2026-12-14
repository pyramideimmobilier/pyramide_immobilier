import Link from "next/link";
import { redirect } from "next/navigation";
import { fetchResidences } from "@/lib/actions/residence.action";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";
import { ResidenceTable } from "@/components/residence/ResidenceTable";
import { PaginationControls } from "@/components/PaginationControls";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import ROUTES from "@/constants/routes";
import { isElevatedRole } from "@/constants/values";

const RESIDENCES_PER_PAGE = 15;

export default async function ResidencesDashboardPage({
  searchParams,
}: RouteParams) {
  const user = await getUserBySessionEmail();
  if (!user.data || !isElevatedRole(user.data.role)) {
    redirect(ROUTES.DASHBOARD);
  }

  const params = await searchParams;
  const page = Math.max(1, Number(params.page) || 1);
  const search = params.search?.trim();

  const result = await fetchResidences({
    search,
    page,
    limit: RESIDENCES_PER_PAGE,
  });

  const residences = result.data ?? [];
  const totalPages = Math.ceil((result.total ?? 0) / RESIDENCES_PER_PAGE);

  return (
    <section className="space-y-8">
      <div className="flex justify-end">
        <Button asChild>
          <Link href={ROUTES.RESIDENCE_ADD}>Ajouter une résidence</Link>
        </Button>
      </div>

      <form className="flex max-w-xl gap-2">
        <Input
          name="search"
          defaultValue={search}
          placeholder="Référence, titre ou ville…"
        />
        <Button type="submit" variant="outline">
          Rechercher
        </Button>
      </form>

      {!result.success ? (
        <p className="py-16 text-center text-destructive">
          Impossible de charger les résidences.
        </p>
      ) : residences.length === 0 ? (
        <p className="py-16 text-center text-muted-foreground">
          Aucune résidence trouvée.
        </p>
      ) : (
        <ResidenceTable residences={residences} />
      )}
      <PaginationControls currentPage={page} totalPages={totalPages} />
    </section>
  );
}

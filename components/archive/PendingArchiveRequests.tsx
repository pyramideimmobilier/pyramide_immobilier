import {
  ArchiveRequestItem,
  ArchiveRequestsList,
} from "@/components/negotiations/ArchiveRequestsList";

/** The archive requests the gérant still has to accept or refuse, shown above the archived list. */
export function PendingArchiveRequests({
  requests,
  entityLabel,
}: {
  requests: ArchiveRequestItem[];
  entityLabel: "clients" | "biens";
}) {
  if (requests.length === 0) return null;

  return (
    <section className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/60 p-4 dark:border-amber-900/60 dark:bg-amber-950/20">
      <div>
        <h2 className="text-sm font-semibold">
          Demandes d’archivage en attente ({requests.length})
        </h2>
        <p className="text-sm text-muted-foreground">
          Les agents demandent l’archivage de ces {entityLabel}. Acceptez ou refusez chaque demande.
        </p>
      </div>
      <ArchiveRequestsList requests={requests} />
    </section>
  );
}

/** The small count shown on the Archives tab while requests are waiting. */
export function PendingCountBadge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="ml-2 inline-flex min-w-5 items-center justify-center rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-amber-700">
      {count}
    </span>
  );
}

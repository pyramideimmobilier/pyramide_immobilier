"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { runCleanup, type CleanupDocument } from "@/lib/actions/document-cleanup.action";

/** One-time notice for the gérant: the two documents issued by mistake, to delete with one click. */
export function CleanupNotice({ documents }: { documents: CleanupDocument[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [hidden, setHidden] = useState(false);
  if (hidden || !documents.length) return null;
  const remove = () => start(async () => {
    try {
      const result = await runCleanup();
      if (!result.success) { toast.error(result.error?.message ?? "La suppression a échoué."); return; }
      toast.success(`Les 2 documents sont supprimés. Prochaine réception des clés : ${result.data?.nextNumber}`);
      setHidden(true);
      router.refresh();
    } catch {
      toast.error("La suppression a échoué. Réessayez.");
    }
  });
  return (
    <section aria-label="Documents à supprimer" className="space-y-3 rounded-lg border p-4">
      <p className="font-medium">Supprimer définitivement ces 2 documents du registre ?</p>
      <ul className="space-y-1 text-sm text-muted-foreground">
        {documents.map((item) => <li key={item.id}>{[item.name, item.number, item.clientName, item.date].filter(Boolean).join(" · ")}</li>)}
      </ul>
      <Button variant="destructive" disabled={pending} onClick={remove}>{pending ? "Suppression…" : "Supprimer les 2"}</Button>
    </section>
  );
}

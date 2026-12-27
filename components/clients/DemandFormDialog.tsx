"use client";

import { useState } from "react";

import type { ClientDemand } from "@/lib/actions/demand.action";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { DemandForm } from "./DemandForm";

/** Add a demand to a client, or edit one, from the client's full page. */
export function DemandFormDialog({
  clientId,
  demand,
  trigger,
}: {
  clientId: string;
  demand?: ClientDemand;
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{demand ? "Modifier la demande" : "Nouvelle demande"}</DialogTitle>
          <DialogDescription>
            Ce que le client recherche. Un client peut avoir plusieurs demandes, chacune avec son état.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <DemandForm
            clientId={clientId}
            demand={demand}
            onDone={() => setOpen(false)}
            onCancel={() => setOpen(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

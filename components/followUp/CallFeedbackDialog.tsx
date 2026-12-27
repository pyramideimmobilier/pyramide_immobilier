"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CALL_OUTCOMES, getCallOutcome, type CallOutcome } from "@/constants/calls";
import { logCallFeedback } from "@/lib/actions/followUp.action";
import { cn } from "@/lib/utils";

/** "2026-12-27T10:00" for a datetime-local input, in local time. */
function localDateTime(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function reminderFor(outcome: CallOutcome) {
  const days = getCallOutcome(outcome).reminderDays;
  if (!days) return "";
  const date = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  date.setHours(10, 0, 0, 0);
  return localDateTime(date);
}

/**
 * Shown when the user comes back after calling a client or an owner: the
 * outcome and a note go straight into the suivi, with an optional reminder.
 */
export function CallFeedbackDialog({
  open,
  onOpenChange,
  clientId,
  listingId,
  name,
  channel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientId: string;
  listingId?: string;
  name?: string;
  channel: "CALL" | "WHATSAPP";
}) {
  const router = useRouter();
  const [outcome, setOutcome] = useState<CallOutcome>("REACHED");
  const [note, setNote] = useState("");
  const [reminderAt, setReminderAt] = useState("");
  const [saving, setSaving] = useState(false);

  const choose = (value: CallOutcome) => {
    setOutcome(value);
    setReminderAt(reminderFor(value));
  };

  const save = async () => {
    setSaving(true);
    const result = await logCallFeedback({
      clientId,
      listingId,
      channel,
      outcome,
      note,
      reminderAt: reminderAt ? new Date(reminderAt).toISOString() : undefined,
    });
    setSaving(false);
    if (!result.success) {
      toast.error("Le suivi n’a pas été enregistré", { description: result.error?.message });
      return;
    }
    toast.success("Ajouté au suivi", { description: reminderAt ? "Un rappel est programmé." : undefined });
    setNote("");
    setOutcome("REACHED");
    setReminderAt("");
    onOpenChange(false);
    router.refresh();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{channel === "WHATSAPP" ? "Retour sur le message" : "Retour sur l’appel"}</DialogTitle>
          <DialogDescription>
            {name ? `Comment s’est passé l’échange avec ${name} ? ` : "Comment s’est passé l’échange ? "}
            Il est ajouté au suivi automatiquement.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {CALL_OUTCOMES.map((o) => (
              <button
                key={o.value}
                type="button"
                onClick={() => choose(o.value)}
                className={cn(
                  "min-h-11 rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
                  outcome === o.value ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"
                )}
              >
                {o.label}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            <Label htmlFor="call-note">Note</Label>
            <Textarea
              id="call-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ce qui a été dit, la suite prévue…"
              className="min-h-24"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="call-reminder">Rappel (facultatif)</Label>
            <Input
              id="call-reminder"
              type="datetime-local"
              value={reminderAt}
              onChange={(e) => setReminderAt(e.target.value)}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Plus tard
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Enregistrer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

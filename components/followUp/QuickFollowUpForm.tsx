"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Mail, MessageCircle, NotebookPen, Phone, type LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createFollowUp } from "@/lib/actions/followUp.action";
import { cn } from "@/lib/utils";

type Kind = "NOTE" | "CALL" | "WHATSAPP" | "EMAIL";
const KINDS: { value: Kind; label: string; icon: LucideIcon }[] = [
  { value: "NOTE", label: "Note", icon: NotebookPen },
  { value: "CALL", label: "Appel", icon: Phone },
  { value: "WHATSAPP", label: "WhatsApp", icon: MessageCircle },
  { value: "EMAIL", label: "Email", icon: Mail },
];

/**
 * Add a suivi in one step from the client's page: what happened, and if
 * needed when to come back to it. Without a reminder it is recorded as done.
 */
export function QuickFollowUpForm({ clientId }: { clientId: string }) {
  const router = useRouter();
  const [kind, setKind] = useState<Kind>("NOTE");
  const [note, setNote] = useState("");
  const [reminderAt, setReminderAt] = useState("");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!note.trim()) {
      toast.error("Écrivez ce qui s’est passé ou ce qu’il faut faire.");
      return;
    }
    setSaving(true);
    const result = await createFollowUp({
      client: clientId,
      type: "CUSTOM",
      note: note.trim(),
      ...(kind !== "NOTE" ? { channel: kind } : {}),
      title: reminderAt ? `${KINDS.find((k) => k.value === kind)!.label} à faire` : KINDS.find((k) => k.value === kind)!.label,
      ...(reminderAt ? { reminderAt: new Date(reminderAt) } : {}),
    });
    setSaving(false);
    if (!result.success) {
      toast.error("Le suivi n’a pas été enregistré", { description: result.error?.message });
      return;
    }
    toast.success(reminderAt ? "Rappel programmé" : "Ajouté au suivi");
    setNote("");
    setReminderAt("");
    router.refresh();
  };

  return (
    <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
      <div className="flex flex-wrap gap-1.5">
        {KINDS.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            onClick={() => setKind(value)}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors",
              kind === value ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted"
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>
      <Textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Ce qui s’est passé, ce qui a été convenu…"
        className="min-h-20 bg-background"
      />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          Rappel
          <Input
            type="datetime-local"
            value={reminderAt}
            onChange={(e) => setReminderAt(e.target.value)}
            className="h-9 w-auto bg-background"
          />
        </label>
        <Button onClick={save} disabled={saving} className="sm:ml-auto">
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {reminderAt ? "Programmer" : "Ajouter au suivi"}
        </Button>
      </div>
    </div>
  );
}

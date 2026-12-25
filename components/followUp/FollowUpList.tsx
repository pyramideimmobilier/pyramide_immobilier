"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { format, isToday, isTomorrow } from "date-fns";
import { fr } from "date-fns/locale";
import {
  Building2,
  Check,
  Home,
  Loader2,
  Mail,
  MessageCircle,
  NotebookPen,
  Phone,
  X,
  type LucideIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import ROUTES from "@/constants/routes";
import { cancelFollowUp, markFollowUpDone } from "@/lib/actions/followUp.action";
import { cn } from "@/lib/utils";

const CHANNEL: Record<string, { label: string; icon: LucideIcon }> = {
  CALL: { label: "Appel", icon: Phone },
  WHATSAPP: { label: "WhatsApp", icon: MessageCircle },
  EMAIL: { label: "Email", icon: Mail },
  VISIT: { label: "Visite", icon: Home },
};

type Row = FollowUp & {
  client?: unknown;
  listing?: unknown;
  agent?: unknown;
};

type Populated = { _id?: string; firstName?: string; lastName?: string; referenceCode?: string; title?: string; firstname?: string; lastname?: string };
const asObject = (value: unknown): Populated | undefined =>
  value && typeof value === "object" ? (value as Populated) : undefined;

function when(date?: Date | string) {
  if (!date) return "";
  const d = new Date(date);
  if (isToday(d)) return `Aujourd’hui ${format(d, "HH:mm")}`;
  if (isTomorrow(d)) return `Demain ${format(d, "HH:mm")}`;
  return format(d, "d MMM yyyy · HH:mm", { locale: fr });
}

function group(f: Row): "late" | "todo" | "done" {
  if (f.status === "DONE" || f.status === "CANCELLED") return "done";
  if (f.status === "OVERDUE" || (f.reminderAt && new Date(f.reminderAt) < new Date())) return "late";
  return "todo";
}

const GROUPS = [
  { key: "late", label: "En retard", className: "text-red-700" },
  { key: "todo", label: "À faire", className: "text-foreground" },
  { key: "done", label: "Historique", className: "text-muted-foreground" },
] as const;

/**
 * Suivis as a compact list: late first, then to do, then history. On the
 * Suivis page each row opens the client (or the listing); on a client's page
 * the client is implied.
 */
export function FollowUpList({
  followUps,
  showClient = true,
  showAgent = false,
  emptyText = "Aucun suivi.",
  historyLimit,
}: {
  followUps: FollowUp[];
  showClient?: boolean;
  showAgent?: boolean;
  emptyText?: string;
  /** On a client's page, older history stays folded. */
  historyLimit?: number;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const rows = followUps as Row[];

  if (rows.length === 0) {
    return <p className="py-8 text-center text-sm text-muted-foreground">{emptyText}</p>;
  }

  const close = async (id: string, action: "done" | "cancel") => {
    setBusyId(id);
    const result = action === "done" ? await markFollowUpDone(id) : await cancelFollowUp(id);
    setBusyId(null);
    if (!result?.success) {
      toast.error("Action impossible", { description: result?.error?.message });
      return;
    }
    toast.success(action === "done" ? "Suivi fait" : "Suivi annulé");
    router.refresh();
  };

  const open = (f: Row) => {
    const client = asObject(f.client);
    const listing = asObject(f.listing);
    if (showClient && client?._id && f.context !== "LISTING") router.push(`${ROUTES.CLIENT_DETAIL(client._id)}#suivi`);
    else if (listing?._id) router.push(ROUTES.LISTING_DETAIL_DASHBOARD(listing._id));
  };

  return (
    <div className="space-y-5">
      {GROUPS.map(({ key, label, className }) => {
        let items = rows.filter((f) => group(f) === key);
        if (items.length === 0) return null;
        const hidden = key === "done" && historyLimit && !showAllHistory ? Math.max(0, items.length - historyLimit) : 0;
        if (hidden) items = items.slice(0, historyLimit);
        return (
          <div key={key} className="space-y-2">
            <p className={cn("text-xs font-semibold uppercase tracking-wide", className)}>
              {label} <span className="font-normal text-muted-foreground">({rows.filter((f) => group(f) === key).length})</span>
            </p>
            <ul className="divide-y rounded-lg border">
              {items.map((f) => {
                const channel = f.channel ? CHANNEL[f.channel] : undefined;
                const Icon = channel?.icon ?? NotebookPen;
                const client = asObject(f.client);
                const listing = asObject(f.listing);
                const agent = asObject(f.agent);
                const clickable = (showClient && client?._id) || listing?._id;
                const isOpen = key !== "done";
                const date = isOpen ? f.reminderAt : f.completedAt ?? f.updatedAt ?? f.createdAt;
                return (
                  <li
                    key={f._id}
                    onClick={() => clickable && open(f)}
                    className={cn(
                      "flex items-start gap-3 px-3 py-3",
                      clickable && "cursor-pointer hover:bg-muted/50",
                      key === "late" && "bg-red-50/60 dark:bg-red-950/20",
                      f.status === "CANCELLED" && "opacity-60"
                    )}
                  >
                    <span
                      className={cn(
                        "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                        key === "late" ? "bg-red-100 text-red-700" : key === "todo" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-sm font-medium">{f.title || channel?.label || "Note"}</span>
                        {showClient && client && (
                          <span className="text-sm text-muted-foreground">
                            · {[client.firstName, client.lastName].filter(Boolean).join(" ") || client.referenceCode}
                          </span>
                        )}
                        {f.status === "CANCELLED" && <Badge variant="outline" className="text-[10px]">Annulé</Badge>}
                      </div>
                      {f.note && <p className="line-clamp-2 text-sm text-muted-foreground">{f.note}</p>}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                        {date && <span className={cn(key === "late" && "font-medium text-red-700")}>{when(date)}</span>}
                        {listing && (listing.title || listing.referenceCode) && (
                          <span className="inline-flex items-center gap-1">
                            <Building2 className="h-3 w-3" />
                            {listing.referenceCode ?? listing.title}
                          </span>
                        )}
                        {showAgent && agent && <span>{[agent.firstname, agent.lastname].filter(Boolean).join(" ")}</span>}
                      </div>
                    </div>
                    {isOpen && f._id && (
                      <div className="flex shrink-0 gap-1" onClick={(e) => e.stopPropagation()}>
                        <Button size="sm" variant="outline" className="h-8 gap-1" disabled={busyId === f._id} onClick={() => close(f._id!, "done")}>
                          {busyId === f._id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                          Fait
                        </Button>
                        <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Annuler le suivi" disabled={busyId === f._id} onClick={() => close(f._id!, "cancel")}>
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {hidden > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setShowAllHistory(true)}>
                Voir les {hidden} plus anciens
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}

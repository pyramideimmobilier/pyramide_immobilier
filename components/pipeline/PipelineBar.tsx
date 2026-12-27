"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import ROUTES from "@/constants/routes";
import { cn } from "@/lib/utils";
import {
  Check,
  Clock3,
  Flame,
  Handshake,
  Snowflake,
  Thermometer,
  Trophy,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";

/** Client states first, then the states of their demands. */
const STAGES: { value?: string; label: string; icon: LucideIcon; color: string }[] = [
  { label: "Tous", icon: Users, color: "text-foreground" },
  { value: "NEW", label: "Nouveaux", icon: UserPlus, color: "text-blue-700 dark:text-blue-300" },
  { value: "QUALIFIED", label: "Qualifiés", icon: Check, color: "text-green-700 dark:text-green-300" },
  { value: "COLD", label: "Froid", icon: Snowflake, color: "text-sky-700 dark:text-sky-300" },
  { value: "LUKEWARM", label: "Tiède", icon: Thermometer, color: "text-amber-700 dark:text-amber-300" },
  { value: "HOT", label: "Chaud", icon: Flame, color: "text-red-700 dark:text-red-300" },
  { value: "IN_NEGOTIATION", label: "En négociation", icon: Handshake, color: "text-purple-700 dark:text-purple-300" },
  { value: "CLOSING", label: "Closing", icon: Trophy, color: "text-indigo-700 dark:text-indigo-300" },
];

interface Props {
  counts: { stage: string; count: number }[];
  pendingNegotiationVerificationCount?: number;
}

/** The clients by state: each button filters the list. On a phone the row scrolls sideways. */
export function PipelineBar({
  counts,
  pendingNegotiationVerificationCount = 0,
}: Props) {
  const searchParams = useSearchParams();
  const activeStage = searchParams.get("stage") ?? undefined;
  const countMap = Object.fromEntries(counts.map((c) => [c.stage, c.count]));

  function stageHref(value?: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("page");
    params.delete("qualification");
    params.delete("fiche");
    if (value) params.set("stage", value);
    else params.delete("stage");
    const query = params.toString();
    return `${ROUTES.CLIENTS_DASHBOARD}${query ? `?${query}` : ""}`;
  }

  return (
    <nav
      aria-label="État des clients et des demandes"
      className="-mx-4 flex gap-1.5 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0"
    >
      {STAGES.map(({ value, label, icon: Icon, color }) => {
        const isActive = activeStage === value;
        const pending = value === "IN_NEGOTIATION" ? pendingNegotiationVerificationCount : 0;
        return (
          <Link
            key={label}
            href={stageHref(value)}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "inline-flex h-10 shrink-0 items-center gap-2 rounded-lg border px-3 text-[13px] font-medium transition-colors",
              isActive ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted"
            )}
          >
            <Icon className={cn("size-4", !isActive && color)} aria-hidden="true" />
            {label}
            <span className={cn("text-sm font-bold tabular-nums", !isActive && color)}>
              {countMap[value ?? "TOTAL"] ?? 0}
            </span>
            {pending > 0 && (
              <span
                className="inline-flex items-center gap-0.5 rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] leading-none font-semibold text-amber-700"
                title={`${pending} négociation${pending > 1 ? "s" : ""} en attente de vérification`}
              >
                <Clock3 className="size-3" aria-hidden="true" />
                {pending}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  Flame,
  Handshake,
  House,
  KeyRound,
  Loader2,
  Map as MapIcon,
  MapPin,
  Maximize,
  Snowflake,
  Sofa,
  Store,
  Tag,
  Thermometer,
  TrendingUp,
  Trophy,
  Wallet,
  CircleCheck,
  CircleSlash,
  Layers,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import {
  DEMAND_STATUSES,
  MANUAL_DEMAND_STATUSES,
  describeDemandBudget,
  describeDemandFloor,
  describeDemandProperty,
  getDemandStatus,
  getDemandTypeShortLabel,
  type DemandStatus,
  type DemandSummaryFields,
} from "@/constants/demands";
import { setDemandStatus } from "@/lib/actions/demand.action";
import { cn } from "@/lib/utils";

type DemandFields = DemandSummaryFields & {
  wantedArea?: number;
  wantedAreaMin?: number;
  furnished?: boolean;
  floorMin?: number;
  floorMax?: number;
};

const STATUS_ICONS: Record<DemandStatus, LucideIcon> = {
  COLD: Snowflake,
  LUKEWARM: Thermometer,
  HOT: Flame,
  IN_NEGOTIATION: Handshake,
  CLOSING: Trophy,
  WON: CircleCheck,
  ABANDONED: CircleSlash,
};

const TYPE_CHIPS: Record<string, { icon: LucideIcon; className: string }> = {
  BUYER: { icon: Tag, className: "bg-primary text-primary-foreground" },
  RENTER: { icon: KeyRound, className: "bg-[#efd8c4] text-[#332212] dark:bg-[#5a4330] dark:text-[#f5e7da]" },
  INVESTOR: { icon: TrendingUp, className: "bg-stone-200 text-stone-800 dark:bg-stone-700 dark:text-stone-100" },
};

const budgetClass = "font-semibold text-[#6b4423] dark:text-[#e0c3a5]";

/** Achat, Location or Invest. */
export function DemandTypeChip({ type, className }: { type: string; className?: string }) {
  const { icon: Icon, className: colors } = TYPE_CHIPS[type] ?? TYPE_CHIPS.BUYER;
  return (
    <span
      className={cn(
        "inline-flex h-6 w-22 shrink-0 items-center justify-center gap-1.5 rounded-md text-xs font-semibold",
        colors,
        className
      )}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {getDemandTypeShortLabel(type)}
    </span>
  );
}

export function DemandStatusBadge({ status, className }: { status: string; className?: string }) {
  const s = getDemandStatus(status);
  const Icon = STATUS_ICONS[s.value];
  return (
    <Badge variant="outline" className={cn("h-6 gap-1.5 rounded-full px-2.5 font-semibold", s.className, className)}>
      <Icon aria-hidden="true" />
      {s.label}
    </Badge>
  );
}

/**
 * The state of a demand. Froid, tiède and chaud are chosen here; once in
 * negotiation the state follows the negotiation and is only shown.
 */
export function DemandStatusSelect({
  demand,
  canEdit,
  className,
}: {
  demand: { _id: string; status: DemandStatus };
  canEdit: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const status = getDemandStatus(demand.status);

  if (!canEdit || !MANUAL_DEMAND_STATUSES.includes(demand.status)) {
    return <DemandStatusBadge status={demand.status} />;
  }

  const change = async (next: DemandStatus) => {
    setSaving(true);
    const result = await setDemandStatus(demand._id, next);
    setSaving(false);
    if (!result.success) {
      toast.error("Impossible de changer l’état", { description: result.error?.message });
      return;
    }
    toast.success(`Demande : ${getDemandStatus(next).label}`);
    router.refresh();
  };

  const Icon = saving ? Loader2 : STATUS_ICONS[demand.status];
  return (
    <Select value={demand.status} onValueChange={(value) => change(value as DemandStatus)} disabled={saving}>
      <SelectTrigger
        aria-label="État de la demande"
        className={cn(
          "w-[104px] gap-1.5 rounded-full px-2.5 py-0 text-xs font-semibold shadow-none data-[size=default]:h-8 [&_svg]:!text-current",
          status.className,
          className
        )}
      >
        <span className="flex items-center gap-1.5">
          <Icon className={cn("size-3.5", saving && "animate-spin")} aria-hidden="true" />
          {status.label}
        </span>
      </SelectTrigger>
      <SelectContent>
        {DEMAND_STATUSES.filter((s) => MANUAL_DEMAND_STATUSES.includes(s.value)).map((s) => {
          const OptionIcon = STATUS_ICONS[s.value];
          return (
            <SelectItem key={s.value} value={s.value}>
              <OptionIcon className="size-4" aria-hidden="true" />
              {s.label}
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}

function propertyIcon(type?: string): LucideIcon {
  const value = type?.toLowerCase() ?? "";
  if (/terrain/.test(value)) return MapIcon;
  if (/local|commercial|hangar/.test(value)) return Store;
  if (/villa|maison/.test(value)) return House;
  return Building2;
}

/** One line of a demand: an icon and its text. */
function Fact({ icon: Icon, children, className }: { icon: LucideIcon; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("flex min-w-0 items-start gap-1.5", className)}>
      <Icon className="mt-[0.15em] size-3.5 shrink-0 text-[#8a6a4d] dark:text-[#c9a98a]" aria-hidden="true" />
      <span className="min-w-0 break-words">{children}</span>
    </span>
  );
}

export function DemandProperty({ demand, className }: { demand: DemandFields; className?: string }) {
  return (
    <Fact icon={propertyIcon(demand.wantedPropertyType)} className={cn("text-sm font-semibold", className)}>
      {describeDemandProperty(demand)}
    </Fact>
  );
}

export function DemandBudget({ demand, className }: { demand: DemandFields; className?: string }) {
  return <Fact icon={Wallet} className={cn(budgetClass, className)}>{describeDemandBudget(demand)}</Fact>;
}

export function DemandPlace({ demand, className }: { demand: DemandFields; className?: string }) {
  return (
    <Fact icon={MapPin} className={className}>
      {[demand.city, demand.preferredLocation].filter(Boolean).join(" · ") || "Lieu à préciser"}
    </Fact>
  );
}

/** Surface, furniture and floor: only what the client asked for. */
export function DemandDetails({ demand }: { demand: DemandFields }) {
  const area = demand.wantedArea ?? demand.wantedAreaMin;
  const floor = describeDemandFloor(demand);
  return (
    <>
      {area ? <Fact icon={Maximize}>{area} m² min</Fact> : null}
      {demand.furnished !== undefined && demand.furnished !== null && (
        <Fact icon={Sofa}>{demand.furnished ? "Meublé" : "Non meublé"}</Fact>
      )}
      {floor && <Fact icon={Layers}>{floor}</Fact>}
    </>
  );
}

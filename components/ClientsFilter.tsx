"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Check,
  Flame,
  Handshake,
  Loader2,
  Search,
  Snowflake,
  Thermometer,
  Trophy,
  UserPlus,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CLIENT_STATES } from "@/constants/demands";
import { LEAD_SOURCES } from "@/constants/values";
import { cn } from "@/lib/utils";

type ClientsFilterProps = {
  agents?: User[];
  canFilterByAgent?: boolean;
  /** How many clients or demands in each state; not given when the reader cannot use them. */
  counts?: { stage: string; count: number }[];
  pendingNegotiationVerificationCount?: number;
};

/** A select cannot hold an empty value: this one stands for "no filter". */
const ALL = "__all__";

/** Client states first, then the states of their demands. */
const STAGES: { value: string; label: string; icon: LucideIcon; color: string }[] = [
  { value: ALL, label: "Tous les clients", icon: Users, color: "text-foreground" },
  { value: "NEW", label: "Nouveaux", icon: UserPlus, color: "text-blue-700 dark:text-blue-300" },
  { value: "QUALIFIED", label: "Qualifiés", icon: Check, color: "text-green-700 dark:text-green-300" },
  { value: "COLD", label: "Froid", icon: Snowflake, color: "text-sky-700 dark:text-sky-300" },
  { value: "LUKEWARM", label: "Tiède", icon: Thermometer, color: "text-amber-700 dark:text-amber-300" },
  { value: "HOT", label: "Chaud", icon: Flame, color: "text-red-700 dark:text-red-300" },
  { value: "IN_NEGOTIATION", label: "En négociation", icon: Handshake, color: "text-purple-700 dark:text-purple-300" },
  { value: "CLOSING", label: "Closing", icon: Trophy, color: "text-indigo-700 dark:text-indigo-300" },
];

const DEMAND_TABS = [
  { value: "", label: "Tous" },
  { value: "BUYER", label: "Achat" },
  { value: "RENTER", label: "Location" },
  { value: "INVESTOR", label: "Invest." },
];
/** The other profiles share the same filter as the kind of demand. */
const PROFILES = [
  { value: "SELLER", label: "Propriétaires" },
  { value: "INTERMEDIARY", label: "Courtiers immobiliers" },
];
const PROPERTY_TYPES = [
  "Appartement",
  "Maison",
  "Villa",
  "Studio",
  "Terrain",
  "Commercial",
  "Penthouse",
  "Local Commercial",
];
const CHOICES = ["stage", "agentId", "propertyType", "leadSource", "qualification"];

const choiceClass = "h-10! w-full rounded-lg bg-background text-[13px] shadow-none";

export default function ClientsFilter({
  agents = [],
  canFilterByAgent = false,
  counts,
  pendingNegotiationVerificationCount = 0,
}: ClientsFilterProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState(searchParams.get("search") ?? "");
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
  }, []);

  const value = (key: string) => {
    const current = searchParams.get(key) ?? "";
    return current === "__all__" ? "" : current;
  };
  const type = value("type");
  const isProfile = PROFILES.some((profile) => profile.value === type);
  const hasChoice = isProfile || CHOICES.some((key) => value(key));
  const countOf = (stage: string) =>
    counts?.find((item) => item.stage === (stage === ALL ? "TOTAL" : stage))?.count ?? 0;

  /** Each choice applies at once, on top of the filters already in the address. */
  const apply = (changes: Record<string, string>) => {
    const params = new URLSearchParams(window.location.search);
    for (const [key, next] of Object.entries(changes)) {
      if (next) params.set(key, next);
      else params.delete(key);
    }
    // Both filter on the client's state: the last one chosen counts.
    if (changes.qualification) params.delete("stage");
    if (changes.stage) params.delete("qualification");
    params.delete("page");
    params.delete("fiche");
    startTransition(() => {
      const query = params.toString();
      router.replace(`${window.location.pathname}${query ? `?${query}` : ""}`, { scroll: false });
    });
  };

  const applySearch = (text: string, delay: number) => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => apply({ search: text.trim() }), delay);
  };

  const choice = (key: string, label: string, all: string, options: { value: string; label: string }[], current = value(key)) => (
    <Select value={current || ALL} onValueChange={(next) => apply({ [key]: next === ALL ? "" : next })}>
      <SelectTrigger aria-label={label} className={cn(choiceClass, current && "border-primary font-semibold")}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{all}</SelectItem>
        {options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );

  return (
    <div className="space-y-2 tracking-normal">
    <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
      <div className="relative min-w-0 flex-1">
        {isPending ? (
          <Loader2 className="absolute top-1/2 left-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
        ) : (
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        )}
        <Input
          type="search"
          aria-label="Rechercher un client"
          placeholder="Rechercher par référence, nom, téléphone…"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            applySearch(e.target.value, 400);
          }}
          onKeyDown={(e) => e.key === "Enter" && applySearch(search, 0)}
          className="h-10 rounded-lg bg-background pl-9 shadow-none"
        />
      </div>

        <div className="grid h-10 shrink-0 grid-cols-4 gap-0.5 rounded-lg bg-[#f1ebe6] p-0.5 lg:flex dark:bg-muted" role="group" aria-label="Type de demande">
          {DEMAND_TABS.map((tab) => {
            const isActive = type === tab.value;
            return (
              <button
                key={tab.label}
                type="button"
                aria-pressed={isActive}
                onClick={() => apply({ type: tab.value })}
                className={cn(
                  "rounded-md px-2 text-[13px] font-semibold transition-colors lg:px-3",
                  isActive ? "bg-background shadow-xs" : "hover:bg-background/60"
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

    </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:flex xl:*:min-w-0 xl:*:flex-1">
        {counts && (
          <Select value={value("stage") || ALL} onValueChange={(next) => apply({ stage: next === ALL ? "" : next })}>
            <SelectTrigger aria-label="État des clients et des demandes" className={cn(choiceClass, value("stage") && "border-primary font-semibold")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STAGES.map(({ value: stage, label, icon: Icon, color }) => (
                <SelectItem key={stage} value={stage}>
                  <Icon className={cn("size-4", color)} aria-hidden="true" />
                  {label}
                  <span className={cn("font-bold tabular-nums", color)}>{countOf(stage)}</span>
                  {stage === "IN_NEGOTIATION" && pendingNegotiationVerificationCount > 0 && (
                    <span className="text-xs text-amber-700 dark:text-amber-300">{pendingNegotiationVerificationCount} à vérifier</span>
                  )}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {canFilterByAgent && agents.length > 0 &&
          choice("agentId", "Agent", "Tous les agents", [
            { value: "unassigned", label: "Non attribués" },
            ...agents.map((agent) => ({ value: agent._id, label: `${agent.firstname} ${agent.lastname}` })),
          ])}
        {choice("propertyType", "Type de bien", "Tous les biens", PROPERTY_TYPES.map((t) => ({ value: t, label: t })))}
        {choice("leadSource", "Source", "Toutes les sources", LEAD_SOURCES.map((s) => ({ value: s.value, label: s.label })))}
        {choice(
          "qualification",
          "État du client",
          "État du client",
          CLIENT_STATES.filter((s) => s.value !== "ARCHIVED").map((s) => ({ value: s.value, label: s.label }))
        )}
        {choice("type", "Profil", "Tous les profils", PROFILES, isProfile ? type : "")}
        {hasChoice && (
          <Button
            variant="outline"
            className="h-10 rounded-lg shadow-none xl:flex-none!"
            onClick={() =>
              apply({ ...Object.fromEntries(CHOICES.map((key) => [key, ""])), ...(isProfile ? { type: "" } : {}) })
            }
          >
            <X />
            Effacer
          </Button>
        )}
      </div>
    </div>
  );
}

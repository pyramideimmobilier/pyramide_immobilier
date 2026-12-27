"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, Search, SlidersHorizontal, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CLIENT_STATES } from "@/constants/demands";
import { LEAD_SOURCES } from "@/constants/values";
import { cn } from "@/lib/utils";

type ClientsFilterProps = {
  agents?: User[];
  canFilterByAgent?: boolean;
};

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
const MORE_FILTERS = ["agentId", "propertyType", "leadSource", "qualification"];

export default function ClientsFilter({
  agents = [],
  canFilterByAgent = false,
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
  const moreCount = MORE_FILTERS.filter((key) => value(key)).length + (isProfile ? 1 : 0);

  /** Each choice applies at once, on top of the filters already in the address. */
  const apply = (changes: Record<string, string>) => {
    const params = new URLSearchParams(window.location.search);
    for (const [key, next] of Object.entries(changes)) {
      if (next) params.set(key, next);
      else params.delete(key);
    }
    // Both filter on the client's state: the last one chosen counts.
    if (changes.qualification) params.delete("stage");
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

  const filter = (key: string, label: string, all: string, options: { value: string; label: string }[], current = value(key)) => (
    <div className="space-y-1.5">
      <label htmlFor={`filter-${key}-${label}`} className="text-xs font-medium">{label}</label>
      <NativeSelect id={`filter-${key}-${label}`} value={current} onChange={(e) => apply({ [key]: e.target.value })}>
        <option value="">{all}</option>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </NativeSelect>
    </div>
  );

  return (
    <div className="flex flex-col gap-2 tracking-normal lg:flex-row lg:items-center">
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

      <div className="flex flex-col gap-2 min-[480px]:flex-row">
        <div className="grid h-10 shrink-0 grid-cols-4 gap-0.5 rounded-lg bg-[#f1ebe6] p-0.5 min-[480px]:flex-1 lg:flex lg:flex-none dark:bg-muted" role="group" aria-label="Type de demande">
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

        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" className="h-10 rounded-lg font-semibold shadow-none">
              <SlidersHorizontal />
              Plus de filtres
              {moreCount > 0 && (
                <span className="inline-flex size-5 items-center justify-center rounded-full bg-primary text-[11px] text-primary-foreground">
                  {moreCount}
                </span>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-72 space-y-3 tracking-normal">
            {canFilterByAgent && agents.length > 0 &&
              filter("agentId", "Agent", "Tous les agents", [
                { value: "unassigned", label: "Non attribués" },
                ...agents.map((agent) => ({ value: agent._id, label: `${agent.firstname} ${agent.lastname}` })),
              ])}
            {filter("propertyType", "Type de bien", "Tous les biens", PROPERTY_TYPES.map((t) => ({ value: t, label: t })))}
            {filter("leadSource", "Source", "Toutes les sources", LEAD_SOURCES.map((s) => ({ value: s.value, label: s.label })))}
            {filter(
              "qualification",
              "État du client",
              "Tous les états",
              CLIENT_STATES.filter((s) => s.value !== "ARCHIVED").map((s) => ({ value: s.value, label: s.label }))
            )}
            {filter("type", "Profil", "Tous les profils", PROFILES, isProfile ? type : "")}
            {moreCount > 0 && (
              <Button
                variant="outline"
                className="h-10 w-full rounded-md"
                onClick={() =>
                  apply({
                    ...Object.fromEntries(MORE_FILTERS.map((key) => [key, ""])),
                    ...(isProfile ? { type: "" } : {}),
                  })
                }
              >
                <X />
                Réinitialiser
              </Button>
            )}
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}

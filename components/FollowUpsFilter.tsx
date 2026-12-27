"use client";

import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, X } from "lucide-react";

type FollowUpsFilterProps = {
  agents?: User[];
  canFilterByAgent?: boolean;
  hideTypeChannel?: boolean;
  searchPlaceholder?: string;
};

const TYPE_OPTIONS = [
  { value: "__all__", label: "Tous les types" },
  { value: "COLD", label: "Cold" },
  { value: "WARM", label: "Warm" },
  { value: "HOT", label: "Hot" },
  { value: "CUSTOM", label: "Personnalisé" },
];

const STATUS_OPTIONS = [
  { value: "__all__", label: "Tous les statuts" },
  { value: "PENDING", label: "En attente" },
  { value: "DONE", label: "Terminé" },
  { value: "CANCELLED", label: "Annulé" },
  { value: "OVERDUE", label: "En retard" },
];

const CHANNEL_OPTIONS = [
  { value: "__all__", label: "Tous les canaux" },
  { value: "CALL", label: "Appel" },
  { value: "WHATSAPP", label: "WhatsApp" },
  { value: "EMAIL", label: "Email" },
  { value: "VISIT", label: "Visite" },
];

export default function FollowUpsFilter({
  agents = [],
  canFilterByAgent = false,
  hideTypeChannel = false,
  searchPlaceholder = "Rechercher par code client, nom, téléphone, notes...",
}: FollowUpsFilterProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const [agentId, setAgentId] = useState(searchParams.get("agentId") ?? "");
  const [type, setType] = useState(searchParams.get("type") ?? "");
  const [status, setStatus] = useState(searchParams.get("status") ?? "");
  const [channel, setChannel] = useState(searchParams.get("channel") ?? "");
  const [search, setSearch] = useState(searchParams.get("search") ?? "");

  const hasActiveFilters =
    !!agentId || !!type || !!status || !!channel || !!search;

  const handleApplyFilters = () => {
    const params = new URLSearchParams();
    // Stay on the same tab (clients / annonces) and view (à faire / historique).
    for (const key of ["tab", "view"]) {
      const value = searchParams.get(key);
      if (value) params.set(key, value);
    }

    if (agentId) params.set("agentId", agentId);
    if (type) params.set("type", type);
    if (status) params.set("status", status);
    if (channel) params.set("channel", channel);
    if (search) params.set("search", search);

    startTransition(() => {
      router.replace(`?${params.toString()}`, { scroll: false });
    });
  };

  const handleClearFilters = () => {
    setAgentId("");
    setType("");
    setStatus("");
    setChannel("");
    setSearch("");

    const params = new URLSearchParams();
    for (const key of ["tab", "view"]) {
      const value = searchParams.get(key);
      if (value) params.set(key, value);
    }
    startTransition(() => {
      router.replace(`${window.location.pathname}${params.toString() ? `?${params}` : ""}`, { scroll: false });
    });
  };

  return (
    <div className="space-y-4 rounded-lg border bg-background p-3 sm:p-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap">
        {/* Search input */}
        <div className="min-w-0 sm:col-span-2 lg:flex-1 lg:min-w-[200px]">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder={searchPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleApplyFilters()}
              className="pl-9"
            />
          </div>
        </div>

        {/* Agent filter (admin/manager only) */}
        {canFilterByAgent && agents.length > 0 && (
          <Select value={agentId} onValueChange={setAgentId}>
            <SelectTrigger className="w-full lg:w-[200px]">
              <SelectValue placeholder="Tous les agents" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">Tous les agents</SelectItem>
              {agents.map((agent) => (
                <SelectItem key={agent._id} value={agent._id}>
                  {agent.firstname} {agent.lastname}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {/* Type filter */}
        {!hideTypeChannel && (
          <Select value={type} onValueChange={setType}>
            <SelectTrigger className="w-full lg:w-[160px]">
              <SelectValue placeholder="Type de suivi" />
            </SelectTrigger>
            <SelectContent>
              {TYPE_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {/* Status filter */}
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-full lg:w-[160px]">
            <SelectValue placeholder="Statut" />
          </SelectTrigger>
          <SelectContent>
            {STATUS_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Channel filter */}
        {!hideTypeChannel && (
          <Select value={channel} onValueChange={setChannel}>
            <SelectTrigger className="w-full lg:w-[160px]">
              <SelectValue placeholder="Canal" />
            </SelectTrigger>
            <SelectContent>
              {CHANNEL_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {/* Apply button */}
        <Button onClick={handleApplyFilters} disabled={isPending} className="w-full lg:w-auto">
          Filtrer
        </Button>

        {/* Clear filters */}
        {hasActiveFilters && (
          <Button
            variant="outline"
            onClick={handleClearFilters}
            disabled={isPending}
            className="w-full lg:w-auto"
          >
            <X className="h-4 w-4 mr-2" />
            Réinitialiser
          </Button>
        )}
      </div>
    </div>
  );
}

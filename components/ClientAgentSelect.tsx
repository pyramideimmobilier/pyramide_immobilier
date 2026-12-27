"use client";

import { useEffect, useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { toast } from "sonner";
import { updateClientAssignedAgent } from "@/lib/actions/client.action";
import { UserRound } from "lucide-react";
import { cn } from "@/lib/utils";

const UNASSIGNED_VALUE = "__none__";

type Props = {
  clientId: string;
  agents: User[];
  value?: string | null;
  className?: string;
};

export default function ClientAgentSelect({ clientId, agents, value, className }: Props) {
  const [currentValue, setCurrentValue] = useState(value || UNASSIGNED_VALUE);

  useEffect(() => {
    setCurrentValue(value || UNASSIGNED_VALUE);
  }, [value]);

  const handleChange = async (newValue: string) => {
    const result = await updateClientAssignedAgent(
      clientId,
      newValue === UNASSIGNED_VALUE ? undefined : newValue
    );

    if (!result.success) {
      toast.error("Erreur", {
        description: result.error?.message as string,
      });
      return;
    }

    setCurrentValue(newValue);
    toast.success("Agent mis à jour");
  };

  const selectedAgent = agents.find((agent) => agent._id === currentValue);
  const selectedAgentName = selectedAgent
    ? `${selectedAgent.firstname} ${selectedAgent.lastname}`
    : null;

  return (
    <div className={cn("w-[170px] min-w-0", className)}>
      <Select value={currentValue} onValueChange={handleChange}>
        <SelectTrigger
          aria-label="Agent"
          className={cn(
            "w-full justify-between rounded-md bg-background px-2.5 text-xs font-medium shadow-none",
            !selectedAgent && "border-orange-200 text-orange-700 dark:border-orange-900 dark:text-orange-300"
          )}
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <UserRound className="size-3.5 !text-current" aria-hidden="true" />
            <span className="truncate">{selectedAgentName || "Non attribué"}</span>
          </span>
        </SelectTrigger>
        <SelectContent className="min-w-[180px]">
          <SelectItem
            value={UNASSIGNED_VALUE}
            className={cn(
              currentValue === UNASSIGNED_VALUE &&
                "bg-muted font-medium"
            )}
          >
            <UserRound className="size-4" aria-hidden="true" />
            Non attribué
          </SelectItem>
          {agents.map((agent) => (
            <SelectItem
              key={agent._id}
              value={agent._id}
              className={cn(
                agent._id === currentValue &&
                  "bg-muted font-medium"
              )}
            >
              <UserRound className="size-4" aria-hidden="true" />
              {agent.firstname} {agent.lastname}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

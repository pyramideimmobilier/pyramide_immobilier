"use client";

import { useRouter } from "next/navigation";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import ROUTES from "@/constants/routes";

/** Choosing an agent opens their supervision page, on the same tab. */
export function AgentPicker({
  agents,
  agentId,
  tab,
}: {
  agents: Array<{ _id: string; name: string }>;
  agentId?: string;
  tab?: string;
}) {
  const router = useRouter();
  return (
    <Select
      value={agentId ?? ""}
      onValueChange={(value) =>
        router.push(`${ROUTES.AGENT_SUPERVISION_DETAIL(value)}${tab ? `&tab=${tab}` : ""}`)
      }
    >
      <SelectTrigger className="w-full sm:w-[280px]">
        <SelectValue placeholder="Choisir un agent" />
      </SelectTrigger>
      <SelectContent>
        {agents.map((agent) => (
          <SelectItem key={agent._id} value={agent._id}>
            {agent.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

import { OPEN_DEMAND_STATUSES, type DemandStatus } from "@/constants/demands";

/**
 * Pure rules (no database): how far a demand has gone, and the client
 * summary (pipelineStage, clientTemperature) its demands give.
 */

export const DEMAND_RANK: Record<DemandStatus, number> = {
  ABANDONED: 0,
  WON: 1,
  COLD: 2,
  LUKEWARM: 3,
  HOT: 4,
  IN_NEGOTIATION: 5,
  CLOSING: 6,
};

export function summarizeDemands(statuses: DemandStatus[]): {
  pipelineStage: "LEAD" | "FOLLOW_UP" | "ACTIVE_SEARCH" | "IN_NEGOTIATION" | "CLOSED";
  clientTemperature?: "COLD" | "WARM" | "HOT";
} {
  const open = statuses.filter((s) => OPEN_DEMAND_STATUSES.includes(s));
  if (open.length === 0) {
    return { pipelineStage: statuses.includes("WON") ? "CLOSED" : "LEAD" };
  }
  const top = open.reduce((a, b) => (DEMAND_RANK[b] > DEMAND_RANK[a] ? b : a));
  const temperatures = open.filter((s) => s === "COLD" || s === "LUKEWARM" || s === "HOT");
  const hottest = temperatures.length
    ? temperatures.reduce((a, b) => (DEMAND_RANK[b] > DEMAND_RANK[a] ? b : a))
    : undefined;
  const clientTemperature =
    hottest === "HOT" ? "HOT" : hottest === "LUKEWARM" ? "WARM" : hottest === "COLD" ? "COLD" : undefined;

  if (top === "IN_NEGOTIATION" || top === "CLOSING") return { pipelineStage: "IN_NEGOTIATION", clientTemperature };
  if (top === "COLD") return { pipelineStage: "FOLLOW_UP", clientTemperature };
  return { pipelineStage: "ACTIVE_SEARCH", clientTemperature };
}


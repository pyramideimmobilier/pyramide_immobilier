// A client has several demands, each with its own state; the client's own state is
// Nouveau / Qualifié / Non pertinent / Archivé. The client's stage and temperature are
// a summary of its demands. No database. Run: node --test scripts/test-client-demands.mjs
import path from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const req = createRequire(path.join(root, "package.json"));
const { createJiti } = req("jiti");
const jiti = createJiti(import.meta.url, { alias: { "@": root } });
const { summarizeDemands } = await jiti.import(path.join(root, "lib/demand-summary.ts"));
const demands = await jiti.import(path.join(root, "constants/demands.ts"));
const { demandCriteriaSchema, createDemandSchema } = await jiti.import(path.join(root, "lib/validators/demand.ts"));

test("a client with no open demand is a lead, or closed once a deal is done", () => {
  assert.deepEqual(summarizeDemands([]), { pipelineStage: "LEAD" });
  assert.deepEqual(summarizeDemands(["ABANDONED"]), { pipelineStage: "LEAD" });
  assert.deepEqual(summarizeDemands(["ABANDONED", "WON"]), { pipelineStage: "CLOSED" });
});

test("the most advanced open demand gives the client's stage", () => {
  assert.equal(summarizeDemands(["COLD"]).pipelineStage, "FOLLOW_UP");
  assert.equal(summarizeDemands(["LUKEWARM"]).pipelineStage, "ACTIVE_SEARCH");
  assert.equal(summarizeDemands(["COLD", "HOT"]).pipelineStage, "ACTIVE_SEARCH");
  assert.equal(summarizeDemands(["COLD", "IN_NEGOTIATION"]).pipelineStage, "IN_NEGOTIATION");
  assert.equal(summarizeDemands(["CLOSING", "WON"]).pipelineStage, "IN_NEGOTIATION");
  // A won demand does not close a client still searching.
  assert.equal(summarizeDemands(["WON", "COLD"]).pipelineStage, "FOLLOW_UP");
});

test("the hottest open demand gives the client's temperature", () => {
  assert.equal(summarizeDemands(["COLD"]).clientTemperature, "COLD");
  assert.equal(summarizeDemands(["COLD", "LUKEWARM"]).clientTemperature, "WARM");
  assert.equal(summarizeDemands(["LUKEWARM", "HOT"]).clientTemperature, "HOT");
  assert.equal(summarizeDemands(["COLD", "IN_NEGOTIATION"]).clientTemperature, "COLD");
  assert.equal(summarizeDemands(["IN_NEGOTIATION"]).clientTemperature, undefined);
});

test("older qualification values read as the four client states", () => {
  for (const [value, state] of [
    ["NEW", "NEW"], ["NEUTRAL", "NEW"], ["NO_RESPONSE", "NEW"], [undefined, "NEW"],
    ["QUALIFIED", "QUALIFIED"], ["WARM", "QUALIFIED"], ["HOT", "QUALIFIED"], ["COLD", "QUALIFIED"],
    ["NOT_RELEVANT", "NOT_RELEVANT"], ["ARCHIVED", "ARCHIVED"],
  ]) {
    assert.equal(demands.toClientState(value), state, String(value));
  }
});

test("demand states: five working states, two closing ones; only froid / tiède / chaud are set by hand", () => {
  assert.deepEqual(demands.OPEN_DEMAND_STATUSES, ["COLD", "LUKEWARM", "HOT", "IN_NEGOTIATION", "CLOSING"]);
  assert.deepEqual(demands.MANUAL_DEMAND_STATUSES, ["COLD", "LUKEWARM", "HOT"]);
  assert.deepEqual(demands.DEMAND_STATUSES.map((s) => s.label), ["Froid", "Tiède", "Chaud", "En négociation", "Closing", "Conclue", "Abandonnée"]);
});

test("a demand reads as one short line", () => {
  assert.equal(demands.describeDemandProperty({ type: "BUYER", rooms: 3, wantedPropertyType: "Appartement" }), "F3 Appartement");
  assert.equal(demands.describeDemandProperty({ type: "BUYER", rooms: 3, roomsMax: 4, wantedLayoutNotation: "T" }), "T3–T4");
  assert.equal(demands.describeDemandProperty({ type: "RENTER" }), "Bien non précisé");
  assert.match(demands.describeDemandBudget({ type: "BUYER", budgetMin: 12_000_000, budgetMax: 15_000_000 }), /^12.000.000 – 15.000.000 DZD$/);
  assert.match(demands.describeDemandBudget({ type: "BUYER", budgetMax: 9_000_000, priceCurrency: "EUR" }), /^Maximum 9.000.000 EUR$/);
  assert.equal(demands.describeDemandBudget({ type: "BUYER" }), "Budget à préciser");
  assert.equal(demands.describeDemandFloor({ floorMin: 1, floorMax: 4 }), "Étage 1 à 4");
  assert.equal(demands.describeDemandFloor({ floorMin: 0 }), "Étage 0 min");
  assert.equal(demands.describeDemandFloor({}), "");
});

test("a demand needs a type; criteria are optional and never negative", () => {
  assert.equal(demandCriteriaSchema.safeParse({ type: "BUYER" }).success, true);
  assert.equal(demandCriteriaSchema.safeParse({}).success, false);
  assert.equal(demandCriteriaSchema.safeParse({ type: "SELLER" }).success, false);
  assert.equal(demandCriteriaSchema.safeParse({ type: "RENTER", budgetMax: -1 }).success, false);
  // A new demand can only start in a hand-set state.
  assert.equal(createDemandSchema.safeParse({ type: "BUYER", clientId: "x", status: "HOT" }).success, true);
  assert.equal(createDemandSchema.safeParse({ type: "BUYER", clientId: "x", status: "WON" }).success, false);
});

test("a suivi and a visit can name the demand they are about; older ones have none", async () => {
  const { FollowUpSchema } = await jiti.import(path.join(root, "lib/validators/followUp.ts"));
  const { scheduleVisitSchema } = await jiti.import(path.join(root, "lib/validators/visit.ts"));
  const id = "6b321f56bfd97774489f49a0";
  const followUp = { client: id, type: "CUSTOM", note: "Appelé" };
  const visit = { clientId: id, listingId: id, scheduledAt: new Date() };
  assert.equal(FollowUpSchema.parse({ ...followUp, demand: id }).demand, id);
  assert.equal(scheduleVisitSchema.parse({ ...visit, demandId: id }).demandId, id);
  assert.ok(FollowUpSchema.safeParse(followUp).success && scheduleVisitSchema.safeParse(visit).success);
  assert.ok(!FollowUpSchema.safeParse({ ...followUp, demand: "autre" }).success);
  assert.ok(!scheduleVisitSchema.safeParse({ ...visit, demandId: "autre" }).success);
});

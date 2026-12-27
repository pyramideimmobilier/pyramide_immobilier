// Gives every client looking for a property its first demand, copied from the
// criteria stored on the client, and narrows the client's state to
// Nouveau / Qualifié / Non pertinent / Archivé.
//
//   node scripts/migrate-client-demands.mjs           # dry run: prints what would change
//   node scripts/migrate-client-demands.mjs --apply   # writes
//
// Safe to run again: a client that already has a demand is skipped. Nothing is
// deleted: the criteria stay on the client, and the old state is kept in
// legacyQualificationStatus.
import mongoose from "mongoose";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI manquant");
const apply = process.argv.includes("--apply");

const CRITERIA = [
  "budgetMin", "budgetMax", "priceCurrency", "wantedArea", "wantedAreaMin", "city",
  "wantedPropertyType", "wantedLayoutNotation", "rooms", "roomsMax", "furnished",
  "floorMin", "floorMax", "preferredLocation",
];
const OPEN_NEGOTIATION = ["PENDING_VERIFICATION", "ACTIVE", "CLOSING", "CLOSING_DEPOSIT", "CLOSING_FINALISATION"];

function clientState(value) {
  if (["QUALIFIED", "WARM", "HOT", "COLD"].includes(value)) return "QUALIFIED";
  if (value === "NOT_RELEVANT") return "NOT_RELEVANT";
  if (value === "ARCHIVED") return "ARCHIVED";
  return "NEW";
}

function demandStatus(client, openNegotiation) {
  if (client.pipelineStage === "CLOSED") return "WON";
  if (client.archived) return "ABANDONED";
  if (openNegotiation) {
    return ["CLOSING", "CLOSING_DEPOSIT", "CLOSING_FINALISATION"].includes(openNegotiation.status) ? "CLOSING" : "IN_NEGOTIATION";
  }
  if (client.pipelineStage === "IN_NEGOTIATION") return "IN_NEGOTIATION";
  const temperature = client.clientTemperature ?? client.qualificationStatus;
  // The old "Très chaud" (WARM) and "Chaud" (HOT) both become Chaud.
  if (temperature === "HOT" || temperature === "WARM") return "HOT";
  if (temperature === "COLD") return "COLD";
  if (client.pipelineStage === "ACTIVE_SEARCH") return "HOT";
  return "COLD";
}

// Same database as the app (lib/mongoose.ts).
await mongoose.connect(process.env.MONGODB_URI, { dbName: "Pyramide-Immobilier" });
const db = mongoose.connection;
const clients = db.collection("clients");
const demands = db.collection("demands");
const negotiations = db.collection("negotiations");

const counts = { demands: 0, skipped: 0, states: 0, negotiationsLinked: 0 };
const byStatus = {};

const cursor = clients.find({});
for await (const client of cursor) {
  const newState = clientState(client.qualificationStatus);
  if (client.qualificationStatus !== newState) {
    counts.states += 1;
    if (apply) {
      await clients.updateOne(
        { _id: client._id },
        { $set: { qualificationStatus: newState, legacyQualificationStatus: client.qualificationStatus } }
      );
    }
  }

  if (!["BUYER", "RENTER", "INVESTOR"].includes(client.type) || client.profileKind === "BROKER") continue;
  if (await demands.findOne({ client: client._id }, { projection: { _id: 1 } })) {
    counts.skipped += 1;
    continue;
  }

  const openNegotiations = await negotiations
    .find({ client: client._id, status: { $in: OPEN_NEGOTIATION } })
    .project({ status: 1 })
    .toArray();
  const status = demandStatus(client, openNegotiations[0]);
  byStatus[status] = (byStatus[status] ?? 0) + 1;
  counts.demands += 1;

  const demand = {
    client: client._id,
    agent: client.assignedAgent ?? client.createdBy,
    createdBy: client.createdBy,
    type: client.type,
    status,
    ...Object.fromEntries(CRITERIA.filter((key) => client[key] !== undefined && client[key] !== null && client[key] !== "").map((key) => [key, client[key]])),
    ...(status === "WON" || status === "ABANDONED" ? { closedAt: client.archivedAt ?? client.updatedAt ?? new Date() } : {}),
    migratedFromClient: true,
    createdAt: client.createdAt ?? new Date(),
    updatedAt: new Date(),
  };

  if (apply) {
    const { insertedId } = await demands.insertOne(demand);
    if (openNegotiations.length) {
      const linked = await negotiations.updateMany(
        { _id: { $in: openNegotiations.map((n) => n._id) }, demand: { $exists: false } },
        { $set: { demand: insertedId } }
      );
      counts.negotiationsLinked += linked.modifiedCount;
    }
    // The client's summary now reads from its demand (same rule as lib/demand-summary.ts).
    // Archived clients keep theirs, as the app does.
    if (!client.archived) {
      const pipelineStage =
        status === "WON" ? "CLOSED"
        : status === "ABANDONED" ? "LEAD"
        : status === "IN_NEGOTIATION" || status === "CLOSING" ? "IN_NEGOTIATION"
        : status === "COLD" ? "FOLLOW_UP"
        : "ACTIVE_SEARCH";
      const temperature = status === "HOT" ? "HOT" : status === "COLD" ? "COLD" : undefined;
      await clients.updateOne(
        { _id: client._id },
        temperature
          ? { $set: { pipelineStage, clientTemperature: temperature } }
          : { $set: { pipelineStage }, $unset: { clientTemperature: "" } }
      );
    }
  } else {
    counts.negotiationsLinked += openNegotiations.length;
  }
}

if (apply) {
  await demands.createIndex({ client: 1, status: 1 });
  await demands.createIndex({ agent: 1 });
}

console.log(apply ? "Migration appliquée." : "Simulation (rien n’est écrit). Relancez avec --apply pour appliquer.");
console.log(`Demandes créées : ${counts.demands}`, byStatus);
console.log(`Clients déjà migrés (ignorés) : ${counts.skipped}`);
console.log(`États client simplifiés : ${counts.states}`);
console.log(`Négociations en cours liées à leur demande : ${counts.negotiationsLinked}`);
await mongoose.disconnect();

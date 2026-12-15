// Mandate end dates, the daily in-app alert and the assistant's answer, on the LOCAL database only.
// Test mandates and their notifications are removed at the end. Run: node --test scripts/test-mandate-expiry.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

process.env.MONGODB_URI = "mongodb://127.0.0.1:27029/Pyramide-Immobilier";
const root = fileURLToPath(new URL("..", import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": root } });
const { mandateTerm, mandateEndLabel, formatMandateDay } = await jiti.import("@/lib/mandates");
const { sendMandateExpiryAlerts, answerMandateExpiry, mandateExpiryQuestion, currentMandates } = await jiti.import("@/lib/mandate-expiry");
const mongoose = (await jiti.import("mongoose")).default;
const dbConnect = (await jiti.import("@/lib/mongoose")).default;
await dbConnect();
const db = mongoose.connection.db;

const manager = await db.collection("users").findOne({ role: { $in: ["MANAGER", "ADMIN"] } });
const agent = await db.collection("users").findOne({ role: "AGENT" });
const created = [];
const day = (date) => `${String(date.getUTCDate()).padStart(2, "0")}/${String(date.getUTCMonth() + 1).padStart(2, "0")}/${date.getUTCFullYear()}`;
/** A mandate signed so that it ends in `daysLeft` days (3 months after signing). */
async function mandate(daysLeft, extra = {}) {
  const end = new Date(); end.setUTCHours(12, 0, 0, 0); end.setUTCDate(end.getUTCDate() + daysLeft);
  const start = new Date(end); start.setUTCMonth(start.getUTCMonth() - 3);
  const { insertedId } = await db.collection("generateddocuments").insertOne({
    templateId: "mandat-vente", templateName: "Mandat de vente", filename: "test.docx", file: Buffer.from(""),
    number: `TEST-${daysLeft}-${created.length}`, clientName: "Client Test Mandat", createdBy: agent?._id ?? manager._id, createdByName: "Agent Test",
    values: { SIGN_DATE: ` ${day(start)} `, MANDATE_DURATION: " 3 mois " }, createdAt: new Date(start), updatedAt: new Date(start), ...extra,
  });
  created.push(insertedId);
  return insertedId;
}

test.after(async () => {
  await db.collection("notifications").deleteMany({ "relatedEntity.id": { $in: created } });
  await db.collection("generateddocuments").deleteMany({ _id: { $in: created } });
  await mongoose.disconnect();
});

test("a mandate runs 3 months from its signing date", () => {
  const now = new Date(Date.UTC(2027, 2, 5, 9));
  const term = mandateTerm({ createdAt: "2026-12-12T22:30:00Z", values: { SIGN_DATE: " 12/12/2026 ", MANDATE_DURATION: " 3 mois " } }, now);
  assert.equal(formatMandateDay(term.end), "12-03-2027");
  assert.equal(term.daysLeft, 7);
  assert.equal(mandateEndLabel(term), "Expire dans 7 jours (12-03-2027)");
  assert.equal(mandateEndLabel(mandateTerm({ createdAt: now, values: { SIGN_DATE: "12/12/2026" } }, new Date(Date.UTC(2027, 2, 12, 20)))), "Expire aujourd’hui");
  assert.equal(mandateEndLabel(mandateTerm({ createdAt: now, values: { SIGN_DATE: "12/12/2026" } }, new Date(Date.UTC(2027, 2, 13, 9)))), "Expiré le 12-03-2027");
  assert.equal(mandateEndLabel(mandateTerm({ createdAt: now, values: { SIGN_DATE: "12/12/2026" } }, new Date(Date.UTC(2027, 0, 1)))), "Expire le 12-03-2027");
  // 30 novembre + 3 mois = 28 février; no signing date written: the day it was generated.
  assert.equal(formatMandateDay(mandateTerm({ createdAt: now, values: { SIGN_DATE: "30/11/2026" } }).end), "28-02-2027");
  assert.equal(formatMandateDay(mandateTerm({ createdAt: "2026-12-14T23:30:00Z", values: {} }).end), "15-03-2027");
});

test("the agent and the managers are warned once in the last 7 days and once on the last day", async () => {
  const soon = await mandate(5);
  const last = await mandate(0);
  const far = await mandate(40);
  const first = await sendMandateExpiryAlerts();
  assert.ok(first.sent >= 2, JSON.stringify(first));
  const notes = await db.collection("notifications").find({ "relatedEntity.id": { $in: [soon, last, far] } }).toArray();
  assert.ok(notes.some((note) => String(note.relatedEntity.id) === String(soon) && note.type === "MANDATE_EXPIRING" && /^Expire le \d{2}-\d{2}-\d{4} · Mandat de vente/.test(note.body)));
  assert.ok(notes.some((note) => String(note.relatedEntity.id) === String(last) && note.type === "MANDATE_EXPIRED" && note.title === "Mandat : dernier jour"));
  assert.ok(!notes.some((note) => String(note.relatedEntity.id) === String(far)));
  assert.ok(notes.some((note) => String(note.recipient) === String(manager._id)));
  if (agent) assert.ok(notes.some((note) => String(note.recipient) === String(agent._id) && String(note.relatedEntity.id) === String(soon)));
  const again = await sendMandateExpiryAlerts();
  assert.equal(await db.collection("notifications").countDocuments({ "relatedEntity.id": { $in: [soon, last] } }), notes.length);
  assert.ok(again.sent === 0 || again.sent < first.sent);
});

test("a newer mandate for the same property renews the old one", async () => {
  const listing = new mongoose.Types.ObjectId();
  const old = await mandate(3, { listing });
  const renewed = await mandate(60, { listing, createdAt: new Date() });
  const ids = (await currentMandates()).map((row) => row.id);
  assert.ok(ids.includes(String(renewed)) && !ids.includes(String(old)));
});

test("the assistant lists the mandates ending soon, in French and darija", async () => {
  for (const phrase of ["mandats qui expirent bientôt", "quels mandats arrivent à échéance ?", "chkoun l mandats li qrab ykamlou", "les mandats à renouveler"]) {
    assert.equal(mandateExpiryQuestion(phrase), true, phrase);
  }
  for (const phrase of ["génère un mandat de vente", "fais un mandat de recherche location pour BUY-00001", "combien de biens publiés"]) {
    assert.equal(mandateExpiryQuestion(phrase), false, phrase);
  }
  await mandate(2);
  const fr = await answerMandateExpiry({ role: "ADMIN", userId: String(manager._id) });
  assert.match(fr.answer, /^Mandats qui expirent dans les 30 prochains jours : \d+/);
  assert.match(fr.answer, /Mandat de vente · N° TEST-2-\d+ · Client Test Mandat · Expire dans 2 jours/);
  const darija = await answerMandateExpiry({ role: "ADMIN", userId: String(manager._id) }, true);
  assert.match(darija.answer, /^Mandats li qrab ykamlou \(30 youm\)/);
  // An agent only sees the mandates they generated.
  const other = await answerMandateExpiry({ role: "AGENT", userId: String(new mongoose.Types.ObjectId()) });
  assert.equal(other.answer, "Aucun mandat n’expire dans les 30 prochains jours.");
});

// « ajoute dans le suivi de … que j'ai proposé V-… » on the LOCAL database, without the model:
// a DONE suivi entry linked to the property, the client taken from the message or from the conversation.
// A fake client (+12025550190) is created and removed with its suivis. No email or SMS.
// Run: node --test scripts/test-assistant-followup-add.mjs
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
process.env.MONGODB_URI = "mongodb://127.0.0.1:27029/Pyramide-Immobilier";
const req = createRequire(path.join(root, "package.json"));
const ts = req("typescript");
const mongoose = req("mongoose");
await mongoose.connect(process.env.MONGODB_URI);
const db = mongoose.connection.db;
const manager = await db.collection("users").findOne({ role: "MANAGER" });
const loaded = new Map();
// The model must never be called here.
const user = { data: { ...manager, _id: String(manager._id) } };
const quiet = { default: console, logger: console };
const errors = { default: (error) => ({ success: false, error: { message: String(error?.message ?? error) } }) };
const mocks = {
  "@/lib/assistant-model": { askModel: async () => { throw new Error("model called"); }, AssistantUnavailable: class extends Error {}, retryWhen: () => "" },
  "next/cache": { revalidatePath: () => {} },
  "../getUserBySessionEmail": { getUserBySessionEmail: async () => user }, "@/lib/getUserBySessionEmail": { getUserBySessionEmail: async () => user },
  "../notifications/notify": { notify: async () => {}, notifyManagers: async () => {} }, "@/lib/notifications/notify": { notify: async () => {}, notifyManagers: async () => {} },
  "@/lib/googleCalendar/syncService": new Proxy({}, { get: () => async () => ({ success: true }) }),
  "../mongoose": { default: async () => mongoose }, "@/lib/mongoose": { default: async () => mongoose },
  "@/lib/handlers/error": errors, "../handlers/error": errors, "../logger": quiet, "@/lib/logger": quiet,
};
function load(file) {
  if (loaded.has(file)) return loaded.get(file).exports;
  const mod = { exports: {} }; loaded.set(file, mod);
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const local = (id) => {
    if (mocks[id]) return { __esModule: true, ...mocks[id] };
    const resolve = (base) => [".ts", ".tsx", "/index.ts"].map((ext) => base + ext).find((candidate) => fs.existsSync(candidate));
    if (id.startsWith("@/")) { const found = resolve(path.join(root, id.slice(2))); if (found) return load(found); }
    if (id.startsWith(".")) { const found = resolve(path.resolve(path.dirname(file), id)); if (found) return load(found); }
    return req(id);
  };
  new Function("require", "module", "exports", code)(local, mod, mod.exports);
  return mod.exports;
}
const { answerAgencyQuestion } = load(path.join(root, "lib/assistant-agency.ts"));
const { Client } = load(path.join(root, "models/index.ts"));
const scope = { role: "MANAGER", userId: String(manager._id) };
const listing = await db.collection("listings").findOne({ referenceCode: /^V-\d+$/ }, { sort: { referenceCode: -1 } });
assert.ok(listing, "no V- property in the local database");
const phone = "+12025550190";
const cleanup = async () => {
  const ids = (await db.collection("clients").find({ phone }).project({ _id: 1 }).toArray()).map((client) => client._id);
  await db.collection("followups").deleteMany({ client: { $in: ids } });
  await db.collection("clients").deleteMany({ _id: { $in: ids } });
};
await cleanup();
const client = await Client.create({ firstName: "Test", lastName: "Suivi", phone, type: "BUYER", assignedAgent: manager._id, createdBy: manager._id });
const clientId = String(client._id);
const entries = () => db.collection("followups").find({ client: client._id }).toArray();
const ref = listing.referenceCode;
const lower = ref.toLowerCase();

test.after(async () => { await cleanup(); await mongoose.disconnect(); });

test("phone in the message: entry added, linked to the property (reference in lower case)", async () => {
  const result = await answerAgencyQuestion(`ajoute dans le suivi de ${phone} que j ai proposer ${lower}`, [], scope);
  assert.equal(result.answer, `Ajouté au suivi de Test Suivi : bien ${ref} proposé`);
  const rows = await entries();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, `Bien ${ref} proposé`);
  assert.equal(rows[0].status, "DONE");
  assert.equal(String(rows[0].listing), String(listing._id));
  assert.ok(result.records.some((record) => record.href === `/dashboard/listings/${listing._id}`));
});
test("sent twice: written once", async () => {
  await answerAgencyQuestion(`ajoute dans le suivi de ${phone} que j ai proposer ${lower}`, [], scope);
  assert.equal((await entries()).length, 1);
});
test("no client in the message: the client of the previous card", async () => {
  await db.collection("followups").deleteMany({ client: client._id });
  const result = await answerAgencyQuestion(`ajoute dans le suivi que j ai proposer ${lower}`, [], scope, clientId, { clientId, pending: false });
  assert.match(result.answer, /^Ajouté au suivi de Test Suivi/);
  assert.equal((await entries()).length, 1);
});
test("darija, property of the proposal card", async () => {
  await db.collection("followups").deleteMany({ client: client._id });
  const result = await answerAgencyQuestion("zid f suivi bli b3atlo l bien f whatsapp", [], scope, clientId, { clientId, listingId: String(listing._id), pending: false });
  assert.equal(result.answer, `Tzad f suivi ta3 Test Suivi : bien ${ref} proposé`);
  const rows = await entries();
  assert.equal(rows[0].channel, "WHATSAPP");
});
test("no client anywhere: one short question, nothing written", async () => {
  const before = await db.collection("followups").countDocuments();
  const result = await answerAgencyQuestion(`ajoute dans le suivi que j ai proposer ${lower}`, [], scope);
  assert.equal(result.answer, "Pour quel client ? Donnez son nom, sa référence ou son numéro.");
  assert.equal(await db.collection("followups").countDocuments(), before);
});
test("unknown property: nothing written", async () => {
  await db.collection("followups").deleteMany({ client: client._id });
  const result = await answerAgencyQuestion(`ajoute dans le suivi de ${phone} que j ai proposer V-9999999`, [], scope);
  assert.match(result.answer, /introuvable/);
  assert.equal((await entries()).length, 0);
});

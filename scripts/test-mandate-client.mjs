// A mandate gives its client's name to the client file (seen on the property too), on a throw-away LOCAL database.
// Run: DOCUMENT_TEST_MONGODB_URI=mongodb://127.0.0.1:27032 node --test scripts/test-mandate-client.mjs
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

const root = process.cwd(), req = createRequire(path.join(root, "package.json"));
const ts = req("typescript"), mongoose = req("mongoose");
const uri = process.env.DOCUMENT_TEST_MONGODB_URI;
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(uri ?? "")) throw new Error("DOCUMENT_TEST_MONGODB_URI doit désigner MongoDB local.");
await mongoose.connect(uri, { dbName: "mandate_client_test_" + randomUUID().replaceAll("-", "").slice(0, 16) });

const id = () => new mongoose.Types.ObjectId();
const manager = { _id: String(id()), role: "ADMIN", firstname: "Gérant", lastname: "Test" };
const agent = { _id: String(id()), role: "AGENT", firstname: "Agent", lastname: "Test" };
let user = manager;
const cache = new Map();
const mocks = {
  "@/lib/mongoose": { __esModule: true, default: async () => mongoose },
  "@/lib/getUserBySessionEmail": { getUserBySessionEmail: async () => ({ success: true, data: user }) },
  "@/lib/handlers/error": { __esModule: true, default: (error) => { throw error; } },
  "next/cache": { revalidatePath: () => {} },
};
function load(file) {
  if (cache.has(file)) return cache.get(file).exports;
  const mod = { exports: {} }; cache.set(file, mod);
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const resolve = (base) => [".ts", "/index.ts"].map((end) => base + end).find((name) => fs.existsSync(name));
  new Function("require", "module", "exports", code)((name) => mocks[name] ?? (name.startsWith("@/") ? load(resolve(path.join(root, name.slice(2)))) : name.startsWith(".") ? load(resolve(path.resolve(path.dirname(file), name))) : req(name)), mod, mod.exports);
  return mod.exports;
}
const model = (name) => load(path.join(root, `models/${name}.model.ts`)).default;
const GeneratedDocument = model("generatedDocument"), Client = model("client"), Listing = model("listing");
const DocumentCounter = mongoose.model("DocumentCounter", new mongoose.Schema({ _id: String, sequence: Number }));
mocks["@/models"] = { GeneratedDocument, DocumentCounter, Client, Listing, Visit: {} };
const { generateDocument } = load(path.join(root, "lib/actions/document.action.ts"));

let next = 100;
const newClient = (names = {}, assignedAgent = agent._id) => {
  const phone = `+213555000${next++}`;
  return Client.create({ type: "SELLER", referenceCode: `SEL-${next}`, phone, phoneKeys: [phone.slice(1)], createdBy: manager._id, assignedAgent, ...names });
};
const newListing = (sellerClient) => Listing.create({ description: "Test", status: "En Vente", propertyType: "Appartement", location: { city: "Oran" }, features: { area: 90 }, agent: agent._id, sellerClient });
const data = (more = {}) => ({
  clientLastName: "BENALI", clientFirstName: "Karim", clientPhone: "0770 00 00 01", clientAddress: "Oran", clientBirthDate: "12-03-1980",
  clientBirthPlace: "Oran", clientWilaya: "Oran", clientIdNumber: "0123", clientIdDate: "12-03-2020", clientIdPlace: "Oran", propertyNature: "Appartement F3",
  propertyLocation: "Oran", propertyDesignation: "Appartement F3", propertyPrice: "20 000 000 DA", propertyFreeDate: "12-03-2027", ...more,
});
const generate = async (more = {}, fields = {}) => {
  const result = await generateDocument({ templateId: "mandat-vente", data: data(fields), ...more });
  assert.equal(result.success, true, result.error?.message);
  return { result: result.data, record: await GeneratedDocument.findById(result.data.documentId).lean() };
};
const names = async (client) => { const c = await Client.findById(client._id).lean(); return [c.lastName, c.firstName]; };

await test("the owner of the chosen property receives the name typed", async () => {
  const owner = await newClient(), listing = await newListing(owner._id);
  const { record, result } = await generate({ listingId: String(listing._id) });
  assert.deepEqual(await names(owner), ["BENALI", "Karim"]);
  assert.equal(String(record.client), String(owner._id));
  assert.equal(result.clientUpdated, true);
});
await test("without a property, the phone typed finds the client file, whatever its spacing", async () => {
  const owner = await newClient({ firstName: "karim" });
  const local = owner.phone.replace("+213", "0").replace(/(\d{4})(\d{2})(\d{2})(\d{2})/, "$1 $2 $3 $4");
  const { record } = await generate({}, { clientPhone: `${local} / 0661 00 00 00` });
  assert.deepEqual(await names(owner), ["BENALI", "Karim"]);
  assert.equal(String(record.client), String(owner._id));
});
await test("a client file under another name is left alone", async () => {
  const owner = await newClient({ lastName: "HADJ", firstName: "Samira" }), listing = await newListing(owner._id);
  for (const fields of [{}, { clientPhone: owner.phone }]) {
    const { record } = await generate({ listingId: String(listing._id) }, fields);
    assert.deepEqual(await names(owner), ["HADJ", "Samira"]);
    assert.equal(record.client, undefined);
    assert.equal(record.clientName.trim().split(/\s+/).join(" "), "BENALI Karim");
  }
});
await test("a search mandate never names the owner of a property", async () => {
  const owner = await newClient(), listing = await newListing(owner._id);
  await generate({ templateId: "mandat-achat", listingId: String(listing._id) });
  assert.deepEqual(await names(owner), [undefined, undefined]);
});
await test("an agent never changes a colleague's client", async () => {
  const owner = await newClient({}, null), listing = await newListing(owner._id);
  user = agent;
  try { await generate({ listingId: String(listing._id) }); } finally { user = manager; }
  assert.deepEqual(await names(owner), [undefined, undefined]);
});
await test("saving an older mandate again gives only the name", async () => {
  const owner = await newClient({ address: "Nouvelle adresse" }), listing = await newListing(owner._id);
  const { record } = await generate({ listingId: String(listing._id) });
  await GeneratedDocument.updateOne({ _id: record._id }, { $unset: { client: 1 } });
  await Client.updateOne({ _id: owner._id }, { $set: { address: "Nouvelle adresse" }, $unset: { firstName: 1, lastName: 1 } });
  await generate({ listingId: String(listing._id), documentId: String(record._id) });
  assert.deepEqual(await names(owner), ["BENALI", "Karim"]);
  assert.equal((await Client.findById(owner._id).lean()).address, "Nouvelle adresse");
});

await mongoose.connection.dropDatabase();
await mongoose.disconnect();

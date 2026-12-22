// Correcting a document and adding its signed page, on a throw-away LOCAL database.
// Run: DOCUMENT_TEST_MONGODB_URI=mongodb://127.0.0.1:27032 node --test scripts/test-document-edit.mjs
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

const root = process.cwd(), req = createRequire(path.join(root, "package.json"));
const ts = req("typescript"), mongoose = req("mongoose"), PizZip = req("pizzip");
const uri = process.env.DOCUMENT_TEST_MONGODB_URI;
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(uri ?? "")) throw new Error("DOCUMENT_TEST_MONGODB_URI doit désigner MongoDB local.");
await mongoose.connect(uri, { dbName: "document_edit_test_" + randomUUID().replaceAll("-", "") });

const id = () => String(new mongoose.Types.ObjectId());
const agent = { _id: id(), role: "AGENT", firstname: "Agent", lastname: "Test" };
const other = { _id: id(), role: "AGENT", firstname: "Autre", lastname: "Agent" };
const manager = { _id: id(), role: "ADMIN", firstname: "Gérant", lastname: "Test" };
let user = agent;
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
const loose = (name, collection) => mongoose.model(name, new mongoose.Schema({}, { strict: false }), collection);
const GeneratedDocument = load(path.join(root, "models/generatedDocument.model.ts")).default;
const DocumentCounter = mongoose.model("DocumentCounter", new mongoose.Schema({ _id: String, sequence: Number }));
const Client = loose("Client", "clients"), Listing = loose("Listing", "listings");
mocks["@/models"] = { GeneratedDocument, DocumentCounter, Client, Listing, Visit: loose("Visit", "visits") };
const { DOCUMENT_TEMPLATES } = load(path.join(root, "lib/documents/template-config.ts"));
const { propertyDesignation } = load(path.join(root, "lib/documents/form-values.ts"));
const { designationParts } = load(path.join(root, "lib/documents/edit-values.ts"));
const { generateDocument, fetchDocumentForEdit } = load(path.join(root, "lib/actions/document.action.ts"));
const { PUT } = load(path.join(root, "app/api/documents/[id]/signed/route.ts"));

const clientA = String((await Client.create({ firstName: "Samira", lastName: "Alpha", assignedAgent: agent._id, address: "Oran" }))._id);
const clientB = String((await Client.create({ firstName: "Karim", lastName: "Beta", assignedAgent: agent._id }))._id);
const listings = (await Listing.create([1, 2].map((n) => ({ title: `Bien ${n}`, referenceCode: `L-${n}` })))).map((l) => String(l._id));
// What the form sends: every text field, hidden ones included.
const typed = (template) => ({
  ...Object.fromEntries(template.variables.filter((v) => v.type === "text").map((v) => [v.key,
    v.autoDate ? "" : v.hidden ? v.defaultValue ?? "" : v.format === "birthdate" ? "12-03-1990" : v.format?.endsWith("date") ? "15-12-2026" : v.format === "cni" ? "001234567"
      : v.format === "amount" ? "20 000 000 DA" : v.format === "count" ? "2" : v.optionsOnly ? v.options[0] : `Test ${v.key}`])),
  clientFirstName: "Samira", clientLastName: "Alpha", clientFullName: "Alpha Samira", clientBirthAbroad: "true", clientBirthPlace: "Paris", clientWilaya: "France",
  propertyNature: "Appartement F3", propertyDesignation: propertyDesignation("Appartement F3", "45.5", "2"),
  ...(template.id === "bon-visite" ? { propertyDesignationVisit2: "Deuxième bien", propertyDesignationVisit3: "Troisième bien", mandateNumber: "0007/2026" } : {}),
});
const text = (record) => new PizZip(Buffer.from(record.file)).file("word/document.xml").asText().replace(/<[^>]*>/g, "");
const full = (documentId) => GeneratedDocument.findById(documentId).select("+file +formData +signedFile +previousSignedFile +signedHistory");
const pdf = (mark) => Buffer.from(`%PDF-1.4\n${mark}${" ".repeat(200)}\n%%EOF`);
const sign = (documentId, mark, headers = {}) => PUT(new Request("http://localhost/", { method: "PUT", body: pdf(mark), headers: { "content-type": "application/pdf", "x-document-version": "0", ...headers } }), { params: Promise.resolve({ id: documentId }) });
const issue = async (template, extra = {}) => {
  const result = await generateDocument({ templateId: template.id, data: typed(template), clientId: clientA, listingId: listings[0], listingIds: listings, listingRows: [listings[0], "", listings[1]], ...extra });
  assert.equal(result.success, true, JSON.stringify(result.error)); return result.data;
};
const sale = DOCUMENT_TEMPLATES.find((t) => t.id === "mandat-vente");

try {
  for (const template of DOCUMENT_TEMPLATES) await test(`${template.name}: opens filled, keeps its number and dates, leaves the counter alone`, async () => {
    user = agent;
    const { documentId, number } = await issue(template);
    // Issued ten days ago.
    const past = new Date(Date.now() - 10 * 86400000);
    await GeneratedDocument.collection.updateOne({ _id: new mongoose.Types.ObjectId(documentId) }, { $set: { createdAt: past, "values.SIGN_DATE": " 12/12/2026 ", ...(template.id === "bon-visite" ? { "values.VISIT_DATE": "12/12/2026" } : {}) } });
    const counters = JSON.stringify(await DocumentCounter.find().sort({ _id: 1 }).lean());
    for (const old of [false, true]) { // the same document as if it had been issued before the form was recorded
      if (old) await GeneratedDocument.collection.updateOne({ _id: new mongoose.Types.ObjectId(documentId) }, { $unset: { formData: 1 } });
      const opened = await fetchDocumentForEdit(documentId);
      assert.equal(opened.success, true); assert.equal(opened.data.clientId, clientA); assert.equal(opened.data.number, number);
      assert.deepEqual(opened.data.listingRows.filter(Boolean), listings);
      for (const v of template.variables.filter((v) => v.type === "text" && !v.hidden && !v.autoDate)) assert.equal(opened.data.data[v.key], old && v.key === "clientAddress" ? "Nouvelle adresse false" : typed(template)[v.key], `${v.key} (old: ${old})`);
      if ("propertyDesignation" in typed(template) && template.variables.some((v) => v.key === "propertyDesignation")) assert.deepEqual(designationParts(opened.data.data.propertyDesignation, opened.data.data.propertyNature), { area: "45.5", floor: "2" });
      if (template.id === "bon-visite") { assert.equal(opened.data.data.propertyDesignationVisit3, "Troisième bien"); assert.equal(opened.data.data.mandateNumber, "0007/2026"); if (!old) assert.deepEqual(opened.data.listingRows, [listings[0], "", listings[1]]); }
      const saved = await generateDocument({ templateId: template.id, documentId, data: { ...opened.data.data, clientAddress: `Nouvelle adresse ${old}` }, clientId: clientA, listingId: listings[0], listingIds: listings, listingRows: opened.data.listingRows });
      assert.equal(saved.success, true, JSON.stringify(saved.error)); assert.equal(saved.data.number, number); assert.equal(saved.data.documentId, documentId);
      const record = await full(documentId);
      assert.equal(record.number, number); assert.equal(record.createdAt.getTime(), past.getTime()); assert.equal(String(record.createdBy), agent._id); assert.equal(record.editedByName, "Agent Test");
      assert.ok(text(record).includes(`Nouvelle adresse ${old}`)); assert.ok(text(record).includes("12/12/2026")); assert.equal(record.values.SIGN_DATE.trim(), "12/12/2026");
      if (number) assert.ok(text(record).includes(number));
      if (template.variables.some((v) => v.key === "clientCommune")) assert.match(text(record), /Pays/);
    }
    assert.equal(JSON.stringify(await DocumentCounter.find().sort({ _id: 1 }).lean()), counters);
    if (number) assert.equal(Number((await issue(template)).number.slice(0, 4)), Number(number.slice(0, 4)) + 1);
  });

  await test("only what was changed reaches the client file, and never another client's", async () => {
    user = agent;
    const { documentId } = await issue(sale);
    await Client.updateOne({ _id: clientA }, { $set: { address: "Adresse corrigée depuis" } });
    const { data } = await fetchDocumentForEdit(documentId);
    await generateDocument({ templateId: sale.id, documentId, data: { ...data.data, clientIdNumber: "009" }, clientId: clientA });
    let a = await Client.findById(clientA).lean();
    assert.equal(a.address, "Adresse corrigée depuis"); assert.equal(a.documentIdentity.idNumber, "009");
    await generateDocument({ templateId: sale.id, documentId, data: { ...data.data, clientFirstName: "Karim", clientLastName: "Beta", clientIdNumber: "777" }, clientId: clientB });
    a = await Client.findById(clientA).lean(); const b = await Client.findById(clientB).lean();
    assert.equal(a.firstName, "Samira"); assert.equal(a.documentIdentity.idNumber, "009"); assert.equal(b.documentIdentity.idNumber, "777");
    const record = await full(documentId); assert.equal(String(record.client), clientB); assert.equal(record.clientName, "Beta Karim");
    // A client given to someone else: the document can still be corrected, its file is not touched.
    await Client.updateOne({ _id: clientB }, { $set: { assignedAgent: other._id } });
    const kept = await generateDocument({ templateId: sale.id, documentId, data: { ...data.data, clientFirstName: "Karim", clientLastName: "Beta", clientIdNumber: "888" }, clientId: clientB });
    assert.equal(kept.success, true); assert.equal((await Client.findById(clientB).lean()).documentIdentity.idNumber, "777");
    assert.equal((await generateDocument({ templateId: sale.id, documentId: (await issue(sale)).documentId, data: data.data, clientId: clientB })).status, 404);
  });

  await test("refused on someone else's document and on a signed one", async () => {
    user = agent;
    const { documentId } = await issue(sale); const data = typed(sale);
    user = other;
    assert.equal((await fetchDocumentForEdit(documentId)).status, 404);
    assert.equal((await generateDocument({ templateId: sale.id, documentId, data })).status, 404);
    assert.equal((await sign(documentId, "autre")).status, 404);
    user = manager; assert.equal((await fetchDocumentForEdit(documentId)).success, true);
    user = agent;
    assert.equal((await generateDocument({ templateId: "mandat-achat", documentId, data })).status, 404);
    assert.equal((await sign(documentId, "un")).status, 200);
    assert.equal((await fetchDocumentForEdit(documentId)).status, 409);
    const before = (await full(documentId)).file;
    for (user of [agent, manager]) assert.equal((await generateDocument({ templateId: sale.id, documentId, data })).status, 409);
    assert.ok(before.equals((await full(documentId)).file));
  });

  await test("the signed page: added once by the employee, replaced by the gérant only", async () => {
    user = agent;
    const { documentId } = await issue(sale);
    assert.equal((await sign(documentId, "un")).status, 200);
    assert.equal((await sign(documentId, "deux")).status, 403);
    assert.equal((await sign(documentId, "deux", { "x-replace": "1" })).status, 403);
    user = manager;
    assert.equal((await sign(documentId, "deux")).status, 409); // opened before the employee signed it
    assert.equal((await sign(documentId, "deux", { "x-replace": "1" })).status, 200);
    const record = await full(documentId);
    assert.ok(record.signedFile.toString().includes("deux")); assert.ok(record.previousSignedFile.toString().includes("un"));
    assert.equal(record.signedByName, "Gérant Test"); assert.equal(record.signedHistory[0].signedByName, "Agent Test"); assert.equal(record.signedHistory[0].replacedByName, "Gérant Test");
    // Two first pages at the same moment: only one is kept.
    user = agent;
    const twice = (await issue(sale)).documentId;
    assert.deepEqual((await Promise.all([sign(twice, "x"), sign(twice, "y")])).map((r) => r.status).filter((s) => s === 200).length, 1);
  });

  await test("a page signed on the text before its correction is refused", async () => {
    user = agent;
    const { documentId } = await issue(sale);
    await generateDocument({ templateId: sale.id, documentId, data: typed(sale), clientId: clientA });
    assert.equal((await sign(documentId, "ancien")).status, 409);
    assert.equal((await sign(documentId, "nouveau", { "x-document-version": String((await full(documentId)).editedAt.getTime()) })).status, 200);
  });
} finally {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}

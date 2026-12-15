// The manager teaches the assistant (« je veux que tu saches que… », « retiens que… », « 3qel bli… ») and the
// « demandes intéressantes » thresholds, on the LOCAL database, without the model. The production loop of
// 15/12/2026 (« Que souhaitez-vous mémoriser exactement ? » asked again and again) is replayed with its exact words.
// Fake clients (+1202555019x) and the rules written here are removed. No email or SMS.
// Run: node --test scripts/test-assistant-teach.mjs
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
const teach = load(path.join(root, "lib/assistant-teach.ts"));
const memo = load(path.join(root, "lib/assistant-memo.ts"));
const scope = { role: "ADMIN", userId: String(manager._id) };
const agent = { role: "AGENT", userId: String(manager._id) };
const started = new Date();
const phones = ["+12025550192", "+12025550193", "+12025550194"];
const cleanup = async () => {
  await db.collection("clients").deleteMany({ phone: { $in: phones } });
  await db.collection("assistant_feedback").deleteMany({ type: "rule", createdAt: { $gte: started } });
  await db.collection("assistant_feedback").deleteMany({ type: "threshold", updatedAt: { $gte: started } });
  memo.setThresholdOverrides({});
  await db.collection("assistant_personal_memory").deleteMany({ userId: String(manager._id), createdAt: { $gte: started } });
};
await cleanup();
test.after(async () => { await cleanup(); await mongoose.disconnect(); });

const rulesMessage = "une demande pour un appartement F3 avec un budget max à partir de 2 milliards est intéressante, un F4 à partir de 3 milliards est très intéressant. Les vieilles bâtisses et les villas à partir de 5 ou 6 milliards sont très intéressantes. Les locaux commerciaux à partir de 5 milliards sont très intéressants. Les appartements vue sur mer directe en première ligne à partir de 5 milliards sont très intéressants. Les villas modernes à partir de 10 milliards sont très intéressantes.";
const clarification = "Que souhaitez-vous mémoriser exactement ?";
const rulesSaved = () => db.collection("assistant_feedback").countDocuments({ type: "rule", createdAt: { $gte: started } });

test("teaching phrases, French and Darija: the rest of the message is the rule", () => {
  for (const [question, rule] of [
    ["Je veux que tu saches que " + rulesMessage, rulesMessage],
    ["retiens que les F3 dès 2 milliards sont intéressants", "les F3 dès 2 milliards sont intéressants"],
    ["Apprends que les locaux dès 5 milliards sont très intéressants", "les locaux dès 5 milliards sont très intéressants"],
    ["sache que les villas modernes dès 10 milliards c'est très intéressant", "les villas modernes dès 10 milliards c'est très intéressant"],
    ["3qel bli les villas modernes men 10 mlyar mzyanin bzaf", "les villas modernes men 10 mlyar mzyanin bzaf"],
    ["khassek t3ref bli F4 men 3 mlyar demande mlee7a", "F4 men 3 mlyar demande mlee7a"],
  ]) {
    const found = teach.teachingIn(question);
    assert.equal(found?.rule, rule, question);
    assert.equal(found.agency, true, question);
  }
  for (const question of ["combien de clients ce mois", "ajoute dans le suivi que j'ai proposé V-0000584", "il préfère WhatsApp", "les clients chauds"]) assert.equal(teach.teachingIn(question), null, question);
});

test("production loop: the two follow-ups mean the rules message, the question is never asked again", () => {
  for (const followUp of ["tout cest info car en vas les utilisé beaucoup pouyr le tri et le selectionement des bonne opportunités", "tout les information que je vous ai donner concernant les demande interessant"]) {
    assert.equal(teach.refersToPrevious(followUp), true, followUp);
    const request = teach.teachingRequest(followUp, [rulesMessage], clarification);
    assert.equal(request?.text, rulesMessage, followUp);
  }
  // After the question, an answer with the content itself is the content.
  assert.equal(teach.teachingRequest("les F3 dès 2 milliards", ["mémorise"], clarification)?.text, "les F3 dès 2 milliards");
  assert.equal(teach.teachingRequest("combien de clients ce mois", ["x"], "Voici vos clients"), null);
});

test("the manager's rules message: saved once, confirmed in one line per rule, used in later prompts", async () => {
  const result = await answerAgencyQuestion("Je veux que tu saches que " + rulesMessage, [], scope);
  assert.match(result.answer, /^Compris, je retiens :\n• une demande pour un appartement F3/);
  assert.match(result.answer, /• Les villas modernes à partir de 10 milliards sont très intéressantes/);
  assert.equal(await rulesSaved(), 1);
  await answerAgencyQuestion("Je veux que tu saches que " + rulesMessage, [], scope);
  assert.equal(await rulesSaved(), 1);
  const lines = await teach.taughtRulesFor("est-ce qu'une villa moderne à 12 milliards est intéressante ?");
  assert.match(lines, /Rules taught by the manager/);
  assert.equal(await teach.taughtRulesFor("combien de visites demain"), "");
});

test("production loop replayed through the assistant: « tout ça » after the question saves the rules", async () => {
  await db.collection("assistant_feedback").deleteMany({ type: "rule", createdAt: { $gte: started } });
  const result = await answerAgencyQuestion("tout cest info car en vas les utilisé beaucoup pouyr le tri et le selectionement des bonne opportunités", [rulesMessage], scope, undefined, undefined, undefined, undefined, clarification);
  assert.match(result.answer, /^Compris, je retiens :/);
  assert.notEqual(result.answer, clarification);
  assert.equal(await rulesSaved(), 1);
});

test("Darija teaching: confirmed in Darija", async () => {
  const result = await answerAgencyQuestion("3qel bli les locaux commerciaux men 5 mlyar demande mlee7a bzaf", [], scope);
  assert.match(result.answer, /^Fhamt, n3qel :\n• les locaux commerciaux men 5 mlyar demande mlee7a bzaf/);
});

test("an agent cannot teach an agency rule; a personal matter stays a personal note", async () => {
  const before = await rulesSaved();
  const refused = await answerAgencyQuestion("retiens que les F3 dès 2 milliards sont intéressants", [], agent);
  assert.match(refused.answer, /^Seul le gérant peut m’apprendre une règle/);
  assert.equal(await rulesSaved(), before);
  const note = await answerAgencyQuestion("retiens que je suis en congé lundi prochain", [], agent);
  assert.match(note.answer, /mémorisé dans vos notes personnelles/);
});

test("thresholds: 1 milliard = 10 000 000 DA, the most demanding rule wins", () => {
  const cases = [
    [{ type: "BUYER", wantedPropertyType: "Appartement", rooms: 3, budgetMax: 20_000_000 }, "Demande intéressante (appartement F3 dès 2 milliards)"],
    [{ type: "BUYER", wantedPropertyType: "Appartement", rooms: 3, budgetMax: 19_000_000 }, ""],
    [{ type: "BUYER", wantedPropertyType: "Appartement", rooms: 4, budgetMax: 30_000_000 }, "Demande très intéressante (appartement F4 dès 3 milliards)"],
    [{ type: "BUYER", wantedPropertyType: "Appartement", rooms: 3, roomsMax: 4, budgetMax: 35_000_000 }, "Demande très intéressante (appartement F4 dès 3 milliards)"],
    [{ type: "BUYER", wantedPropertyType: "Villa", budgetMax: 120_000_000, extraNotes: "villa moderne, piscine" }, "Demande très intéressante (villa moderne dès 10 milliards)"],
    [{ type: "BUYER", wantedPropertyType: "Villa", budgetMax: 60_000_000 }, "Demande très intéressante (villa dès 5 milliards)"],
    [{ type: "BUYER", wantedPropertyType: "Maison", budgetMax: 50_000_000, extraNotes: "vieille bâtisse à démolir" }, "Demande très intéressante (vieille bâtisse dès 5 milliards)"],
    [{ type: "BUYER", wantedPropertyType: "Local Commercial", budgetMax: 50_000_000 }, "Demande très intéressante (local commercial dès 5 milliards)"],
    [{ type: "BUYER", wantedPropertyType: "Appartement", rooms: 2, budgetMax: 55_000_000, extraNotes: "vue sur mer directe, première ligne" }, "Demande très intéressante (appartement vue sur mer directe, 1re ligne, dès 5 milliards)"],
    [{ type: "SELLER", wantedPropertyType: "Villa", budgetMax: 200_000_000 }, ""],
    [{ type: "BUYER", wantedPropertyType: "Villa", budgetMax: 200_000, priceCurrency: "EUR" }, ""],
    [{ type: "BUYER", wantedPropertyType: "Appartement", rooms: 3 }, ""],
  ];
  for (const [client, expected] of cases) assert.equal(memo.interestingDemandNote(client), expected, JSON.stringify(client));
});

test("« clients intéressants » questions, French and Darija", () => {
  for (const question of ["clients intéressants", "montre moi les demandes intéressantes", "les bonnes opportunités", "chkoun les clients mzyanin", "les acheteurs intéressants"]) assert.equal(memo.interestingClientsQuestion(question), true, question);
  for (const question of ["clients chauds", "retiens que les F3 dès 2 milliards sont intéressants", "combien de clients ce mois"]) assert.equal(memo.interestingClientsQuestion(question), false, question);
});

test("« clients intéressants » lists only the buyers above a threshold, with the reason", async () => {
  const f4 = await Client.create({ firstName: "Test", lastName: "Interessant", referenceCode: "BUY-99192", phone: phones[0], type: "BUYER", wantedPropertyType: "Appartement", rooms: 4, budgetMax: 32_000_000, assignedAgent: manager._id, createdBy: manager._id });
  const small = await Client.create({ firstName: "Test", lastName: "Petit", referenceCode: "BUY-99193", phone: phones[1], type: "BUYER", wantedPropertyType: "Appartement", rooms: 3, budgetMax: 12_000_000, assignedAgent: manager._id, createdBy: manager._id });
  const result = await answerAgencyQuestion("clients intéressants", [], scope);
  const rows = (result.records ?? []).concat(...(result.groups ?? []).map((group) => group.records ?? []));
  const labels = rows.map((row) => `${row.label} · ${row.detail}`).join("\n");
  assert.match(labels, /Test Interessant · .*Demande très intéressante \(appartement F4 dès 3 milliards\)/);
  assert.doesNotMatch(labels, /Test Petit/);
  assert.ok(f4 && small);
});

test("the demand note is in the prompt only for questions about interesting demands", () => {
  assert.match(memo.interestingDemandsMemo("est-ce que ce client est intéressant ?"), /F3 dès 2 milliards = intéressante/);
  assert.equal(memo.interestingDemandsMemo("combien de visites demain"), "");
});

test("« un F4 à 3,5 milliards, c'est intéressant ? »: answered from the thresholds without the model", async () => {
  const yes = await answerAgencyQuestion("un acheteur qui cherche un F4 avec un budget de 3,5 milliards, c'est une demande intéressante ?", [], scope);
  assert.equal(yes.answer, "Oui, c'est une demande très intéressante (appartement F4 dès 3 milliards).");
  const no = await answerAgencyQuestion("un F3 à 1,5 milliard c'est intéressant ?", [], scope);
  assert.match(no.answer, /^Non, elle n'atteint pas les seuils/);
  const villa = await answerAgencyQuestion("villa moderne 12 milliards c'est intéressant ?", [], scope);
  assert.match(villa.answer, /villa moderne dès 10 milliards/);
  assert.equal(memo.demandInQuestion("clients intéressants"), null);
});

test("the manager changes a threshold in plain words (French and darija), an agent cannot", async () => {
  const villa = { type: "BUYER", wantedPropertyType: "Villa", budgetMax: 55_000_000 };
  assert.equal(memo.interestingDemandNote(villa), "Demande très intéressante (villa dès 5 milliards)");
  const changed = await answerAgencyQuestion("les villas c'est intéressant à partir de 6 milliards", [], scope);
  assert.equal(changed.answer, "Compris : villa très intéressante dès 6 milliards (avant 5).");
  assert.equal(memo.interestingDemandNote(villa), "");
  assert.equal(memo.interestingDemandNote({ ...villa, budgetMax: 60_000_000 }), "Demande très intéressante (villa dès 6 milliards)");
  const f3 = await answerAgencyQuestion("retiens que F3 intéressant dès 2,5 milliards", [], scope);
  assert.equal(f3.answer, "Compris : appartement F3 intéressante dès 2,5 milliards (avant 2).");
  const darija = await answerAgencyQuestion("villa mzyana men 7 mlyar", [], scope);
  assert.equal(darija.answer, "Fhamt : villa très intéressante men 7 mlyar (9bel 6).");
  const agent = await answerAgencyQuestion("les villas c'est intéressant à partir de 3 milliards", [], { role: "AGENT", userId: String(manager._id) });
  assert.equal(agent.answer, "Seul le gérant peut changer les seuils des demandes intéressantes.");
  assert.equal(await db.collection("assistant_feedback").countDocuments({ type: "threshold", key: "villa", minBudget: 70_000_000 }), 1);
  // A question is not a change.
  assert.equal(memo.thresholdChange("un F4 à 3,5 milliards, c'est intéressant ?"), null);
  assert.equal(memo.thresholdChange("un acheteur qui cherche une villa à 6 milliards c'est intéressant"), null);
});

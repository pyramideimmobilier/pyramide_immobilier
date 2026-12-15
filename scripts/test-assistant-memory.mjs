// Conversation memory and 👎 corrections on the LOCAL database, without the model:
// « il préfère WhatsApp » is written on the notes of the client of the conversation, and a correction given
// with 👎 is found again for a close question. A fake client (+12025550191) is created and removed. No email or SMS.
// Run: node --test scripts/test-assistant-memory.mjs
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
const feedback = load(path.join(root, "lib/assistant-feedback.ts"));
const phone = "+12025550191";
const marker = "test-assistant-memory";
const cleanup = async () => {
  const ids = (await db.collection("clients").find({ phone }).project({ _id: 1 }).toArray()).map((client) => client._id);
  await db.collection("clients").deleteMany({ _id: { $in: ids } });
  await db.collection("assistant_feedback").deleteMany({ conversationId: marker });
};
await cleanup();
const client = await Client.create({ firstName: "Test", lastName: "Memoire", phone, type: "BUYER", assignedAgent: manager._id, createdBy: manager._id, extraNotes: "- F3 à Gambetta" });
const clientId = String(client._id);
const notes = async () => (await db.collection("clients").findOne({ _id: client._id })).extraNotes;

test.after(async () => { await cleanup(); await mongoose.disconnect(); });

test("« il préfère WhatsApp »: added to the notes of the client of the conversation", async () => {
  const result = await answerAgencyQuestion("il préfère WhatsApp", [], scope, clientId);
  assert.equal(result.answer, "Noté pour Test Memoire : il préfère WhatsApp");
  assert.match(await notes(), /^- F3 à Gambetta\n- il préfère WhatsApp \(\d\d\/\d\d\/\d{4}\)$/);
});
test("the same fact twice: written once", async () => {
  await answerAgencyQuestion("il préfère WhatsApp", [], scope, clientId);
  assert.equal((await notes()).split("\n").length, 2);
});
test("darija, client named by phone", async () => {
  const result = await answerAgencyQuestion(`budget ta3o 15 mlyoun ${phone}`, [], scope);
  assert.match(result.answer, /^Tsajlet l Test Memoire : budget ta3o 15 mlyoun/);
  assert.match(await notes(), /budget ta3o 15 mlyoun/);
});
test("no client in the conversation: not written, left to the model", async () => {
  const before = await notes();
  await assert.rejects(answerAgencyQuestion("il revient en janvier", [], scope));
  assert.equal(await notes(), before);
});
test("👎 keeps the whole conversation once, a second click takes it back, nothing goes into the prompts", async () => {
  const entry = { question: "combien de visites cette semaine pour Karim", answer: "0 visite", intent: "Visites", userId: scope.userId, role: "MANAGER", owner: `test-flag-${marker}`, conversationId: marker };
  const thread = [{ question: "les visites de Karim", answer: "Karim a 2 visites." }, { question: entry.question, answer: entry.answer }];
  await db.collection("assistant_conversations").insertOne({ _id: `${entry.owner}:latest`, owner: entry.owner, threads: [{ id: marker, title: "Visites", updatedAt: new Date(), messages: thread }] });
  try {
    await feedback.flagAssistantAnswer({ ...entry, flagged: true });
    await feedback.flagAssistantAnswer({ ...entry, flagged: true });
    // After a reload the page gets the mark back with the conversation.
    const { readConversations } = load(path.join(root, "lib/assistant-history.ts"));
    const [loaded] = (await readConversations(entry.owner, entry.userId)).filter((item) => item.id === marker);
    assert.deepEqual(loaded.messages.map((message) => Boolean(message.flagged)), [false, true]);
  } finally {
    await db.collection("assistant_conversations").deleteOne({ _id: `${entry.owner}:latest` });
    await db.collection("assistant_sessions").deleteOne({ _id: entry.owner });
  }
  const rows = await db.collection("assistant_feedback").find({ type: "flag", conversationId: marker }).toArray();
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].conversation, thread);
  await feedback.flagAssistantAnswer({ ...entry, flagged: false });
  assert.equal(await db.collection("assistant_feedback").countDocuments({ type: "flag", conversationId: marker }), 0);
  assert.equal(feedback.correctionsFor, undefined);
});

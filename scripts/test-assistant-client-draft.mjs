import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("..", import.meta.url));
const req = createRequire(path.join(root, "package.json"));
const ts = req("typescript");
const loaded = new Map();
const calls = [];
const mocks = {
  "@/lib/actions/client.action": {
    createClient: async (data) => {
      calls.push({ type: "client", data });
      return {
        success: true,
        data: {
          ...data,
          _id: "000000000000000000000160",
          referenceCode: "BUY-QAS26",
        },
      };
    },
  },
  "@/lib/actions/listings.action": {
    createListing: async (data, fromAssistant) => {
      calls.push({ type: "listing", data, fromAssistant });
      return {
        success: true,
        data: {
          ...data,
          _id: "000000000000000000000161",
          title: data.title || "QAS26 title fixture",
        },
      };
    },
  },
  "@/lib/actions/residence.action": {
    createResidence: async (data) => ({
      success: true,
      data: {
        ...data,
        _id: "000000000000000000000162",
        referenceCode: "RES-QAS26",
      },
    }),
  },
};
function load(file) {
  if (loaded.has(file)) return loaded.get(file).exports;
  const mod = { exports: {} };
  loaded.set(file, mod);
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const local = (id) => {
    if (mocks[id]) return mocks[id];
    if (id.startsWith("@/")) return load(path.join(root, id.slice(2)) + ".ts");
    if (id.startsWith("."))
      return load(path.resolve(path.dirname(file), id) + ".ts");
    return req(id);
  };
  new Function("require", "module", "exports", code)(local, mod, mod.exports);
  return mod.exports;
}
const { createFromAssistant, shortDraftAnswer, leadSourceFrom } = load(
  path.join(root, "lib/assistant-creation.ts"),
);

// The exact flow reported: "nouveau client" with a name and phone, then "Acheteur", then "appel".
// The model gives nothing for the one-word replies; the draft must keep every field and finish.
await test("client draft survives one-word answers", async () => {
  const scope = { userId: "000000000000000000000016", role: "ASSISTANT" };
  let result = await createFromAssistant(scope, "create_client", { firstName: "Radia", phone: "0555123456" }, undefined, "fr", "Nouveau client Radia 0555123456");
  assert.match(result.answer, /type de client/);
  assert.match(result.answer, /source du lead/);
  assert.deepEqual(result.creationCard.fields.map((f) => f.label), ["Nom", "Téléphone", "Zone"]);
  assert.deepEqual(result.creationCard.missing.map((f) => f.key), ["leadSource"]);
  assert.ok(result.creationCard.choices.length, "type buttons shown");
  assert.equal(result.creationContext.data.budgetMax, undefined);
  console.log("PASS first message: card shows name, phone, zone; asks type and source; no budget");

  assert.equal(shortDraftAnswer(result.creationContext, "Acheteur"), true);
  result = await createFromAssistant(scope, "create_client", {}, result.creationContext, "fr", "Acheteur");
  assert.doesNotMatch(result.answer, /type de client/);
  assert.match(result.answer, /source du lead/);
  assert.deepEqual(result.creationCard.fields.map((f) => f.value).slice(0, 3), ["Radia", "0555123456", "Acheteur"]);
  assert.equal(result.creationCard.missing[0].choices.some((c) => c.label === "Appel"), true);
  console.log("PASS \"Acheteur\": type kept with name and phone, only the source is asked, with buttons");

  assert.equal(shortDraftAnswer(result.creationContext, "appel"), true);
  const before = calls.length;
  result = await createFromAssistant(scope, "create_client", {}, result.creationContext, "fr", "appel");
  assert.equal(calls.length, before + 1);
  const client = calls.at(-1).data;
  assert.equal(client.firstName, "Radia");
  assert.equal(client.type, "BUYER");
  assert.equal(client.leadSource, "DIRECT_CALL");
  assert.equal(client.budgetMax, undefined);
  console.log("PASS \"appel\": client created with name, phone, Acheteur, source Appel, no budget");
});

await test("lead source words", () => {
  const cases = { "appel": "DIRECT_CALL", "Par téléphone": "DIRECT_CALL", "passage à l'agence": "WALK_IN", "Passage à l’agence": "WALK_IN", "TIKTOK": "TIKTOK", "facebook": "FACEBOOK", "Ouedkniss": "OUEDKNISS", "Recommandation": "REFERRAL", "Site web": "WEBSITE", "insta": "INSTAGRAM" };
  for (const [text, source] of Object.entries(cases)) assert.equal(leadSourceFrom(text), source, text);
  const draft = { intent: "create_client", data: { phone: "+213555123456", type: "BUYER" } };
  assert.equal(shortDraftAnswer(draft, "combien de clients cette semaine ?"), false);
  assert.equal(shortDraftAnswer(draft, "Nouveau client 0555000000 acheteur appel"), false);
  console.log("PASS source words (accents, case, synonyms); other questions are not taken as answers");
});

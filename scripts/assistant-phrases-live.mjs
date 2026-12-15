// Sends real agency phrases (French and Darija) to the assistant with the real model, on the LOCAL database only,
// and checks each answer. Test clients use fake +1202555 numbers and are deleted at the end. No email or SMS.
// Run: node scripts/assistant-phrases-live.mjs [--from N] [--only fr|darija] [--cases 1,3]
// The model key is read from .env.local and never printed. Progress is kept in a temporary file,
// so a run stopped by the model quota can be continued with --from.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
for (const line of fs.readFileSync(path.join(root, ".env.local"), "utf8").split("\n")) {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^"|"$/g, "");
}
process.env.MONGODB_URI = "mongodb://127.0.0.1:27029/Pyramide-Immobilier";
process.env.ASSISTANT_TIMING = "1";
const args = process.argv.slice(2);
const from = Number(args[args.indexOf("--from") + 1]) || 0;
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : undefined;
const picked = args.includes("--cases") ? args[args.indexOf("--cases") + 1].split(",").map(Number) : undefined;
const progressFile = path.join(os.tmpdir(), "assistant-phrases-live.json");

const req = createRequire(path.join(root, "package.json"));
const ts = req("typescript");
const mongoose = req("mongoose");
await mongoose.connect(process.env.MONGODB_URI);
const db = mongoose.connection.db;
const manager = await db.collection("users").findOne({ role: "MANAGER" });
const user = { data: { ...manager, _id: String(manager._id) } };
const quiet = { default: console, logger: console };
const mocks = {
  "next/cache": { revalidatePath: () => {} },
  "../getUserBySessionEmail": { getUserBySessionEmail: async () => user },
  "@/lib/getUserBySessionEmail": { getUserBySessionEmail: async () => user },
  "../notifications/notify": { notify: async () => {}, notifyManagers: async () => {} },
  "@/lib/notifications/notify": { notify: async () => {}, notifyManagers: async () => {} },
  "@/lib/googleCalendar/syncService": new Proxy({}, { get: () => async () => ({ success: true }) }),
  "../mongoose": { default: async () => mongoose },
  "@/lib/mongoose": { default: async () => mongoose },
  "@/lib/handlers/error": { default: (error) => ({ success: false, error: { message: String(error?.message ?? error) } }) },
  "../handlers/error": { default: (error) => ({ success: false, error: { message: String(error?.message ?? error) } }) },
  "../logger": quiet, "@/lib/logger": quiet,
};
const loaded = new Map();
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
const scope = { role: "MANAGER", userId: String(manager._id) };
const someClient = await db.collection("clients").findOne({ archived: { $ne: true }, referenceCode: { $exists: true } });
const ref = someClient?.referenceCode ?? "RENT-00001";

// Token use, from the timing lines of lib/assistant-model.ts.
let tokens = 0;
const info = console.info;
console.info = (...parts) => { const match = /tokens in (\d+) out (\d+)/.exec(parts.join(" ")); if (match) tokens += Number(match[1]) + Number(match[2]); else info(...parts); };

const titled = (...titles) => (result) => titles.includes(result.conversationTitle) || `titre « ${result.conversationTitle} »`;
const says = (pattern) => (result) => pattern.test(result.answer ?? "") || `réponse « ${(result.answer ?? "").slice(0, 120)} »`;
const saved = (phone, want) => async () => {
  const client = await db.collection("clients").findOne({ phone });
  if (!client) return "client non enregistré";
  const wrong = Object.entries(want).filter(([key, value]) => client[key] !== value).map(([key, value]) => `${key}=${JSON.stringify(client[key])} (attendu ${JSON.stringify(value)})`);
  return wrong.length ? wrong.join(", ") : true;
};
const all = (...checks) => async (result) => { for (const check of checks) { const outcome = await check(result); if (outcome !== true) return outcome; } return true; };

// Each case: [language, steps (one conversation), check of the last answer].
const cases = [
  // ---- French
  ["fr", ["Ajoute moi ce client: Bonjour Je suis à la recherche d'un appartement meublé moderne et spacieux, de préférence en hauteur avec une belle terrasse. Budget maximum si c'est F3 120 000 et si c'est un maximum F4 140 000. Location annuelle pour environ 3 ou 4 ans. Zone de préférence : Gambetta ou Les Palmiers ou St. Hubert. Vous pouvez me contacter à ce numéro : +12025550141, mieux par WhatsApp", "Source : Instagram"],
    saved("+12025550141", { type: "RENTER", budgetMax: 140000, rooms: 3, roomsMax: 4, furnished: true })],
  ["fr", ["Ajoute ce client : locataire F2 budget 60 000 Bir El Djir, tél +12025550142, source Facebook"], saved("+12025550142", { type: "RENTER", budgetMax: 60000, rooms: 2 })],
  ["fr", ["Nouveau client acheteur villa à Oran jusqu'à 3 milliards, +12025550143, il a appelé"], saved("+12025550143", { type: "BUYER", budgetMax: 30000000 })],
  ["fr", ["Ajoute ce client : acheteur F3, +12025550142, source Facebook"], says(/déjà/i)],
  ["fr", ["combien de produits validés ce mois ?"], says(/valid/i)],
  ["fr", ["combien d'annonces validées ce mois"], says(/valid/i)],
  ["fr", ["combien de biens validés ce mois"], says(/valid/i)],
  ["fr", ["combien d'affaires conclues ce mois"], titled("Ventes et commissions")],
  ["fr", ["liste des biens à Bir El Djir"], titled("Biens de l’agence", "Recherche de biens")],
  ["fr", ["propose des biens pour un client qui cherche un F2 en location à Bir El Djir"], titled("Recherche de biens", "Proposition de biens")],
  ["fr", [`que cherche ${ref} ?`], titled("Clients", "Recherche de biens")],
  ["fr", ["mes relances de la semaine"], all(titled("Relances clients"), says(/3 derniers mois/))],
  ["fr", ["mes visites de demain"], titled("Planning des visites")],
  ["fr", ["combien de nouveaux clients ce mois ?"], titled("Clients", "Analyse de l’agence")],
  ["fr", ["quels clients n'ont pas été relancés depuis un mois ?"], titled("Clients sans suivi")],
  ["fr", ["combien de biens en attente de validation"], says(/attente/i)],
  // ---- Darija (latin letters, arabic letters, mixed)
  ["darija", ["zid client yekri F3 f Gambetta budget 50 alf, +12025550144, jat men facebook"], saved("+12025550144", { type: "RENTER", budgetMax: 50000, rooms: 3 })],
  ["darija", ["3andi client yhawes 3la F3 f Gambetta, yechri, numero ta3o +12025550145, 3ayat"], saved("+12025550145", { type: "BUYER", rooms: 3 })],
  ["darija", ["sajel client jdid yechri villa b 5 milliards +12025550146 men insta"], saved("+12025550146", { type: "BUYER", budgetMax: 50000000 })],
  ["darija", ["زيد زبون يكري شقة F3 في قمبيطة +12025550147 من الفيسبوك"], saved("+12025550147", { type: "RENTER", rooms: 3 })],
  ["darija", ["zid client yekri F3 wela F4 meublé f Gambetta, F3 120 000 w F4 140 000, +12025550148, men insta"], saved("+12025550148", { type: "RENTER", budgetMax: 140000, rooms: 3, roomsMax: 4, furnished: true })],
  ["darija", ["chhal kayen men bien validé had chhar"], says(/valid/i)],
  ["darija", ["ch7al mn bien tvalidaw had chhar"], says(/valid/i)],
  ["darija", ["chhal men affaire tsakrat had chhar"], titled("Ventes et commissions")],
  ["darija", ["شحال من عقار مصادق هاد الشهر"], says(/valid/i)],
  ["darija", [`wach yhawes ${ref} ?`], titled("Clients", "Recherche de biens")],
  ["darija", [`chkoun ${ref}`, "wach rah yhawes"], titled("Clients", "Recherche de biens")],
  ["darija", ["kayen chi appartement meublé f Gambetta ?"], titled("Biens de l’agence", "Recherche de biens")],
  ["darija", ["warini les biens li f Bir El Djir"], titled("Biens de l’agence", "Recherche de biens")],
  ["darija", ["proposili des biens l client yhawes 3la F2 f Bir El Djir location"], titled("Recherche de biens", "Proposition de biens")],
  ["darija", ["3tini les visites ta3 ghodwa"], titled("Planning des visites")],
  ["darija", ["les relances ta3i had simana"], all(titled("Relances clients"), says(/3 derniers mois|3 chhour|3 أشهر/))],
  ["darija", ["ch7al men client jdid had simana"], titled("Clients", "Analyse de l’agence")],
  ["darija", ["شحال من زبون جديد هذا الشهر"], titled("Clients", "Analyse de l’agence")],
  ["darija", ["chkoun les clients li ma 3ayatnalhomch men chhar"], titled("Clients sans suivi")],
  // ---- Suivi: « ajoute dans le suivi » adds an entry, « mes suivis » stays a list
  ["fr", ["Ajoute ce client : locataire F2 budget 60 000 Bir El Djir, tél +12025550149, source Facebook", "ajoute dans le suivi de +12025550149 que j ai proposer v-0000005"], says(/^Ajouté au suivi de .+ : bien V-0000005 proposé/)],
  ["fr", ["mes suivis de la semaine"], titled("Relances clients")],
  ["darija", ["zid client yechri F3 f Akid, +12025550150, 3ayat", "zid f suivi bli b3atlo V-0000005"], says(/^Tzad f suivi ta3 .+ : bien V-0000005 proposé/)],
  // ---- Conversation memory: a fact about the client goes to their notes, « lui / lih » is the client of the conversation
  ["fr", ["Nouveau client acheteur F3 à Gambetta, +12025550161, il a appelé", "il préfère WhatsApp"], all(says(/^Noté pour .+ : il préfère WhatsApp/), async () => /il préfère WhatsApp/.test((await db.collection("clients").findOne({ phone: "+12025550161" }))?.extraNotes ?? "") || "note absente")],
  ["fr", ["Nouveau client acheteur F3 à Gambetta, +12025550165, il a appelé", "écris-lui un message pour lui proposer un F3"], titled("Message client")],
  ["darija", ["zid client yekri F2 f Bir El Djir, +12025550166, 3ayat", "ybghi whatsapp"], says(/^Tsajlet l .+ : ybghi whatsapp/)],
  ["darija", ["zid client yekri F2 f Bir El Djir, +12025550167, 3ayat", "kteb lih message bach nproposilou F2"], titled("Message client")],
  // The manager teaches a rule (kept in assistant_feedback, removed at the end of the run) and the thresholds.
  ["fr", ["Pour le tri des bonnes opportunités, mémorise : une demande pour un F3 avec un budget max à partir de 2 milliards est intéressante, un F4 à partir de 3 milliards est très intéressant"], all(says(/^Compris, je retiens :/), titled("Règles de l’agence"))],
  ["fr", ["un acheteur qui cherche un F4 avec un budget de 3,5 milliards, c'est une demande intéressante ?"], says(/intéressant/i)],
  ["darija", ["3qel bli les villas modernes men 10 mlyar mzyanin bzaf"], says(/^Fhamt, n3qel :/)],
  ["darija", ["chkoun les clients mzyanin"], titled("Demandes intéressantes")],
];

const progress = fs.existsSync(progressFile) && from ? JSON.parse(fs.readFileSync(progressFile, "utf8")) : { results: [] };
const testPhones = cases.flatMap(([, steps]) => steps.join(" ").match(/\+12025550\d{3}/g) ?? []);
// Test clients (and what was created with them) are removed before and after the run.
async function removeTestClients() {
  const created = await db.collection("clients").find({ phone: { $in: testPhones } }).project({ _id: 1 }).toArray();
  const ids = created.map((client) => client._id);
  if (ids.length) {
    for (const name of (await db.listCollections().toArray()).map((collection) => collection.name)) {
      if (name !== "clients") await db.collection(name).deleteMany({ $or: [{ client: { $in: ids } }, { clientId: { $in: ids } }] });
    }
    await db.collection("clients").deleteMany({ _id: { $in: ids } });
  }
  return ids;
}
const runStart = new Date();
await removeTestClients();
let stopped = false;
let quotaWait;
for (let index = from; index < cases.length; index++) {
  const [language, steps, check] = cases[index];
  if ((only && language !== only) || (picked && !picked.includes(index))) continue;
  let draft, clientContextId, result, error;
  const history = [];
  tokens = 0;
  for (const question of steps) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        result = await answerAgencyQuestion(question, history, scope, clientContextId, undefined, draft);
        error = undefined;
        break;
      } catch (caught) {
        error = caught;
        const wait = caught?.retryAfterSeconds;
        if (caught?.reason !== "quota") break;
        if (!wait || wait > 1200) { stopped = true; quotaWait = wait; break; }
        await new Promise((resolve) => setTimeout(resolve, (wait + 2) * 1000));
      }
    }
    if (stopped || error) break;
    if (result && "creationContext" in result) draft = result.creationContext ?? undefined;
    if (result?.clientContextId) clientContextId = result.clientContextId;
    history.push(question);
    await new Promise((resolve) => setTimeout(resolve, 4000));
  }
  if (stopped) { console.log(`\nQuota du modèle épuisé au cas ${index}${quotaWait ? ` (retour dans ${Math.round(quotaWait / 60)} min)` : ""}. Reprendre avec : node scripts/assistant-phrases-live.mjs --from ${index}`); break; }
  const outcome = error ? `erreur ${error?.reason ?? error?.message}` : await check(result);
  const ok = outcome === true;
  progress.results[index] = { language, phrase: steps.at(-1), ok, why: ok ? undefined : outcome, tokens };
  console.log(`${ok ? "OK  " : "FAIL"} [${language}] ${steps.at(-1).slice(0, 80)}${ok ? "" : `\n      → ${outcome}\n      réponse : ${(result?.answer ?? "").replace(/\s+/g, " ").slice(0, 300)}`}  (${tokens} tokens)`);
  fs.writeFileSync(progressFile, JSON.stringify(progress, null, 1));
  await new Promise((resolve) => setTimeout(resolve, 6000));
}

const done = progress.results.filter(Boolean);
for (const language of ["fr", "darija"]) {
  const rows = done.filter((row) => row.language === language);
  const used = rows.filter((row) => row.tokens);
  console.log(`${language} : ${rows.filter((row) => row.ok).length}/${rows.length} réussis, ${used.length ? Math.round(used.reduce((sum, row) => sum + row.tokens, 0) / used.length) : 0} tokens en moyenne par question posée au modèle`);
}
const ids = await removeTestClients();
// Rules and notes taught during this run.
await db.collection("assistant_feedback").deleteMany({ type: "rule", createdAt: { $gte: runStart } });
await db.collection("assistant_personal_memory").deleteMany({ createdAt: { $gte: runStart } });
console.log(`${ids.length} client(s) de test supprimé(s).`);
await mongoose.disconnect();

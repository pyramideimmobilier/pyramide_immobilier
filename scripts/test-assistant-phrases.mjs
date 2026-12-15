// Real agency phrases, in French and Algerian Darija (latin letters, arabic letters and mixed), checked
// against the parts of the assistant that the code decides without the model:
// the property statistics word table, creation / negotiation detection, phone, budget, client type and lead source.
// Run: node --test scripts/test-assistant-phrases.mjs
// The same phrases are sent to the model by scripts/assistant-phrases-live.mjs.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const req = createRequire(path.join(root, "package.json"));
const ts = req("typescript");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const evaluate = (code, mocks = {}) => {
  const loaded = { exports: {} };
  const js = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function("require", "module", "exports", js)((id) => mocks[id] ?? req(id), loaded, loaded.exports);
  return loaded.exports;
};

const memo = evaluate(read("lib/assistant-memo.ts"));
const words = evaluate(read("lib/assistant-stats-words.ts"), { "@/lib/assistant-memo": memo });
const phone = evaluate(read("lib/assistant-client-lookup.ts").split("\n").filter((line) => !line.startsWith("import")).join("\n").replace(/^/, read("lib/phone.ts").replace(/^export /gm, "") + "\n"));
const { retryWhen } = evaluate(read("lib/assistant-model.ts"));

// The client checks of lib/assistant-creation.ts, taken from the file so the test follows the code.
const creation = read("lib/assistant-creation.ts");
const grab = (pattern) => { const match = pattern.exec(creation); assert.ok(match, String(pattern)); return match[0]; };
const checks = evaluate([
  grab(/const plainText = [^\n]+/), grab(/const clientTypeWords[\s\S]*?\];/), grab(/const clientTypes = [^\n]+/), grab(/const leadSourceWords[\s\S]*?\];/),
  `export const statesAmount = (text: string) => ${grab(/const statesAmount = [^\n]+/).replace(/^const statesAmount = /, "").replace(/\.test\(withoutPhones\);$/, "")}.test(text.toLocaleLowerCase().replace(/(?:\\+|00)?\\d[\\d .-]{7,}\\d/g, (match) => match.replace(/\\D/g, "").length >= 9 ? " " : match));`,
  "export const typeOf = (value: string) => clientTypeWords.find(([pattern]) => pattern.test(value))?.[1];",
  "export const sourceOf = (value: string) => leadSourceWords.find(([pattern]) => pattern.test(plainText(value)))?.[1];",
].join("\n"));

const stats = [
  // French
  ["fr", "combien de produits validés ce mois ?", "validated month"],
  ["fr", "combien d'annonces validées ce mois", "validated month"],
  ["fr", "combien de biens validés ce mois", "validated month"],
  ["fr", "combien d'affaires conclues ce mois", "deals month"],
  ["fr", "combien de biens vendus cette année", "deals year"],
  ["fr", "combien de biens en attente de validation", "pending all"],
  ["fr", "combien de biens publiés cette semaine", "published week"],
  ["fr", "combien de biens archivés le mois dernier", "archived last_month"],
  ["fr", "combien de biens disponibles en location", "active all"],
  ["fr", "nombre de biens approuvés aujourd'hui", "validated today"],
  // Darija, latin letters
  ["darija", "chhal kayen men bien validé had chhar", "validated month"],
  ["darija", "ch7al mn bien tvalidaw had chhar", "validated month"],
  ["darija", "chhal men annonce tpubliaw had simana", "published week"],
  ["darija", "ch7al kayen men bien mazal ma tvalidawch", "pending all"],
  ["darija", "chhal men affaire tsakrat had chhar", "deals month"],
  ["darija", "chhal tba3 had chhar", "deals month"],
  ["darija", "9adach kayen men biens archivés", "archived all"],
  ["darija", "chhal kayen men bien dispo", "active all"],
  ["darija", "chhal men produit validé lbare7", "validated yesterday"],
  ["darija", "chhal men biens validés ce mois", "validated month"],
  // Darija, arabic letters
  ["darija", "شحال من عقار مصادق هاد الشهر", "validated month"],
  ["darija", "قداش من إعلان منشور هذا الأسبوع", "published week"],
  ["darija", "شحال من عقار مازال ما تفاليداوش", "pending all"],
  ["darija", "شحال تباع هاد الشهر", "deals month"],
  // Not a property count: left to the model
  ["fr", "combien de clients ce mois", null],
  ["fr", "valide le bien V-0000003", null],
  ["fr", "liste des biens validés", null],
  ["darija", "3andi client yhawes 3la F3 f Gambetta", null],
  ["darija", "wach rah yhawes", null],
];

const creations = [
  ["fr", "Ajoute moi ce client: Bonjour Je suis à la recherche d'un appartement meublé. Budget maximum si c'est F3 120 000 et si c'est un maximum F4 140 000. contacter +213563052606", true],
  ["fr", "Nouveau client acheteur F3 Akid Lotfi 0555123456", true],
  ["fr", "Bonjour je cherche un F2 à Bir El Djir, mon numéro 0661234567", true],
  ["fr", "ajoute un bien F4 à Maraval 2 milliards", true],
  ["fr", "que cherche RENT-00001 ?", false],
  ["fr", "liste des biens à Bir El Djir", false],
  ["darija", "zid client yekri F3 f Gambetta 0555123456", true],
  ["darija", "3andi client yhawes 3la F3 f Gambetta, numero ta3o 0770112233", true],
  ["darija", "sajel client jdid yechri villa", true],
  ["darija", "زيد زبون يكري شقة F3 في قمبيطة 0555123456", true],
  ["darija", "wach rah yhawes", false],
  ["darija", "kayen chi appartement meublé f Gambetta ?", false],
];

const pipeline = [
  ["fr", "le client a aimé le bien, relance dans 2 jours", true],
  ["fr", "ouvre une négociation pour RENT-00001 sur V-0000002", true],
  ["fr", "il a versé un acompte de 200 000 DA", true],
  ["fr", "mes visites de demain", false],
  ["darija", "l client 3jbatou la maison, 3ayetlou ghodwa", true],
  ["darija", "khalla 3arboun 20 mlyoun", true],
  ["darija", "الزبون عجبو البيت", true],
  ["darija", "wach 3andi visites lyoum", false],
];

const budgets = [
  ["fr", "F3 120 000 et F4 140 000, tel +213563052606", true],
  ["fr", "locataire F2 budget 60 000 Bir El Djir", true],
  ["fr", "budget 6 millions", true],
  ["fr", "jusqu'à 3 milliards", true],
  ["fr", "budget 120k", true],
  ["fr", "F3 à Gambetta, tel 0555123456", false],
  ["fr", "appartement F3 3ème étage 90 m²", false],
  ["fr", "client 0661 23 45 67 cherche F2", false],
  ["darija", "budget ta3o 60 alf", true],
  ["darija", "3ando 15 mlyoun", true],
  ["darija", "الميزانية 15 مليون", true],
  ["darija", "ميزانية 60 الف دج", true],
];

const types = [
  ["fr", "locataire", "RENTER"], ["fr", "acheteur", "BUYER"], ["fr", "vendeur", "SELLER"],
  ["darija", "yekri F3", "RENTER"], ["darija", "client yechri villa", "BUYER"], ["darija", "ybi3 darou", "SELLER"], ["darija", "زبون يكري شقة", "RENTER"], ["darija", "شاري فيلا", "BUYER"],
];

const sources = [
  ["fr", "Source : Instagram", "INSTAGRAM"], ["fr", "il a appelé", "DIRECT_CALL"], ["fr", "passage à l'agence", "WALK_IN"], ["fr", "Ouedkniss", "OUEDKNISS"],
  ["darija", "jat men facebook", "FACEBOOK"], ["darija", "3ayat", "DIRECT_CALL"], ["darija", "ja l'agence", "WALK_IN"], ["darija", "men insta", "INSTAGRAM"], ["darija", "من الفيسبوك", "FACEBOOK"],
];

const phones = [
  ["fr", "son numéro +213563052606 mieux par WhatsApp", "+213563052606"],
  ["fr", "tel 0555 12 34 56", "0555 12 34 56"],
  ["fr", "Budget maximum si c'est F3 120 000 et F4 140 000", undefined],
  ["darija", "numero ta3o 0770112233", "0770112233"],
];

// [language, phrase, period of new clients or null]
const newClients = [
  ["fr", "combien de nouveaux clients ce mois ?", "month"],
  ["fr", "combien de clients ajoutés cette semaine", "week"],
  ["fr", "nombre de nouveaux clients le mois dernier", "last_month"],
  ["fr", "combien de nouveaux biens ce mois", null],
  ["fr", "ajoute un nouveau client acheteur F3", null],
  ["darija", "ch7al men client jdid had simana", "week"],
  ["darija", "chhal men client jdid had chhar", "month"],
  ["darija", "chhal tzadou clients had chhar", "month"],
  ["darija", "شحال من زبون جديد هذا الشهر", "month"],
  ["darija", "قداش من زبائن جداد هاد السيمانة", "week"],
  ["darija", "zid client jdid yechri F3", null],
];
// [language, phrase, has a client in the conversation, reference ("" = conversation client) or null]
const clientSearches = [
  ["fr", "que cherche BUY-00001 ?", false, "BUY-00001"],
  ["fr", "qu'est-ce que recherche rent-01723", false, "RENT-01723"],
  ["fr", "il cherche quoi ?", true, ""],
  ["fr", "il cherche quoi ?", false, null],
  ["fr", "propose des biens à BUY-00001 qui cherche un F3", false, null],
  ["fr", "je cherche un F3 à Oran", false, null],
  ["darija", "wach yhawes BUY-00001 ?", false, "BUY-00001"],
  ["darija", "chno yhawes RENT-01723", false, "RENT-01723"],
  ["darija", "wach rah yhawes", true, ""],
  ["darija", "واش يحوس BUY-00001", false, "BUY-00001"],
  ["darija", "شنو يحوس", true, ""],
  ["darija", "proposili des biens l BUY-00001 yhawes 3la F2", false, null],
];

// [language, phrase, expected « listing client proposed » or null when it is not an ADD to the suivi]
const followUpNotes = [
  ["fr", "ajoute dans le suivi que j ai proposer v-0000584", "V-0000584 - proposed"],
  ["fr", "ajoute dans le suivi de +33753859159 que j ai proposer v-0000584", "V-0000584 +33753859159 proposed"],
  ["fr", "Ajoute au suivi de BUY-00012 : bien V-0000584 proposé", "V-0000584 BUY-00012 proposed"],
  ["fr", "note dans le suivi de Karim Benali qu'il a visité V-0000031", "V-0000031 Karim Benali visited"],
  ["fr", "note dans le suivi de Karim Benali qu il a visité V-0000031", "V-0000031 Karim Benali visited"],
  ["fr", "mets dans son suivi que je l'ai appelé, il rappelle demain", "- - call"],
  ["fr", "écris dans le suivi : client pas intéressé par L-0000012", "L-0000012 - -"],
  ["fr", "ajouter un suivi pour 0555 12 34 56 : proposé V-584", "V-0000584 0555 12 34 56 proposed"],
  ["darija", "zid f suivi bli b3atlo V-0000584 f whatsapp", "V-0000584 - proposed whatsapp"],
  ["darija", "ktb f suivi ta3 +213661234567 bli proposit lih v-0000584", "V-0000584 +213661234567 proposed"],
  ["darija", "kteb f suivi bli zar V-0000031", "V-0000031 - visited"],
  ["darija", "زيد في المتابعة بلي عرضت عليه V-0000584", "V-0000584 - proposed"],
  // Lists of relances / suivis: not an ADD
  ["fr", "mes suivis", null],
  ["fr", "mes relances de la semaine", null],
  ["fr", "affiche les suivis de Karim", null],
  ["fr", "ajoute un rappel dans 24 h", null],
  ["darija", "les relances ta3i had simana", null],
  ["darija", "warini les suivis ta3 had chhar", null],
];

// Agency memo (lib/assistant-memo.ts): [language, phrase, text the lines sent to the model must contain, or null for none]
const memoLines = [
  ["darija", "zid client yekri F3 f Gambetta budget 50 alf, +12025550144", "50 alf = 50 000 DA"],
  ["darija", "zid client yekri F3 f Gambetta budget 50 alf, +12025550144", "DA par mois"],
  ["darija", "zid client yekri F3 f Gambetta budget 50 alf, +12025550144", "gambetta = Gambetta (Oran)"],
  ["darija", "sajel client jdid yechri villa b 5 milliards", "10 000 000 DA"],
  ["darija", "sajel client jdid yechri villa b 5 milliards", "yechri = acheteur"],
  ["darija", "3andi client yhawes 3la F3, 3ayat", "3ayat = appel"],
  ["darija", "chhal men produit validé lbare7", "≠ biens vendus"],
  ["darija", "khalla 3arboun 20 mlyoun", "10 000 DA"],
  ["fr", "zid client yekri F3 wela F4, F3 120 000 w F4 140 000", "roomsMax = 4"],
  ["fr", "que cherche RENT-00001 ?", "référence client"],
  ["fr", "mes suivis", "la liste"],
  ["fr", "mes visites de demain", null],
  ["fr", "combien de clients ce mois", null],
  ["fr", "Source : Instagram", null],
  ["darija", "من الفيسبوك", null],
];

// [language, phrase, fact written on the client's notes (the phrase itself) or null]
const clientFacts = [
  ["fr", "il préfère WhatsApp", "il préfère WhatsApp"],
  ["fr", "il a un budget de 15 millions", "il a un budget de 15 millions"],
  ["fr", "il revient en janvier.", "il revient en janvier"],
  ["fr", "elle ne répond pas le matin", "elle ne répond pas le matin"],
  ["fr", "le client préfère les appels le soir", "le client préfère les appels le soir"],
  ["darija", "ybghi whatsapp", "ybghi whatsapp"],
  ["darija", "budget ta3o 15 mlyoun", "budget ta3o 15 mlyoun"],
  ["darija", "rah yerja3 f janvier", "rah yerja3 f janvier"],
  ["darija", "howa msafer, yerja3 f mars", "howa msafer, yerja3 f mars"],
  ["darija", "يفضل الواتساب", "يفضل الواتساب"],
  // Questions, requests, criteria and visit feedback are not facts
  ["fr", "il cherche quoi ?", null],
  ["fr", "il préfère V-0000005", null],
  ["fr", "le client a aimé le bien, relance dans 2 jours", null],
  ["fr", "il veut visiter demain", null],
  ["fr", "combien de clients préfèrent whatsapp", null],
  ["fr", "ajoute dans le suivi que j ai proposer v-0000005", null],
  ["darija", "wach ybghi whatsapp", null],
  ["darija", "3tini les clients li ybghiw F3", null],
];
// [language, phrase, about the client of the conversation, about the property of the conversation]
const pronouns = [
  ["fr", "envoie-lui un message", true, false],
  ["fr", "propose-lui ce bien", true, true],
  ["fr", "organise une visite de cet appartement avec ce client", true, true],
  ["fr", "combien de biens validés ce mois", false, false],
  ["darija", "ab3atlou message", false, false],
  ["darija", "dir lih visite l had l bien", true, true],
  ["darija", "howa wach yhawes", true, false],
  ["darija", "هاد العقار مازال متوفر", false, true],
];

const results = { fr: [0, 0], darija: [0, 0] };
let failures = [];
const check = (language, label, got, want) => {
  results[language][1]++;
  try { assert.deepEqual(got, want); results[language][0]++; } catch { failures.push(`${label} → ${JSON.stringify(got)}, attendu ${JSON.stringify(want)}`); }
};
test.afterEach(() => { const failed = failures; failures = []; assert.deepEqual(failed, []); });

test("statistics word table", () => {
  for (const [language, phrase, want] of stats) {
    const got = words.listingStatQuestion(phrase);
    check(language, phrase, got ? `${got.state} ${got.period}` : null, want);
  }
});
test("creation detected, so the creation instructions are sent", () => {
  for (const [language, phrase, want] of creations) check(language, phrase, words.looksLikeCreation(phrase, Boolean(phone.explicitPhoneIn(phrase))), want);
});
test("negotiation and visit feedback detected", () => {
  for (const [language, phrase, want] of pipeline) check(language, phrase, words.looksLikePipeline(phrase), want);
});
test("a budget is kept only when an amount is written", () => {
  for (const [language, phrase, want] of budgets) check(language, phrase, checks.statesAmount(phrase), want);
});
test("client type and lead source", () => {
  for (const [language, phrase, want] of types) check(language, phrase, checks.typeOf(phrase), want);
  for (const [language, phrase, want] of sources) check(language, phrase, checks.sourceOf(phrase), want);
});
test("new clients counted without the model", () => {
  for (const [language, phrase, want] of newClients) check(language, phrase, words.newClientsQuestion(phrase)?.period ?? null, want);
});
test("a client's search answered without the model", () => {
  for (const [language, phrase, context, want] of clientSearches) check(language, phrase, words.clientSearchQuestion(phrase, context), want);
});
test("an ADD to the suivi, never the relances list", () => {
  for (const [language, phrase, want] of followUpNotes) {
    const got = words.followUpNoteRequest(phrase);
    check(language, phrase, got ? [got.listing ?? "-", got.client ?? "-", got.proposed ? "proposed" : got.visited ? "visited" : got.channel === "CALL" ? "call" : "-", got.channel === "WHATSAPP" ? "whatsapp" : ""].filter(Boolean).join(" ") : null, want);
  }
});
test("agency memo: only the lines the question needs", () => {
  for (const [language, phrase, want] of memoLines) {
    const lines = memo.memoFor(phrase);
    check(language, `memo ${phrase} ${want ?? "(rien)"}`, want === null ? lines : lines.includes(want), want === null ? "" : true);
  }
  // A few dozen tokens at most: never the whole memo.
  for (const [, phrase] of [...memoLines, ...followUpNotes, ...stats]) assert.ok(memo.memoFor(phrase).length < 600, phrase);
});
test("a fact about the client of the conversation", () => {
  for (const [language, phrase, want] of clientFacts) check(language, phrase, words.clientFactIn(phrase)?.fact ?? null, want);
});
test("« il », « ce bien », « lih »: the client and property of the conversation", () => {
  for (const [language, phrase, client, property] of pronouns) check(language, phrase, [words.mentionsClient(phrase), words.mentionsProperty(phrase)], [client, property]);
});
test("phone found in the message", () => {
  for (const [language, phrase, want] of phones) check(language, phrase, phone.explicitPhoneIn(phrase), want);
});
test("quota message in minutes", () => {
  assert.equal(retryWhen(2518, new Date("2026-12-14T12:58:00Z")), "Réessaie dans environ 42 minutes (vers 14h39).");
  assert.equal(retryWhen(20), "Réessaie dans une minute.");
});
test.after(() => {
  console.log(`Phrases : français ${results.fr[0]}/${results.fr[1]}, darija ${results.darija[0]}/${results.darija[1]}`);
});

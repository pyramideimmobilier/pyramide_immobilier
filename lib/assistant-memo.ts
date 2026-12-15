// Mémo agence: what the assistant knows about how this agency talks. Internal only, never shown in the app.
// The fixed word tables read the vocabulary; the model only receives the few lines that match the question
// (memoFor), so a question costs a handful of tokens more, not the whole memo.
// To teach the assistant a new word or rule, add one line here and one phrase to scripts/test-assistant-phrases.mjs.

/** words: French / English forms (the model knows them); local: Darija, Arabic or local forms, explained to the model. */
export type MemoWord = { words: string[]; local?: string[]; meaning: string };
export type MemoRule = { when: RegExp; rule: string };
export type MemoExample = { when: RegExp; question: string; expected: string };

/** Lower case, no accents, arabizi digits kept: the same form as plainWords in lib/assistant-stats-words.ts. */
export const memoPlain = (text: string) =>
  ` ${text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[’'`]/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

/** Words as agents type them (French, Darija in latin and arabic letters), grouped by what they mean. */
export const memoVocabulary = {
  // Writing something down: « zid f suivi », « ktb f suivi », « note dans le suivi ».
  addVerbs: { words: ["ajoute", "ajouter", "ajoutez", "ajouté", "rajoute", "rajouter", "note", "noter", "notez", "mets", "met", "mettre", "mettez", "ecris", "ecrit", "ecrire", "ecrivez", "enregistre", "enregistrer", "enregistrez", "add", "log"], local: ["zid", "zidi", "zidli", "ktb", "kteb", "ekteb", "ktebli", "kteblo", "sajel", "sajjel", "sajli", "sajal", "زيد", "اكتب", "كتب", "سجل", "ضيف"], meaning: "ajouter / écrire (zid, ktb, sajel)" },
  followUp: { words: ["suivi", "suivis", "follow up", "followup"], local: ["متابعة", "المتابعة", "سويفي", "السويفي"], meaning: "suivi = historique des contacts du client (relances)" },
  proposed: { words: ["propose", "proposé", "proposée", "proposer", "proposit", "proposition", "envoye", "envoyé", "envoyer", "envoi"], local: ["ab3at", "ba3at", "b3at", "b3atlo", "b3atlha", "sift", "siftlo", "اقترحت", "عرضت", "بعثت", "ابعثت"], meaning: "proposer / envoyer un bien (b3at, sift)" },
  visited: { words: ["visite", "visité", "visitée", "visiter", "visited"], local: ["zar", "zaro", "zarou", "zaru", "زار", "زارو"], meaning: "visiter (zar)" },
  call: { words: ["appel", "appele", "appelé", "appeler", "telephone", "called", "call"], local: ["3ayat", "3ayet", "3ayatli", "3ayatlo", "عيط", "اتصل", "اتصال"], meaning: "appel téléphonique; source du client = appel (3ayat)" },
  whatsapp: { words: ["whatsapp", "whatsap", "watsap", "wtsp", "wsp"], local: ["واتساب"], meaning: "WhatsApp" },
  buyer: { words: [], local: ["yechri", "yeshri", "ychri", "chari", "charya", "يشري", "شاري"], meaning: "acheteur (yechri)" },
  renter: { words: [], local: ["yekri", "ykri", "yakri", "kari", "kerray", "يكري", "كاري"], meaning: "locataire (yekri)" },
  seller: { words: [], local: ["ybi3", "yebi3", "bayaa", "baya3", "يبيع", "بياع"], meaning: "vendeur (ybi3)" },
  search: { words: [], local: ["yhawes", "yhaws", "ydawer", "ydawar", "bgha", "yebghi", "يحوس", "يدور"], meaning: "chercher (yhawes)" },
  furnished: { words: ["meuble", "meublé"], local: ["mfarach", "mfarech", "مفرش"], meaning: "meublé (mfarach)" },
  milliard: { words: ["milliard", "milliards", "mlyar", "melyar", "مليار"], meaning: "1 milliard = 10 000 000 DA (centimes), sauf « DA » écrit" },
  million: { words: ["million", "millions", "mlyoun", "melyoun", "مليون"], meaning: "1 million = 10 000 DA (centimes), sauf « DA » écrit" },
  alf: { words: ["alf", "alef", "الف", "ألف"], meaning: "alf = 1 000 DA (50 alf = 50 000 DA)" },
  sources: { words: ["insta", "fb", "ouedkniss", "tiktok"], local: ["ja l bureau", "ja lagence"], meaning: "source: Instagram, Facebook, Ouedkniss, TikTok, passage agence" },
  today: { words: [], local: ["lyoum", "lyom", "el youm", "اليوم"], meaning: "aujourd'hui" },
  yesterday: { words: [], local: ["lbare7", "lbareh", "el bare7", "البارح"], meaning: "hier" },
  tomorrow: { words: [], local: ["ghodwa", "ghedwa", "غدوة"], meaning: "demain" },
  thisMonth: { words: [], local: ["had chhar", "had chher", "هاد الشهر"], meaning: "ce mois-ci" },
  thisWeek: { words: [], local: ["had simana", "هاد السيمانة"], meaning: "cette semaine" },
  // A fact about the client of the conversation: « il préfère WhatsApp », « budget ta3o 15 mlyoun », « yerja3 f janvier ».
  clientFact: { words: ["prefere", "préfère", "préfèrent", "revient", "reviendra", "rentre", "rentrera", "voyage", "travaille", "habite", "a un budget", "son budget", "sa budget", "ne veut pas", "ne veut plus", "veut payer", "paie", "paye", "est dispo", "est disponible", "sera dispo", "sera disponible", "est joignable", "ne repond pas", "ne répond pas", "repond", "répond", "est presse", "est pressé", "n est pas presse", "n est pas pressé", "attend", "est absent", "sera absent", "est a l etranger", "est à l étranger", "est marie", "est marié", "a deja", "a déjà"], local: ["ybghi", "tbghi", "yfadel", "yfaddel", "tfadel", "tfaddel", "y7eb", "t7eb", "ma ybghich", "ma tbghich", "budget ta3o", "budget ta3ha", "budget dyalo", "budget dyalha", "3ando budget", "3andha budget", "yerja3", "terja3", "rah yerja3", "raha terja3", "yskon", "tskon", "ykhdem", "tkhdem", "msafer", "msafra", "ma yjawebch", "ma tjawebch", "ma yrepondich", "يفضل", "تفضل", "يحب", "يرجع", "ترجع", "ميزانيته", "ميزانيتها", "مسافر"], meaning: "fait sur le client (préférence, budget, disponibilité) : à noter sur sa fiche" },
  // The client or the property already discussed: « il », « ce client », « lih », « ce bien », « hada l bien ».
  clientPronoun: { words: ["il", "elle", "lui", "ce client", "cette cliente", "le client", "la cliente", "ce monsieur", "cette dame"], local: ["howa", "hiya", "lih", "liha", "3ando", "3andha", "hada l client", "had l client", "هو", "هي", "ليه", "عندو"], meaning: "le client de la conversation" },
  propertyPronoun: { words: ["ce bien", "cet appartement", "cet appart", "ce logement", "cette maison", "cette villa", "ce local", "ce terrain", "le bien"], local: ["hada l bien", "had l bien", "hadak l bien", "had la maison", "had l appart", "هاد العقار", "هذا العقار", "هاد الدار"], meaning: "le bien de la conversation" },
} satisfies Record<string, MemoWord>;

/** Oran neighbourhoods as they are typed. The agency's default city is Oran. */
export const memoDistricts: MemoWord[] = [
  { words: [], local: ["akid", "akid lotfi"], meaning: "Akid Lotfi (Oran)" },
  { words: [], local: ["gambetta", "gambeta", "قمبيطة", "قامبيطة"], meaning: "Gambetta (Oran)" },
  { words: [], local: ["bir el djir", "bir eldjir", "birdjir", "بئر الجير", "بير الجير"], meaning: "Bir El Djir (Oran)" },
  { words: [], local: ["maraval", "مارافال"], meaning: "Maraval (Oran)" },
  { words: [], local: ["les palmiers", "palmiers"], meaning: "Les Palmiers (Oran)" },
  { words: [], local: ["st hubert", "saint hubert", "sant hubert"], meaning: "Saint-Hubert (Oran)" },
  { words: [], local: ["canastel", "كناستيل"], meaning: "Canastel (Oran)" },
  { words: [], local: ["usto", "يستو"], meaning: "USTO (Oran)" },
  { words: [], local: ["es senia", "senia", "السانية"], meaning: "Es Senia (Oran)" },
  { words: [], local: ["hai sabah", "sabah", "حي الصباح"], meaning: "Haï Sabah (Oran)" },
  { words: [], local: ["point du jour"], meaning: "Point du Jour (Oran)" },
  { words: [], local: ["front de mer"], meaning: "Front de mer (Oran)" },
];

/** Rules learnt from real questions; each one is sent to the model only when its words are in the question. */
export const memoRules: MemoRule[] = [
  { when: /\b(?:loue\w*|location|louer|locataire|yekri|ykri|kra|kira)\b|كراء|يكري/u, rule: "Budget de location sans unité (« 120 000 ») = DA par mois." },
  { when: /\b(?:milliards?|mlyar|melyar)\b|مليار/u, rule: "1 milliard sans « DA » = 10 000 000 DA (centimes). « 1 milliard DA » reste en DA." },
  { when: /\b(?:millions?|mlyoun|melyoun)\b|مليون/u, rule: "1 million sans « DA » = 10 000 DA (centimes)." },
  { when: /\b(?:alf|alef)\b| (?:الف|ألف) /u, rule: "« alf » = 1 000 DA : 50 alf = 50 000 DA." },
  { when: /(?:\b(?:combien|nombre|chhal|ch7al|9adach)\b|شحال|قداش).*(?:\b(?:valide\w*|approuve\w*|tvalidaw|mvalid\w*)\b|مصادق)/u, rule: "Biens validés ou approuvés ≠ biens vendus : compter par date de validation, jamais avec les ventes." },
  { when: /\bf ?\d\b.*\b(?:ou|wela|wala|or)\b.*\bf ?\d\b/u, rule: "« F3 ou F4 » : rooms = 3, roomsMax = 4 ; un budget par typologie → budgetMax = le plus haut, détail en notes." },
  { when: /\bsuivis?\b|متابعة/u, rule: "« ajoute / zid / ktb dans le suivi » = AJOUTER une entrée au suivi du client ; « mes suivis / mes relances » = la liste." },
  { when: /\b(?:buy|rent|sell|inv|int) \d{3,}\b/u, rule: "BUY-…, RENT-… = référence client ; « que cherche RENT-00001 » = ses critères, pas la liste des biens." },
  { when: /\d{9,}.*\b(?:budget|prix|da|dzd|alf|millions?|milliards?|mlyoun|mlyar)\b|\b(?:budget|prix|da|dzd|alf|millions?|milliards?|mlyoun|mlyar)\b.*\d{9,}|\d{2,3} \d{3}\b.*\d{9,}|\d{9,}.*\b\d{2,3} \d{3}\b/u, rule: "Un numéro de téléphone n'est jamais un prix ni un budget." },
];

/** Short examples from past mistakes: question → expected behaviour. */
export const memoExamples: MemoExample[] = [
  { when: /\bsuivi\b/u, question: "ajoute dans le suivi que j'ai proposé V-0000584", expected: "ajout au suivi du client de la conversation, pas la liste des relances" },
  { when: /(?:\b(?:combien|nombre|chhal|ch7al|9adach)\b|شحال|قداش).*\b(?:valide\w*|tvalidaw)\b/u, question: "combien de biens validés ce mois", expected: "biens validés ce mois (date de validation), pas les ventes" },
  { when: /\b(?:yekri|location)\b.*\d/u, question: "zid client yekri F3 budget 50 alf", expected: "locataire, budgetMax 50 000 DA par mois" },
  { when: /\bf ?\d\b.*\b\d{2,3} \d{3}\b/u, question: "F3 120 000 et F4 140 000", expected: "rooms 3, roomsMax 4, budgetMax 140 000, détail en notes" },
  { when: /\b(?:milliards?|mlyar)\b/u, question: "acheteur villa jusqu'à 3 milliards", expected: "budgetMax 30 000 000 DA" },
];

const has = (text: string, word: string) => text.includes(` ${memoPlain(word).trim()} `);

/** Regular expression body (no flags) matching any word of a vocabulary group, on memoPlain text. */
export function memoPattern(group: keyof typeof memoVocabulary) {
  const entry: MemoWord = memoVocabulary[group];
  const words = [...new Set([...entry.words, ...(entry.local ?? [])].map((word) => memoPlain(word).trim()))]
    .sort((a, b) => b.length - a.length).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return `(?<![\\p{L}\\p{N}])(?:${words.join("|")})(?![\\p{L}\\p{N}])`;
}

/**
 * The memo lines that matter for this question, for the model prompt: matching rules, the meaning of the
 * Darija or local words it contains (at most `limit` lines), and at most one example. Empty when nothing matches.
 */
export function memoFor(question: string, limit = 6) {
  const text = memoPlain(question);
  const rules = memoRules.filter(({ when }) => when.test(text)).map(({ rule }) => rule);
  // French words the model already knows cost tokens for nothing: only Darija, Arabic and local names are explained.
  const words = [...Object.values(memoVocabulary), ...memoDistricts].flatMap(({ local = [], meaning }: MemoWord) => {
    const found = local.find((word) => has(text, word));
    return found ? [`${found} = ${meaning}`] : [];
  });
  const example = memoExamples.find(({ when }) => when.test(text));
  const lines = [...rules, ...words].slice(0, limit);
  // The example only when the question needs few other lines.
  if (example && lines.length < 4) lines.push(`Ex. « ${example.question} » → ${example.expected}`);
  return lines.length ? `\nAgency memo (Oran, Algeria):\n- ${lines.join("\n- ")}` : "";
}

// ─── Demandes intéressantes (règles du gérant, 15/12/2026) ───────────────────────────────────────────
// 1 milliard = 10 000 000 DA. A buyer whose maximum budget (or minimum when only that is known) reaches the
// threshold of his kind of demand is an interesting opportunity. The most demanding rule that matches wins.

export type DemandLevel = "intéressante" | "très intéressante";
export type InterestingDemand = {
  label: string; level: DemandLevel; minBudget: number;
  /** Wanted property types, as in the client file (wantedPropertyType); empty = any type. */
  types: string[];
  /** Exact number of rooms asked (F3 = 3), when the rule is about one typology. */
  rooms?: number;
  /** Words that must be in the client's notes, wanted type or preferred location (memoPlain form). */
  words?: string[];
};

const milliards = (value: number) => value * 10_000_000;

export const interestingDemands: InterestingDemand[] = [
  { label: "villa moderne dès 10 milliards", level: "très intéressante", minBudget: milliards(10), types: ["villa"], words: ["moderne", "neuve", "contemporaine"] },
  { label: "vieille bâtisse dès 5 milliards", level: "très intéressante", minBudget: milliards(5), types: ["villa", "maison", "autre", ""], words: ["vieille batisse", "vieilles batisses", "batisse", "ancienne", "a renover", "a demolir", "carcasse", "dar 9dima", "dar qdima"] },
  { label: "appartement vue sur mer directe, 1re ligne, dès 5 milliards", level: "très intéressante", minBudget: milliards(5), types: ["appartement"], words: ["vue sur mer", "vue mer", "front de mer", "premiere ligne", "1ere ligne", "1re ligne", "pieds dans l eau"] },
  { label: "local commercial dès 5 milliards", level: "très intéressante", minBudget: milliards(5), types: ["local commercial", "commercial", "local"] },
  { label: "villa dès 5 à 6 milliards", level: "très intéressante", minBudget: milliards(5), types: ["villa"] },
  { label: "appartement F4 dès 3 milliards", level: "très intéressante", minBudget: milliards(3), types: ["appartement"], rooms: 4 },
  { label: "appartement F3 dès 2 milliards", level: "intéressante", minBudget: milliards(2), types: ["appartement"], rooms: 3 },
];

export type DemandCriteria = {
  type?: string; budgetMax?: number; budgetMin?: number; priceCurrency?: string;
  wantedPropertyType?: string; rooms?: number; roomsMax?: number; extraNotes?: string; preferredLocation?: string;
};

/** The interesting-demand rule a buyer meets, or null (sellers, renters, foreign currency and missing budgets never do). */
export function interestingDemand(client: DemandCriteria): InterestingDemand | null {
  if (client.type && !["BUYER", "INVESTOR"].includes(client.type)) return null;
  if (client.priceCurrency && client.priceCurrency !== "DZD") return null;
  const budget = client.budgetMax ?? client.budgetMin;
  if (typeof budget !== "number" || !(budget > 0)) return null;
  const type = memoPlain(client.wantedPropertyType ?? "").trim();
  const text = memoPlain([client.wantedPropertyType, client.extraNotes, client.preferredLocation].filter(Boolean).join(" "));
  // F3 ou F4 (rooms 3, roomsMax 4) is both an F3 and an F4 demand.
  const roomsAsked = (rooms: number) => client.rooms !== undefined && (client.roomsMax !== undefined ? client.rooms <= rooms && rooms <= client.roomsMax : client.rooms === rooms);
  return interestingDemands.find((rule) =>
    budget >= rule.minBudget
    && (!rule.types.length || rule.types.includes(type) || (type === "" && rule.types.includes("")))
    && (rule.rooms === undefined || roomsAsked(rule.rooms))
    && (!rule.words || rule.words.some((word) => has(text, word)))) ?? null;
}

/** « Demande très intéressante (F4 dès 3 milliards) », or "" for an ordinary demand. */
export function interestingDemandNote(client: DemandCriteria) {
  const rule = interestingDemand(client);
  return rule ? `Demande ${rule.level} (${rule.label})` : "";
}

/** One prompt line on the thresholds, only when the question is about interesting demands or opportunities. */
export function interestingDemandsMemo(question: string) {
  const text = memoPlain(question);
  if (!/ (?:interessant\w*|opportunit\w*|bonnes? affaires?|serieux|chauds?|mzyan\w*|mlee7\w*) /u.test(text)) return "";
  return `\nDemandes intéressantes de l'agence (acheteurs, budget max) : ${interestingDemands.map((rule) => `${rule.label} = ${rule.level}`).join(" ; ")}.`;
}

/** « clients intéressants », « demandes intéressantes », « les bonnes opportunités », « clients mzyanin »: the list by thresholds. */
export function interestingClientsQuestion(question: string) {
  const text = memoPlain(question);
  if (/ (?:ajoute|ajouter|cree|creer|zid|retiens|sache|saches|apprends|memorise|3qel|khass\w*) /u.test(text)) return false;
  return / (?:clients?|demandes?|acheteurs?|dossiers?|opportunites?) /u.test(text)
    && / (?:interessant\w*|opportunites?|bonnes? affaires?|mzyan\w*|mlee7\w*|mli7\w*) /u.test(text)
    && text.trim().split(" ").length <= 14;
}

/**
 * « Un acheteur F4 avec 3,5 milliards, c'est une demande intéressante ? »: the criteria written in the question,
 * or null when it is not such a question (no « intéressant », no budget in milliards or DA).
 */
export function demandInQuestion(question: string): DemandCriteria | null {
  const text = memoPlain(question.replace(/(\d),(\d)/g, "$1.$2"));
  if (!/ (?:interessant\w*|mzyan\w*|mlee7\w*|mli7\w*|opportunite) /u.test(text)) return null;
  if (/ (?:retiens|sache|saches|apprends|memorise|3qel|khass\w*) /u.test(text)) return null;
  const raw = question.replace(/(\d),(\d)/g, "$1.$2").replace(/\s+/g, " ");
  const milliard = raw.match(/(\d+(?:\.\d+)?)\s*(?:milliards?|mlyar|melyar|مليار)/i);
  const da = raw.match(/(\d[\d\s]{5,})\s*(?:da|dzd|dinars?)\b/i);
  const budget = milliard ? Number(milliard[1]) * 10_000_000 : da ? Number(da[1].replace(/\s/g, "")) : undefined;
  if (!budget) return null;
  const rooms = text.match(/ [ft] ?(\d) /u);
  const type = / villas? /u.test(text) ? "Villa" : / (?:locals?|locaux) /u.test(text) ? "Local Commercial"
    : / (?:maisons?|batisses?) /u.test(text) ? "Maison" : / terrains? /u.test(text) ? "Terrain"
    : rooms || / (?:appartements?|apparts?) /u.test(text) ? "Appartement" : undefined;
  return { type: "BUYER", budgetMax: budget, wantedPropertyType: type, rooms: rooms ? Number(rooms[1]) : undefined, extraNotes: question };
}

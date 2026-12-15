// Fixed table of the words used to ask for property counts, in French, Algerian Darija (latin and arabic
// letters) and mixed. The code decides which statistic is meant, so « validés » can never become closed deals.

import { memoPattern } from "@/lib/assistant-memo";

export type ListingState = "validated" | "published" | "active" | "pending" | "archived" | "deals";
export type StatPeriod = "today" | "yesterday" | "week" | "last_week" | "month" | "last_month" | "year" | "all";

/** Lower case, no accents (Arabic hamza on alef removed too, so the patterns use a plain ا), Arabic letters kept, digits used in arabizi (3, 7, 9) kept. */
export function plainWords(text: string) {
  return ` ${text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[’'`]/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
}

const countWords = /\b(?:combien|cb|nombre|chhal|ch7al|chehal|chhel|ch7el|sh7al|chal|9adach|qadach|kadach|9adech|kam|how many|total)\b|كم|شحال|قداش|عدد|كاش/u;
const listingWords = /\b(?:biens?|produits?|annonces?|proprietes?|logements?|apparts?|appartements?|villas?|locaux|local|maisons?|immobiliers?|offres?|bien|biyout|byout|dyar|dar|chqaq|chqa|annonce)\b|عقار|عقارات|منتوج|منتوجات|اعلان|اعلان|اعلانات|اعلانات|بيوت|ديار|شقق|شقة|سلع/u;

// Order matters: « non validés » / « mazal ma tvalidawch » are pending, not validated.
const stateWords: [ListingState, RegExp][] = [
  ["deals", /\b(?:vendus?|vendues?|loues?|louees?|affaires?|conclus?|conclues?|deals?|tba3|tba3ou|tba3o|tbaa|tkraw|tkra|tkrat|mba3|mbi3|tsakrat|tsakrou)\b|مباع|تباع|تباعو|تكراو|صفق|بيعات/u],
  ["pending", /\b(?:en attente|attente|pending|a valider|non valides?|non validees?|pas encore valides?|pas valides?|mazal ma|mazalhom|ma tvalidawch|ma validawch|mamvalidyin)\b|مازال|في الانتظار|غير مصادق|ما تفاليداوش/u],
  ["archived", /\b(?:archives?|archivees?|archivage|t?archivaw|mar?chiv\w*)\b|مؤرشف|ارشيف|ارشيف|تارشفو/u],
  ["published", /\b(?:publies?|publiees?|publication|en ligne|en ligne|tpubliaw|publiyin|mpubli\w*|tnchrou)\b|منشور|نشرنا|تنشرو|تبوبليكاو/u],
  ["validated", /\b(?:valides?|validees?|validation|approuves?|approuvees?|tvalidaw|validina|validit|validyin|mvalid\w*|msad9in|accept\w*)\b|مصادق|تفاليداو|موافق|مقبول/u],
  ["active", /\b(?:actifs?|actives?|disponibles?|dispo|en vente|en location|mawjoudin|kaynin|kayen|dispos)\b|متوفر|متاح|موجودين|كاينين/u],
];

const periodWords: [StatPeriod, RegExp][] = [
  ["last_month", /\b(?:mois (?:dernier|passe|precedent)|chhar li fat|chhar li fet|chher li fat|chhar lfat)\b|الشهر الماضي|الشهر اللي فات|الشهر لي فات/u],
  ["last_week", /\b(?:semaine (?:derniere|passee|precedente)|simana li fatt?|simana lfat|semaine li fat)\b|الاسبوع الماضي|السيمانة اللي فاتت|السيمانة لي فاتت/u],
  ["month", /\b(?:ce mois|cette mois|du mois|mois ci|had chhar|had chher|had ch har|had lmois|had l mois|hadchhar|f had chhar|ce moi|this month)\b|هذا الشهر|هاد الشهر|هاذ الشهر|الشهر هذا/u],
  ["week", /\b(?:cette semaine|la semaine|had simana|had semaine|had l semaine|hadsimana|this week)\b|هذا الاسبوع|هاد السيمانة|هاذ السيمانة/u],
  ["year", /\b(?:cette annee|cette an|l annee|had l3am|had l aam|had 3am|this year)\b|هذا العام|هاد العام|هذه السنة|هاذ العام/u],
  ["yesterday", /\b(?:hier|lbare7|lbareh|el bare7|yesterday)\b|البارح|امس|امس/u],
  ["today", /\b(?:aujourd hui|auj|lyoum|lyom|el youm|today)\b|اليوم|ليوم/u],
];

/** « combien de biens validés ce mois », « chhal kayen men bien validé had chhar », « شحال من عقار مصادق هاد الشهر ». */
export function listingStatQuestion(question: string): { state: ListingState; period: StatPeriod } | null {
  const text = plainWords(question);
  if (!countWords.test(text)) return null;
  const state = stateWords.find(([, words]) => words.test(text))?.[0];
  if (!state) return null;
  // « combien d'affaires conclues » needs no property word; the other states do.
  if (state !== "deals" && !listingWords.test(text)) return null;
  const period = periodWords.find(([, words]) => words.test(text))?.[0] ?? "all";
  return { state, period };
}

// Words that make the creation and negotiation instructions useful to the model. Without them, the planner
// is asked with a shorter prompt (and retried with the full one if it still picks such an action).
const creationVerbs = /\b(?:ajout\w*|rajout\w*|nouveaux?|nouvelles?|enregistr\w*|cree[rz]?|creation|add|new|zid|zidli|zidi|zido|zidlna|zidou|sajal|sajjal|sajel|sajjel|sajli|dakhal|dakhel|dkhel|record)\b|سجل|زيد|اضف|ضيف|جديد|دخل/u;
const creationObjects = /\b(?:clients?|biens?|apparts?|appartements?|villas?|maisons?|locaux|local|terrains?|studios?|duplex|residences?|promotions?|f\d|t\d|locataires?|acheteurs?|vendeurs?|proprietaires?)\b|زبون|كليان|شقة|عقار|فيلا|دار/u;
const clientNeed = /\b(?:cherche|recherche|recherchons|looking|yhawes|yhaws|ydawer|ydawar|bgha|bghit|yebghi|veut|souhaite)\b|يحوس|يدور|يبحث|حاب/u;
const pipelineWords = /\b(?:nego\w*|offre|acompte|versement|avance|arrhes|clotur\w*|conclu\w*|deal|signature|compromis|feedback|retour|interess\w*|aime|plu|3jbou|3jbato|3jbatou|3jbatha|3jbha|habbha|habha|ma 3jbatouch|vendu|loue|prix final|commission|3arboun|arboun)\b|تفاوض|عربون|صفقة|عجب|عجبو|عجبها|تسبيق/u;

export function looksLikeCreation(question: string, hasPhone: boolean) {
  const text = plainWords(question);
  return (creationVerbs.test(text) && creationObjects.test(text)) || (hasPhone && clientNeed.test(text));
}

export function looksLikePipeline(question: string) {
  return pipelineWords.test(plainWords(question));
}

const clientWords = /\b(?:clients?|clientes?|acheteurs?|locataires?|prospects?|kliyan|klyan|clyan|zbayen|zboun|zbon)\b|زبون|زباين|زبائن|كليان|عملاء|عميل/u;
const newWords = /\b(?:nouveaux?|nouvelles?|new|ajoutes?|ajoutees?|enregistres?|inscrits?|jdid|jdida|jdad|jdod|tzadou|tzadu|tzado|tsajlou|tsajlo|dakhlou)\b|جديد|جدد|جداد|تزادو|تسجلو|دخلو/u;

/** « combien de nouveaux clients ce mois », « ch7al men client jdid had simana », « شحال من زبون جديد هذا الشهر ». */
export function newClientsQuestion(question: string): { period: StatPeriod } | null {
  const text = plainWords(question);
  if (!countWords.test(text) || !clientWords.test(text) || !newWords.test(text) || listingWords.test(text)) return null;
  return { period: periodWords.find(([, words]) => words.test(text))?.[0] ?? "all" };
}

const searchWords = /\b(?:cherche\w*|recherche\w*|veut|voudrait|souhaite|besoin|looking|yhawes|yhaws|yhawas|ydawer|ydawar|ydour|bgha|yebghi|yabghi|ybghi|critere\w*)\b|يحوس|يدور|يبحث|يبغي|حاب|بغا/u;
const proposalWords = /\b(?:propos\w*|envoi\w*|envoy\w*|ab3at|ba3at|sift|siftlou|ajout\w*|zid|sajel|visite\w*|rdv|message|appel\w*)\b|ابعث|اقترح|زيد|سجل/u;
const askWhat = /\b(?:quoi|que|qu|quel|quelle|quels|chno|chnou|chnowa|wach|ach|wech|chkoun|what)\b|شنو|واش|اش|ماذا|وش/u;

/**
 * « que cherche BUY-00001 ? », « wach yhawes BUY-00001 », « il cherche quoi ? » (client of the conversation):
 * the client's own search, not a list of the agency's properties. Returns the reference, or "" for the
 * client of the conversation; null when the question asks something else.
 */
export function clientSearchQuestion(question: string, hasClientContext: boolean): string | null {
  const reference = question.match(/\b(?:BUY|RENT|SELL|INV|INT)-\d{3,}\b/i)?.[0].toUpperCase();
  const text = plainWords(question);
  if (!searchWords.test(text) || proposalWords.test(text)) return null;
  if (reference) return text.trim().split(" ").length <= 8 ? reference : null;
  // Without a reference: only a short « il cherche quoi » about the client already discussed.
  return hasClientContext && askWhat.test(text) && text.trim().split(" ").length <= 6 ? "" : null;
}

// « ajoute dans le suivi de +33… que j'ai proposé V-0000584 », « zid f suivi bli b3atlo V-0000584 »: a new suivi
// entry for a client, never the list of relances. « mes suivis », « affiche les suivis » have no writing verb.
// The words come from the agency memo (lib/assistant-memo.ts).
const addToFollowUp = new RegExp(`${memoPattern("addVerbs")}(?: \\S+){0,3} ${memoPattern("followUp")}`, "u");
const proposedWords = new RegExp(memoPattern("proposed"), "u");
const visitedWords = new RegExp(memoPattern("visited"), "u");
const whatsappWords = new RegExp(memoPattern("whatsapp"), "u");
const callWords = new RegExp(memoPattern("call"), "u");
const darijaWords = /\b(?:zid|zidi|zidli|ktb|kteb|ekteb|ktebli|kteblo|sajel|sajjel|sajli|sajal|bli|belli|beli|ta3|dyal|f|fel|lih|lah)\b/u;

export type FollowUpNoteRequest = {
  /** Property reference written in the message, upper case and 7 digits: V-0000584. */
  listing?: string;
  /** Client named in the message: phone, reference (BUY-00001) or name. */
  client?: string;
  /** What to note, as the user wrote it (after « que », « bli » or « : »). */
  note: string;
  proposed: boolean;
  visited: boolean;
  channel?: "WHATSAPP" | "CALL";
  language: "fr" | "ar" | "darija";
};

/** An ADD to a client's suivi, or null (a list of relances or anything else is left to the rest of the assistant). */
export function followUpNoteRequest(question: string): FollowUpNoteRequest | null {
  const text = plainWords(question);
  if (!addToFollowUp.test(text)) return null;
  const listingMatch = question.match(/\b([VL])-?\s?(\d{3,7})\b/i);
  const listing = listingMatch ? `${listingMatch[1].toUpperCase()}-${listingMatch[2].padStart(7, "0")}` : undefined;
  const phone = [...question.matchAll(/(?<![\p{L}\d-])(?:\+|0)\d(?:[\d\s().-]*\d)(?![\p{L}\d])/gu)]
    .map(([value]) => value.trim()).find((value) => /^\d{8,15}$/.test(value.replace(/\D/g, "")));
  const reference = question.match(/\b(?:BUY|RENT|SELL|INV|INT)-\d{3,}\b/i)?.[0].toUpperCase();
  // « suivi de Karim Benali que… », « suivi ta3 Karim bli… »
  const named = question.match(/suivis?\s+(?:de|du|d['’]|ta3|ta3a|dyal|l|pour|of)\s*(.+?)(?=\s+(?:que|qu['’]|qu|bli|belli|beli|li|that)\b|\s*[:,;]|$)/iu)?.[1]?.trim();
  const usableName = named && !/^(?:ce|cet|cette|le|la|mon|notre|lui|elle|client|cliente|had)\b/i.test(named)
    && named.split(/\s+/).length <= 4 && !/\d/.test(named) ? named : undefined;
  const note = (question.match(/(?:\b(?:que|qu['’]|qu(?=\s)|bli|belli|beli|that)\s*|:\s*)([\s\S]+)$/iu)?.[1] ?? "").trim();
  return {
    listing,
    client: phone ?? reference ?? usableName,
    note,
    proposed: proposedWords.test(text),
    visited: visitedWords.test(text),
    channel: whatsappWords.test(text) ? "WHATSAPP" : callWords.test(text) ? "CALL" : undefined,
    language: /[؀-ۿ]/.test(question) ? "ar" : darijaWords.test(text) ? "darija" : "fr",
  };
}

// « il préfère WhatsApp », « il a un budget de 15 millions », « yerja3 f janvier »: an explicit fact about the
// client of the conversation, to be written on the client's notes. Questions, requests and visit feedback are not facts.
const clientFactWords = new RegExp(memoPattern("clientFact"), "u");
const factFirst = new RegExp(`^ ${memoPattern("clientFact")}`, "u");
const factSubject = /^ (?:il|elle|le client|la cliente|ce client|cette cliente|monsieur|madame|mr|mme|howa|hiya|rah|raha|l client|lclient|hada|hadi|(?:(?:buy|rent|sell|inv|int) \d{3,})|هو|هي|الزبون|الكليان)\b/u;
const notAFact = /\b(?:wach|wech|ach|chno|chnou|quoi|quel|quelle|combien|chhal|ch7al|est ce que|cherche\w*|recherche\w*|yhawes|ydawer|visit\w*|rdv|propose\w*|proposi\w*|envoie|envoi|ecris|rappelle moi|fekarni|affiche|montre|liste|warini|3tini)\b|واش|شنو|شحال/u;

const darijaFactWords = /\b(?:ybghi|tbghi|yfadd?el|tfadd?el|y7eb|t7eb|yerja3|terja3|yskon|tskon|ykhdem|tkhdem|msafer|msafra|howa|hiya|rah|raha|ta3o|ta3ha|dyalo|dyalha|3ando|3andha|yjaweb\w*|tjaweb\w*|yrepondi\w*)\b/u;

export function clientFactIn(question: string): { fact: string; language: "fr" | "ar" | "darija" } | null {
  if (question.includes("?") || question.length > 200) return null;
  const text = plainWords(question);
  // The subject (« il », « howa »…) or, in Darija and Arabic, the fact word itself opens the sentence.
  if (!clientFactWords.test(text) || notAFact.test(text) || !(factSubject.test(text) || factFirst.test(text))) return null;
  if (/\b[VL]-?\d{3,7}\b/i.test(question) || followUpNoteRequest(question) || looksLikePipeline(question)) return null;
  const fact = question.trim().replace(/[.!\s]+$/u, "");
  return { fact, language: /[\u0600-\u06FF]/.test(question) ? "ar" : darijaWords.test(text) || darijaFactWords.test(text) ? "darija" : "fr" };
}

/** « il », « ce client », « lih »: the question is about the client already discussed. */
export const mentionsClient = (question: string) => new RegExp(memoPattern("clientPronoun"), "u").test(plainWords(question));
/** « ce bien », « hada l bien »: the question is about the property already discussed. */
export const mentionsProperty = (question: string) => new RegExp(memoPattern("propertyPronoun"), "u").test(plainWords(question));

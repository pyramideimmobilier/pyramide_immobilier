// Fixed table of the words used to ask for property counts, in French, Algerian Darija (latin and arabic
// letters) and mixed. The code decides which statistic is meant, so « validés » can never become closed deals.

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

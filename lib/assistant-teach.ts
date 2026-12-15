import dbConnect from "@/lib/mongoose";
import { isAgencyScope, type AssistantScope } from "@/lib/assistant-access";
import { currentInterestingDemands, defaultInterestingDemands, inMilliards, memoPlain, setThresholdOverrides } from "@/lib/assistant-memo";
import { keywords } from "@/lib/assistant-feedback";

// The manager teaches the assistant a rule in plain words: « je veux que tu saches que… », « retiens que… »,
// « 3qel bli… ». The message itself is the rule, kept in assistant_feedback (type "rule"), and the rules close
// to a later question are added to the model prompt. A follow-up such as « tout ça » or « toutes les infos que
// je t'ai données » means the previous message; the same clarification is never asked twice in a row.

type Language = "fr" | "en" | "ar" | "darija";

const teachingStart = [
  "je veux que tu saches", "je voudrais que tu saches", "il faut que tu saches", "faut que tu saches", "tu dois savoir",
  "je veux que tu retiennes", "il faut que tu retiennes", "je veux que tu apprennes", "je veux que tu memorises",
  "retiens bien", "retiens que", "retiens", "retenez", "apprends que", "apprends", "sache que", "sachez que", "a savoir",
  "memorise que", "memorise ca", "memorise ces", "memorise les", "memorise cette", "memorise", "garde en memoire", "garde en tete", "note bien que",
  "pour ton information", "pour info", "nouvelle regle", "regle", "remember that", "keep in mind",
  "3qel bli", "3qel", "a3qel", "khassek t3ref bli", "khassek t3ref", "khass t3ref bli", "khass t3ref", "lazem t3ref bli", "lazem t3ref", "3ref bli", "7fed bli", "7fed had", "hfed bli",
  "اعقل بلي", "عقل بلي", "لازم تعرف", "خاصك تعرف", "احفظ",
].map((words) => memoPlain(words).trim()).sort((a, b) => b.length - a.length);

/** Words of a message about the agency's work (demands, budgets, types), not a personal matter. */
const agencyWords = / (?:demandes?|clients?|acheteurs?|vendeurs?|locataires?|budgets?|milliards?|millions?|mlyar|mlyoun|biens?|appartements?|apparts?|villas?|locals?|locaux|terrains?|maisons?|batisses?|f ?\d|interessant\w*|opportunit\w*|prix|commissions?|visites?|suivis?|relances?|agents?|annonces?) /u;

/** Darija in latin letters (3qel, khassek, bli, kolchi…): the confirmation is written in Darija too. */
export const looksDarija = (question: string) => / (?:3qel|a3qel|khass\w*|lazem|t3ref|3ref|bli|belli|kolchi|kolch|ga3|7fed|hfed|ta3|dyal|rah|wach|ila|golt\w*|mzyan\w*|mlee7\w*|mli7\w*|mlyar|milyar|men) /u.test(memoPlain(question));

/** A text about the agency's work (demands, budgets, property types…), as opposed to a personal matter. */
export const aboutAgency = (text: string) => agencyWords.test(memoPlain(text));

/** The rule written after a teaching phrase at the start of the message, or null. */
export function teachingIn(question: string) {
  const text = memoPlain(question).trim();
  const start = teachingStart.find((words) => text === words || text.startsWith(`${words} `));
  if (!start) return null;
  // Drop the teaching phrase itself (« je veux que tu saches que ») but keep the user's own words.
  const words = start.split(" ").length;
  let rest = question.trim();
  for (let i = 0; i < words; i++) rest = rest.replace(/^[^\p{L}\p{N}]*[\p{L}\p{N}]+/u, "");
  rest = rest.replace(/^[\s,:;.!-]*(?:que |qu['’]|bli |بلي )?/iu, "").trim();
  return { rule: rest, agency: agencyWords.test(memoPlain(rest)) };
}

/** « tout », « tout ça », « toutes les infos que je t'ai données », « kolchi », « ga3 li golt »: the previous message. */
export function refersToPrevious(question: string) {
  const text = memoPlain(question);
  return / (?:tout|tous|toutes|kolchi|kolch|ga3|gaa|كلش|كلشي|قاع) /u.test(text)
    && (/ (?:info\w*|ca|cela|ce que|ce qu|donne\w*|dit|ecrit|envoye\w*|precedent\w*|message|golt|goltlek|ktebt|li golt|ce) /u.test(text) || text.trim().split(" ").length <= 3);
}

const clarifications = ["que souhaitez vous memoriser exactement", "wach exactement n7fedlek", "what exactly should i remember", "que dois je retenir exactement"];
/** The last answer was a « what should I remember? » question. */
export const askedWhatToRemember = (lastAnswer?: string) => Boolean(lastAnswer) && clarifications.some((words) => memoPlain(lastAnswer!).includes(` ${words} `));

/**
 * What the user is teaching or asking to remember with this message, or null when it is something else.
 * After a « what should I remember? » the answer itself is the content, and « tout ça » is the message before.
 */
export function teachingRequest(question: string, history: string[], lastAnswer?: string) {
  const taught = teachingIn(question);
  if (taught?.rule && taught.rule.length >= 8) return { text: taught.rule, agency: taught.agency, explicit: true };
  if (taught && !askedWhatToRemember(lastAnswer)) {
    // « retiens ça », « mémorise tout ça »: the message before is the content.
    const previous = history.at(-1);
    if (previous && refersToPrevious(question)) {
      const earlier = teachingIn(previous)?.rule || previous.trim();
      return { text: earlier, agency: agencyWords.test(memoPlain(earlier)), explicit: true };
    }
    return null;
  }
  if (!askedWhatToRemember(lastAnswer)) return null;
  const previous = history.at(-1);
  // The question was asked once already: never ask it again, take the message the user refers to or this one.
  const text = refersToPrevious(question) && previous ? teachingIn(previous)?.rule || previous.trim() : question.trim();
  return text ? { text, agency: agencyWords.test(memoPlain(text)), explicit: false } : null;
}

export type TaughtRule = { type: "rule" | "threshold"; text?: string; key?: string; minBudget?: number; userId: string; role: string; createdAt: Date; updatedAt?: Date };

async function rules() {
  const mongoose = await dbConnect();
  return mongoose.connection.db!.collection<TaughtRule>("assistant_feedback");
}

/** The rule in a few short lines, for the confirmation: one line per sentence, at most 8. */
export function ruleSummary(text: string) {
  const lines = text.split(/\n+|(?<=[.;!?])\s+|\s+(?:et|puis)\s+(?=(?:les?|la|des|une?|pour|f ?\d|appartements?|villas?|locaux|locals?|vieilles?)\b)/iu)
    .map((line) => line.replace(/^[\s,;:.\-•*]+|[\s,;:.]+$/g, "").trim()).filter((line) => line.length > 2);
  return lines.slice(0, 8).map((line) => line.length > 160 ? `${line.slice(0, 157)}…` : line);
}

/** Saves a manager's rule; an agent is told politely that only the manager teaches rules. */
export async function saveTaughtRule(scope: AssistantScope, text: string, language: Language) {
  const say = (fr: string, en: string, ar: string, darija: string) => ({ fr, en, ar, darija })[language];
  if (!isAgencyScope(scope)) {
    return { answer: say(
      "Seul le gérant peut m’apprendre une règle pour toute l’agence. Pour la garder pour vous, dites « note : … ».",
      "Only the manager can teach me a rule for the whole agency. To keep it for yourself, say \"note: …\".",
      "المدير وحده يمكنه أن يعلمني قاعدة لكل الوكالة. لحفظها لنفسك قل « ملاحظة: … ».",
      "Ghir l gérant li y9der y3allemni règle l l’agence kamla. Ila bghit t7fedha lik, goul « note : … ».") };
  }
  const rule = text.trim().slice(0, 3000);
  const collection = await rules();
  // The same rule sent twice is kept once.
  await collection.updateOne({ type: "rule", text: rule }, { $setOnInsert: { type: "rule", text: rule, userId: scope.userId, role: scope.role, createdAt: new Date() } }, { upsert: true });
  cache = undefined;
  const lines = ruleSummary(rule);
  return { answer: `${say("Compris, je retiens :", "Understood, I will remember:", "فهمت، سأتذكر:", "Fhamt, n3qel :")}\n${lines.map((line) => `• ${line}`).join("\n")}`, records: [] };
}

let cache: { at: number; rows: string[] } | undefined;

/** The taught rules that share words with the question, as prompt lines (at most 3, empty when none). */
export async function taughtRulesFor(question: string, limit = 3) {
  try {
    if (!cache || Date.now() - cache.at > 60_000) {
      const rows = await (await rules()).find({ type: "rule" }, { projection: { text: 1 } }).sort({ createdAt: -1 }).limit(200).toArray();
      cache = { at: Date.now(), rows: rows.map((row) => row.text ?? "") };
    }
    const asked = keywords(question);
    const close = cache.rows.map((text) => {
      let shared = 0;
      for (const word of keywords(text)) if (asked.has(word)) shared++;
      return { text, shared };
    }).filter(({ shared }) => shared >= 2).sort((a, b) => b.shared - a.shared).slice(0, limit);
    return close.length ? `\nRules taught by the manager (follow them):\n${close.map(({ text }) => `- ${text.slice(0, 400)}`).join("\n")}` : "";
  } catch {
    // A storage failure must not stop the answer.
    return "";
  }
}

// ─── Thresholds of the « demandes intéressantes », changed by the manager in plain words ───────────────
// Kept in assistant_feedback as { type: "threshold", key, minBudget }; the defaults are in lib/assistant-memo.ts.

let thresholdsAt = 0;
/** Loads the manager's changed thresholds (at most once a minute) so the interesting-demand code uses them. */
export async function loadThresholds() {
  if (Date.now() - thresholdsAt < 60_000) return;
  try {
    const rows = await (await rules()).find({ type: "threshold" }, { projection: { key: 1, minBudget: 1 } }).toArray();
    setThresholdOverrides(Object.fromEntries(rows.filter((row) => typeof row.minBudget === "number").map((row) => [row.key, row.minBudget])));
    thresholdsAt = Date.now();
  } catch {
    // A storage failure keeps the thresholds already known.
  }
}

/** « Compris : villa très intéressante dès 6 milliards (avant 5). » Only the manager changes a threshold. */
export async function saveThreshold(scope: AssistantScope, change: { id: string; budget: number }, language: Language) {
  const say = (fr: string, en: string, ar: string, darija: string) => ({ fr, en, ar, darija })[language];
  if (!isAgencyScope(scope)) {
    return { answer: say(
      "Seul le gérant peut changer les seuils des demandes intéressantes.",
      "Only the manager can change the interesting-demand thresholds.",
      "المدير وحده يمكنه تغيير عتبات الطلبات المهمة.",
      "Ghir l gérant li y9der ybeddel les seuils ta3 les demandes intéressantes.") };
  }
  thresholdsAt = 0;
  await loadThresholds();
  const before = currentInterestingDemands().find((item) => item.id === change.id);
  const base = defaultInterestingDemands.find((item) => item.id === change.id);
  if (!before || !base) return { answer: say("Je n’ai pas reconnu ce seuil.", "I did not recognise this threshold.", "لم أتعرف على هذه العتبة.", "Ma fhamtch ina seuil.") };
  const collection = await rules();
  await collection.updateOne({ type: "threshold", key: change.id }, { $set: { minBudget: change.budget, userId: scope.userId, role: scope.role, updatedAt: new Date() }, $setOnInsert: { type: "threshold", key: change.id, createdAt: new Date() } }, { upsert: true });
  thresholdsAt = 0;
  await loadThresholds();
  const name = base.name.replace(/,$/, "");
  return { answer: language === "darija"
    ? `Fhamt : ${name} ${before.level} men ${inMilliards(change.budget)} mlyar (9bel ${inMilliards(before.minBudget)}).`
    : `Compris : ${name} ${before.level} dès ${inMilliards(change.budget)} milliards (avant ${inMilliards(before.minBudget)}).`, records: [] };
}

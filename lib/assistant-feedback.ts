import dbConnect from "@/lib/mongoose";
import { memoPlain } from "@/lib/assistant-memo";

// 👎 under an answer: the user writes the right answer. Kept in assistant_feedback, never shown in the app.
// A new question close to a corrected one gets that correction as an example in the model prompt (2 at most).
// scripts/export-assistant-feedback.mjs exports them, to move them into lib/assistant-memo.ts and the tests.

export type AssistantFeedback = {
  question: string; answer: string; correction: string; intent?: string;
  userId: string; role: string; conversationId?: string; createdAt: Date;
};

async function feedback() {
  const mongoose = await dbConnect();
  return mongoose.connection.db!.collection<AssistantFeedback>("assistant_feedback");
}

export async function saveAssistantFeedback(entry: Omit<AssistantFeedback, "createdAt">) {
  await (await feedback()).insertOne({ ...entry, createdAt: new Date() });
  cache = undefined;
}

// Words that say nothing about what is asked.
const stop = new Set("le la les un une des de du d l a au aux et ou en dans pour sur par avec que qui quoi je j tu il elle on nous vous ils me moi mon ma mes ton ta tes son sa ses ce cet cette ces est sont ai as y ya f fi fel l3 ta3 dyal had hada w wa men mn bach li ki kifach wach rah raha 3la ila".split(" "));
export const keywords = (text: string) => new Set(memoPlain(text).trim().split(" ").filter((word) => word.length > 1 && !stop.has(word)));

/** Share of the words of the shorter question found in the other one: 1 for the same words. */
export function closeness(a: string, b: string) {
  const left = keywords(a), right = keywords(b);
  if (!left.size || !right.size) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared++;
  return shared / Math.min(left.size, right.size) * Math.min(1, Math.min(left.size, right.size) / 2);
}

let cache: { at: number; rows: Pick<AssistantFeedback, "question" | "correction">[] } | undefined;

/** The corrections of the questions closest to this one, as prompt lines (empty when none is close). */
export async function correctionsFor(question: string, limit = 2) {
  try {
    if (!cache || Date.now() - cache.at > 60_000) {
      const rows = await (await feedback()).find({ type: { $nin: ["rule", "threshold"] } } as never, { projection: { question: 1, correction: 1 } }).sort({ createdAt: -1 }).limit(500).toArray();
      cache = { at: Date.now(), rows };
    }
    const close = cache.rows.map((row) => ({ row, score: closeness(question, row.question) }))
      .filter(({ score }) => score >= 0.75).sort((a, b) => b.score - a.score).slice(0, limit);
    return close.length ? `\nCorrections given by the agency for close questions (follow them):\n${close.map(({ row }) => `- « ${row.question.slice(0, 160)} » → ${row.correction.slice(0, 240)}`).join("\n")}` : "";
  } catch {
    // A storage failure must not stop the answer.
    return "";
  }
}

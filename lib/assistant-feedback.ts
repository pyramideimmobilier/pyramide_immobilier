import dbConnect from "@/lib/mongoose";
import { memoPlain } from "@/lib/assistant-memo";

import { conversationMessages } from "@/lib/assistant-history";

// 👎 under an answer: one click marks it as a bad answer. The whole conversation is kept with it in
// assistant_feedback (type "flag"), never shown in the app, so the agency can read it again and fix the
// assistant (scripts/export-assistant-feedback.mjs). A second click takes the mark back.

export type FlaggedAnswer = {
  type: "flag"; question: string; answer: string; intent?: string;
  userId: string; role: string; conversationId?: string;
  /** Every message of the conversation when the answer was flagged, oldest first. */
  conversation: { question: string; answer: string }[];
  createdAt: Date;
};

async function feedback() {
  const mongoose = await dbConnect();
  return mongoose.connection.db!.collection<FlaggedAnswer>("assistant_feedback");
}

/** Marks (or, with flagged false, unmarks) one answer of a conversation as bad. */
export async function flagAssistantAnswer(entry: { question: string; answer: string; intent?: string; userId: string; role: string; owner: string; conversationId?: string; flagged: boolean }) {
  const collection = await feedback();
  const key = { type: "flag" as const, userId: entry.userId, conversationId: entry.conversationId, question: entry.question, answer: entry.answer };
  if (!entry.flagged) {
    await collection.deleteOne(key);
    return;
  }
  const conversation = entry.conversationId ? await conversationMessages(entry.owner, entry.conversationId) : [];
  await collection.updateOne(key, {
    $set: { intent: entry.intent, role: entry.role, conversation: conversation.length ? conversation : [{ question: entry.question, answer: entry.answer }] },
    $setOnInsert: { ...key, createdAt: new Date() },
  }, { upsert: true });
}

// Words that say nothing about what is asked.
const stop = new Set("le la les un une des de du d l a au aux et ou en dans pour sur par avec que qui quoi je j tu il elle on nous vous ils me moi mon ma mes ton ta tes son sa ses ce cet cette ces est sont ai as y ya f fi fel l3 ta3 dyal had hada w wa men mn bach li ki kifach wach rah raha 3la ila".split(" "));
export const keywords = (text: string) => new Set(memoPlain(text).trim().split(" ").filter((word) => word.length > 1 && !stop.has(word)));

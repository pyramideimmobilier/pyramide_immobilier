import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";
import { canUseAssistant } from "@/lib/assistant-access";
import { saveAssistantFeedback } from "@/lib/assistant-feedback";

const input = z.object({
  question: z.string().trim().min(1).max(2000),
  answer: z.string().trim().max(4000).default(""),
  correction: z.string().trim().min(1).max(1000),
  intent: z.string().trim().max(80).optional(),
  conversationId: z.string().uuid().optional(),
});

/** 👎 under an answer: the right answer, written by the user, kept for the assistant only. */
export async function POST(request: Request) {
  const { data: user } = await getUserBySessionEmail();
  if (!user?._id) return NextResponse.json({ error: "Connectez-vous." }, { status: 401 });
  if (!canUseAssistant(user.role)) return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Écrivez la bonne réponse." }, { status: 400 });
  try {
    await saveAssistantFeedback({ ...parsed.data, userId: String(user._id), role: user.role });
    return NextResponse.json({ saved: true });
  } catch {
    return NextResponse.json({ error: "Impossible d’enregistrer la correction." }, { status: 503 });
  }
}

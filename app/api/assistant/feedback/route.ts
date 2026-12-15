import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserBySessionEmail } from "@/lib/getUserBySessionEmail";
import { assistantHistoryOwner, canUseAssistant } from "@/lib/assistant-access";
import { flagAssistantAnswer } from "@/lib/assistant-feedback";

const input = z.object({
  question: z.string().trim().min(1).max(2000),
  answer: z.string().max(20000).default(""),
  intent: z.string().trim().max(80).optional(),
  conversationId: z.string().uuid().optional(),
  flagged: z.boolean().default(true),
});

/** 👎 under an answer: marks it as bad and keeps the conversation for the agency to review; a second click unmarks it. */
export async function POST(request: Request) {
  const { data: user } = await getUserBySessionEmail();
  if (!user?._id) return NextResponse.json({ error: "Connectez-vous." }, { status: 401 });
  if (!canUseAssistant(user.role)) return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Réponse introuvable." }, { status: 400 });
  try {
    const scope = { userId: String(user._id), role: user.role };
    await flagAssistantAnswer({ ...parsed.data, ...scope, owner: assistantHistoryOwner(scope) });
    return NextResponse.json({ flagged: parsed.data.flagged });
  } catch {
    return NextResponse.json({ error: "Impossible d’enregistrer." }, { status: 503 });
  }
}

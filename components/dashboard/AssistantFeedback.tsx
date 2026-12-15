"use client";

import { useState } from "react";
import { ThumbsDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A small grey 👎 under every answer, always shown.
 * One click marks the answer as bad: the conversation is kept for the agency to read again and fix the
 * assistant (assistant_feedback, never shown elsewhere). A second click takes the mark back.
 */
export function AssistantFeedback({ question, answer, intent, conversationId, initiallyFlagged = false }: { question: string; answer: string; intent?: string; conversationId?: string; initiallyFlagged?: boolean }) {
  const [flagged, setFlagged] = useState(initiallyFlagged);
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<"" | "Noté" | "Retiré" | "Échec, réessayez.">("");

  async function toggle() {
    if (sending) return;
    const next = !flagged;
    setSending(true);
    setFlagged(next);
    try {
      const response = await fetch("/api/assistant/feedback", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, answer, intent, conversationId, flagged: next }),
      });
      if (!response.ok) throw new Error();
      setNote(next ? "Noté" : "Retiré");
    } catch {
      setFlagged(!next);
      setNote("Échec, réessayez.");
    } finally {
      setSending(false);
      setTimeout(() => setNote(""), 1500);
    }
  }

  const label = flagged ? "Retirer « mauvaise réponse »" : "Mauvaise réponse";
  return (
    <div className="mt-0.5 flex items-center gap-1.5">
      <button type="button" aria-label={label} title={label} aria-pressed={flagged} onClick={() => void toggle()} disabled={sending}
        className={cn("inline-flex size-7 items-center justify-center rounded-md text-muted-foreground/60 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          flagged && "text-foreground")}>
        <ThumbsDown className={cn("size-3.5", flagged && "fill-current")} strokeWidth={1.75} aria-hidden />
      </button>
      {note && <span role="status" className={cn("text-xs", note.startsWith("Échec") ? "text-destructive" : "text-muted-foreground/80")}>{note}</span>}
    </div>
  );
}

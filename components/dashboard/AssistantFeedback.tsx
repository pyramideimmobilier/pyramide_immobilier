"use client";

import { useState, type FormEvent } from "react";
import { ArrowUp, ThumbsDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * A small 👎 under an answer (shown on hover with a mouse, always on a phone). It opens one field for the
 * right answer, kept for the assistant only (assistant_feedback), never shown elsewhere in the app.
 */
export function AssistantFeedback({ question, answer, intent, conversationId }: { question: string; answer: string; intent?: string; conversationId?: string }) {
  const [open, setOpen] = useState(false);
  const [correction, setCorrection] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!correction.trim() || state === "sending") return;
    setState("sending");
    try {
      const response = await fetch("/api/assistant/feedback", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, answer, correction, intent, conversationId }),
      });
      setState(response.ok ? "sent" : "error");
    } catch {
      setState("error");
    }
  }

  if (state === "sent") return <p className="mt-1 text-xs text-muted-foreground/80">Merci, c’est noté.</p>;
  if (!open) {
    return (
      <button type="button" aria-label="Mauvaise réponse" title="Mauvaise réponse" onClick={() => setOpen(true)}
        className="mt-0.5 inline-flex size-7 items-center justify-center rounded-md text-muted-foreground/50 transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100">
        <ThumbsDown className="size-3.5" strokeWidth={1.75} aria-hidden />
      </button>
    );
  }
  return (
    <form onSubmit={submit} onKeyDown={(event) => { if (event.key === "Escape") setOpen(false); }} className="mt-1 flex w-full max-w-md gap-1.5">
      <Input autoFocus dir="auto" aria-label="Quelle était la bonne réponse ?" placeholder="Quelle était la bonne réponse ?" maxLength={1000}
        value={correction} onChange={(event) => setCorrection(event.target.value)} className="h-8 min-w-0 flex-1 text-base sm:text-xs" />
      <Button type="submit" size="sm" variant="secondary" aria-label="Envoyer" className="h-8 shrink-0 px-2.5 text-xs" disabled={!correction.trim() || state === "sending"}>
        <ArrowUp className="size-3.5 sm:hidden" aria-hidden /><span className="hidden sm:inline">Envoyer</span>
      </Button>
      {state === "error" && <span role="alert" className="self-center text-xs text-destructive">Échec, réessayez.</span>}
    </form>
  );
}

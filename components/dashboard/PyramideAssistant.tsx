"use client";

import { useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { ArrowUp, Bell, ChevronRight, CalendarDays, Download, FileText, Flame, House, Loader2, Plus, Printer, Send, Sparkles, Users, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { canUseAssistantOperations, isElevatedRole, ROLE_LABELS } from "@/constants/values";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { maskDate } from "@/lib/documents/template-config";
import { useAssistant, type Reply, type ResultRow } from "./AssistantContext";
import { AssistantClientResult } from "./AssistantClientResult";
import { AssistantVisitMessage } from "./AssistantVisitMessage";
import { AssistantVisitProposal } from "./AssistantVisitProposal";
import { AssistantFeedback } from "./AssistantFeedback";
import { ScheduleVisitForm } from "@/components/visits/ScheduleVisitDialog";
import { fetchVisitClientMessage } from "@/lib/actions/visit.action";
import type { VisitMessageDraft } from "@/lib/assistant-visit-message";
import { formatLegacyPlurals } from "@/lib/pluralize";
import { Input } from "@/components/ui/input";

type QuickAction = { label: string; prompt: string; icon: LucideIcon };

// Quick actions above the input. Line icons only, no emojis.
function quickActionsFor(role: Parameters<typeof isElevatedRole>[0]): QuickAction[] {
  const elevated = isElevatedRole(role);
  if (role === "VIEWER") return [{ label: "Biens de l’agence", prompt: "Montre-moi les biens de l’agence.", icon: House }];
  if (role === "ASSISTANT") return [
    { label: "Nouveau client", prompt: "Je veux ajouter un client.", icon: Plus },
    { label: "Nouveau bien", prompt: "Je veux ajouter un bien.", icon: House },
    { label: "Organiser une visite", prompt: "Aide-moi à organiser une visite avec un agent.", icon: CalendarDays },
    { label: "Mes relances", prompt: "Montre-moi mes relances.", icon: Bell },
  ];
  return [
    { label: "Mon plan du jour", prompt: elevated ? "Prépare le briefing de la journée avec les visites, relances et priorités." : "Prépare ma journée avec mes visites, relances et priorités.", icon: CalendarDays },
    { label: "Mes relances", prompt: "Montre-moi mes relances.", icon: Bell },
    ...(canUseAssistantOperations(role) ? [{ label: "Nouveau client", prompt: "Je veux ajouter un client.", icon: Plus }] : []),
    { label: "Clients chauds", prompt: elevated ? "Quels sont les clients chauds de l’agence ?" : "Quels sont mes clients chauds ?", icon: Flame },
    ...(elevated ? [{ label: "Clients par agent", prompt: "Donne-moi les clients de chaque agent", icon: Users }] : []),
  ];
}

const userBubble = "ml-auto w-fit max-w-[85%] break-words rounded-2xl rounded-br-md bg-primary px-4 py-2 text-primary-foreground shadow-sm";
const assistantBubble = "w-full max-w-full min-w-0 sm:w-fit rounded-2xl rounded-bl-md border border-border bg-secondary/60 p-3 text-secondary-foreground shadow-sm dark:bg-secondary";

export function PyramideAssistant({ embedded = false, conversationId, actions }: { embedded?: boolean; conversationId?: string; actions?: ReactNode }) {
  const plural = (count: number | null | undefined) => (count ?? 0) > 1 ? "s" : "";
  const [question, setQuestion] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const { role, briefing, activeId, threads, pending, sendingQuestion, loading, error, send } = useAssistant();
  const quickActions = quickActionsFor(role);
  const messages = threads.find((thread) => thread.id === (conversationId ?? activeId))?.messages;
  const conversation = useRef<HTMLDivElement>(null);

  const latestExchange = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const log = conversation.current;
    const exchange = latestExchange.current;
    if (log && exchange) {
      log.scrollTop += exchange.getBoundingClientRect().top - log.getBoundingClientRect().top;
    } else if (log) {
      log.scrollTop = 0;
    }
  }, [messages, submitted, sendingQuestion]);

  async function ask(value: string) {
    if (!value.trim() || pending || loading) return;
    setSubmitted(true);
    // Clear the field at once like a messaging app; give the text back if sending fails.
    setQuestion("");
    if (!await send(value, conversationId)) setQuestion((current) => current || value);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void ask(question);
  }

  return (
    <aside aria-label="Assistant Pyramide" className={embedded
      ? "flex h-full min-h-0 flex-col gap-3 p-3 text-card-foreground"
      : "flex h-[calc(100dvh-13rem)] min-h-[22rem] min-w-0 flex-col gap-3 rounded-xl border bg-card p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-card-foreground sm:h-[min(70dvh,42rem)] sm:p-4 lg:h-full lg:min-h-0"}>
      <header className="flex items-center gap-3 shrink-0 border-b pb-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-primary/30 bg-primary/10 text-primary">
          <Sparkles className="size-4" strokeWidth={1.75} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold leading-tight">Assistant Pyramide</h2>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="size-2 rounded-full bg-emerald-500" aria-hidden />
            <span className="shrink-0 whitespace-nowrap">En ligne</span>
            <span aria-hidden>·</span>
            <span className="truncate">{isElevatedRole(role) ? "Données de l’agence" : "Données accessibles"} · {ROLE_LABELS[role]}</span>
          </p>
        </div>
        {actions}
      </header>
      <div ref={conversation} role="log" aria-label="Conversation" tabIndex={0} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pr-1">
        {!messages?.length && !loading && !sendingQuestion && (
          <div className="space-y-3 rounded-xl border p-3 text-sm">
            {briefing && isElevatedRole(role) ? (
              <>
                <p className="font-semibold">Récapitulatif de l’agence · Aujourd’hui</p>
                <ul className="list-disc space-y-2 pl-5">
                  <li>{briefing.clients ?? 0} client{plural(briefing.clients)} ajouté{plural(briefing.clients)}, dont {briefing.hotClients ?? 0} chaud{plural(briefing.hotClients)}.</li>
                  <li>{briefing.listings} bien{plural(briefing.listings)} ajouté{plural(briefing.listings)}.</li>
                  <li>{briefing.scheduledVisits ?? 0} visite{plural(briefing.scheduledVisits)} prévue{plural(briefing.scheduledVisits)}, {briefing.completedVisits ?? 0} réalisée{plural(briefing.completedVisits)} et {briefing.cancelledVisits ?? 0} annulée{plural(briefing.cancelledVisits)} pour aujourd’hui.</li>
                  {briefing.agenda?.personalFollowUps && <li>{briefing.agenda.personalFollowUps.count} relance{plural(briefing.agenda.personalFollowUps.count)} personnelle{plural(briefing.agenda.personalFollowUps.count)}, dont {briefing.agenda.personalFollowUps.overdue} en retard.</li>}
                </ul>
                {!!briefing.agenda?.personalFollowUps?.records.length && <section>
                  <h3 className="font-medium">Mes relances</h3>
                  <ResultList records={briefing.agenda.personalFollowUps.records.slice(0, 5)} />
                </section>}
              </>
            ) : briefing?.agenda ? (
              <>
                <p className="whitespace-pre-line">{briefing.agenda.answer}</p>
                {briefing.agenda.groups?.filter((group) => !isElevatedRole(role) || group.kind !== "followups").map((group) => (
                  <section key={group.label}>
                    <h3 className="font-medium">{group.label}</h3>
                    <ResultList records={group.records.slice(0, 5)} />
                  </section>
                ))}
              </>
            ) : briefing ? (
              <>
                <p className="font-semibold">Aujourd’hui :</p>
                <ul className="list-disc space-y-1 pl-5">
                  {briefing.clients !== null && <li>Nouveaux clients créés : {briefing.clients}</li>}
                  <li>Nouvelles annonces (listings) créées : {briefing.listings}</li>
                  {briefing.visits !== null && <li>Visites enregistrées : {briefing.visits}</li>}
                  {briefing.negotiations !== null && <li>Négociations ouvertes : {briefing.negotiations}</li>}
                </ul>
                <p>Ce sont les seules nouveautés enregistrées pour la journée.</p>
              </>
            ) : <p>Le bilan du jour est indisponible.</p>}
            <p>Comment puis-je vous aider ?</p>
          </div>
        )}
        {messages?.map((message, index) => (
          <div key={index} ref={index === messages.length - 1 && !sendingQuestion ? latestExchange : undefined} className="group space-y-2 text-sm last:min-h-full">
            <p dir="auto" className={userBubble}>{message.question}</p>
            <div className={assistantBubble}>
              {!(message.visitForm && index === messages.length - 1 && !sendingQuestion) && <p dir="auto" className="whitespace-pre-line break-words">{formatLegacyPlurals(message.answer)}</p>}
              {message.verifiedReport && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Résultats vérifiés du CRM
                </p>
              )}
              {message.visitMessage && <AssistantVisitMessage draft={message.visitMessage} />}
              {!!message.proposals?.length && <div className="mt-3 space-y-3">{message.proposals.map((proposal) => <AssistantVisitProposal key={proposal.proposalId} proposal={proposal} />)}</div>}
              {!!message.records?.length && <ResultList records={message.records} onSend={ask} disabled={pending || loading} />}
              {message.visitForm && index === messages.length - 1 && !sendingQuestion && <VisitFormCard draft={message.visitForm} />}
              {message.creationCard && index === messages.length - 1 && !sendingQuestion && (
                <CreationCard card={message.creationCard} onAnswer={ask} disabled={pending || loading} />
              )}
              {message.moreHref && (
                <Link className="mt-2 inline-block text-sm font-medium underline underline-offset-4" href={message.moreHref}>
                  Voir tous
                </Link>
              )}
              {!!message.groups?.length && (
                <div className="mt-2 space-y-3">
                  {message.groups.map((group, index) => (
                    <section key={index}>
                      <h3 className="border-b py-2 font-semibold">{group.label} · {group.count}</h3>
                      {!!group.records.length && <ResultList records={group.records} onSend={ask} disabled={pending || loading} />}
                      {group.moreHref && (
                        <Link href={group.moreHref} className="mt-2 inline-block text-sm font-medium underline underline-offset-4">
                          Voir tous ({group.count})
                        </Link>
                      )}
                    </section>
                  ))}
                </div>
              )}
            </div>
            <AssistantFeedback key={`${conversationId ?? activeId}|${message.question}|${message.flagged ? 1 : 0}`} question={message.question} answer={message.answer} intent={message.conversationTitle} conversationId={conversationId ?? activeId} initiallyFlagged={Boolean(message.flagged)} />
          </div>
        ))}
        {sendingQuestion ? (
          <div ref={latestExchange} className="space-y-2 text-sm last:min-h-full">
            <p dir="auto" className={userBubble}>{sendingQuestion}</p>
            <div role="status" aria-label="L’assistant écrit…" className={`${assistantBubble} flex items-center gap-1 px-4 py-3`}>
              {[0, 150, 300].map((delay) => (
                <span key={delay} aria-hidden className="size-2 animate-bounce rounded-full bg-muted-foreground/70" style={{ animationDelay: `${delay}ms` }} />
              ))}
            </div>
          </div>
        ) : pending && <p className="text-sm text-muted-foreground">Traitement en cours…</p>}
      </div>
      {error && <p role="alert" className="shrink-0 text-sm text-destructive">{error}</p>}
      <div className="-mx-1 flex shrink-0 gap-2 overflow-x-auto px-1 pb-1">
        {quickActions.map(({ label, prompt, icon: Icon }) => (
          <button key={label} type="button" disabled={pending || loading} onClick={() => void ask(prompt)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border bg-background px-3 py-1.5 text-xs font-medium transition-colors hover:bg-muted disabled:opacity-50">
            <Icon className="size-3.5" strokeWidth={1.75} aria-hidden />
            {label}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="flex shrink-0 gap-2">
        <Input className="min-w-0 flex-1 rounded-full px-4 text-base sm:text-sm" dir="auto" aria-label="Votre question" placeholder="Posez une question sur l’agence…" value={question} maxLength={2000} disabled={pending || loading} onChange={(event) => setQuestion(event.target.value)} />
        <Button type="submit" size="icon" className="shrink-0 rounded-full" aria-label="Envoyer" disabled={pending || loading || !question.trim()}>
          <ArrowUp className="size-4" aria-hidden />
        </Button>
      </form>
    </aside>
  );
}


function ResultList({ records, onSend, disabled }: { records: ResultRow[]; onSend?: (prompt: string) => unknown; disabled?: boolean }) {
  return (
    <ul aria-label="Résultats du CRM" className="mt-2 divide-y divide-border/60">
      {records.map((record, index) => record.clientId ? <AssistantClientResult key={record.clientId} record={record} />
        : record.kind === "document" && record.documentId ? <DocumentResult key={record.documentId} record={record} />
        : record.kind === "listing" ? <ListingCard key={index} record={record} onSend={onSend} disabled={disabled} /> : (
        <li key={index}>
          {record.href ? (
            // The whole row is the link, so a click anywhere opens the record.
            <Link href={record.href} className="-mx-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 rounded-lg px-2 py-2 transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
              <span className="min-w-0 break-words font-medium">{record.label}</span>
              <span className="flex min-w-0 items-center gap-1 break-words text-xs text-muted-foreground sm:text-sm">
                {record.detail}
                <ChevronRight className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
              </span>
            </Link>
          ) : (
            <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 py-2">
              <span className="min-w-0 break-words font-medium">{record.label}</span>
              <span className="min-w-0 break-words text-xs text-muted-foreground sm:text-sm">{record.detail}</span>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

// A document of the register: download it as a PDF or print it, as on the register page.
function DocumentResult({ record }: { record: ResultRow }) {
  const [busy, setBusy] = useState<"pdf" | "print" | null>(null);
  const run = async (kind: "pdf" | "print") => {
    setBusy(kind);
    try {
      const response = await fetch(`/api/documents/${record.documentId}`);
      if (!response.ok) throw new Error();
      const { docxToPdf, downloadBlob, printDocx } = await import("@/lib/documents/print-docx");
      const file = await response.blob();
      if (kind === "print") await printDocx(file);
      else {
        const name = decodeURIComponent(/filename\*=UTF-8''([^;]+)/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "document.docx");
        downloadBlob(await docxToPdf(file), name.replace(/\.docx$/i, "") + ".pdf");
      }
    } catch {
      toast.error(kind === "print" ? "Impossible d’imprimer ce document." : "Impossible de télécharger ce document.");
    } finally {
      setBusy(null);
    }
  };
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 font-medium"><FileText className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />{record.label}</span>
        {record.detail && <span className="block text-xs text-muted-foreground">{record.detail}</span>}
      </span>
      <span className="flex shrink-0 gap-1.5">
        <button type="button" disabled={busy !== null} onClick={() => void run("pdf")}
          className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium hover:bg-muted disabled:opacity-50">
          {busy === "pdf" ? <Loader2 className="size-3 animate-spin" aria-hidden /> : <Download className="size-3" strokeWidth={1.75} aria-hidden />}PDF
        </button>
        <button type="button" disabled={busy !== null} onClick={() => void run("print")}
          className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium hover:bg-muted disabled:opacity-50">
          {busy === "print" ? <Loader2 className="size-3 animate-spin" aria-hidden /> : <Printer className="size-3" strokeWidth={1.75} aria-hidden />}Imprimer
        </button>
      </span>
    </li>
  );
}

function ListingCard({ record, onSend, disabled }: { record: ResultRow; onSend?: (prompt: string) => unknown; disabled?: boolean }) {
  const target = record.reference ? `Réf. ${record.reference}` : record.label;
  return (
    <li className="py-1.5 first:pt-0">
      <div className="flex items-center gap-3 rounded-xl border bg-card p-2.5 text-card-foreground">
        {record.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={record.image} alt="" className="size-14 shrink-0 rounded-lg object-cover" loading="lazy" />
        ) : (
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <House className="size-5" strokeWidth={1.75} aria-hidden />
          </span>
        )}
        <div className="min-w-0 flex-1">
          {record.href ? (
            <Link href={record.href} className="block truncate font-semibold underline-offset-4 hover:underline">{record.label}</Link>
          ) : <p className="truncate font-semibold">{record.label}</p>}
          {record.subtitle && <p className="truncate text-xs text-muted-foreground">{record.subtitle}</p>}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {record.price
            ? <span className="text-sm font-semibold">{record.price}</span>
            : <span className="text-xs font-medium text-amber-600 dark:text-amber-400">Prix non renseigné</span>}
          {onSend && (
            <button type="button" disabled={disabled} onClick={() => void onSend(`Envoie-lui une proposition pour le bien ${target}.`)}
              className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium hover:bg-muted disabled:opacity-50">
              <Send className="size-3" strokeWidth={1.75} aria-hidden />
              Envoyer
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

const chipClass = "rounded-full border px-3 py-1 text-xs font-medium transition-colors hover:border-primary hover:bg-primary hover:text-primary-foreground disabled:opacity-50";
type CardField = NonNullable<NonNullable<Reply["creationCard"]>["missing"]>[number];

/** Typed digits only; the dashes of JJ-MM-AAAA or the colon of HH:MM are added on the fly. */
const maskField = (key: string, value: string, previous: string) => {
  if (key === "date") return maskDate(value, previous);
  if (key === "time") {
    const digits = value.replace(/\D/g, "").slice(0, 4);
    return digits.length > 2 || (digits.length === 2 && value.length > previous.length) ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits;
  }
  return value;
};

/**
 * The card of a record being created (client, property, visit): what is already known, then every
 * missing field at once in one form (buttons for a fixed list, an input otherwise) and one Valider.
 * Valider sends the answers as one message, "Libellé : valeur" per line; typing in the chat still works.
 */
function CreationCard({ card, onAnswer, disabled }: { card: NonNullable<Reply["creationCard"]>; onAnswer: (prompt: string) => unknown; disabled?: boolean }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, boolean>>({});
  const missing = card.missing ?? [];
  const set = (field: CardField, value: string) => {
    // A button's value ("Demain") is kept as is; only typed text is masked.
    const chosen = field.choices?.some((choice) => choice.prompt === value);
    setValues((current) => ({ ...current, [field.key]: chosen ? value : maskField(field.key, value, current[field.key] ?? "") }));
    setErrors((current) => ({ ...current, [field.key]: false }));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const empty = missing.filter((field) => field.required && !values[field.key]?.trim());
    if (empty.length) { setErrors(Object.fromEntries(empty.map((field) => [field.key, true]))); return; }
    const answer = missing.filter((field) => values[field.key]?.trim()).map((field) => `${field.prefix ?? field.label} : ${values[field.key].trim()}`).join("\n");
    if (answer) void onAnswer(answer);
  };
  return (
    <div className="mt-3 space-y-3 rounded-xl border bg-card p-3 text-card-foreground">
      <p className="flex items-center gap-2 font-semibold">
        <Plus className="size-4" strokeWidth={1.75} aria-hidden />
        {card.title}
      </p>
      {!!card.fields?.length && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
          {card.fields.map((field) => (
            <div key={field.label} className="contents">
              <dt className="text-muted-foreground">{field.label}</dt>
              <dd className="font-medium">{field.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {/* Older cards: the client type as buttons that answer right away. */}
      {!!card.choices.length && (
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground">Type de client</p>
          <div className="flex flex-wrap gap-2">
            {card.choices.map((choice) => (
              <button key={choice.label} type="button" disabled={disabled} onClick={() => void onAnswer(choice.prompt)} className={chipClass}>{choice.label}</button>
            ))}
          </div>
        </div>
      )}
      <form noValidate onSubmit={submit} className="space-y-3">
        {missing.map((field) => {
          const value = values[field.key] ?? "";
          return (
            <div key={field.key} className="space-y-1.5">
              <label htmlFor={`creation-${field.key}`} className="text-xs text-muted-foreground">
                {field.label}{field.required && <span aria-hidden className="text-destructive"> *</span>}
              </label>
              {field.choices && (
                <div className="flex flex-wrap gap-2" role="group" aria-label={field.label}>
                  {field.choices.map((choice) => (
                    <button key={choice.label} type="button" disabled={disabled} aria-pressed={value === choice.prompt}
                      onClick={() => set(field, value === choice.prompt ? "" : choice.prompt)}
                      className={cn(chipClass, value === choice.prompt && "border-primary bg-primary text-primary-foreground")}>
                      {choice.label}
                    </button>
                  ))}
                </div>
              )}
              {(!field.choices || field.placeholder) && (
                <input id={`creation-${field.key}`} value={field.choices?.some((choice) => choice.prompt === value) ? "" : value}
                  onChange={(event) => set(field, event.target.value)} disabled={disabled} placeholder={field.placeholder} autoComplete="off"
                  inputMode={/phone/i.test(field.key) ? "tel" : field.key === "date" || field.key === "time" ? "numeric" : undefined}
                  maxLength={field.key === "date" ? 10 : field.key === "time" ? 5 : undefined} aria-invalid={errors[field.key] || undefined}
                  className="h-8 w-full min-w-0 rounded-md border bg-transparent px-2.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 aria-invalid:border-destructive" />
              )}
              {errors[field.key] && <p className="text-xs text-destructive">Obligatoire</p>}
            </div>
          );
        })}
        <div className="flex justify-end gap-2">
          <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => void onAnswer(card.cancelPrompt)}>Annuler</Button>
          {missing.length > 0 && <Button type="submit" size="sm" disabled={disabled}>Valider</Button>}
          {!missing.length && card.confirmPrompt && <Button type="button" size="sm" disabled={disabled} onClick={() => void onAnswer(card.confirmPrompt!)}>Confirmer</Button>}
        </div>
      </form>
    </div>
  );
}

/** "Organise une visite": the visit form of the Visites page, in the chat, with what the message gave. */
function VisitFormCard({ draft }: { draft: NonNullable<Reply["visitForm"]> }) {
  const [state, setState] = useState<{ done?: string; closed?: boolean; message?: VisitMessageDraft & { bonDeVisiteHref?: string } }>({});
  if (state.closed) return <p>Visite abandonnée.</p>;
  if (state.done) {
    return (
      <div className="space-y-1">
        <p className="font-medium">Visite confirmée et ajoutée au planning : {state.done}</p>
        <p className="text-xs text-muted-foreground">L’agent est notifié et un suivi est ajouté au client.</p>
        {state.message && <AssistantVisitMessage draft={state.message} />}
        <div className="flex flex-wrap gap-x-4 gap-y-1 pt-2 text-sm">
          <Link className="underline underline-offset-4" href="/dashboard/schedule">Voir la visite dans mon planning</Link>
          {state.message?.bonDeVisiteHref && <Link className="underline underline-offset-4" href={state.message.bonDeVisiteHref}>Préparer le bon de visite</Link>}
        </div>
      </div>
    );
  }
  return (
    <>
    <p>Complétez la visite :</p>
    <div className="mt-3 min-w-0 rounded-lg border bg-background p-3">
      <ScheduleVisitForm initial={draft} cancelLabel="Annuler" onCancel={() => setState({ closed: true })}
        onDone={(summary, visitId) => {
          setState({ done: summary });
          if (visitId) void fetchVisitClientMessage(visitId).then((result) => result.data && setState({ done: summary, message: result.data }));
        }} />
    </div>
    </>
  );
}

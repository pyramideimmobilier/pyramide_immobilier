"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  CalendarPlus,
  Check,
  Clock3,
  FileText,
  Globe,
  House,
  ListPlus,
  Loader2,
  Pencil,
  Plus,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";

import ClientAgentSelect from "@/components/ClientAgentSelect";
import PhoneActionLink from "@/components/PhoneActionLink";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ScheduleVisitDialog } from "@/components/visits/ScheduleVisitDialog";
import { getClientState, getDemandStatus } from "@/constants/demands";
import ROUTES from "@/constants/routes";
import { getLeadSourceLabel } from "@/constants/values";
import { updateClientNotes } from "@/lib/actions/client.action";
import { fetchFollowUpsByClient } from "@/lib/actions/followUp.action";
import { fetchVisitsByClient } from "@/lib/actions/visit.action";
import { cn } from "@/lib/utils";
import type { PopulatedVisit } from "@/types/visit";
import ClientFollowUpsDialog from "./ClientFollowUpsDialog";
import ClientStateSelect from "./ClientStateSelect";
import {
  DemandBudget,
  DemandDetails,
  DemandPlace,
  DemandProperty,
  DemandStatusSelect,
  DemandTypeChip,
} from "./DemandBadges";
import { DemandActivity } from "./DemandActivity";
import { DemandForm } from "./DemandForm";
import { clientName, formatDay, formatPhone } from "./client-display";

const actionClass = "h-10 w-full rounded-md font-semibold";

/**
 * A client next to the list: who it is, what it looks for, and what is done
 * for each demand. The rest (documents, details) is on the full page.
 */
export function ClientPanel({
  client,
  agents,
  canAssignAgent,
  canEdit,
  isAdministrator,
  canArchiveDirectly,
  onNegotiate,
  onCancelArchive,
  cancelingArchive,
  onClose,
}: {
  client: Client;
  agents: User[];
  canAssignAgent: boolean;
  canEdit: boolean;
  isAdministrator: boolean;
  canArchiveDirectly: boolean;
  onNegotiate: (demandId: string) => void;
  onCancelArchive: () => void;
  cancelingArchive: boolean;
  onClose: () => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const name = clientName(client);
  const demands = (client.demands ?? []).filter((d) => getDemandStatus(d.status).open);
  const editing = demands.find((d) => d._id === editingId);
  const canEditDemands = canEdit && !client.archived;
  const canNegotiate = (demand: { status: string }) =>
    canEditDemands && !client.hasPendingArchiveRequest && demand.status !== "IN_NEGOTIATION" && demand.status !== "CLOSING";

  // Read when the client opens, and again each time the page is refreshed after a change.
  const [activity, setActivity] = useState<{ followUps: FollowUp[]; visits: PopulatedVisit[] }>();
  useEffect(() => {
    let current = true;
    void Promise.all([fetchFollowUpsByClient(client._id), fetchVisitsByClient(client._id, 1, 50)]).then(([followUps, visits]) => {
      if (current) setActivity({ followUps: followUps.data ?? [], visits: visits.data?.visits ?? [] });
    });
    return () => { current = false; };
  }, [client]);
  // Records made before the demands were linked belong to the demand when it is the only one.
  const isOf = (demandId: string) => (item: { demand?: string }) =>
    item.demand ? item.demand === demandId : client.demands?.length === 1;
  const visitClient = useMemo(
    () => ({ value: client._id, label: name, metadata: client.referenceCode }),
    [client._id, client.referenceCode, name]
  );
  const agent = client.assignedAgent as unknown as { _id: string; firstname?: string; lastname?: string } | undefined;

  if (editing) {
    return (
      <div className="space-y-4 p-4 sm:p-5">
        <Button variant="ghost" className="-ml-3 h-10 rounded-md px-3 font-semibold has-[>svg]:px-3" onClick={() => setEditingId(null)}>
          <ArrowLeft />
          Retour à la fiche
        </Button>
        <div>
          <h2 className="text-xl font-semibold">Modifier la demande</h2>
          <p className="text-sm text-muted-foreground">{client.referenceCode} · {name}</p>
        </div>
        <DemandForm
          key={editing._id}
          clientId={client._id}
          demand={editing}
          onDone={() => setEditingId(null)}
          onCancel={() => setEditingId(null)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5 p-4 sm:p-5">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{client.referenceCode}</p>
          <h2 className="text-xl leading-tight font-semibold break-words">
            <Link href={ROUTES.CLIENT_DETAIL(client._id)} className="underline decoration-1 underline-offset-4 hover:decoration-2" title="Ouvrir la fiche complète">
              {name}
            </Link>
          </h2>
          <p className="mt-0.5 text-sm tabular-nums">{formatPhone(client.phone)}</p>
          {client.phone2 && <p className="text-sm tabular-nums text-muted-foreground">{formatPhone(client.phone2)}</p>}
        </div>
        <Button variant="ghost" size="icon" className="size-10 rounded-md bg-muted" onClick={onClose} aria-label="Fermer la fiche">
          <X />
        </Button>
      </header>

      {client.hasPendingArchiveRequest && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          <Clock3 className="size-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">Archivage en attente de validation</span>
          {client.canCancelPendingArchiveRequest && (
            <Button size="sm" variant="outline" className="rounded-md" disabled={cancelingArchive} onClick={onCancelArchive}>
              {cancelingArchive ? <Loader2 className="animate-spin" /> : <X />}
              Annuler
            </Button>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-3 rounded-lg bg-[#f5f2ef] px-3 py-2.5 dark:bg-muted">
        <span className="text-sm font-medium">État du client</span>
        {canEdit && !client.hasPendingArchiveRequest ? (
          <ClientStateSelect
            clientId={client._id}
            qualificationStatus={client.qualificationStatus}
            canUseRestrictedStatuses={isAdministrator}
            canArchiveDirectly={canArchiveDirectly}
          />
        ) : (
          <Badge variant="outline" className={cn("rounded-full", getClientState(client.qualificationStatus).className)}>
            {getClientState(client.qualificationStatus).label}
          </Badge>
        )}
      </div>

      <div className="space-y-2">
        <PhoneActionLink
          phone={client.phone}
          asButton
          variant="default"
          className={actionClass}
          followUp={{ clientId: client._id, name }}
        />
        {/* With a demand, the suivi and the visits are in it. */}
        {demands.length === 0 && (
          <div className="grid grid-cols-2 gap-2">
            <Button asChild variant="outline" className={cn(actionClass, "px-2 has-[>svg]:px-2")}>
              <Link href={`${ROUTES.NEW_FOLLOWUP}?clientId=${client._id}`}>
                <ListPlus />
                Suivi
              </Link>
            </Button>
            <ScheduleVisitDialog
              prefilledClientId={client._id}
              prefilledClientOption={visitClient}
              trigger={
                <Button variant="outline" className={cn(actionClass, "px-2 has-[>svg]:px-2")}>
                  <CalendarPlus />
                  Organiser une visite
                </Button>
              }
            />
          </div>
        )}
      </div>

      <section className="space-y-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <House className="size-4 text-[#8a6a4d] dark:text-[#c9a98a]" aria-hidden="true" />
          Ce que le client cherche
        </h3>
        {demands.length === 0 && !adding && (
          <p className="rounded-lg border bg-muted/30 px-3 py-4 text-center text-sm text-muted-foreground">
            Aucune demande en cours.
          </p>
        )}
        {demands.map((demand) => (
          <article key={demand._id} className="space-y-2 rounded-lg border bg-[#faf9f7] p-3 dark:bg-muted/40">
            <div className="flex items-center justify-between gap-2">
              <DemandTypeChip type={demand.type} />
              <div className="flex items-center gap-1.5">
                <DemandStatusSelect demand={demand} canEdit={canEditDemands} />
                {demand.openNegotiationId && (
                  <Button asChild size="icon" variant="outline" className="size-8 rounded-md">
                    <Link href={ROUTES.NEGOTIATION_DETAIL(demand.openNegotiationId)} aria-label="Voir la négociation" title="Voir la négociation">
                      <ArrowUpRight />
                    </Link>
                  </Button>
                )}
                {canEditDemands && (
                  <Button
                    size="icon"
                    variant="outline"
                    className="size-8 rounded-md"
                    aria-label="Modifier la demande"
                    title="Modifier la demande"
                    onClick={() => setEditingId(demand._id)}
                  >
                    <Pencil className="size-3.5" />
                  </Button>
                )}
              </div>
            </div>
            <DemandProperty demand={demand} className="text-[15px]" />
            <div className="grid grid-cols-1 gap-x-3 gap-y-1.5 text-[13px] min-[420px]:grid-cols-2">
              <DemandBudget demand={demand} />
              <DemandPlace demand={demand} />
              <DemandDetails demand={demand} />
            </div>
            {demand.notes && <p className="border-t pt-2 text-[13px] whitespace-pre-wrap">{demand.notes}</p>}
            {!client.archived && (
              <DemandActivity
                client={client}
                demandId={demand._id}
                followUps={(activity?.followUps ?? []).filter(isOf(demand._id))}
                visits={(activity?.visits ?? []).filter(isOf(demand._id))}
                loading={!activity}
                onNegotiate={canNegotiate(demand) ? () => onNegotiate(demand._id) : undefined}
              />
            )}
          </article>
        ))}
        {adding ? (
          <div className="space-y-3 rounded-lg border border-foreground/60 p-3">
            <h4 className="text-sm font-semibold">Nouvelle demande</h4>
            <DemandForm clientId={client._id} compact onDone={() => setAdding(false)} onCancel={() => setAdding(false)} />
          </div>
        ) : (
          canEditDemands && (
            <Button
              variant="outline"
              className={cn(actionClass, "border-dashed border-[#a98b70] bg-[#fcfaf7] shadow-none dark:bg-transparent")}
              onClick={() => setAdding(true)}
            >
              <Plus />
              Ajouter une demande
            </Button>
          )
        )}
        {canEditDemands && (
          <Button
            asChild
            variant="outline"
            className={cn(actionClass, "border-dashed border-[#a98b70] bg-[#fcfaf7] shadow-none dark:bg-transparent")}
          >
            <Link href={`${ROUTES.LISTING_ADD}?proprietaire=${client._id}`}>
              <Plus />
              Ajouter un bien
            </Link>
          </Button>
        )}
      </section>

      <dl className="divide-y border-t text-sm">
        <Row icon={UserRound} label="Agent">
          {canAssignAgent ? (
            <ClientAgentSelect clientId={client._id} agents={agents} value={agent?._id} />
          ) : (
            [agent?.firstname, agent?.lastname].filter(Boolean).join(" ") || "Non attribué"
          )}
        </Row>
        <Row icon={Globe} label="Source">
          {getLeadSourceLabel(client.leadSource)}
          {client.leadSourceDetails ? ` · ${client.leadSourceDetails}` : ""}
        </Row>
        <Row icon={CalendarDays} label="Créé le">{formatDay(client.createdAt)}</Row>
      </dl>

      <ClientNotes client={client} canEdit={!client.archived} />

      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
        <ClientFollowUpsDialog clientId={client._id} clientName={name} />
        <Button asChild variant="ghost" className="rounded-md">
          <Link href={ROUTES.CLIENT_DETAIL(client._id)}>
            Fiche complète
            <ArrowUpRight />
          </Link>
        </Button>
      </div>
    </div>
  );
}

function Row({ icon: Icon, label, children }: { icon: typeof UserRound; label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-3 py-1.5">
      <dt className="flex items-center gap-2 text-muted-foreground">
        <Icon className="size-4" aria-hidden="true" />
        {label}
      </dt>
      <dd className="min-w-0 text-right font-semibold">{children}</dd>
    </div>
  );
}

/** The two notes kept on the client: the report of the exchanges, and the qualification. */
function ClientNotes({ client, canEdit }: { client: Client; canEdit: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [report, setReport] = useState("");
  const [qualification, setQualification] = useState("");

  const startEditing = () => {
    setReport(client.extraNotes ?? "");
    setQualification(client.qualificationNotes ?? "");
    setEditing(true);
  };

  const save = async () => {
    setSaving(true);
    const result = await updateClientNotes(client._id, report.trim(), qualification.trim());
    setSaving(false);
    if (!result.success) {
      toast.error("Les notes n’ont pas été enregistrées", { description: result.error?.message });
      return;
    }
    toast.success("Notes enregistrées");
    setEditing(false);
    router.refresh();
  };

  const notes = [
    { id: "report", label: "Compte rendu", saved: client.extraNotes, value: report, onChange: setReport },
    { id: "qualification", label: "Qualification", saved: client.qualificationNotes, value: qualification, onChange: setQualification },
  ];
  const written = notes.filter((note) => note.saved?.trim());

  return (
    <section className="space-y-3 rounded-lg border bg-[#faf9f7] p-3 dark:bg-muted/40">
      <div className="flex min-h-8 items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <FileText className="size-4 text-[#8a6a4d] dark:text-[#c9a98a]" aria-hidden="true" />
          Notes du client
        </h3>
        {canEdit && !editing && (
          <Button size="icon" variant="outline" className="size-8 rounded-md" aria-label="Modifier les notes" title="Modifier les notes" onClick={startEditing}>
            <Pencil className="size-3.5" />
          </Button>
        )}
      </div>
      {editing ? (
        <>
          {notes.map((note) => (
            <div key={note.id} className="space-y-1.5">
              <label htmlFor={`${note.id}-${client._id}`} className="text-xs font-medium">{note.label}</label>
              <Textarea
                id={`${note.id}-${client._id}`}
                value={note.value}
                onChange={(e) => note.onChange(e.target.value)}
                className="min-h-20 bg-background"
              />
            </div>
          ))}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="h-10 rounded-md" onClick={() => setEditing(false)} disabled={saving}>Annuler</Button>
            <Button className="h-10 rounded-md" onClick={save} disabled={saving}>
              {saving ? <Loader2 className="animate-spin" /> : <Check />}
              Enregistrer
            </Button>
          </div>
        </>
      ) : written.length ? (
        written.map((note) => (
          <div key={note.id}>
            <p className="text-xs font-medium text-muted-foreground">{note.label}</p>
            <p className="text-[13px] whitespace-pre-wrap">{note.saved}</p>
          </div>
        ))
      ) : (
        <p className="text-[13px] text-muted-foreground">Aucune note pour l’instant.</p>
      )}
    </section>
  );
}

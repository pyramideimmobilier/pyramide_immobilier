"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, FileText, House, Loader2, MapPin, Wallet, type LucideIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import {
  DEMAND_STATUSES,
  DEMAND_TYPES,
  MANUAL_DEMAND_STATUSES,
  type DemandStatus,
} from "@/constants/demands";
import { WILAYAS } from "@/constants/values";
import { createDemand, setDemandStatus, updateDemand } from "@/lib/actions/demand.action";
import type { DemandCriteriaInput } from "@/lib/validators/demand";
import { cn } from "@/lib/utils";

const PROPERTY_TYPES = [
  "Appartement",
  "Maison",
  "Villa",
  "Studio",
  "Terrain",
  "Duplex",
  "Hangar",
  "Penthouse",
  "Local Commercial",
];
const ROOMS = [1, 2, 3, 4, 5, 6, 7, 8];

type EditableDemand = Omit<ClientDemandSummary, "openNegotiationId">;

const digits = (value: string) => value.replace(/\D/g, "");
const toNumber = (value: string) => (digits(value) ? Number(digits(value)) : undefined);
const grouped = (value: string) => (digits(value) ? Number(digits(value)).toLocaleString("fr-FR") : "");
const asText = (value?: number) => (value === undefined || value === null ? "" : String(value));

/**
 * What a client is looking for. Without a demand it adds one; `compact` keeps
 * only the main criteria, the rest can be completed later from "Modifier".
 */
export function DemandForm({
  clientId,
  demand,
  compact = false,
  onDone,
  onCancel,
}: {
  clientId: string;
  demand?: EditableDemand;
  compact?: boolean;
  onDone: () => void;
  onCancel: () => void;
}) {
  const router = useRouter();
  const id = useId();
  const [saving, setSaving] = useState(false);
  const [values, setValues] = useState({
    type: demand?.type ?? ("BUYER" as DemandCriteriaInput["type"]),
    property: demand?.wantedPropertyType ?? "Appartement",
    // "F4": the notation and the number of rooms are chosen together.
    rooms: demand?.rooms ? `${demand.wantedLayoutNotation ?? "F"}${demand.rooms}` : "",
    roomsMax: asText(demand?.roomsMax),
    area: asText(demand?.wantedArea ?? demand?.wantedAreaMin),
    furnished: demand?.furnished === undefined || demand.furnished === null ? "" : demand.furnished ? "yes" : "no",
    floorMin: asText(demand?.floorMin),
    floorMax: asText(demand?.floorMax),
    city: demand?.city ?? "",
    district: demand?.preferredLocation ?? "",
    budgetMin: grouped(asText(demand?.budgetMin)),
    budgetMax: grouped(asText(demand?.budgetMax)),
    currency: demand?.priceCurrency ?? "DZD",
    status: (demand?.status ?? "COLD") as DemandStatus,
    notes: demand?.notes ?? "",
  });
  const set = <K extends keyof typeof values>(key: K, value: (typeof values)[K]) =>
    setValues((current) => ({ ...current, [key]: value }));

  const notation = (values.rooms[0] ?? demand?.wantedLayoutNotation ?? "F") as "F" | "T";
  const rooms = toNumber(values.rooms);
  // The state follows the negotiation once there is one.
  const canSetStatus = !demand || MANUAL_DEMAND_STATUSES.includes(demand.status);
  // An older demand may hold a value outside the lists: it stays available.
  const propertyTypes =
    values.property && !PROPERTY_TYPES.includes(values.property) ? [values.property, ...PROPERTY_TYPES] : PROPERTY_TYPES;
  const roomChoices = [...new Set([...ROOMS, ...(rooms ? [rooms] : []), ...(demand?.roomsMax ? [demand.roomsMax] : [])])].sort(
    (a, b) => a - b
  );

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const budgetMin = toNumber(values.budgetMin);
    const budgetMax = toNumber(values.budgetMax);
    const floorMin = toNumber(values.floorMin);
    const floorMax = toNumber(values.floorMax);
    if (budgetMin && budgetMax && budgetMin > budgetMax) {
      toast.error("Le budget minimum dépasse le budget maximum.");
      return;
    }
    if (floorMin !== undefined && floorMax !== undefined && floorMin > floorMax) {
      toast.error("L’étage minimum dépasse l’étage maximum.");
      return;
    }
    const roomsMax = toNumber(values.roomsMax);
    const criteria: DemandCriteriaInput = {
      type: values.type,
      wantedPropertyType: values.property,
      wantedLayoutNotation: rooms ? notation : demand?.wantedLayoutNotation,
      rooms,
      roomsMax: rooms && roomsMax && roomsMax > rooms ? roomsMax : undefined,
      wantedArea: toNumber(values.area),
      // Not on the form: kept as recorded.
      wantedAreaMin: demand?.wantedArea === undefined ? undefined : demand.wantedAreaMin,
      furnished: values.furnished === "" ? undefined : values.furnished === "yes",
      floorMin,
      floorMax,
      city: values.city.trim(),
      preferredLocation: values.district.trim(),
      budgetMin,
      budgetMax,
      priceCurrency: values.currency,
      notes: values.notes.trim(),
    };

    setSaving(true);
    const result = demand
      ? await updateDemand({ ...criteria, demandId: demand._id })
      : await createDemand({
          ...criteria,
          clientId,
          status: values.status as "COLD" | "LUKEWARM" | "HOT",
        });
    if (!result.success) {
      setSaving(false);
      toast.error("La demande n’a pas été enregistrée", { description: result.error?.message });
      return;
    }
    if (demand && canSetStatus && values.status !== demand.status) {
      const statusResult = await setDemandStatus(demand._id, values.status);
      if (!statusResult.success) {
        setSaving(false);
        router.refresh();
        toast.error("Les critères sont enregistrés, mais pas l’état", { description: statusResult.error?.message });
        return;
      }
    }
    setSaving(false);
    toast.success(demand ? "Demande mise à jour" : "Demande ajoutée");
    onDone();
    router.refresh();
  };

  const field = (name: string) => `${id}-${name}`;
  const number = (key: "area" | "floorMin" | "floorMax", placeholder: string) => (
    <Input
      id={field(key)}
      inputMode="numeric"
      value={values[key]}
      onChange={(e) => set(key, digits(e.target.value))}
      placeholder={placeholder}
      className={inputClass}
    />
  );
  const budget = (key: "budgetMin" | "budgetMax", placeholder: string) => (
    <Input
      id={field(key)}
      inputMode="numeric"
      value={values[key]}
      onChange={(e) => set(key, grouped(e.target.value))}
      placeholder={placeholder}
      className={inputClass}
    />
  );
  const budgetLabel = compact ? "Budget " : "";

  return (
    <form onSubmit={submit} className={compact ? "space-y-3" : "space-y-5"}>
      <Group title="Le bien" icon={House} hidden={compact}>
        <Field label={compact ? "Type" : "Type de demande"} htmlFor={field("type")}>
          <NativeSelect id={field("type")} value={values.type} onChange={(e) => set("type", e.target.value as typeof values.type)}>
            {DEMAND_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Bien" htmlFor={field("property")}>
          <NativeSelect id={field("property")} value={values.property} onChange={(e) => set("property", e.target.value)}>
            <option value="">Non précisé</option>
            {propertyTypes.map((type) => <option key={type} value={type}>{type}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Pièces" htmlFor={field("rooms")}>
          <NativeSelect id={field("rooms")} value={values.rooms} onChange={(e) => set("rooms", e.target.value)}>
            <option value="">Non précisé</option>
            {(["F", "T"] as const).map((n) => (
              <optgroup key={n} label={n === "F" ? "Notation F" : "Notation T"}>
                {roomChoices.map((r) => <option key={r} value={`${n}${r}`}>{n}{r}</option>)}
              </optgroup>
            ))}
          </NativeSelect>
        </Field>
        {!compact && (
          <Field label="Pièces maximum" htmlFor={field("roomsMax")}>
            <NativeSelect
              id={field("roomsMax")}
              value={rooms && Number(values.roomsMax) > rooms ? values.roomsMax : ""}
              onChange={(e) => set("roomsMax", e.target.value)}
              disabled={!rooms}
            >
              <option value="">Aucun</option>
              {roomChoices.filter((r) => rooms && r > rooms).map((r) => <option key={r} value={r}>{notation}{r}</option>)}
            </NativeSelect>
          </Field>
        )}
        <Field label="Surface minimum (m²)" htmlFor={field("area")}>{number("area", "Ex : 90")}</Field>
        {!compact && (
          <>
            <Field label="Meublé" htmlFor={field("furnished")}>
              <NativeSelect id={field("furnished")} value={values.furnished} onChange={(e) => set("furnished", e.target.value)}>
                <option value="">Non précisé</option>
                <option value="yes">Oui</option>
                <option value="no">Non</option>
              </NativeSelect>
            </Field>
            <Field label="Étage minimum" htmlFor={field("floorMin")}>{number("floorMin", "Ex : 1")}</Field>
            <Field label="Étage maximum" htmlFor={field("floorMax")}>{number("floorMax", "Ex : 4")}</Field>
          </>
        )}
      </Group>

      <Group title="Le lieu" icon={MapPin} hidden={compact}>
        <Field label="Ville" htmlFor={field("city")}>
          <Input
            id={field("city")}
            list={field("cities")}
            value={values.city}
            onChange={(e) => set("city", e.target.value)}
            placeholder="Ex : Oran"
            className={inputClass}
          />
          <datalist id={field("cities")}>
            {WILAYAS.map((city) => <option key={city} value={city} />)}
          </datalist>
        </Field>
        <Field label="Quartier" htmlFor={field("district")}>
          <Input
            id={field("district")}
            value={values.district}
            onChange={(e) => set("district", e.target.value)}
            placeholder="Ex : Akid Lotfi"
            className={inputClass}
          />
        </Field>
      </Group>

      <Group
        title="Le budget"
        icon={Wallet}
        hidden={compact}
        action={
          <select
            aria-label="Devise"
            value={values.currency}
            onChange={(e) => set("currency", e.target.value as typeof values.currency)}
            className="h-8 cursor-pointer rounded-md border bg-background px-2 text-xs"
          >
            <option value="DZD">DZD</option>
            <option value="EUR">EUR</option>
            <option value="USD">USD</option>
          </select>
        }
      >
        <Field label={`${budgetLabel}${compact ? "minimum" : "Minimum"} (${values.currency})`} htmlFor={field("budgetMin")}>
          {budget("budgetMin", "Ex : 12 000 000")}
        </Field>
        <Field label={`${budgetLabel}${compact ? "maximum" : "Maximum"} (${values.currency})`} htmlFor={field("budgetMax")}>
          {budget("budgetMax", "Ex : 15 000 000")}
        </Field>
      </Group>

      {!compact && (
        <>
          {canSetStatus && (
            <Field label="État de la demande" htmlFor={field("status")}>
              <NativeSelect id={field("status")} value={values.status} onChange={(e) => set("status", e.target.value as DemandStatus)}>
                {DEMAND_STATUSES.filter((s) => MANUAL_DEMAND_STATUSES.includes(s.value)).map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </NativeSelect>
            </Field>
          )}
          <div className="space-y-2.5">
            <GroupTitle title="La note de la demande" icon={FileText} />
            <Field label="Précisions" htmlFor={field("notes")}>
              <Textarea
                id={field("notes")}
                value={values.notes}
                onChange={(e) => set("notes", e.target.value)}
                placeholder="Exposition, proximité, délai…"
                className="min-h-20 bg-background"
              />
            </Field>
          </div>
        </>
      )}

      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" className="h-10 rounded-md" onClick={onCancel} disabled={saving}>
          Annuler
        </Button>
        <Button type="submit" className="h-10 rounded-md" disabled={saving}>
          {saving ? <Loader2 className="animate-spin" /> : <Check />}
          Enregistrer
        </Button>
      </div>
    </form>
  );
}

const inputClass = "h-10 rounded-md bg-background shadow-none";

function GroupTitle({ title, icon: Icon, action }: { title: string; icon: LucideIcon; action?: React.ReactNode }) {
  return (
    <div className="flex min-h-8 items-center gap-2">
      <Icon className="size-4 text-[#8a6a4d] dark:text-[#c9a98a]" aria-hidden="true" />
      <h4 className="text-sm font-semibold">{title}</h4>
      {action && <div className="ml-auto">{action}</div>}
    </div>
  );
}

function Group({
  title,
  icon,
  action,
  hidden,
  children,
}: {
  title: string;
  icon: LucideIcon;
  action?: React.ReactNode;
  /** Compact form: the fields without their heading. */
  hidden?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      {!hidden && <GroupTitle title={title} icon={icon} action={action} />}
      <div className="grid grid-cols-2 gap-x-2 gap-y-3">{children}</div>
    </div>
  );
}

function Field({
  label,
  htmlFor,
  className,
  children,
}: {
  label: string;
  htmlFor: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col justify-end gap-1.5", className)}>
      <label htmlFor={htmlFor} className="text-xs font-medium">{label}</label>
      {children}
    </div>
  );
}

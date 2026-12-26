"use client";

import { useState, useTransition, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/documents/DateInput";
import { Building2, Download, FileText, Loader2, Plus, Printer, UserRound, X } from "lucide-react";
import { docxToPdf, downloadBlob, printDocx } from "@/lib/documents/print-docx";
import { DocumentTemplate, TemplateVariable, formatError, todayForDocuments } from "@/lib/documents/template-config";
import {
  generateDocument,
  GenerateDocumentResult,
  fetchClientsForSelect,
  fetchListingsForSelect,
  fetchClientByReferenceCode,
  fetchListingByReferenceCode,
  ClientOption,
  ListingOption,
} from "@/lib/actions/document.action";
import { PropertyDesignationInput } from "@/components/documents/PropertyDesignationInput";
import { documentClientQuality, propertyDesignation } from "@/lib/documents/form-values";
import { OWNER_MANDATE_IDS } from "@/lib/mandates";
import { designationParts, type DocumentEditData } from "@/lib/documents/edit-values";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Combobox } from "@/components/ui/combobox";

type FormValues = Record<string, string>;

interface DocumentGenerationFormProps {
  template: DocumentTemplate;
  open: boolean;
  /** The gérant finds the document in the register, the others in their own documents. */
  canSeeRegister?: boolean;
  onOpenChange: (open: boolean) => void;
  prefillData?: Record<string, string>;
  /** Client and property chosen in advance (link prepared by the AI assistant). */
  initialClientId?: string;
  initialListingId?: string;
  /** Planned visit the bon de visite is prepared for (its date is used on the document). */
  visitId?: string;
  /** A document already generated, to correct its details: the form opens filled as it was. */
  editing?: DocumentEditData;
  onSaved?: () => void;
}

// For these mandates the client is the owner of the property: choosing the property can fill the client.
const OWNER_MANDATES = new Set(OWNER_MANDATE_IDS);
// Which properties each model may pick: rental mandates show rentals only, sale and purchase mandates
// show properties for sale only; the bon de visite shows them all.
const LISTING_STATUSES: Record<string, string[]> = {
  "mandat-mise-en-location": ["En Location", "Loué"],
  "mandat-recherche-location": ["En Location", "Loué"],
  "mandat-vente": ["En Vente", "Vendu"],
  "mandat-achat": ["En Vente", "Vendu"],
};

// Search in the pickers: words without accents or case, and phone numbers whatever their spacing or prefix
// (+213 661 18 09 99, 00213661180999 and 0661180999 are the same number).
const plain = (value?: string) => (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const localPhone = (value?: string) => {
  const digits = (value ?? "").replace(/\D/g, "").replace(/^00/, "");
  return digits.startsWith("213") ? `0${digits.slice(3)}` : digits;
};
type PickerOption = { label: string; searchableText?: string; phones?: string[] };
const pickerMatches = (option: PickerOption, query: string) => {
  const words = plain(query).split(/\s+/).filter(Boolean);
  const text = plain(`${option.label} ${option.searchableText ?? ""}`);
  if (words.every((word) => text.includes(word))) return true;
  const digits = localPhone(query);
  return digits.length >= 3 && /^[\d\s+().-]+$/.test(query.trim())
    && (option.phones ?? []).some((phone) => localPhone(phone).includes(digits.replace(/^0/, "")));
};

const formatAmount = (amount: number, currency = "DZD") =>
  `${new Intl.NumberFormat("fr-DZ").format(amount)} ${currency === "DZD" ? "DA" : currency}`;
// "22 000 000 DA" → "2 milliards 200 millions" (in centimes), the way agents say prices.
const inCentimes = (value?: string) => {
  if (!value || !/^[\d\s\u00a0\u202f.]+(DA)?$/.test(value.trim())) return "";
  const centimes = Number(value.replace(/\D/g, "")) * 100;
  if (!centimes) return "";
  const milliards = Math.floor(centimes / 1e9);
  const millions = Math.floor((centimes % 1e9) / 1e6);
  const rest = centimes % 1e6;
  const parts = [
    milliards ? `${milliards} milliard${milliards > 1 ? "s" : ""}` : "",
    millions ? `${millions} million${millions > 1 ? "s" : ""}` : "",
    rest ? new Intl.NumberFormat("fr-DZ").format(rest) : "",
  ].filter(Boolean);
  return parts.join(" ");
};

export function DocumentGenerationForm({
  template,
  open,
  canSeeRegister = false,
  onOpenChange,
  prefillData = {},
  initialClientId,
  initialListingId,
  visitId,
  editing,
  onSaved,
}: DocumentGenerationFormProps) {
  const [isPending, startTransition] = useTransition();
  const [generatedDoc, setGeneratedDoc] = useState<GenerateDocumentResult | null>(null);
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [listings, setListings] = useState<ListingOption[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState<string>("");
  const [selectedListingId, setSelectedListingId] = useState<string>("");
  // "pick": choose an existing client and fill from the CRM; "manual": type everything, no client record.
  const today = todayForDocuments();
  const [designationSeed, setDesignationSeed] = useState({ area: "", floor: "", version: 0 });

  const needsClients = template.variables.some((v) => v.type === "client");
  const needsListings = template.variables.some((v) => v.type === "listing");

  useEffect(() => {
    if (!open || (!needsClients && !needsListings)) return;
    setIsLoadingData(true);
    Promise.all([
      needsClients ? fetchClientsForSelect() : Promise.resolve({ success: true, data: [] as ClientOption[] }),
      needsListings ? fetchListingsForSelect() : Promise.resolve({ success: true, data: [] as ListingOption[] }),
    ])
      .then(([clientsRes, listingsRes]) => {
        if (clientsRes.success && clientsRes.data) setClients(clientsRes.data);
        if (listingsRes.success && listingsRes.data) setListings(listingsRes.data);
      })
      .finally(() => setIsLoadingData(false));
  }, [open, needsClients, needsListings]);

  // Every field shown is required; dates and the ID card number are checked as they are typed.
  const schema = z.object(Object.fromEntries(template.variables.map((v) => [v.key,
    v.type !== "text" || !v.required ? z.string() : z.string().trim().min(1, "").superRefine((value, ctx) => {
      if (!value.trim()) return;
      const message = v.format ? formatError(v.format, value) : null;
      if (message) ctx.addIssue({ code: z.ZodIssueCode.custom, message });
    })])));
  const defaultValues: FormValues = Object.fromEntries(
    template.variables.map((v) => [v.key, v.autoDate ? today : editing ? editing.data[v.key] ?? "" : prefillData[v.key] ?? (v.key === "clientQuality" ? documentClientQuality(template.id) : v.todayDefault ? today.replace(/\//g, "-") : typeof v.defaultValue === "string" ? v.defaultValue : "")]),
  );
  // Bon de visite: the visitor is the client by default.
  if (template.id === "bon-visite" && !editing && !defaultValues.visitVisitor) defaultValues.visitVisitor = defaultValues.clientFullName ?? "";
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues });
  // An empty form is not an error yet: the designation is checked as it changes only after a first try to generate.
  const submitted = useRef(false);
  submitted.current = form.formState.isSubmitted;
  const updateDesignation = useCallback((value: string) => {
    form.setValue("propertyDesignation", value, { shouldDirty: true, shouldValidate: submitted.current });
  }, [form]);
  // The visitor's name follows the client's name until it is changed by hand.
  const visitorTyped = useRef(false);
  useEffect(() => {
    if (template.id !== "bon-visite") return;
    const subscription = form.watch((values, { name }) => {
      if (name === "clientFullName" && !visitorTyped.current) form.setValue("visitVisitor", values.clientFullName ?? "");
    });
    return () => subscription.unsubscribe();
  }, [form, template.id]);

  // The dialog can be reused for another model: start from that model's own fields each time it opens.
  useEffect(() => {
    if (open) { form.reset(defaultValues); setExtraListings([]); setSelectedClientId(""); setSelectedListingId(""); presetDone.current = false; setDesignationSeed((old) => ({ area: "", floor: "", version: old.version + 1 })); visitorTyped.current = false; }
    if (open && editing) {
      // Everything comes back as it was: nothing is read again from the client or the property.
      presetDone.current = true;
      visitorTyped.current = Boolean(editing.data.visitVisitor) && editing.data.visitVisitor.trim() !== editing.data.clientFullName?.trim();
      const rows = [2, 3, 4].filter((n) => editing.data[`propertyDesignationVisit${n}`]?.trim()).length;
      setExtraListings(Array.from({ length: rows }, (_, index) => editing.listingRows[index + 1] ?? ""));
      setSelectedClientId(editing.clientId ?? "");
      setSelectedListingId(editing.listingRows[0] ?? "");
      const parts = designationParts(editing.data.propertyDesignation, editing.data.propertyNature);
      setDesignationSeed((old) => ({ ...parts, version: old.version + 1 }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, template.id]);

  // Writes every value we have into the fields of this template. Without overwrite, fields already typed are kept.
  const fill = (values: Record<string, string | undefined>, overwrite = true) => {
    template.variables.forEach((variable) => {
      const value = values[variable.key]?.trim();
      if (!value || variable.autoDate) return;
      if (!overwrite && form.getValues(variable.key)?.trim()) return;
      form.setValue(variable.key, value, { shouldDirty: true });
    });
  };

  const handleClientSelect = async (clientId: string) => {
    setSelectedClientId(clientId);
    visitorTyped.current = false;
    // A newly chosen client replaces the previous one: clear what the previous client filled, before anything
    // can fail, so one client's details are never saved in another's file.
    template.variables
      .filter((v) => v.section === "client" && v.type === "text" && !v.autoDate)
      .forEach((v) => form.setValue(v.key, ""));
    const client = clients.find((c) => c.value === clientId);
    if (!client?.referenceCode) return;
    const result = await fetchClientByReferenceCode(client.referenceCode);
    if (!result.success || !result.data) return;
    const c = result.data as Client & { address?: string };
    const identity = c.documentIdentity;
    const fullName = [c.lastName, c.firstName].filter(Boolean).join(" ") || identity?.fullName || "";
    fill({
      clientLastName: c.lastName,
      clientFirstName: c.firstName,
      clientFullName: fullName,
      visitVisitor: fullName,
      clientPhone: [c.phone, c.phone2].filter(Boolean).join(" / "),
      clientAddress: c.address || c.city,
      clientBirthDate: identity?.birthDate, clientBirthPlace: identity?.birthPlace || identity?.commune,
      clientBirthAbroad: identity?.birthAbroad ? "true" : "false",
      clientCommune: identity?.commune, clientWilaya: identity?.wilaya,
      clientIdNumber: identity?.idNumber, clientIdDate: identity?.idDate, clientIdPlace: identity?.idPlace,
      clientQuality: documentClientQuality(template.id, c.type),
    });
    // For a search mandate the property column describes what the client looks for: take it from the client file.
    if (template.propertyTitle === "Bien recherché") {
      setDesignationSeed((old) => ({ area: c.wantedArea ? String(c.wantedArea) : "", floor: "", version: old.version + 1 }));
      const layout = c.rooms ? ` ${c.wantedLayoutNotation || "F"}${c.rooms}` : "";
      const budget = c.budgetMax || c.budgetMin;
      fill({
        propertyNature: `${c.wantedPropertyType || ""}${layout}`.trim(),
        propertyLocation: c.preferredLocation || c.city,
        propertyDesignation: c.wantedArea ? `Surface souhaitée : ${c.wantedArea} m²` : undefined,
        propertyPrice: budget ? formatAmount(budget, c.priceCurrency) : undefined,
      }, false);
    }
  };

  // Bon de visite: one visit can cover up to 4 properties (rows of the table). Rows 2 to 4 are added on demand;
  // each keeps the property chosen for it ("" when its designation is typed by hand).
  const isVisit = template.id === "bon-visite";
  // Designation column of the bon de visite: "L-0000086 · Appartement F3 · Gambetta".
  const visitDesignation = (l: Listing) => [
    l.referenceCode,
    `${l.propertyTypeCustom || l.propertyType || ""}${l.features?.roomCount ? ` ${l.features.layoutNotation || "F"}${l.features.roomCount}` : ""}`.trim(),
    l.location?.district || l.location?.city,
  ].filter(Boolean).join(" · ");
  const [extraListings, setExtraListings] = useState<string[]>([]);
  const extraKey = (index: number) => `propertyDesignationVisit${index + 2}`;

  const designationOf = async (listingId: string) => {
    const listing = listings.find((l) => l.value === listingId);
    if (!listing?.referenceCode) return undefined;
    const result = await fetchListingByReferenceCode(listing.referenceCode);
    if (!result.success || !result.data) return undefined;
    return visitDesignation(result.data);
  };
  const selectExtra = async (index: number, listingId: string) => {
    setExtraListings((rows) => rows.map((id, i) => (i === index ? listingId : id)));
    const designation = await designationOf(listingId);
    if (designation) form.setValue(extraKey(index), designation, { shouldDirty: true, shouldValidate: true });
  };
  const removeExtra = (index: number) => {
    const values = extraListings.map((_, i) => form.getValues(extraKey(i)) ?? "");
    values.splice(index, 1);
    [0, 1, 2].forEach((i) => form.setValue(extraKey(i), values[i] ?? ""));
    form.clearErrors([0, 1, 2].map(extraKey));
    setExtraListings((rows) => rows.filter((_, i) => i !== index));
  };

  const handleListingSelect = async (listingId: string) => {
    setSelectedListingId(listingId);
    const listing = listings.find((l) => l.value === listingId);
    if (!listing?.referenceCode) return;
    const result = await fetchListingByReferenceCode(listing.referenceCode);
    if (!result.success || !result.data) return;
    const l = result.data;
    const rooms = l.features?.roomCount ? ` ${l.features.layoutNotation || "F"}${l.features.roomCount}` : "";
    const price = typeof l.price === "number" && l.price > 0 ? formatAmount(l.price) : l.priceLabel || "";
    // The property's internal reference is not written in the documents (the register keeps it).
    const nature = `${l.propertyTypeCustom || l.propertyType || ""}${rooms}`.trim();
    const area = l.features?.area ? String(l.features.area) : "";
    const floor = typeof l.features?.etage === "number" ? String(l.features.etage) : "";
    const designation = propertyDesignation(nature, area, floor);
    setDesignationSeed((old) => ({ area, floor, version: old.version + 1 }));
    fill({
      propertyNature: `${l.propertyTypeCustom || l.propertyType || ""}${rooms}`.trim(),
      propertyLocation: [l.location?.address, l.location?.district, l.location?.city].filter(Boolean).join(", "),
      propertyDesignation: designation,
      propertyDesignationVisit: visitDesignation(l),
      propertyPrice: price,
      mandateNumber: l.mandateNumber,
    });
    // The owner of the property is the client of a sale or rental mandate.
    if (OWNER_MANDATES.has(template.id) && !editing && !selectedClientId && l.sellerClientReference) {
      const owner = clients.find((c) => c.referenceCode === l.sellerClientReference);
      if (owner) await handleClientSelect(owner.value);
    }
  };

  // Client / property chosen in advance: select them once the lists are loaded.
  const presetDone = useRef(false);
  useEffect(() => {
    if (!open || presetDone.current || isLoadingData) return;
    const client = initialClientId && clients.find((c) => c.value === initialClientId);
    // Several properties (bon de visite of a visit covering several of them) come as "id1,id2,…".
    const [firstId, ...otherIds] = (initialListingId ?? "").split(",").filter(Boolean);
    const listing = firstId && listings.find((l) => l.value === firstId);
    if ((initialClientId && !client) || (firstId && !listing)) return;
    presetDone.current = true;
    void (async () => {
      // Property first: for a sale or rental mandate it may fill its owner, which the chosen client then replaces.
      if (listing) await handleListingSelect(listing.value);
      if (client) await handleClientSelect(client.value);
      if (isVisit) {
        const others = otherIds.filter((id) => listings.some((l) => l.value === id)).slice(0, 3);
        setExtraListings(others);
        for (const [index, id] of others.entries()) {
          const designation = await designationOf(id);
          if (designation) form.setValue(extraKey(index), designation);
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, isLoadingData, clients, listings, initialClientId, initialListingId]);

  const onSubmit = (data: FormValues) => {
    // Every property row added to the bon de visite needs its designation.
    const emptyRows = extraListings.map((_, index) => extraKey(index)).filter((key) => !data[key]?.trim());
    if (emptyRows.length) {
      emptyRows.forEach((key) => form.setError(key, { type: "required", message: "" }));
      toast.error("Formulaire incomplet", { description: "Remplissez les champs indiqués en rouge." });
      return;
    }
    startTransition(async () => {
      try {
        const result = await generateDocument({
          templateId: template.id,
          data,
          clientId: selectedClientId || undefined,
          listingId: selectedListingId || undefined,
          listingIds: isVisit ? [selectedListingId, ...extraListings].filter(Boolean) : undefined,
          listingRows: isVisit ? [selectedListingId, ...extraListings] : [selectedListingId],
          visitId,
          documentId: editing?.id,
        });
        if (!result.success || !result.data) {
          toast.error("Erreur", { description: result.error?.message || "Échec de la génération" });
          return;
        }
        setGeneratedDoc(result.data);
        if (editing) {
          onSaved?.();
          toast.success("Modifications enregistrées", { description: "Imprimez la nouvelle version pour la faire signer." });
        } else toast.success("Document généré", { description: result.data.clientUpdated ? "Document prêt et fiche client mise à jour." : "Le document est prêt à être téléchargé" });
      } catch (error) {
        toast.error("Erreur", {
          description: error instanceof Error ? error.message : "Une erreur est survenue lors de la génération",
        });
      }
    });
  };

  const [printing, setPrinting] = useState(false);
  const docxBlob = () => {
    const bytes = Uint8Array.from(atob(generatedDoc!.docxBase64), (char) => char.charCodeAt(0));
    return new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  };
  const [downloading, setDownloading] = useState(false);
  const handleDownload = async () => {
    if (!generatedDoc) return;
    setDownloading(true);
    try {
      downloadBlob(await docxToPdf(docxBlob()), `${generatedDoc.filename}.pdf`);
    } catch {
      toast.error("Téléchargement impossible", { description: "Le PDF n’a pas pu être créé. Réessayez." });
    } finally {
      setDownloading(false);
    }
  };
  const handlePrint = async () => {
    if (!generatedDoc) return;
    setPrinting(true);
    try {
      await printDocx(docxBlob());
    } catch {
      toast.error("Impression impossible", { description: "Téléchargez le PDF et imprimez-le." });
    } finally {
      setPrinting(false);
    }
  };

  const handleClose = () => {
    form.reset(defaultValues);
    setGeneratedDoc(null);
    setSelectedClientId("");
    setSelectedListingId("");
    onOpenChange(false);
  };

  const renderField = (variable: TemplateVariable) => {
    if (variable.hidden || (variable.key === "propertyNature" && template.variables.some((item) => item.key === "propertyDesignation"))) return null;
    if (variable.type === "client") {
      return (
        <FormItem key={variable.key}>
          <FormLabel>Choisir un client (facultatif)</FormLabel>
          <Combobox
            options={clients.map((client) => ({
              value: client.value,
              label: client.label,
              searchableText: [client.referenceCode, client.address].filter(Boolean).join(" "),
              phones: [client.phone, client.phone2].filter((phone): phone is string => Boolean(phone)),
              metadata: [client.referenceCode, client.phone].filter(Boolean).join(" • "),
            }))}
            matches={pickerMatches}
            value={selectedClientId}
            onSelect={(id) => void handleClientSelect(id)}
            placeholder="Rechercher par code, nom ou téléphone..."
            searchPlaceholder="Code référence, nom, téléphone..."
            emptyText="Aucun client trouvé"
            className="min-w-0"
          />
        </FormItem>
      );
    }
    if (variable.type === "listing") {
      return (
        <FormItem key={variable.key}>
          <FormLabel>Choisir un bien (facultatif)</FormLabel>
          <Combobox
            options={listingOptions}
            matches={pickerMatches}
            value={selectedListingId}
            onSelect={(id) => void handleListingSelect(id)}
            placeholder="Rechercher par référence, titre ou téléphone..."
            searchPlaceholder="Référence, titre, quartier, tél. du propriétaire..."
            emptyText="Aucun bien trouvé"
            className="min-w-0"
          />
        </FormItem>
      );
    }
    if (variable.key === "clientBirthAbroad") return null;
    const abroad = form.watch("clientBirthAbroad") === "true";
    const label = variable.key === "clientBirthPlace" ? (abroad ? "Ville de naissance" : "Commune de naissance") : variable.key === "clientWilaya" ? (abroad ? "Pays de naissance" : "Wilaya de naissance") : variable.label;
    if (variable.key === "propertyDesignation") return <FormItem key={variable.key}>
      <FormLabel>{variable.label} <span aria-hidden className="text-destructive">*</span></FormLabel>
      <PropertyDesignationInput key={designationSeed.version} onChange={updateDesignation}
        invalid={Boolean(form.formState.errors.propertyNature || form.formState.errors[variable.key])}
        nature={form.watch("propertyNature") ?? ""} onNatureChange={(value) => form.setValue("propertyNature", value, { shouldDirty: true, shouldValidate: submitted.current })}
        area={designationSeed.area} floor={designationSeed.floor} />
      {(form.formState.errors.propertyNature?.message || form.formState.errors[variable.key]?.message) && <p className="text-sm text-destructive">{form.formState.errors.propertyNature?.message || form.formState.errors[variable.key]?.message}</p>}
    </FormItem>;
    return (
      <FormField
        key={variable.key}
        control={form.control}
        name={variable.key}
        render={({ field }) => (
          <FormItem>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <FormLabel>{label} {variable.required ? <span aria-hidden className="text-destructive">*</span> : <span className="text-xs font-normal text-muted-foreground">(facultatif)</span>}</FormLabel>
              {variable.key === "clientBirthPlace" && <div className="flex items-center gap-2">
                <Checkbox id="document-birth-abroad" checked={abroad} onCheckedChange={(checked) => {
                  form.setValue("clientBirthAbroad", checked === true ? "true" : "false", { shouldDirty: true });
                  form.setValue("clientCommune", ""); form.setValue("clientWilaya", "");
                }} />
                <Label htmlFor="document-birth-abroad" className="text-xs font-normal">Né(e) à l’étranger</Label>
              </div>}
            </div>
            {!variable.optionsOnly && <FormControl>
              {variable.format === "date" || variable.format === "birthdate" || variable.format === "freedate" ? (
                // Typed digits only; the dashes of JJ-MM-AAAA are added on the fly. Numeric keypad on phones.
                // What is still to type shows in light grey right after the digits, so the dashes are always there.
                <DateInput value={field.value || ""} onChange={field.onChange} onBlur={field.onBlur} inputRef={field.ref} />
              ) : variable.format === "amount" ? (
                // Typed in DA (digits only, spaced by thousands); the document gets "22 000 000 DA".
                <div className="relative">
                  <Input {...field} value={(field.value || "").replace(/\s*DA$/, "")} placeholder={variable.key === "rentDeposit" ? "Aucun" : "Montant en DA"} inputMode="numeric" autoComplete="off" className="pr-10"
                    onChange={(event) => { const digits = event.target.value.replace(/\D/g, "").slice(0, 13); field.onChange(digits ? formatAmount(Number(digits)) : ""); }} />
                  <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">DA</span>
                </div>
              ) : variable.format === "count" ? (
                <Input {...field} value={field.value || ""} placeholder="Nombre" inputMode="numeric" autoComplete="off" maxLength={3}
                  onChange={(event) => field.onChange(event.target.value.replace(/\D/g, "").slice(0, 3))} />
              ) : variable.format === "cni" ? (
                <Input {...field} value={field.value || ""} placeholder="Numéro de la carte d’identité" inputMode="numeric" autoComplete="off"
                  onChange={(event) => field.onChange(event.target.value.replace(/\D/g, ""))} />
              ) : (
                <Input placeholder={label} {...field} value={field.value || ""}
                  onChange={(event) => { if (variable.key === "visitVisitor") visitorTyped.current = true; field.onChange(event); }} />
              )}
            </FormControl>}
            {!!variable.options?.length && (
              <div role="group" aria-label={label} className={`flex flex-wrap gap-1.5 rounded-md ${variable.optionsOnly && form.formState.errors[variable.key] ? "p-1 ring-1 ring-destructive" : ""}`}>
                {variable.options.map((option) => (
                  <Button key={option} type="button" size="sm" aria-pressed={field.value === option} variant={field.value === option ? "default" : "secondary"} className="h-7 px-2 text-xs"
                    onClick={() => field.onChange(variable.optionsOnly && !variable.required && field.value === option ? "" : option)}>{option}</Button>
                ))}
              </div>
            )}

            {variable.format === "amount" && inCentimes(field.value) && <FormDescription className="text-xs">= {inCentimes(field.value)}</FormDescription>}
            <FormMessage />
          </FormItem>
        )}
      />
    );
  };

  const listingOptions = listings.filter((listing) => !LISTING_STATUSES[template.id] || LISTING_STATUSES[template.id].includes(listing.status ?? "")).map((listing) => ({
    value: listing.value,
    label: listing.label,
    searchableText: [listing.referenceCode, listing.address, listing.district, listing.city].filter(Boolean).join(" "),
    phones: listing.ownerPhone ? [listing.ownerPhone] : [],
    metadata: [listing.referenceCode, listing.district || listing.address].filter(Boolean).join(" • "),
  }));

  const fieldsOf = (section: TemplateVariable["section"]) => template.variables.filter((v) => v.section === section);
  const propertyFields = fieldsOf("property");
  // The client picker is optional: it fills the fields below, which can always be typed or changed.
  const clientFields = fieldsOf("client");
  const documentFields = fieldsOf("document").filter((v) => !v.hidden);

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{editing ? `Modifier : ${template.name}${editing.number ? ` N° ${editing.number}` : ""}` : template.name}</DialogTitle>
          <DialogDescription>{template.description}</DialogDescription>
        </DialogHeader>

        {isLoadingData ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <span className="ml-2">Chargement des données...</span>
          </div>
        ) : !generatedDoc ? (
          <Form {...form}>
            <form noValidate onSubmit={form.handleSubmit(onSubmit, () => toast.error("Formulaire incomplet", { description: "Remplissez les champs indiqués en rouge." }))} className="space-y-6">
              {/* Left: the property. Right: the client. Stacked on narrow screens. */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <section aria-labelledby="doc-property" className="min-w-0 space-y-4 rounded-lg border p-4">
                  <h3 id="doc-property" className="flex items-center gap-2 text-sm font-semibold">
                    <Building2 className="h-4 w-4" /> {template.propertyTitle || "Bien"}
                  </h3>
                  {propertyFields.map(renderField)}
                  {isVisit && extraListings.map((listingId, index) => (
                    <div key={index} className="space-y-3 rounded-md border border-dashed p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold">Bien n° {index + 2}</span>
                        <Button type="button" variant="ghost" size="sm" onClick={() => removeExtra(index)}>
                          <X className="mr-1 h-4 w-4" />Retirer
                        </Button>
                      </div>
                      <Combobox options={listingOptions} matches={pickerMatches} value={listingId} onSelect={(id) => void selectExtra(index, id)}
                        placeholder="Rechercher par référence, titre ou téléphone..." searchPlaceholder="Référence, titre, quartier, tél. du propriétaire..."
                        emptyText="Aucun bien trouvé" className="min-w-0" />
                      <FormField control={form.control} name={extraKey(index)} render={({ field }) => (
                        <FormItem>
                          <FormLabel>Désignation du bien visité <span aria-hidden className="text-destructive">*</span></FormLabel>
                          <FormControl><Input {...field} value={field.value || ""} placeholder="Désignation du bien visité" /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                    </div>
                  ))}
                  {isVisit && extraListings.length < 3 && (
                    <Button type="button" variant="outline" size="sm" onClick={() => setExtraListings((rows) => [...rows, ""])}>
                      <Plus className="mr-1 h-4 w-4" />Ajouter un bien visité ({extraListings.length + 1}/4)
                    </Button>
                  )}
                </section>

                <section aria-labelledby="doc-client" className="min-w-0 space-y-4 rounded-lg border p-4">
                  <h3 id="doc-client" className="flex items-center gap-2 text-sm font-semibold">
                    <UserRound className="h-4 w-4" /> {template.category === "keys" ? "Propriétaire" : "Client"}
                  </h3>
                  {clientFields.map(renderField)}
                </section>
              </div>

              {documentFields.length > 0 && (
                <section aria-labelledby="doc-document" className="rounded-lg border p-4">
                  <h3 id="doc-document" className="mb-4 flex items-center gap-2 text-sm font-semibold">
                    <FileText className="h-4 w-4" /> {documentFields.some((v) => v.key === "rentAdvance") ? "Conditions de location" : "Document"}
                  </h3>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    {documentFields.map(renderField)}
                  </div>
                </section>
              )}

              <div className="flex justify-end gap-3 pt-4 border-t">
                <Button type="button" variant="outline" onClick={handleClose} disabled={isPending}>
                  Annuler
                </Button>
                <Button type="submit" disabled={isPending}>
                  {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {editing ? "Enregistrer les modifications" : "Générer le document"}
                </Button>
              </div>
            </form>
          </Form>
        ) : (
          <div className="space-y-6 py-6">
            <div className="text-center space-y-2">
              <FileText className="h-16 w-16 text-green-600 mx-auto" />
              <h3 className="text-lg font-semibold">{editing ? "Modifications enregistrées" : "Document généré avec succès"}</h3>
              {generatedDoc.number && !editing && <p className="text-base font-semibold">Mandat N° {generatedDoc.number}</p>}
              {editing ? <p className="text-sm text-muted-foreground">Imprimez la nouvelle version pour la faire signer.</p> : (
                <p className="text-sm text-muted-foreground">Une fois signé et cacheté, ajoutez sa dernière page dans{" "}
                <Link className="font-medium text-foreground underline underline-offset-4" href={canSeeRegister ? "/dashboard/documents/history" : "/dashboard/documents/mes-documents"}>{canSeeRegister ? "le registre" : "vos documents"}</Link>.</p>
              )}
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <Button className="flex-1" size="lg" disabled={printing} onClick={() => void handlePrint()}>
                {printing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Printer className="mr-2 h-4 w-4" />}
                Imprimer
              </Button>
              <Button className="flex-1" size="lg" variant="outline" disabled={downloading} onClick={() => void handleDownload()}>
                {downloading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                Télécharger (PDF)
              </Button>
            </div>

            <div className="flex justify-center pt-4 border-t">
              <Button variant="ghost" onClick={handleClose}>Fermer</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useState, useTransition, useEffect } from "react";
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
import { cn } from "@/lib/utils";
import { Building2, CalendarCheck, Hash, Download, FileText, Loader2, Printer, UserRound } from "lucide-react";
import { printDocx } from "@/lib/documents/print-docx";
import { DocumentTemplate, TemplateVariable, todayForDocuments } from "@/lib/documents/template-config";
import {
  generateDocument,
  GenerateDocumentResult,
  fetchClientsForSelect,
  fetchListingsForSelect,
  fetchClientByReferenceCode,
  fetchListingByReferenceCode,
  fetchNextMandateNumber,
  ClientOption,
  ListingOption,
} from "@/lib/actions/document.action";
import { Combobox } from "@/components/ui/combobox";

type FormValues = Record<string, string>;

interface DocumentGenerationFormProps {
  template: DocumentTemplate;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prefillData?: Record<string, string>;
}

const CLIENT_QUALITY: Record<string, string> = {
  BUYER: "Acheteur",
  SELLER: "Propriétaire vendeur",
  RENTER: "Locataire",
  INVESTOR: "Investisseur",
  INTERMEDIARY: "Intermédiaire",
};
// For these mandates the client is the owner of the property: choosing the property can fill the client.
const OWNER_MANDATES = new Set(["mandat-vente", "mandat-mise-en-location"]);

const formatAmount = (amount: number, currency = "DZD") =>
  `${new Intl.NumberFormat("fr-DZ").format(amount)} ${currency === "DZD" ? "DA" : currency}`;

export function DocumentGenerationForm({
  template,
  open,
  onOpenChange,
  prefillData = {},
}: DocumentGenerationFormProps) {
  const [isPending, startTransition] = useTransition();
  const [generatedDoc, setGeneratedDoc] = useState<GenerateDocumentResult | null>(null);
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [listings, setListings] = useState<ListingOption[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState<string>("");
  const [selectedListingId, setSelectedListingId] = useState<string>("");
  // "pick": choose an existing client and fill from the CRM; "manual": type everything, no client record.
  const [clientMode, setClientMode] = useState<"pick" | "manual">("pick");
  const [nextNumber, setNextNumber] = useState<string>("");
  const today = todayForDocuments();

  // Preview of the mandate number; the server reserves the real one when the document is generated.
  useEffect(() => {
    if (!open || !template.autoNumber) return;
    void fetchNextMandateNumber().then((res) => { if (res.success && res.data) setNextNumber(res.data); });
  }, [open, template.autoNumber]);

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

  const schema = z.object(Object.fromEntries(template.variables.map((v) => [v.key, z.string()])));
  const defaultValues: FormValues = Object.fromEntries(
    template.variables.map((v) => [v.key, v.autoDate ? today : prefillData[v.key] ?? (typeof v.defaultValue === "string" ? v.defaultValue : "")]),
  );
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues });

  // The dialog can be reused for another model: start from that model's own fields each time it opens.
  useEffect(() => {
    if (open) form.reset(defaultValues);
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
    const client = clients.find((c) => c.value === clientId);
    if (!client?.referenceCode) return;
    const result = await fetchClientByReferenceCode(client.referenceCode);
    if (!result.success || !result.data) return;
    const c = result.data as Client & { address?: string };
    const fullName = [c.lastName, c.firstName].filter(Boolean).join(" ");
    // A newly chosen client replaces the previous one: clear what the previous client filled.
    template.variables
      .filter((v) => v.section === "client" && v.type === "text" && !v.autoDate)
      .forEach((v) => form.setValue(v.key, ""));
    fill({
      clientLastName: c.lastName,
      clientFirstName: c.firstName,
      clientFullName: fullName,
      visitVisitor: fullName,
      clientPhone: [c.phone, c.phone2].filter(Boolean).join(" / "),
      clientAddress: c.address || c.city,
      clientWilaya: c.city,
      clientQuality: CLIENT_QUALITY[c.type],
    });
    // For a search mandate the property column describes what the client looks for: take it from the client file.
    if (template.propertyTitle === "Bien recherché") {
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

  const handleListingSelect = async (listingId: string) => {
    setSelectedListingId(listingId);
    const listing = listings.find((l) => l.value === listingId);
    if (!listing?.referenceCode) return;
    const result = await fetchListingByReferenceCode(listing.referenceCode);
    if (!result.success || !result.data) return;
    const l = result.data;
    const rooms = l.features?.roomCount ? ` ${l.features.layoutNotation || "F"}${l.features.roomCount}` : "";
    const price = typeof l.price === "number" && l.price > 0 ? formatAmount(l.price) : l.priceLabel || "";
    const designation = [
      l.referenceCode ? `Réf. ${l.referenceCode}` : "",
      l.title,
      l.features?.area ? `${l.features.area} m²` : "",
      typeof l.features?.etage === "number" ? `étage ${l.features.etage}` : "",
    ].filter(Boolean).join(" · ");
    fill({
      propertyNature: `${l.propertyTypeCustom || l.propertyType || ""}${rooms}`.trim(),
      propertyLocation: [l.location?.address, l.location?.district, l.location?.city].filter(Boolean).join(", "),
      propertyDesignation: designation,
      propertyDesignationVisit: designation,
      propertyPrice: price,
      mandateNumber: l.mandateNumber,
    });
    // The owner of the property is the client of a sale or rental mandate.
    if (OWNER_MANDATES.has(template.id) && clientMode === "pick" && !selectedClientId && l.sellerClientReference) {
      const owner = clients.find((c) => c.referenceCode === l.sellerClientReference);
      if (owner) await handleClientSelect(owner.value);
    }
  };

  const onSubmit = (data: FormValues) => {
    startTransition(async () => {
      try {
        const result = await generateDocument({
          templateId: template.id,
          data,
          clientId: selectedClientId || undefined,
          listingId: selectedListingId || undefined,
        });
        if (!result.success || !result.data) {
          toast.error("Erreur", { description: result.error?.message || "Échec de la génération" });
          return;
        }
        setGeneratedDoc(result.data);
        toast.success("Document généré", { description: "Le document est prêt à être téléchargé" });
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
  const handleDownload = () => {
    if (!generatedDoc) return;
    const url = URL.createObjectURL(docxBlob());
    const link = document.createElement("a");
    link.href = url;
    link.download = `${generatedDoc.filename}.docx`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const handlePrint = async () => {
    if (!generatedDoc) return;
    setPrinting(true);
    try {
      await printDocx(docxBlob());
    } catch {
      toast.error("Impression impossible", { description: "Téléchargez le document Word et imprimez-le depuis Word." });
    } finally {
      setPrinting(false);
    }
  };

  const handleClose = () => {
    form.reset(defaultValues);
    setGeneratedDoc(null);
    setSelectedClientId("");
    setSelectedListingId("");
    setClientMode("pick");
    onOpenChange(false);
  };

  const renderField = (variable: TemplateVariable) => {
    if (variable.type === "client") {
      return (
        <FormItem key={variable.key}>
          <FormLabel>Choisir un client</FormLabel>
          <Combobox
            options={clients.map((client) => ({
              value: client.value,
              label: client.label,
              searchableText: [client.referenceCode, client.label, client.phone].filter(Boolean).join(" "),
              metadata: [client.referenceCode, client.phone].filter(Boolean).join(" • "),
            }))}
            value={selectedClientId}
            onSelect={(id) => void handleClientSelect(id)}
            placeholder="Rechercher par code, nom ou téléphone..."
            searchPlaceholder="Code référence, nom, téléphone..."
            emptyText="Aucun client trouvé"
            className="min-w-0"
          />
          <FormDescription className="text-xs">Les champs se remplissent avec toutes les informations de sa fiche.</FormDescription>
        </FormItem>
      );
    }
    if (variable.type === "listing") {
      return (
        <FormItem key={variable.key}>
          <FormLabel>Choisir un bien (facultatif)</FormLabel>
          <Combobox
            options={listings.map((listing) => ({
              value: listing.value,
              label: listing.label,
              searchableText: [listing.referenceCode, listing.label, listing.address].filter(Boolean).join(" "),
              metadata: [listing.referenceCode, listing.address].filter(Boolean).join(" • "),
            }))}
            value={selectedListingId}
            onSelect={(id) => void handleListingSelect(id)}
            placeholder="Rechercher par référence ou titre..."
            searchPlaceholder="Code référence, titre, adresse..."
            emptyText="Aucun bien trouvé"
            className="min-w-0"
          />
          <FormDescription className="text-xs">Ou remplissez les champs du bien à la main.</FormDescription>
        </FormItem>
      );
    }
    return (
      <FormField
        key={variable.key}
        control={form.control}
        name={variable.key}
        render={({ field }) => (
          <FormItem>
            <FormLabel>{variable.label}</FormLabel>
            <FormControl>
              {variable.key === "mandateNumber" ? (
                <div className="relative">
                  <Hash className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input value={field.value || ""} placeholder="Choisissez le bien visité" readOnly aria-readonly className="bg-muted pl-9" />
                </div>
              ) : variable.autoDate ? (
                <div className="relative">
                  <CalendarCheck className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input value={today} readOnly aria-readonly className="bg-muted pl-9" />
                </div>
              ) : (
                <Input placeholder={variable.label} {...field} value={field.value || ""} />
              )}
            </FormControl>
            {variable.key === "mandateNumber" && <FormDescription className="text-xs">Numéro du dernier mandat du bien choisi.</FormDescription>}
            {variable.autoDate && <FormDescription className="text-xs">Date du jour, mise automatiquement.</FormDescription>}
            <FormMessage />
          </FormItem>
        )}
      />
    );
  };

  const fieldsOf = (section: TemplateVariable["section"]) => template.variables.filter((v) => v.section === section);
  const propertyFields = fieldsOf("property");
  // In manual mode the client picker disappears and every client field is typed.
  const clientFields = fieldsOf("client").filter((v) => !(clientMode === "manual" && v.type === "client"));
  const documentFields = fieldsOf("document");

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{template.name}</DialogTitle>
          <DialogDescription>{template.description}</DialogDescription>
        </DialogHeader>

        {isLoadingData ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <span className="ml-2">Chargement des données...</span>
          </div>
        ) : !generatedDoc ? (
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
              {/* Left: the property. Right: the client. Stacked on narrow screens. */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <section aria-labelledby="doc-property" className="min-w-0 space-y-4 rounded-lg border p-4">
                  <h3 id="doc-property" className="flex items-center gap-2 text-sm font-semibold">
                    <Building2 className="h-4 w-4" /> {template.propertyTitle || "Bien"}
                  </h3>
                  {propertyFields.map(renderField)}
                </section>

                <section aria-labelledby="doc-client" className="min-w-0 space-y-4 rounded-lg border p-4">
                  <h3 id="doc-client" className="flex items-center gap-2 text-sm font-semibold">
                    <UserRound className="h-4 w-4" /> Client
                  </h3>
                  <div role="radiogroup" aria-label="Informations du client" className="grid grid-cols-2 gap-1 rounded-lg border p-1">
                    {([["pick", "Choisir un client"], ["manual", "Saisir les informations"]] as const).map(([mode, label]) => (
                      <button key={mode} type="button" role="radio" aria-checked={clientMode === mode}
                        onClick={() => { setClientMode(mode); if (mode === "manual") setSelectedClientId(""); }}
                        className={cn("rounded-md px-3 py-2 text-sm font-medium transition-colors", clientMode === mode ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>
                        {label}
                      </button>
                    ))}
                  </div>
                  {clientFields.map(renderField)}
                </section>
              </div>

              {(documentFields.length > 0 || template.autoNumber) && (
                <section aria-labelledby="doc-document" className="rounded-lg border p-4">
                  <h3 id="doc-document" className="mb-4 flex items-center gap-2 text-sm font-semibold">
                    <FileText className="h-4 w-4" /> Document
                  </h3>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    {template.autoNumber && (
                      <FormItem>
                        <FormLabel>N° de mandat</FormLabel>
                        <div className="relative">
                          <Hash className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                          <Input value={nextNumber} readOnly aria-readonly className="bg-muted pl-9" placeholder="…" />
                        </div>
                        <FormDescription className="text-xs">Attribué automatiquement à la génération.</FormDescription>
                      </FormItem>
                    )}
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
                  Générer le document
                </Button>
              </div>
            </form>
          </Form>
        ) : (
          <div className="space-y-6 py-6">
            <div className="text-center space-y-2">
              <FileText className="h-16 w-16 text-green-600 mx-auto" />
              <h3 className="text-lg font-semibold">Document généré avec succès</h3>
              {generatedDoc.number && <p className="text-base font-semibold">Mandat N° {generatedDoc.number}</p>}
              <p className="text-sm text-muted-foreground">Il est enregistré dans le registre des documents.</p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <Button className="flex-1" size="lg" disabled={printing} onClick={() => void handlePrint()}>
                {printing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Printer className="mr-2 h-4 w-4" />}
                Imprimer
              </Button>
              <Button className="flex-1" size="lg" variant="outline" onClick={handleDownload}>
                <Download className="mr-2 h-4 w-4" />
                Télécharger (Word)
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

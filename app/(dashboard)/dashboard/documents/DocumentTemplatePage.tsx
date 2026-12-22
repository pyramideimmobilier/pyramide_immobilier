"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Banknote, FileDown, FileSignature, FileText, History, Home, KeyRound, type LucideIcon } from "lucide-react";
import { DOCUMENT_TEMPLATES, DocumentTemplate } from "@/lib/documents/template-config";
import { cn } from "@/lib/utils";
import { DocumentGenerationForm } from "@/components/documents/DocumentGenerationForm";

const ICONS: Record<string, LucideIcon> = { Banknote, FileSignature, Home, FileText, KeyRound };

// Filter bar by kind of document; more kinds will be added later.
const FILTERS: Array<{ id: string; label: string; categories?: DocumentTemplate["category"][] }> = [
  { id: "all", label: "Tous" },
  { id: "mandats", label: "Mandats", categories: ["contract"] },
  { id: "visites", label: "Bons de visite", categories: ["visit"] },
  { id: "cles", label: "Clés", categories: ["keys"] },
  { id: "paiements", label: "Paiements", categories: ["payment"] },
  { id: "autres", label: "Autres", categories: ["attestation", "form", "receipt"] },
];

export default function DocumentTemplatesPage({ canSeeRegister }: { canSeeRegister: boolean }) {
  const [selectedTemplate, setSelectedTemplate] = useState<DocumentTemplate | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [filter, setFilter] = useState("all");
  const searchParams = useSearchParams();
  const preset = { clientId: searchParams.get("client") ?? undefined, listingId: searchParams.get("bien") ?? undefined };

  // /dashboard/documents?modele=mandat-vente&client=…&bien=… opens that model with the client and property chosen
  // (links prepared by the AI assistant).
  useEffect(() => {
    const template = DOCUMENT_TEMPLATES.find((item) => item.id === searchParams.get("modele"));
    if (template) { setSelectedTemplate(template); setDialogOpen(true); }
  }, [searchParams]);

  const filters = FILTERS.filter((item) => !item.categories || DOCUMENT_TEMPLATES.some((template) => item.categories!.includes(template.category)));
  const categories = FILTERS.find((item) => item.id === filter)?.categories;
  const shown = DOCUMENT_TEMPLATES.filter((template) => !categories || categories.includes(template.category));

  return (
    <div className="container mx-auto space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="sr-only">Documents</h1>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Type de document">
          {filters.map((item) => (
            <button key={item.id} type="button" role="tab" aria-selected={filter === item.id} onClick={() => setFilter(item.id)}
              className={cn("rounded-full border px-3 py-1.5 text-sm transition-colors hover:bg-muted",
                filter === item.id && "border-primary bg-primary text-primary-foreground hover:bg-primary/90")}>
              {item.label}
            </button>
          ))}
        </div>
        <Button asChild variant="outline">
          <Link href={canSeeRegister ? "/dashboard/documents/history" : "/dashboard/documents/mes-documents"}><History className="mr-2 h-4 w-4" />{canSeeRegister ? "Registre" : "Mes documents"}</Link>
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((template) => {
          const Icon = ICONS[template.icon] || FileText;
          return (
            <Card key={template.id} className="flex flex-col justify-between transition-shadow hover:shadow-lg">
              <CardHeader>
                <div className="w-fit rounded-lg bg-primary/10 p-3"><Icon className="h-6 w-6 text-primary" /></div>
                <CardTitle className="mt-3">{template.name}</CardTitle>
                <CardDescription className="line-clamp-2">{template.description}</CardDescription>
              </CardHeader>
              <CardFooter>
                <Button className="w-full" onClick={() => { setSelectedTemplate(template); setDialogOpen(true); }}>
                  <FileDown className="mr-2 h-4 w-4" />Générer le document
                </Button>
              </CardFooter>
            </Card>
          );
        })}
      </div>

      {selectedTemplate && (
        <DocumentGenerationForm key={selectedTemplate.id} template={selectedTemplate} open={dialogOpen} onOpenChange={setDialogOpen} canSeeRegister={canSeeRegister}
          initialClientId={selectedTemplate.id === searchParams.get("modele") ? preset.clientId : undefined}
          initialListingId={selectedTemplate.id === searchParams.get("modele") ? preset.listingId : undefined}
          visitId={selectedTemplate.id === searchParams.get("modele") ? searchParams.get("visite") ?? undefined : undefined} />
      )}
    </div>
  );
}

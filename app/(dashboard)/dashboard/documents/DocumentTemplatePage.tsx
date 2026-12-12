"use client";

import { useState } from "react";
import Link from "next/link";
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FileDown, FileSignature, FileText, History, Home, type LucideIcon } from "lucide-react";
import { DOCUMENT_TEMPLATES, DocumentTemplate } from "@/lib/documents/template-config";
import { DocumentGenerationForm } from "@/components/documents/DocumentGenerationForm";

const ICONS: Record<string, LucideIcon> = { FileSignature, Home, FileText };

// The agency has 5 models: they are all shown at once, with no filter or search.
export default function DocumentTemplatesPage() {
  const [selectedTemplate, setSelectedTemplate] = useState<DocumentTemplate | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <div className="container mx-auto space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-end gap-3">
        <h1 className="sr-only">Documents</h1>
        <Button asChild variant="outline">
          <Link href="/dashboard/documents/history"><History className="mr-2 h-4 w-4" />Registre</Link>
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {DOCUMENT_TEMPLATES.map((template) => {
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
        <DocumentGenerationForm template={selectedTemplate} open={dialogOpen} onOpenChange={setDialogOpen} />
      )}
    </div>
  );
}

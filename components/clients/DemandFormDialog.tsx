"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

import { createDemand, updateDemand, type ClientDemand } from "@/lib/actions/demand.action";
import { demandCriteriaSchema, type DemandCriteriaInput } from "@/lib/validators/demand";
import { DEMAND_TYPES } from "@/constants/demands";
import { WILAYAS } from "@/constants/values";
import { cn, formatPriceAlgeria } from "@/lib/utils";

import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

/** Add a demand to a client, or edit one. */
export function DemandFormDialog({
  clientId,
  demand,
  defaultType = "BUYER",
  trigger,
}: {
  clientId: string;
  demand?: ClientDemand;
  defaultType?: DemandCriteriaInput["type"];
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{demand ? "Modifier la demande" : "Nouvelle demande"}</DialogTitle>
          <DialogDescription>
            Ce que le client recherche. Un client peut avoir plusieurs demandes, chacune avec son état.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <DemandForm
            clientId={clientId}
            demand={demand}
            defaultType={defaultType}
            onDone={() => setOpen(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function DemandForm({
  clientId,
  demand,
  defaultType,
  onDone,
}: {
  clientId: string;
  demand?: ClientDemand;
  defaultType: DemandCriteriaInput["type"];
  onDone: () => void;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const form = useForm<DemandCriteriaInput>({
    resolver: zodResolver(demandCriteriaSchema),
    defaultValues: {
      type: demand?.type ?? defaultType,
      city: demand?.city ?? "",
      budgetMin: demand?.budgetMin,
      budgetMax: demand?.budgetMax,
      priceCurrency: demand?.priceCurrency ?? "DZD",
      wantedPropertyType: demand?.wantedPropertyType ?? "",
      wantedLayoutNotation: demand?.wantedLayoutNotation,
      rooms: demand?.rooms,
      roomsMax: demand?.roomsMax,
      furnished: demand?.furnished,
      floorMin: demand?.floorMin,
      floorMax: demand?.floorMax,
      preferredLocation: demand?.preferredLocation ?? "",
      wantedArea: demand?.wantedArea,
      notes: demand?.notes ?? "",
    },
  });

  const onSubmit = async (values: DemandCriteriaInput) => {
    setSaving(true);
    const result = demand
      ? await updateDemand({ ...values, demandId: demand._id })
      : await createDemand({ ...values, clientId });
    setSaving(false);
    if (!result.success) {
      toast.error("Erreur", { description: result.error?.message });
      return;
    }
    toast.success(demand ? "Demande mise à jour" : "Demande ajoutée");
    onDone();
    router.refresh();
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <FormField
            control={form.control}
            name="type"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Type de demande</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                  <SelectContent>
                    {DEMAND_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="city"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Ville recherchée</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl><SelectTrigger><SelectValue placeholder="Sélectionner une ville" /></SelectTrigger></FormControl>
                  <SelectContent>
                    {WILAYAS.map((wilaya) => <SelectItem key={wilaya} value={wilaya}>{wilaya}</SelectItem>)}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        <FormField
          control={form.control}
          name="wantedLayoutNotation"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Notation</FormLabel>
              <Select value={field.value} onValueChange={field.onChange}>
                <FormControl><SelectTrigger><SelectValue placeholder="F ou T" /></SelectTrigger></FormControl>
                <SelectContent><SelectItem value="F">F</SelectItem><SelectItem value="T">T</SelectItem></SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
        </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <FormField
          control={form.control}
          name="budgetMin"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Budget minimum</FormLabel>
              <FormControl>
                <Input
                  type="number"
                  placeholder="Ex: 12000000"
                  value={field.value ?? ""}
                  onChange={(e) =>
                    field.onChange(
                      e.target.value ? Number(e.target.value) : undefined
                    )
                  }
                />
              </FormControl>
              <FormDescription className="text-xs">
                {formatPriceAlgeria(Number(field.value) || 0)} DA
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="budgetMax"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Budget maximum</FormLabel>
              <FormControl>
                <Input
                  type="number"
                  placeholder="Ex: 18000000"
                  value={field.value ?? ""}
                  onChange={(e) =>
                    field.onChange(
                      e.target.value ? Number(e.target.value) : undefined
                    )
                  }
                />
              </FormControl>
              <FormDescription className="text-xs">
                {formatPriceAlgeria(Number(field.value) || 0)} DA
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="priceCurrency"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Devise</FormLabel>
              <Select value={field.value} onValueChange={field.onChange}>
                <FormControl>
                  <SelectTrigger>
                    <SelectValue placeholder="Devise" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value="DZD">DZD</SelectItem>
                  <SelectItem value="EUR">EUR (€)</SelectItem>
                  <SelectItem value="USD">USD ($)</SelectItem>
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      <FormField
        control={form.control}
        name="wantedPropertyType"
        render={({ field }) => {
          const WANTED_PROPERTY_TYPES = [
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
          const selected = field.value
            ? field.value
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean)
            : [];
          const toggle = (type: string) => {
            if (selected.includes(type)) {
              field.onChange(selected.filter((s) => s !== type).join(", "));
            } else {
              field.onChange([...selected, type].join(", "));
            }
          };
          return (
            <FormItem>
              <FormLabel>Type de bien souhaité</FormLabel>
              <FormControl>
                <div className="flex flex-wrap gap-2">
                  {WANTED_PROPERTY_TYPES.map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => toggle(type)}
                      className={cn(
                        "px-3 py-1 rounded-full border text-sm transition-colors",
                        selected.includes(type)
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-background text-foreground border-input hover:bg-accent"
                      )}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              </FormControl>
              <FormMessage />
            </FormItem>
          );
        }}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <FormField
          control={form.control}
          name="rooms"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Nombre de pièces {form.watch("wantedLayoutNotation") ? `(${form.watch("wantedLayoutNotation")}${field.value ?? ""})` : ""}</FormLabel>
              <FormControl>
                <Input
                  type="number"
                  placeholder="Ex: 3"
                  value={field.value ?? ""}
                  onChange={(e) =>
                    field.onChange(
                      e.target.value ? Number(e.target.value) : undefined
                    )
                  }
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="roomsMax"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Pièces maximum (si plusieurs typologies, ex. F3 ou F4)</FormLabel>
              <FormControl>
                <Input
                  type="number"
                  placeholder="Ex: 4"
                  value={field.value ?? ""}
                  onChange={(e) => field.onChange(e.target.value ? Number(e.target.value) : undefined)}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="furnished"
          render={({ field }) => (
            <FormItem className="flex items-center justify-between rounded-lg border p-3">
              <FormLabel>Meublé</FormLabel>
              <Switch checked={field.value ?? false} onCheckedChange={field.onChange} />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="wantedArea"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Surface souhaitée (m²)</FormLabel>
              <FormControl>
                <Input
                  type="number"
                  placeholder="Ex: 90"
                  value={field.value ?? ""}
                  onChange={(e) =>
                    field.onChange(
                      e.target.value ? Number(e.target.value) : undefined
                    )
                  }
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <FormField
          control={form.control}
          name="floorMin"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Étage minimum</FormLabel>
              <FormControl>
                <Input
                  type="number"
                  placeholder="Ex: 1"
                  value={field.value ?? ""}
                  onChange={(e) =>
                    field.onChange(
                      e.target.value ? Number(e.target.value) : undefined
                    )
                  }
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="floorMax"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Étage maximum</FormLabel>
              <FormControl>
                <Input
                  type="number"
                  placeholder="Ex: 6"
                  value={field.value ?? ""}
                  onChange={(e) =>
                    field.onChange(
                      e.target.value ? Number(e.target.value) : undefined
                    )
                  }
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      <FormField
        control={form.control}
        name="preferredLocation"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Zone préférée</FormLabel>
            <FormControl>
              <Input placeholder="Ex: Senia, Canastel..." {...field} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />

        <FormField
          control={form.control}
          name="notes"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Précisions sur la demande</FormLabel>
              <FormControl>
                <Textarea placeholder="Exposition, quartier, délai…" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <Button type="submit" className="w-full" disabled={saving}>
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {demand ? "Enregistrer la demande" : "Ajouter la demande"}
        </Button>
      </form>
    </Form>
  );
}

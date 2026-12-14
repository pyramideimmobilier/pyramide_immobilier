"use client";

import { useForm } from "react-hook-form";
import { useEffect } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

import { updateClient } from "@/lib/actions/client.action";
import { updateClientSchema } from "@/lib/validators/client";
import { ClientType } from "@/models/client.model";
import { CLIENT_QUALIFICATIONS, LEAD_SOURCES, WILAYAS } from "@/constants/values";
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

type ClientEditFormValues = z.infer<typeof updateClientSchema>;

interface ClientEditFormProps {
  client: Client;
}

export default function ClientEditForm({ client }: ClientEditFormProps) {
  const router = useRouter();

  const form = useForm<ClientEditFormValues>({
    resolver: zodResolver(updateClientSchema),
    defaultValues: {
      type: client.type,
      profileKind: client.profileKind || (client.type === "INTERMEDIARY" ? "BROKER" : "INDIVIDUAL"),
      firstName: client.firstName,
      lastName: client.lastName,
      phone: client.phone,
      phone2: client.phone2 || "",
      email: client.email || "",
      city: client.city || "",
      budgetMin: client.budgetMin,
      budgetMax: client.budgetMax,
      priceCurrency: client.priceCurrency || "DZD",
      wantedPropertyType: client.wantedPropertyType || "",
      wantedLayoutNotation: client.wantedLayoutNotation,
      rooms: client.rooms,
      roomsMax: client.roomsMax,
      furnished: client.furnished,
      floorMin: client.floorMin,
      floorMax: client.floorMax,
      preferredLocation: client.preferredLocation || "",
      wantedArea: client.wantedArea,
      qualificationStatus: client.qualificationStatus,
      qualificationNotes: client.qualificationNotes || "",
      extraNotes: client.extraNotes || "",
      assignedAgent: client.assignedAgent?._id || "",
      leadSource: client.leadSource || "UNKNOWN",
      leadSourceDetails: client.leadSourceDetails || "",
    },
  });
  const profileKind = form.watch("profileKind");
  useEffect(() => {
    if (profileKind === "BROKER" || form.getValues("type") === "INTERMEDIARY") {
      form.setValue("type", "BUYER");
    }
  }, [form, profileKind]);

  const onSubmit = async (values: ClientEditFormValues) => {
    const result = await updateClient(client._id, {
      ...values,
      email: values.email || undefined,
      qualificationNotes: values.qualificationNotes || undefined,
      assignedAgent: values.assignedAgent || undefined,
    });

    if (!result.success) {
      toast.error("Erreur", { description: result.error?.message });
      return;
    }

    toast.success("Client mis à jour", {
      description: "Les modifications ont été sauvegardées.",
    });

    router.refresh();
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField control={form.control} name="profileKind" render={({ field }) => <FormItem><FormLabel>Profil</FormLabel><Select value={field.value} onValueChange={field.onChange}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent><SelectItem value="INDIVIDUAL">Client particulier</SelectItem><SelectItem value="BROKER">Courtier immobilier</SelectItem></SelectContent></Select><FormMessage /></FormItem>} />

          <FormField
            control={form.control}
            name="firstName"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Prénom</FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="lastName"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Nom</FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
          <FormField
            control={form.control}
            name="phone"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Téléphone</FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="phone2"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Téléphone 2</FormLabel>
                <FormControl>
                  <Input placeholder="Téléphone secondaire (optionnel)" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Email</FormLabel>
              <FormControl>
                <Input placeholder="Email (optionnel)" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {profileKind === "INDIVIDUAL" && <FormField
            control={form.control}
            name="type"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Type de client</FormLabel>
                <Select
                  value={field.value}
                  onValueChange={(v) => field.onChange(v as ClientType)}
                >
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="BUYER">Acheteur</SelectItem>
                    <SelectItem value="SELLER">Vendeur</SelectItem>
                    <SelectItem value="RENTER">Loueur</SelectItem>
                    <SelectItem value="INVESTOR">Investisseur</SelectItem>
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />}

          <FormField
            control={form.control}
            name="city"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Ville</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Sélectionner une ville" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {WILAYAS.map((wilaya) => (
                      <SelectItem key={wilaya} value={wilaya}>
                        {wilaya}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="qualificationStatus"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Qualification</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {CLIENT_QUALIFICATIONS.map((q) => (
                      <SelectItem key={q.value} value={q.value}>
                        {q.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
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
          name="extraNotes"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Compte Rendu</FormLabel>
              <FormControl>
                <Textarea placeholder="Notes sur le client…" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField control={form.control} name="leadSource" render={({ field }) => <FormItem><FormLabel>Source du lead</FormLabel><Select value={field.value} onValueChange={field.onChange}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent>{LEAD_SOURCES.map((source) => <SelectItem key={source.value} value={source.value}>{source.label}</SelectItem>)}</SelectContent></Select><FormMessage /></FormItem>} />
          <FormField control={form.control} name="leadSourceDetails" render={({ field }) => <FormItem><FormLabel>Précision</FormLabel><FormControl><Input placeholder="Campagne, recommandant…" {...field} /></FormControl><FormMessage /></FormItem>} />
        </div>

        <Button type="submit" className="w-full">
          Mettre à jour
        </Button>
      </form>
    </Form>
  );
}

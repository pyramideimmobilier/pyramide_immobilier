"use client";

import { useForm } from "react-hook-form";
import { Loader2 } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { cn, formatPriceAlgeria } from "@/lib/utils";
import { useEffect, useState } from "react";

import { checkClientPhone, createClient } from "@/lib/actions/client.action";
import { clientSchema } from "@/lib/validators/client";
import { ClientType } from "@/models/client.model";

import { toast } from "sonner";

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

import { Card, CardContent } from "@/components/ui/card";
import { useRouter } from "next/navigation";
import ROUTES from "@/constants/routes";
import { LEAD_SOURCES, WILAYAS } from "@/constants/values";
import { COUNTRY_CODES, type CountryId } from "@/lib/country-codes";

type ClientFormValues = z.infer<typeof clientSchema>;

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
] as const;

export default function ClientCreateForm() {
  const [countryId, setCountryId] = useState<CountryId>("DZ");
  const [countryId2, setCountryId2] = useState<CountryId>("DZ");
  const [existingClient, setExistingClient] = useState<{ id: string; referenceCode: string; name: string } | null>(null);
  const form = useForm<ClientFormValues>({
    resolver: zodResolver(clientSchema),
    defaultValues: {
      firstName: "",
      lastName: "",
      phone: "",
      phone2: "",
      email: "",
      type: "BUYER",
      profileKind: "INDIVIDUAL",
      city: "",
      budgetMin: undefined,
      budgetMax: undefined,
      priceCurrency: "DZD",
      wantedArea: undefined,
      wantedPropertyType: "",
      wantedLayoutNotation: undefined,
      rooms: undefined,
      roomsMax: undefined,
      furnished: undefined,
      floorMin: undefined,
      floorMax: undefined,
      preferredLocation: "",
      extraNotes: "",
      qualificationNotes: "",
      leadSource: "DIRECT_CALL",
      leadSourceDetails: "",
    },
  });

  const router = useRouter();
  const selectedProfileKind = form.watch("profileKind");
  const watchedPhone = form.watch("phone");
  useEffect(() => {
    setExistingClient(null);
    if (!/^\+\d{8,15}$/.test(watchedPhone)) return;
    const timer = window.setTimeout(async () => {
      const result = await checkClientPhone(watchedPhone);
      if (result.success) setExistingClient(result.data ?? null);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [watchedPhone]);
  const onSubmit = async (values: ClientFormValues) => {
    const result = await createClient(values);

    if (!result.success) {
      toast.error("Erreur", {
        description: result.error?.message,
      });
      return;
    }

    toast.success("Client créé", {
      description: "Le client a été ajouté avec succès",
    });

    form.reset();
    router.replace(ROUTES.CLIENTS_DASHBOARD);
  };

  return (
    <Card>
      <CardContent>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            {/* First name */}
            <FormField
              control={form.control}
              name="firstName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Prénom</FormLabel>
                  <FormControl>
                    <Input placeholder="Prénom" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Last name */}
            <FormField
              control={form.control}
              name="lastName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nom</FormLabel>
                  <FormControl>
                    <Input placeholder="Nom" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Phone */}
            <FormField
              control={form.control}
              name="phone"
              render={({ field }) => {
                const selected = COUNTRY_CODES.find((c) => c.id === countryId)!;
                const localValue = field.value.startsWith(selected.code)
                  ? field.value.slice(selected.code.length)
                  : field.value.replace(/^\+\d+/, "");
                return (
                  <FormItem>
                    <FormLabel>Téléphone</FormLabel>
                    <FormControl>
                      <div className="flex">
                        <Select
                          value={countryId}
                          onValueChange={(val) => {
                            const next = COUNTRY_CODES.find(
                              (c) => c.id === val
                            )!;
                            setCountryId(val as CountryId);
                            const digits = field.value.replace(/^\+\d+/, "");
                            field.onChange(
                              digits ? `${next.code}${digits}` : ""
                            );
                          }}
                        >
                          <SelectTrigger className="w-[110px] rounded-r-none border-r-0 focus:ring-0 focus:ring-offset-0">
                            <SelectValue>
                              <span className="flex items-center gap-1.5">
                                <span>{selected.flag}</span>
                                <span className="text-xs">{selected.code}</span>
                              </span>
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {COUNTRY_CODES.map((c) => (
                              <SelectItem key={c.id} value={c.id}>
                                <span className="flex items-center gap-2">
                                  <span>{c.flag}</span>
                                  <span>{c.label}</span>
                                  <span className="text-muted-foreground text-xs ml-auto">
                                    {c.code}
                                  </span>
                                </span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Input
                          className="rounded-l-none"
                          placeholder="XXXXXXXXX"
                          value={localValue}
                          onChange={(e) => {
                            const raw = e.target.value.replace(/\D/g, "");
                            const local = raw.startsWith("0")
                              ? raw.slice(1)
                              : raw;
                            field.onChange(
                              local ? `${selected.code}${local}` : ""
                            );
                          }}
                        />
                      </div>
                    </FormControl>
                    <FormMessage />
                    {existingClient && (
                      <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                        Ce numéro appartient déjà à {existingClient.name || existingClient.referenceCode}.{" "}
                        <button type="button" className="font-semibold underline" onClick={() => router.push(ROUTES.CLIENT_DETAIL(existingClient.id))}>Ouvrir la fiche / ajouter une demande</button>
                      </div>
                    )}
                  </FormItem>
                );
              }}
            />

            {/* Phone 2 */}
            <FormField
              control={form.control}
              name="phone2"
              render={({ field }) => {
                const selected2 = COUNTRY_CODES.find(
                  (c) => c.id === countryId2
                )!;
                const localValue2 = (field.value ?? "").startsWith(
                  selected2.code
                )
                  ? field.value!.slice(selected2.code.length)
                  : (field.value ?? "").replace(/^\+\d+/, "");
                return (
                  <FormItem>
                    <FormLabel>
                      Téléphone 2{" "}
                      <span className="text-muted-foreground text-xs">
                        (optionnel)
                      </span>
                    </FormLabel>
                    <FormControl>
                      <div className="flex">
                        <Select
                          value={countryId2}
                          onValueChange={(val) => {
                            const next = COUNTRY_CODES.find(
                              (c) => c.id === val
                            )!;
                            setCountryId2(val as CountryId);
                            const digits = (field.value ?? "").replace(
                              /^\+\d+/,
                              ""
                            );
                            field.onChange(
                              digits ? `${next.code}${digits}` : ""
                            );
                          }}
                        >
                          <SelectTrigger className="w-[110px] rounded-r-none border-r-0 focus:ring-0 focus:ring-offset-0">
                            <SelectValue>
                              <span className="flex items-center gap-1.5">
                                <span>{selected2.flag}</span>
                                <span className="text-xs">
                                  {selected2.code}
                                </span>
                              </span>
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {COUNTRY_CODES.map((c) => (
                              <SelectItem key={c.id} value={c.id}>
                                <span className="flex items-center gap-2">
                                  <span>{c.flag}</span>
                                  <span>{c.label}</span>
                                  <span className="text-muted-foreground text-xs ml-auto">
                                    {c.code}
                                  </span>
                                </span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Input
                          className="rounded-l-none"
                          placeholder="XXXXXXXXX"
                          value={localValue2}
                          onChange={(e) => {
                            const raw = e.target.value.replace(/\D/g, "");
                            const local = raw.startsWith("0")
                              ? raw.slice(1)
                              : raw;
                            field.onChange(
                              local ? `${selected2.code}${local}` : ""
                            );
                          }}
                        />
                      </div>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                );
              }}
            />

            {/* Email */}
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

            {/* Client Type */}
            <FormField control={form.control} name="profileKind" render={({ field }) => (
              <FormItem><FormLabel>Profil du contact</FormLabel><Select value={field.value} onValueChange={field.onChange}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent><SelectItem value="INDIVIDUAL">Client particulier</SelectItem><SelectItem value="BROKER">Courtier immobilier</SelectItem></SelectContent></Select><FormDescription>Les courtiers sont séparés des clients acheteurs, vendeurs et locataires.</FormDescription><FormMessage /></FormItem>
            )} />

            {/* Client Type */}
            <FormField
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
                        <SelectValue placeholder="Type de client" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="BUYER">Acheteur</SelectItem>
                      <SelectItem value="RENTER">Loueur</SelectItem>
                      {selectedProfileKind === "INDIVIDUAL" && <SelectItem value="INVESTOR">Investisseur</SelectItem>}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField control={form.control} name="leadSource" render={({ field }) => (
              <FormItem><FormLabel>Source du lead</FormLabel><Select value={field.value} onValueChange={field.onChange}><FormControl><SelectTrigger><SelectValue placeholder="Sélectionner la provenance" /></SelectTrigger></FormControl><SelectContent>{LEAD_SOURCES.filter((source) => source.value !== "UNKNOWN").map((source) => <SelectItem key={source.value} value={source.value}>{source.label}</SelectItem>)}</SelectContent></Select><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="leadSourceDetails" render={({ field }) => (
              <FormItem><FormLabel>Précision sur la source <span className="text-xs text-muted-foreground">(optionnel)</span></FormLabel><FormControl><Input placeholder="Nom du recommandant, campagne, publication…" {...field} /></FormControl><FormMessage /></FormItem>
            )} />

            {/* City */}
            <FormField
              control={form.control}
              name="city"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Ville</FormLabel>
                  <FormControl>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger>
                        <SelectValue placeholder="Sélectionner une ville" />
                      </SelectTrigger>
                      <SelectContent>
                        {WILAYAS.map((wilaya) => (
                          <SelectItem key={wilaya} value={wilaya}>
                            {wilaya}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* The search below becomes the client's first demand */}
            <div className="border-t pt-4">
              <p className="text-sm font-semibold">Première demande</p>
              <p className="text-xs text-muted-foreground">
                Ce que le client recherche. D’autres demandes pourront être ajoutées depuis sa fiche.
              </p>
            </div>

            {/* Budget */}
            <div className="grid grid-cols-3 gap-4">
              <FormField
                control={form.control}
                name="budgetMin"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Budget minimum</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        placeholder="Min"
                        value={field.value ?? ""}
                        onChange={(e) =>
                          field.onChange(
                            e.target.value ? Number(e.target.value) : undefined
                          )
                        }
                      />
                    </FormControl>
                    {field.value !== undefined && (
                      <FormDescription>
                        {formatPriceAlgeria(field.value)} DZD
                      </FormDescription>
                    )}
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
                        placeholder="Max"
                        value={field.value ?? ""}
                        onChange={(e) =>
                          field.onChange(
                            e.target.value ? Number(e.target.value) : undefined
                          )
                        }
                      />
                    </FormControl>
                    {field.value !== undefined && (
                      <FormDescription>
                        {formatPriceAlgeria(field.value)} DZD
                      </FormDescription>
                    )}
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
                const selected = field.value
                  ? field.value
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean)
                  : [];
                const toggle = (type: string) => {
                  if (selected.includes(type)) {
                    field.onChange(
                      selected.filter((s) => s !== type).join(", ")
                    );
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

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <FormField
                control={form.control}
                name="wantedLayoutNotation"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Notation</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="F ou T" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="F">F</SelectItem>
                        <SelectItem value="T">T</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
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

            {/* Floor range */}
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="floorMin"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Étage minimum</FormLabel>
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
                    <Input placeholder="Ex: Oran Est, Maraval..." {...field} />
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
                  <FormLabel>Notes supplémentaires</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Autres besoins, critères, remarques..."
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Qualification Notes */}
            <FormField
              control={form.control}
              name="qualificationNotes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Notes / Qualification</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Notes sur le besoin, le sérieux, le budget…"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <Button
              type="submit"
              className="w-full"
              disabled={form.formState.isSubmitting}
            >
              {form.formState.isSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Ajout en cours...
                </>
              ) : (
                "Ajouter le client"
              )}
            </Button>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}

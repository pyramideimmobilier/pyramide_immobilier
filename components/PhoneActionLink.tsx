"use client";

import { useEffect, useRef, useState } from "react";
import { Phone } from "lucide-react";
import { CallFeedbackDialog } from "@/components/followUp/CallFeedbackDialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { normalizePhoneKey } from "@/lib/phone";

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  );
}

export default function PhoneActionLink({
  phone,
  className,
  label = phone,
  showIcon = true,
  asButton = false,
  variant = "outline",
  iconOnly = false,
  followUp,
}: {
  phone: string;
  className?: string;
  label?: string;
  showIcon?: boolean;
  /** Show a compact "Appeler" button instead of the number. */
  asButton?: boolean;
  /** With asButton: the button's look, and whether it shows only the phone icon. */
  variant?: "default" | "outline";
  iconOnly?: boolean;
  /** When set, a panel asks how the call went once the user comes back, and adds it to the suivi. */
  followUp?: { clientId: string; listingId?: string; name?: string };
}) {
  const normalized = normalizePhoneKey(phone);
  const whatsappPhone = normalized && /^\d{8,15}$/.test(normalized) ? normalized : undefined;
  const [feedbackChannel, setFeedbackChannel] = useState<"CALL" | "WHATSAPP" | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const pending = useRef<{ channel: "CALL" | "WHATSAPP"; timer?: ReturnType<typeof setTimeout> } | null>(null);

  // Ask for the outcome when the user comes back from the phone or WhatsApp.
  // On a computer the page may never lose focus: ask after a few seconds.
  useEffect(() => {
    if (!followUp) return;
    const back = () => {
      if (document.visibilityState !== "visible" || !pending.current) return;
      const { channel, timer } = pending.current;
      if (timer) clearTimeout(timer);
      pending.current = null;
      setFeedbackChannel(channel);
      setFeedbackOpen(true);
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
      if (pending.current?.timer) clearTimeout(pending.current.timer);
    };
  }, [followUp]);

  const startContact = (channel: "CALL" | "WHATSAPP") => {
    if (!followUp) return;
    const timer = setTimeout(() => {
      if (pending.current && document.visibilityState === "visible" && document.hasFocus()) {
        pending.current = null;
        setFeedbackChannel(channel);
        setFeedbackOpen(true);
      }
    }, 8000);
    pending.current = { channel, timer };
  };

  return (
    <>
    <Dialog>
      <DialogTrigger asChild>
        {asButton ? (
          <Button
            type="button"
            variant={variant}
            size={iconOnly ? "icon" : "sm"}
            className={cn("gap-2", className)}
            aria-label={iconOnly ? "Appeler" : undefined}
          >
            <Phone className="h-4 w-4" />
            {!iconOnly && "Appeler"}
          </Button>
        ) : (
        <button
          type="button"
          className={cn(
            "text-primary hover:underline flex min-h-11 min-w-0 items-center gap-2 break-words text-left",
            className
          )}
        >
          {showIcon && <Phone className="w-4 h-4 shrink-0" />}
          {label}
        </button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Contacter ce numéro</DialogTitle>
          <DialogDescription>
            Choisissez comment contacter {asButton ? phone : label}.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 pt-2">
          <DialogClose asChild>
            <Button asChild className="h-auto min-h-11 w-full justify-start whitespace-normal py-2 text-left">
              <a href={`tel:${whatsappPhone ? `+${whatsappPhone}` : phone}`} onClick={() => startContact("CALL")}>
                <Phone className="h-4 w-4" />
                Appeler avec l’application Téléphone
              </a>
            </Button>
          </DialogClose>
          {whatsappPhone && <DialogClose asChild>
            <Button asChild variant="outline" className="h-auto min-h-11 w-full justify-start whitespace-normal py-2 text-left">
              <a
                href={`https://wa.me/${whatsappPhone}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => startContact("WHATSAPP")}
              >
                <WhatsAppIcon className="h-4 w-4" />
                Ouvrir dans WhatsApp
              </a>
            </Button>
          </DialogClose>}
        </div>
      </DialogContent>
    </Dialog>
    {followUp && feedbackChannel && (
      <CallFeedbackDialog
        open={feedbackOpen}
        onOpenChange={setFeedbackOpen}
        clientId={followUp.clientId}
        listingId={followUp.listingId}
        name={followUp.name}
        channel={feedbackChannel}
      />
    )}
    </>
  );
}

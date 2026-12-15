"use client";

import type { ClipboardEvent } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

/** Text for the clipboard: plain text with its line breaks, and the same as HTML with <br> for WhatsApp, Notes, Word… */
function putOnClipboard(event: ClipboardEvent<HTMLElement>, text: string) {
  event.clipboardData.setData("text/plain", text);
  event.clipboardData.setData("text/html", `<div>${escapeHtml(text).replace(/\n/g, "<br>")}</div>`);
  event.preventDefault();
}

/**
 * The property description, looking as before (bold first line and « Clé : valeur » keys, small gaps between
 * paragraphs) but written as one text with real line breaks, so a copy keeps every line and every empty line
 * in Safari, Chrome and on phones. The small icon copies the whole description as it was written.
 */
export default function ListingDescription({ description }: { description: string }) {
  const lines = description.split("\n");

  async function copyAll() {
    let copied = false;
    try {
      await navigator.clipboard.writeText(description);
      copied = true;
    } catch {
      // Older browsers or a page without clipboard access: copy through a hidden text field instead.
      const field = document.createElement("textarea");
      field.value = description;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.appendChild(field);
      field.select();
      copied = document.execCommand("copy");
      field.remove();
    }
    if (copied) toast.success("Description copiée");
    else toast.error("Impossible de copier la description");
  }

  return (
    <section>
      <div className="mb-3 flex items-center gap-1.5">
        <h2 className="font-semibold text-lg">Description</h2>
        <button type="button" onClick={() => void copyAll()} aria-label="Copier la description" title="Copier la description"
          className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground/70 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Copy className="size-4" aria-hidden />
        </button>
      </div>
      {/* pre-line keeps the line breaks in the copied text. The parent's line height is 0 so each line sets its own:
          a text line is its usual height plus the 4px the paragraphs had between them, an empty line is the old 8px gap plus its margins. */}
      <div onCopy={(event) => { const text = window.getSelection()?.toString(); if (text) putOnClipboard(event, text); }}
        className="whitespace-pre-line text-sm leading-[0] text-muted-foreground">
        {lines.map((line, i) => {
          const end = i < lines.length - 1 ? "\n" : "";
          if (!line.trim()) return <span key={i} className="leading-[12px]">{end}</span>;

          // Key : Value lines — bold the key
          const colonIdx = line.indexOf(" : ");
          if (colonIdx !== -1) {
            return (
              <span key={i} className="leading-[calc(1.625em+4px)]">
                <span className="font-medium text-foreground">{line.slice(0, colonIdx)}</span>
                {" : "}
                {line.slice(colonIdx + 3)}
                {end}
              </span>
            );
          }

          // First line (bold header)
          if (i === 0) return <span key={i} className="text-base font-semibold leading-[calc(1.625em+4px)] text-foreground">{line}{end}</span>;

          return <span key={i} className="leading-[calc(1.625em+4px)]">{line}{end}</span>;
        })}
      </div>
    </section>
  );
}

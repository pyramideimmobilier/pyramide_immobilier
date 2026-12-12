"use client";

import { useRef, type ClipboardEvent, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

const SEGMENTS = [
  { key: "day", placeholder: "JJ", length: 2, label: "Jour" },
  { key: "month", placeholder: "MM", length: 2, label: "Mois" },
  { key: "year", placeholder: "AAAA", length: 4, label: "Année" },
] as const;

// An untouched field stays "" (so "required" works); otherwise "JJ-MM-AAAA", with empty boxes left empty.
const joinBoxes = (boxes: string[]) => boxes.every((box) => !box) ? "" : boxes.join("-");

/**
 * A date typed in three boxes JJ - MM - AAAA, digits only. The value is kept as "JJ-MM-AAAA".
 * After 2 digits the cursor moves to the next box; backspace in an empty box goes back to the previous one;
 * pasting "12032001" or "12-03-2001" fills the three boxes.
 */
export function DateSegmentsInput({ value, onChange, onBlur, invalid, label, id }: {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  invalid?: boolean;
  label: string;
  id?: string;
}) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const parts = (value || "").split("-");
  const segments = SEGMENTS.map((_, index) => parts[index] ?? "");
  // The latest boxes, also between two renders (fast typing or autofill fires several events before React renders).
  // The boxes show what was typed last, not the form value, which can lag a few keystrokes behind.
  // A value the form sets by itself (reset, prefill) replaces them.
  const latest = useRef(segments);
  const emitted = useRef<string[]>([]);
  const seen = emitted.current.indexOf(value || "");
  if (seen >= 0) emitted.current = emitted.current.slice(seen + 1);
  else if ((value || "") !== joinBoxes(latest.current)) { latest.current = segments; emitted.current = []; }

  const emit = (next: string[]) => {
    latest.current = next;
    emitted.current.push(joinBoxes(next));
    onChange(joinBoxes(next));
  };

  const change = (index: number, raw: string) => {
    const digits = raw.replace(/\D/g, "").slice(0, SEGMENTS[index].length);
    const next = [...latest.current];
    next[index] = digits;
    emit(next);
    if (digits.length === SEGMENTS[index].length && index < SEGMENTS.length - 1) refs.current[index + 1]?.focus();
  };

  const keyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    const target = event.currentTarget;
    if (event.key === "Backspace" && !target.value && index > 0) {
      event.preventDefault();
      const previous = refs.current[index - 1];
      const next = [...latest.current];
      next[index - 1] = next[index - 1].slice(0, -1);
      emit(next);
      previous?.focus();
    } else if (event.key === "ArrowLeft" && target.selectionStart === 0 && index > 0) {
      refs.current[index - 1]?.focus();
    } else if (event.key === "ArrowRight" && target.selectionStart === target.value.length && index < SEGMENTS.length - 1) {
      refs.current[index + 1]?.focus();
    } else if ((event.key === "-" || event.key === "/" || event.key === ".") && index < SEGMENTS.length - 1) {
      event.preventDefault();
      if (target.value) refs.current[index + 1]?.focus();
    }
  };

  const paste = (event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData("text");
    const digits = text.replace(/\D/g, "");
    if (digits.length < 3) return;
    event.preventDefault();
    const pieces = /^\s*(\d{1,2})\D+(\d{1,2})\D+(\d{4})\s*$/.exec(text);
    const next = pieces
      ? [pieces[1].padStart(2, "0"), pieces[2].padStart(2, "0"), pieces[3]]
      : [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)];
    emit(next);
    refs.current[next[2] ? 2 : next[1] ? 1 : 0]?.focus();
  };

  return (
    <div
      role="group"
      aria-label={`${label} (JJ-MM-AAAA)`}
      onClick={(event) => {
        // A click on the frame or a dash goes to the first box still to fill.
        if (event.target === event.currentTarget || (event.target as HTMLElement).dataset.separator !== undefined) {
          refs.current[Math.max(0, latest.current.findIndex((part, index) => part.length < SEGMENTS[index].length))]?.focus();
        }
      }}
      className={cn(
        "border-input dark:bg-input/30 flex h-9 w-full min-w-0 cursor-text items-center overflow-hidden rounded-sm border bg-transparent px-3 py-1 text-base shadow-xs transition-[color,box-shadow] md:text-sm",
        "focus-within:border-ring focus-within:ring-ring/50 focus-within:ring-[3px]",
        invalid && "border-destructive ring-destructive/20 dark:ring-destructive/40",
      )}
    >
      {SEGMENTS.map((segment, index) => (
        <span key={segment.key} className="flex items-center">
          {index > 0 && <span data-separator aria-hidden className="px-1 text-muted-foreground">-</span>}
          <input
            ref={(element) => { refs.current[index] = element; }}
            id={index === 0 ? id : undefined}
            value={latest.current[index]}
            onChange={(event) => change(index, event.target.value)}
            onKeyDown={(event) => keyDown(index, event)}
            onPaste={paste}
            onFocus={(event) => event.currentTarget.select()}
            onBlur={onBlur}
            placeholder={segment.placeholder}
            aria-label={segment.label}
            aria-invalid={invalid || undefined}
            inputMode="numeric"
            autoComplete="off"
            maxLength={segment.length}
            className={cn(
              "h-full min-w-0 bg-transparent p-0 text-center text-[length:inherit] leading-none tabular-nums outline-none placeholder:text-muted-foreground",
              segment.length === 4 ? "w-[2.9em]" : "w-[2.1em]",
            )}
          />
        </span>
      ))}
    </div>
  );
}

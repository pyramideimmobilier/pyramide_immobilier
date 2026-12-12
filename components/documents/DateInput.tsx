"use client";

import { useLayoutEffect, useRef } from "react";
import { Input } from "@/components/ui/input";
import { maskDate } from "@/lib/documents/template-config";

const TEMPLATE = "JJ-MM-AAAA";

/**
 * One normal input for a date JJ-MM-AAAA: the person types digits only and the dashes are added.
 * What is still to type shows in light grey right after the typed digits. The grey layer copies the
 * input's own font and padding from the browser, so it lines up in Safari and Chrome alike.
 */
export function DateInput({ value, onChange, onBlur, inputRef, ...rest }: {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  inputRef?: React.Ref<HTMLInputElement>;
} & Omit<React.ComponentProps<"input">, "value" | "onChange" | "onBlur" | "ref">) {
  const input = useRef<HTMLInputElement | null>(null);
  const ghost = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    if (!input.current || !ghost.current) return;
    const style = getComputedStyle(input.current);
    Object.assign(ghost.current.style, {
      font: style.font,
      letterSpacing: style.letterSpacing,
      paddingLeft: `${parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth)}px`,
      paddingRight: `${parseFloat(style.paddingRight) + parseFloat(style.borderRightWidth)}px`,
    });
  });

  return (
    <div className="relative">
      <Input
        {...rest} // id and aria-* given by the form label
        ref={(element) => {
          input.current = element;
          if (typeof inputRef === "function") inputRef(element);
          else if (inputRef) (inputRef as React.RefObject<HTMLInputElement | null>).current = element;
        }}
        // A neutral name and id so Safari does not offer its contact card (the birthday) on this field.
        name="dn-input"
        value={value}
        placeholder={TEMPLATE}
        inputMode="numeric"
        autoComplete="off"
        data-form-type="other"
        data-lpignore="true"
        maxLength={10}
        onBlur={onBlur}
        onChange={(event) => onChange(maskDate(event.target.value, value))}
      />
      {value && value.length < TEMPLATE.length && (
        <span ref={ghost} aria-hidden className="pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-pre">
          <span className="text-transparent">{value}</span>
          <span className="text-muted-foreground">{TEMPLATE.slice(value.length)}</span>
        </span>
      )}
    </div>
  );
}

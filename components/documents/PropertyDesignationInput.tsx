"use client";

import { useEffect, useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { propertyDesignation } from "@/lib/documents/form-values";

export function PropertyDesignationInput({ onChange, nature, onNatureChange, area = "", floor = "", invalid = false }: {
  onChange: (value: string) => void; nature: string;
  onNatureChange: (value: string) => void; area?: string; floor?: string; invalid?: boolean;
}) {
  const id = useId();
  const [surface, setSurface] = useState(area);
  const [level, setLevel] = useState(floor);
  useEffect(() => { onChange(propertyDesignation(nature, surface, level)); }, [nature, surface, level, onChange]);
  return <div className="space-y-3">
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div className="space-y-1"><Label htmlFor={`${id}-type`}>Type du bien</Label>
        <Input id={`${id}-type`} aria-invalid={invalid} value={nature} placeholder="Appartement F3" onChange={(event) => {
          onNatureChange(event.target.value);
        }} /></div>
      <div className="space-y-1"><Label htmlFor={`${id}-area`}>Superficie (m²)</Label>
        <Input id={`${id}-area`} type="number" min="0.01" step="any" inputMode="decimal" value={surface} placeholder="90" onChange={(event) => {
          setSurface(event.target.value);
        }} /></div>
      <div className="space-y-1"><Label htmlFor={`${id}-floor`}>Étage (0 = RDC)</Label>
        <Input id={`${id}-floor`} type="number" min="0" step="1" inputMode="numeric" value={level} placeholder="2" onChange={(event) => {
          setLevel(event.target.value);
        }} /></div>
    </div>
  </div>;
}

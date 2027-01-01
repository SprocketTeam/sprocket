import { useState } from "react";
import { Input } from "@sprocket/ui/chrome/input";
import { typedNumber } from "../../../ui/typedNumber.ts";

/** The number beside a slider, with its unit. It takes typing, and the arrow keys step it. */
export function SliderValue({
  label,
  value,
  unit,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const set = (n: number) => onChange(Math.min(max, Math.max(min, Math.round(n))));
  const commit = () => {
    const n = draft === null ? undefined : typedNumber(draft);
    if (n !== undefined) set(n);
    setDraft(null);
  };
  return (
    <Input
      aria-label={label}
      inputMode="numeric"
      className="w-13 px-1.5 text-fg tabular-nums"
      value={draft ?? `${value}${unit}`}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
        else if (e.key === "Escape") setDraft(null);
        else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          setDraft(null);
          set(value + (e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 10 : 1));
        } else return;
        e.preventDefault();
        e.stopPropagation();
      }}
    />
  );
}

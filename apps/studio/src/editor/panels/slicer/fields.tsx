import { NumberEdit } from "../../../ui/NumberEdit.tsx";

export function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex items-center justify-between gap-2">
      <span className="shrink-0 text-muted-fg">{label}</span>
      <div className="flex min-w-0 justify-end">{children}</div>
    </label>
  );
}

export function Num({
  value,
  min,
  max,
  onChange,
}: {
  value: number;
  min?: number;
  max?: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="w-24">
      <NumberEdit
        value={value}
        defaultValue={value}
        resettable={false}
        min={min}
        max={max}
        step={1}
        onChange={(v) => v !== null && onChange(Math.round(v))}
      />
    </div>
  );
}

export function Pair({
  label,
  a,
  b,
  min,
  onA,
  onB,
}: {
  label: string;
  a: number;
  b: number;
  min: number;
  onA: (v: number) => void;
  onB: (v: number) => void;
}) {
  const field = (value: number, lead: string, set: (v: number) => void) => (
    <NumberEdit
      value={value}
      defaultValue={value}
      resettable={false}
      min={min}
      step={1}
      lead={lead}
      onChange={(v) => v !== null && set(Math.round(v))}
    />
  );
  return (
    <div className="flex flex-col gap-1">
      <span className="text-muted-fg">{label}</span>
      <div className="grid grid-cols-2 gap-1">
        {field(a, "x", onA)}
        {field(b, "y", onB)}
      </div>
    </div>
  );
}

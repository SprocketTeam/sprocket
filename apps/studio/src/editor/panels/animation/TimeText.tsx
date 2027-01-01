import { useState } from "react";
import { Input } from "@sprocket/ui/chrome/input";
import { Hint } from "../../../ui/Hint.tsx";
import { typedNumber } from "../../../ui/typedNumber.ts";
import type { TimelineSession } from "./session.ts";

export function TimeText({
  session,
  length: savedLength,
  onTime,
  onLength,
}: {
  session: TimelineSession;
  length: number;
  onTime: (time: number) => void;
  onLength: (length: number) => void;
}) {
  const time = session.clock.useValue();
  const length = session.draft.useValue()?.length ?? savedLength;
  return (
    <div className="flex h-6 shrink-0 items-center px-1 tabular-nums">
      <SecondsText
        label="Time in seconds"
        hint="Enter a time"
        value={time}
        onCommit={(n) => n !== undefined && onTime(Math.min(length, Math.max(0, n)))}
      />
      <span className="px-1 text-muted-fg">/</span>
      <SecondsText
        label="Length in seconds"
        hint="Enter a length"
        value={length}
        unit=" s"
        placeholder="auto"
        onCommit={(n) => onLength(n === undefined ? 0 : Math.max(0, Math.round(n * 1000) / 1000))}
      />
    </div>
  );
}

// Empty or not a number commits undefined; the length takes that as automatic.
function SecondsText({
  label,
  hint,
  value,
  unit = "",
  placeholder,
  onCommit,
}: {
  label: string;
  hint: string;
  value: number;
  unit?: string;
  placeholder?: string;
  onCommit: (n: number | undefined) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null)
    return (
      <Hint label={hint}>
        <button
          type="button"
          aria-label={label}
          className="-mx-1 h-5 rounded-sm px-1 whitespace-pre hover:bg-accent"
          onClick={() => setDraft(value.toFixed(2))}
        >
          {value.toFixed(2)}
          {unit}
        </button>
      </Hint>
    );
  const commit = () => {
    const n = typedNumber(draft);
    if (n !== undefined || (placeholder && !draft.trim())) onCommit(n);
    setDraft(null);
  };
  return (
    <Input
      autoFocus
      aria-label={label}
      placeholder={placeholder}
      inputMode="decimal"
      className="-mx-1 h-5 w-14 px-1 text-xs tabular-nums"
      value={draft}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        else if (e.key === "Escape") {
          e.preventDefault();
          setDraft(null);
        }
      }}
    />
  );
}

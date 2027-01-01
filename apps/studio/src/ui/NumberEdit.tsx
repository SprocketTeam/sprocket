import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { RiArrowGoBackLine, RiCloseLine } from "@remixicon/react";
import { NumberField, NumberFieldScrubLabel } from "@sprocket/ui/chrome/number-field";
import { cn } from "@sprocket/ui/lib/utils";
import { dragAxis, type DragAxis } from "./dragAxis.ts";
import { Hint } from "./Hint.tsx";

// The end button resets to the default, or clears a number that can be empty (no default).
export function NumberEdit({
  id,
  value,
  defaultValue,
  min,
  max,
  step,
  trailing,
  label,
  lead,
  checkpoint,
  placeholder,
  resettable = true,
  "aria-label": ariaLabel,
  onChange,
}: {
  id?: string;
  "aria-label"?: string;
  value: number | null;
  defaultValue: number | null;
  min?: number;
  max?: number;
  step?: number;
  trailing?: React.ReactNode;
  // Dragging this scrubs the value; Escape mid-drag restores the start and drops the Timeline entry
  label?: React.ReactNode;
  // A scrubbing label inside the box on the left, for one of several numbers in a row
  lead?: React.ReactNode;
  checkpoint?: () => () => void;
  /** Shown while it's empty; "None" by default for a number that can be cleared. */
  placeholder?: string;
  /** Without its own reset button, for a field whose row resets it. */
  resettable?: boolean;
  onChange: (value: number | null) => void;
}) {
  const reset = () => onChange(defaultValue);
  const clears = defaultValue === null;
  const hint = clears ? "Clear" : `Reset to ${defaultValue}`;
  const atDefault = value === defaultValue;
  const scrubbing = useScrubSession(value, onChange, checkpoint);
  return (
    <NumberField
      id={id}
      aria-label={ariaLabel}
      variant="scrub"
      min={min}
      max={max}
      step={step}
      value={value}
      placeholder={placeholder ?? (clears ? "None" : String(defaultValue))}
      label={label}
      lead={lead}
      onValueChange={scrubbing.onValueChange}
      onValueCommit={(v, details) => {
        scrubbing.onValueCommit(details);
        if (details.reason !== "scrub" && v === null) reset();
      }}
      inputClassName="font-mono"
      scrub={
        <>
          {trailing}
          {resettable && (
            <Hint label={hint} side="top">
              <span className="mr-0.5 flex shrink-0">
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={hint}
                  disabled={atDefault}
                  className="flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-fg hover:bg-accent hover:text-fg disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-3.5"
                  onClick={reset}
                >
                  {clears ? <RiCloseLine /> : <RiArrowGoBackLine />}
                </button>
              </span>
            </Hint>
          )}
        </>
      }
    />
  );
}

type ChangeDetails = { reason: string };

// Escape mid-drag restores the start and drops the Timeline entry.
function useScrubSession(
  value: number | null,
  onChange: (value: number | null) => void,
  checkpoint?: () => () => void,
  // Saves what Escape puts back, when that isn't the number itself
  save?: () => () => void,
) {
  const scrub = useRef<{ restore: () => void; rollback?: () => void; cancelled: boolean } | null>(
    null,
  );
  const latest = useRef({ value, onChange, save });
  useLayoutEffect(() => {
    latest.current = { value, onChange, save };
  });

  useEffect(() => {
    const cancel = () => {
      const s = scrub.current;
      if (!s || s.cancelled) return;
      s.cancelled = true;
      s.restore();
      s.rollback?.();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !scrub.current) return;
      e.preventDefault();
      e.stopPropagation();
      cancel();
    };
    // The browser takes Escape to leave pointer lock, so the lock ending mid-drag is a cancel too.
    const lock = () => {
      if (!document.pointerLockElement) cancel();
    };
    window.addEventListener("keydown", key, true);
    document.addEventListener("pointerlockchange", lock);
    return () => {
      window.removeEventListener("keydown", key, true);
      document.removeEventListener("pointerlockchange", lock);
    };
  }, []);
  return {
    onValueChange: (v: number | null, details: ChangeDetails) => {
      if (v === null) return;
      if (details.reason === "scrub") {
        if (!scrub.current) {
          const { value: start, save: saveStart } = latest.current;
          scrub.current = {
            restore: saveStart?.() ?? (() => latest.current.onChange(start)),
            rollback: checkpoint?.(),
            cancelled: false,
          };
        }
        if (scrub.current.cancelled) return;
      }
      onChange(v);
    },
    onValueCommit: (details: ChangeDetails) => {
      if (details.reason === "scrub") scrub.current = null;
    },
  };
}

/** A label that scrubs a number when dragged, for fields that aren't number inputs (a combobox with keywords). */
export function ScrubLabel({
  value,
  min,
  max,
  step,
  checkpoint,
  save,
  onChange,
  children,
}: {
  value: number;
  save?: () => () => void;
  min?: number;
  max?: number;
  step?: number;
  checkpoint?: () => () => void;
  onChange: (value: number) => void;
  children: React.ReactNode;
}) {
  const scrubbing = useScrubSession(value, (v) => v !== null && onChange(v), checkpoint, save);
  return (
    <NumberFieldScrubLabel
      value={value}
      min={min}
      max={max}
      step={step}
      onValueChange={scrubbing.onValueChange}
      onValueCommit={(_, details) => scrubbing.onValueCommit(details)}
    >
      {children}
    </NumberFieldScrubLabel>
  );
}

const round = (n: number) => Math.round(n * 1000) / 1000;

const AXIS_CURSOR = { x: "cursor-ew-resize", y: "cursor-ns-resize", both: "cursor-move" };

/**
 * A label that scrubs one number of a vector: x when dragged sideways, y when dragged up or down, and
 * it can change its mind mid-drag, like Shift does in the scene view. Shift changes both, by the same
 * factor in "scale". Escape puts them back.
 */
export function VectorScrubLabel({
  x,
  y,
  mode,
  step = 1,
  checkpoint,
  onChange,
  children,
}: {
  x: number;
  y: number;
  mode: "move" | "scale";
  step?: number;
  checkpoint?: () => () => void;
  onChange: (x: number, y: number) => void;
  children: React.ReactNode;
}) {
  const dragged = useRef(false);
  const [axis, setAxis] = useState<DragAxis | "both" | null>(null);
  const start = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget;
    const pointer = e.pointerId;
    el.setPointerCapture(pointer);
    const from = { x, y };
    let dx = 0;
    let dy = 0;
    let along: DragAxis | null = null;
    let rollback: (() => void) | undefined;
    dragged.current = false;
    const at = (both: boolean) => {
      const by = { x: Math.round(dx / 2) * step, y: Math.round(dy / 2) * step };
      if (!both)
        return along === "x"
          ? ([round(from.x + by.x), from.y] as const)
          : ([from.x, round(from.y + (mode === "scale" ? -by.y : by.y))] as const);
      if (mode === "move") return [from.x + by.x, from.y + by.y] as const;
      const base = Math.max(Math.abs(from.x), Math.abs(from.y));
      if (base === 0) return [by.x, by.x] as const;
      const k = Math.max(0, base + by.x) / base;
      return [round(from.x * k), round(from.y * k)] as const;
    };
    const show = (both: boolean) => {
      along = dragAxis(dx, dy, along);
      setAxis(both ? "both" : along);
      onChange(...at(both));
    };
    const move = (m: PointerEvent) => {
      if (m.pointerId !== pointer) return;
      dx += m.movementX;
      dy += m.movementY;
      if (!dragged.current) {
        if (Math.hypot(dx, dy) < 3) return;
        dragged.current = true;
        rollback = checkpoint?.();
      }
      show(m.shiftKey);
    };
    const stop = () => {
      setAxis(null);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", stop);
      el.removeEventListener("pointercancel", stop);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("keyup", key, true);
      if (el.hasPointerCapture(pointer)) el.releasePointerCapture(pointer);
    };
    const key = (k: KeyboardEvent) => {
      if (k.key === "Shift" && dragged.current) return show(k.type === "keydown");
      if (k.key !== "Escape" || k.type !== "keydown") return;
      k.preventDefault();
      k.stopPropagation();
      if (dragged.current) {
        onChange(from.x, from.y);
        rollback?.();
      }
      stop();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", stop);
    el.addEventListener("pointercancel", stop);
    window.addEventListener("keydown", key, true);
    window.addEventListener("keyup", key, true);
  };
  return (
    <div
      data-scrub-label=""
      data-axis={axis ?? undefined}
      className={cn(
        "flex min-w-0 touch-none items-stretch select-none [&_label]:cursor-[inherit]",
        AXIS_CURSOR[axis ?? "both"],
      )}
      onPointerDown={start}
      onClickCapture={(e) => {
        if (!dragged.current) return;
        dragged.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {children}
    </div>
  );
}

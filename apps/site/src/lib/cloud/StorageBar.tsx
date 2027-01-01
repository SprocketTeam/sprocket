import { Meter, MeterLabel, MeterPart, MeterTrack } from "@sprocket/ui/chrome/meter";
import { Link } from "@tanstack/react-router";
import { cn } from "@sprocket/ui/lib/utils";
import { useState } from "react";
import { size } from "#lib/dashboard/format.ts";
import { KINDS, writeQuery, type Kind } from "./kinds.ts";

/** Storage in colored parts. Each one's label shows only what's in it. */
export function StorageBar({
  bytes,
  used,
  limit,
  picked,
}: {
  bytes: Record<Kind, number>;
  used: number;
  /** Null when the plan isn't known. */
  limit: number | null;
  picked?: Kind;
}) {
  const [pointed, setPointed] = useState<Kind>();
  const lit = pointed ?? picked;
  const whole = Math.max(limit ?? 0, used, 1);
  // The trash is where deleted projects are, so its label is always there.
  const parts = KINDS.filter(({ id }) => bytes[id] > 0 || id === "trash" || id === picked);
  const said = limit === null ? size(used) : `${size(used)} of ${size(limit)}`;
  return (
    <div className="grid gap-3">
      <Meter
        value={used}
        max={whole}
        getValueLabel={() =>
          [
            said,
            ...parts.flatMap(({ id, name }) => (bytes[id] ? `${name} ${size(bytes[id])}` : [])),
          ].join(", ")
        }
      >
        <MeterLabel className="text-sm">Storage</MeterLabel>
        <span aria-hidden="true" className="ml-auto text-muted-fg tabular-nums">
          {said}
        </span>
        <MeterTrack className="h-4 gap-0.5 rounded-md">
          {parts.map(
            ({ id, color }) =>
              bytes[id] > 0 && (
                <MeterPart
                  key={id}
                  share={bytes[id] / whole}
                  onPointerEnter={() => setPointed(id)}
                  onPointerLeave={() => setPointed(undefined)}
                  className={cn("rounded-xs", color, lit && lit !== id && "opacity-30")}
                />
              ),
          )}
        </MeterTrack>
      </Meter>
      <nav aria-label="Show" className="-mx-2 flex flex-wrap gap-1">
        {parts.map(({ id, name, color }) => (
          <Link
            key={id}
            to="/dashboard/cloud"
            // Pressing the picked one shows everything again.
            search={{ query: id === picked ? undefined : writeQuery({ kind: id, text: "" }) }}
            resetScroll={false}
            aria-current={id === picked ? "true" : undefined}
            onPointerEnter={() => setPointed(id)}
            onPointerLeave={() => setPointed(undefined)}
            onFocus={() => setPointed(id)}
            onBlur={() => setPointed(undefined)}
            className={cn(
              "motion-hover flex h-8 items-center gap-2 rounded-md px-2 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50",
              (pointed === id || picked === id) && "bg-accent",
            )}
          >
            <span aria-hidden="true" className={cn("size-2.5 rounded-xs", color)} />
            {name}
            <span className="text-muted-fg tabular-nums">{size(bytes[id])}</span>
          </Link>
        ))}
        {limit !== null && (
          <span className="flex h-8 items-center gap-2 px-2">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-xs bg-muted inset-ring inset-ring-input"
            />
            Free
            <span className="text-muted-fg tabular-nums">{size(Math.max(0, limit - used))}</span>
          </span>
        )}
      </nav>
    </div>
  );
}

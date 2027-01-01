import type { Unit } from "@sprocket/course";
import { cn } from "@sprocket/ui/lib/utils";
import { Station } from "./Station.tsx";

export function Path({
  units,
  done,
  open,
  className,
}: {
  units: Unit[];
  done: Set<string>;
  /** Whether someone can start a lesson yet. */
  open: boolean;
  className?: string;
}) {
  return (
    <ol className={cn("relative grid max-w-4xl gap-4", className)}>
      <li aria-hidden="true" className="absolute top-4 bottom-4 left-5 w-px bg-border" />
      {units.map((unit, i) => (
        <Station key={unit.id} unit={unit} index={i} done={done} open={open} />
      ))}
    </ol>
  );
}

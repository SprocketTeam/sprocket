import { RiCheckLine } from "@remixicon/react";
import type { Unit } from "@sprocket/course";
import { cn } from "@sprocket/ui/lib/utils";
import { LessonRow } from "./LessonRow.tsx";

export function Station({
  unit,
  index,
  done,
  open: started,
}: {
  unit: Unit;
  index: number;
  done: Set<string>;
  open: boolean;
}) {
  const ready = unit.lessons.filter((l) => l.ready);
  const open = started && ready.length > 0;
  const complete = open && ready.every((l) => done.has(l.id));
  return (
    <li className="relative grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-5">
      <span
        className={cn(
          "relative z-10 flex size-10 items-center justify-center rounded-full font-heading text-sm ring-4 ring-background",
          complete
            ? "bg-success text-success-fg"
            : open
              ? "bg-[color-mix(in_oklab,var(--success)_22%,var(--background))] text-success"
              : "bg-muted text-muted-fg",
        )}
      >
        {complete ? <RiCheckLine className="size-5" /> : index + 1}
      </span>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3 rounded-xl bg-card p-5">
        <div>
          <h3 className="font-heading font-medium">{unit.title}</h3>
          <p className="text-sm text-muted-fg">{unit.summary}</p>
        </div>
        <ul className="grid gap-1">
          {unit.lessons.map((lesson) => (
            <LessonRow
              key={lesson.id}
              lesson={lesson}
              finished={done.has(lesson.id)}
              open={started}
            />
          ))}
        </ul>
      </div>
    </li>
  );
}

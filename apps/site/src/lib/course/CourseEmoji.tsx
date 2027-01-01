import type { Course } from "@sprocket/course";
import { cn } from "@sprocket/ui/lib/utils";

export function CourseEmoji({ course, className }: { course: Course; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-11 shrink-0 place-items-center rounded-lg bg-muted text-2xl",
        className,
      )}
    >
      {course.emoji}
    </span>
  );
}

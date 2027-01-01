import { RiArrowRightLine, RiCheckLine, RiLockLine, RiPlayFill } from "@remixicon/react";
import { LESSON_KINDS, type LessonOutline } from "@sprocket/course";
import { Badge } from "@sprocket/ui/chrome/badge";
import { useSiteLinks } from "#lib/site.ts";

export function LessonRow({
  lesson,
  finished,
  open,
}: {
  lesson: LessonOutline;
  finished: boolean;
  open: boolean;
}) {
  const links = useSiteLinks();
  if (!lesson.ready || !open)
    return (
      <li className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-muted-fg/70">
        <RiLockLine className="size-4 shrink-0" />
        <span>{lesson.title}</span>
        {open && <span className="ml-auto text-xs">Soon</span>}
      </li>
    );
  const Icon = finished ? RiCheckLine : RiPlayFill;
  return (
    <li>
      <a
        href={links.lesson(lesson.id)}
        className="group motion-hover flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm hover:bg-accent"
      >
        <Icon className="size-4 shrink-0 text-success" />
        <span className="min-w-0">
          <span className="block font-medium">
            {lesson.title}
            {lesson.kind && (
              <Badge variant="secondary" className="ml-2">
                {LESSON_KINDS[lesson.kind]}
              </Badge>
            )}
          </span>
          <span className="block truncate text-xs text-muted-fg">{lesson.summary}</span>
        </span>
        {lesson.minutes && (
          <span className="ml-auto shrink-0 text-xs text-muted-fg tabular-nums">
            {lesson.minutes} min
          </span>
        )}
        <RiArrowRightLine className="motion-hover size-4 shrink-0 text-muted-fg opacity-0 group-hover:opacity-100" />
      </a>
    </li>
  );
}

import type { Course } from "@sprocket/course";
import { Progress } from "@sprocket/ui/chrome/progress";
import { RiPlayFill } from "@remixicon/react";
import { useSiteLinks } from "#lib/site.ts";
import { ButtonAnchor } from "#lib/ui/ButtonLink.tsx";
import { CourseEmoji } from "./CourseEmoji.tsx";
import { progressIn } from "./progress.ts";

/** A course someone started, with the lesson to do next. */
export function Continue({ course, done }: { course: Course; done: ReadonlySet<string> }) {
  const links = useSiteLinks();
  const { ready, finished, next } = progressIn(course, done);
  if (!next) return null;
  return (
    <li className="flex items-center gap-4 rounded-xl bg-card p-4">
      <CourseEmoji course={course} />
      <div className="grid min-w-0 flex-1 gap-1.5">
        <p className="truncate font-medium">{next.title}</p>
        <p className="flex gap-3 text-xs text-muted-fg tabular-nums">
          <span className="truncate">{course.title}</span>
          <span className="shrink-0">
            {finished} of {ready.length} done
          </span>
        </p>
        <Progress
          value={(finished / ready.length) * 100}
          aria-label={`${course.title} progress`}
          className="**:data-[slot=progress-indicator]:bg-success"
        />
      </div>
      <ButtonAnchor href={links.lesson(next.id)}>
        <RiPlayFill />
        Continue
      </ButtonAnchor>
    </li>
  );
}

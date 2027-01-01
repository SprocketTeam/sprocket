import { COURSE_TOPICS, planWith, type Course } from "@sprocket/course";
import { Badge } from "@sprocket/ui/chrome/badge";
import { Progress } from "@sprocket/ui/chrome/progress";
import { Link } from "@tanstack/react-router";
import { cn } from "@sprocket/ui/lib/utils";
import { CourseEmoji } from "./CourseEmoji.tsx";
import { progressIn } from "./progress.ts";

const CARD = "flex h-full flex-col gap-4 rounded-xl bg-card p-5";

export function CourseCard({
  course,
  done,
  badge,
}: {
  course: Course;
  done: ReadonlySet<string>;
  badge?: string;
}) {
  const { ready, finished, length } = progressIn(course, done);
  const soon = course.status === "soon";
  const label = soon
    ? "Coming soon"
    : (badge ?? (course.requires && planWith(course.requires).name));
  const body = (
    <>
      <span className="flex items-start justify-between gap-3">
        <CourseEmoji course={course} className={soon ? "opacity-60 grayscale" : undefined} />
        {label && <Badge variant="secondary">{label}</Badge>}
      </span>
      <span className="grid gap-1">
        <h3 className="font-heading font-medium">{course.title}</h3>
        <span className="text-sm text-pretty text-muted-fg">{course.summary}</span>
      </span>
      <span className="mt-auto grid gap-2 text-xs text-muted-fg tabular-nums">
        {finished > 0 && (
          <Progress
            value={(finished / ready.length) * 100}
            aria-label={`${course.title} progress`}
            className="**:data-[slot=progress-indicator]:bg-success"
          />
        )}
        <span className="flex justify-between gap-3">
          <span>{COURSE_TOPICS[course.topic]}</span>
          {!soon && (
            <span>
              {finished
                ? `${finished} of ${ready.length} lessons done`
                : `${ready.length} ${ready.length === 1 ? "lesson" : "lessons"}, about ${length}`}
            </span>
          )}
        </span>
      </span>
    </>
  );
  if (soon) return <div className={CARD}>{body}</div>;
  return (
    <Link
      to="/academy/$courseId"
      params={{ courseId: course.id }}
      className={cn(CARD, "motion-hover outline-offset-4 hover:bg-accent focus-visible:outline-2")}
    >
      {body}
    </Link>
  );
}

import { READY_LESSONS, type Course } from "@sprocket/course";

function lengthOf(minutes: number) {
  if (minutes < 60) return `${minutes} minutes`;
  const hours = Math.round(minutes / 30) / 2;
  return `${hours} ${hours === 1 ? "hour" : "hours"}`;
}

/** A course's lessons that can be opened, how many are finished, and the one to do next. */
export function progressIn(course: Course, done: ReadonlySet<string>) {
  const ready = READY_LESSONS.filter((l) => l.course.id === course.id);
  const minutes = ready.reduce((sum, l) => sum + (l.minutes ?? 0), 0);
  return {
    ready,
    /** About how long the whole course takes, like “3.5 hours”. */
    length: lengthOf(minutes),
    finished: ready.filter((l) => done.has(l.id)).length,
    next: ready.find((l) => !done.has(l.id)),
  };
}

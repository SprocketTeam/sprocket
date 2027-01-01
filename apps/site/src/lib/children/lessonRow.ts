import { OUTLINE } from "@sprocket/course";

const day = (at: number | null) => (at === null ? null : new Date(at).toISOString());

/** What a parent's page shows for a lesson. */
export function lessonRow(lesson: {
  id: string;
  startedAt?: number | null;
  doneAt: number | null;
  updatedAt: number;
}) {
  const found = OUTLINE.find((l) => l.id === lesson.id);
  return {
    id: lesson.id,
    title: found?.title ?? lesson.id,
    unit: found?.unit.title ?? "",
    startedAt: day(lesson.startedAt ?? null),
    doneAt: day(lesson.doneAt),
    updatedAt: new Date(lesson.updatedAt).toISOString(),
  };
}

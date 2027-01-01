import { pathToFileURL } from "node:url";
import { placeLessons, type Lesson, type LessonContent } from "@sprocket/course";
import { hasLessons, lessonsIndex } from "./find.ts";

/** Every ready lesson with its answers, or none without the private repository. */
export async function readLessons(): Promise<Lesson[]> {
  if (!hasLessons) return [];
  const { CONTENT } = (await import(/* @vite-ignore */ pathToFileURL(lessonsIndex).href)) as {
    CONTENT: LessonContent[];
  };
  return placeLessons(CONTENT);
}

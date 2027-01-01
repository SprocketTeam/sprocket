import type { Lesson } from "@sprocket/course";
import { readLessons } from "../../../scripts/lessons/read.ts";
import { migrateProject } from "../src/project/migrate.ts";
import type { Project } from "../src/project/model.ts";

export const LESSONS = await readLessons();

/** Every lesson with its key, as the server has them; none without the private repository. */
export const lessons = (): Lesson[] => LESSONS;

export const lesson = (id: string) => LESSONS.find((l) => l.id === id)!;

/** What opening the lesson's workspace starts from. */
export const starterOf = (lesson: Lesson) => opened(lesson.starter);

export const solutionOf = (lesson: Lesson) =>
  lesson.solution === undefined ? undefined : opened(lesson.solution);

const opened = (saved: unknown): Project => migrateProject(structuredClone(saved) as Project);

import { expect, test } from "vite-plus/test";
import type { CheckReply, AcademyIndex, LessonReply } from "../src/course/api.ts";
import { LESSONS } from "./lessons.ts";
import { answerAcademy, newLearner } from "./mockAcademy.ts";

const lesson = LESSONS.find((l) => l.id === "make-it-respond")!;

test.skipIf(!LESSONS.length)(
  "the e2e specs' Academy server lists, serves, and grades a lesson",
  () => {
    const learner = newLearner();
    const index = answerAcademy(learner, "").data as AcademyIndex;
    expect(index.lessons.map((l) => l.id)).toContain(lesson.id);
    expect(index.done).toEqual([]);

    const opened = answerAcademy(learner, `/lessons/${lesson.id}`).data as LessonReply;
    expect(opened.lesson).not.toHaveProperty("solution");

    const check = (project: unknown) =>
      answerAcademy(learner, "/check", { lesson: lesson.id, version: opened.version, project })
        .data as CheckReply;
    const failed = check(lesson.starter);
    expect(failed.done).toBe(false);
    // The message `lesson.e2e.ts` waits for.
    expect(failed.results.map((r) => r.message)).toContain(
      "Pressing HelloButton didn't change what Greeting shows.",
    );
    const passed = check(lesson.solution);
    expect(passed.results.every((r) => r.passed)).toBe(true);
    expect(passed.done).toBe(!lesson.steps.some((s) => s.question));
    expect(answerAcademy(learner, "/lessons/nope").status).toBe(404);
  },
);

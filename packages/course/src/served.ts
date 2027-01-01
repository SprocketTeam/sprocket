import type { Lesson, LessonCheck } from "./types.ts";

/** What only the studio's server holds of a lesson (ADR 0036). */
export interface LessonKey {
  /** Every check with its steps, hidden ones included. */
  checks: LessonCheck[];
  /** Each question's answer and explanation, by step index. */
  questions: Record<number, { answer: number; explain?: string; predict?: boolean }>;
  solution?: unknown;
}

/** A lesson as learners get it: no solution, no answers, and hidden checks without their steps. */
export function servedLesson(full: Lesson): Lesson {
  const { solution: _, ...lesson } = full;
  return {
    ...lesson,
    steps: lesson.steps.map((step) => {
      if (!step.question) return step;
      const { answer: _a, explain: _e, ...question } = step.question;
      return { ...step, question };
    }),
    checks: lesson.checks.map((check) => (check.hideSteps ? { ...check, steps: [] } : check)),
  };
}

export function lessonKey(lesson: Lesson): LessonKey {
  const questions: LessonKey["questions"] = {};
  lesson.steps.forEach(({ question }, i) => {
    if (question?.answer !== undefined)
      questions[i] = {
        answer: question.answer,
        ...(question.explain && { explain: question.explain }),
        ...(question.predict && { predict: true }),
      };
  });
  return {
    checks: lesson.checks,
    questions,
    ...(lesson.solution !== undefined && { solution: lesson.solution }),
  };
}

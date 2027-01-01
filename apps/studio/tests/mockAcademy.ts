import { lessonKey, servedLesson } from "@sprocket/course";
import type {
  AnswerReply,
  AnswerRequest,
  CheckReply,
  CheckRequest,
  AcademyIndex,
  LessonProjectReply,
  LessonReply,
  SaveLessonReply,
  SaveLessonRequest,
} from "../src/course/api.ts";
import {
  answersRight,
  gradeAnswer,
  gradedAnswers,
  readProject,
  readRepo,
  runKeyChecks,
} from "../src/course/grade.ts";
import { LESSONS } from "./lessons.ts";

// `/api/academy` for the e2e specs: the server's own grading on the lessons in this repo, with one
// learner's progress in memory in place of the account and the database.

const VERSION = "e2e";

export interface MockLearner {
  answers: Record<string, Record<string, number>>;
  passed: Set<string>;
  done: Set<string>;
  projects: Record<string, { file: string; updatedAt: number }>;
}

export const newLearner = (): MockLearner => ({
  answers: {},
  passed: new Set(),
  done: new Set(),
  projects: {},
});

interface Answered {
  status: number;
  data: unknown;
}

const ok = (
  data:
    | AcademyIndex
    | LessonReply
    | CheckReply
    | AnswerReply
    | LessonProjectReply
    | SaveLessonReply,
): Answered => ({
  status: 200,
  data,
});
const fail = (error: string, status: number): Answered => ({ status, data: { error } });

/** What `/api/academy<path>` answers: a POST has a `body`. */
export function answerAcademy(learner: MockLearner, path: string, body?: unknown): Answered {
  if (!path)
    return ok({
      lessons: LESSONS.map(({ id, title, summary, group, course }) => ({
        id,
        title,
        ...(summary && { summary }),
        ...(group && { group }),
        ...(course && { course }),
      })),
      done: [...learner.done],
      features: [],
    });

  const project = /^\/projects\/([^/]+)$/.exec(path)?.[1];
  if (project) {
    const saved = learner.projects[project];
    if (!body)
      return ok({
        user: "e2e",
        version: VERSION,
        saved: saved ?? null,
        startedAt: saved ? 1 : null,
      });
    const { file, base } = body as SaveLessonRequest;
    if (base !== (saved?.updatedAt ?? null)) return fail("Changed somewhere else.", 409);
    const updatedAt = (base ?? 0) + 1;
    learner.projects[project] = { file, updatedAt };
    return ok({ updatedAt });
  }

  const opened = /^\/lessons\/([^/]+)$/.exec(path)?.[1];
  const request = body as (CheckRequest & AnswerRequest) | undefined;
  const id = opened ? decodeURIComponent(opened) : request?.lesson;
  const lesson = LESSONS.find((l) => l.id === id);
  if (!lesson) return fail("That lesson isn't here.", 404);
  const key = lessonKey(lesson);
  const answers = (learner.answers[lesson.id] ??= {});
  const finish = () => {
    if (learner.passed.has(lesson.id) && answersRight(key, answers)) learner.done.add(lesson.id);
    return learner.done.has(lesson.id);
  };

  if (opened)
    return ok({
      lesson: servedLesson(lesson),
      version: VERSION,
      answers: gradedAnswers(key, answers),
      done: learner.done.has(lesson.id),
    });
  if (path === "/check" && request) {
    const { checks } = request;
    const results = runKeyChecks(key, readProject(request.project), readRepo(request.repo), checks);
    // Only a run of every check can finish the lesson, as on the server.
    if (checks) return ok({ results, done: learner.done.has(lesson.id) });
    if (results.every((r) => r.passed)) learner.passed.add(lesson.id);
    else learner.passed.delete(lesson.id);
    return ok({ results, done: finish() });
  }
  if (path === "/answer" && request) {
    const graded = gradeAnswer(key, request.step, request.choice);
    if (!graded) return fail("That step has no question.", 400);
    answers[request.step] = request.choice;
    if (!key.checks.length) learner.passed.add(lesson.id);
    return ok({ ...graded, done: finish() });
  }
  return fail("Nothing here.", 404);
}

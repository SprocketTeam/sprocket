import { lessonKey } from "@sprocket/course";
import { describe, expect, test } from "vite-plus/test";
import {
  answersRight,
  BadRequest,
  gradeAnswer,
  gradedAnswers,
  readProject,
  readRepo,
  runKeyChecks,
} from "../src/course/grade.ts";
import { LESSONS } from "./lessons.ts";

const withHidden = LESSONS.filter((l) => l.checks.some((c) => c.hideSteps) && l.solution);

describe.skipIf(!LESSONS.length)("Academy's server grading", () => {
  test("the solution passes every check, hidden ones too; the starter fails one", () => {
    expect(withHidden.length).toBeGreaterThan(0);
    for (const lesson of withHidden) {
      const key = lessonKey(lesson);
      expect(
        runKeyChecks(key, readProject(lesson.solution), undefined).every((r) => r.passed),
        lesson.id,
      ).toBe(true);
      expect(
        runKeyChecks(key, readProject(lesson.starter), undefined).some((r) => !r.passed),
        lesson.id,
      ).toBe(true);
    }
  });

  test("a hidden check answers only its name and whether it passed", () => {
    for (const lesson of withHidden) {
      const key = lessonKey(lesson);
      const results = runKeyChecks(key, readProject(lesson.starter), undefined);
      key.checks.forEach((check, i) => {
        if (check.hideSteps) expect(Object.keys(results[i]!).sort()).toEqual(["name", "passed"]);
      });
    }
  });

  test("only the named checks run", () => {
    const lesson = withHidden[0]!;
    const key = lessonKey(lesson);
    const name = key.checks.find((c) => c.hideSteps)!.name;
    expect(
      runKeyChecks(key, readProject(lesson.solution), undefined, [name]).map((r) => r.name),
    ).toEqual([name]);
  });

  test("a question explains itself only once it's right", () => {
    const lesson = LESSONS.find((l) =>
      l.steps.some((s) => s.question?.explain && !s.question.predict),
    )!;
    const step = lesson.steps.findIndex((s) => s.question?.explain && !s.question.predict);
    const { answer, choices } = lesson.steps[step]!.question!;
    const wrong = (answer! + 1) % choices.length;
    const key = lessonKey(lesson);
    expect(gradeAnswer(key, step, wrong)).toEqual({ choice: wrong, correct: false });
    expect(gradeAnswer(key, step, answer!)).toMatchObject({
      correct: true,
      explain: expect.any(String),
    });
    expect(gradeAnswer(key, step + 100, 0)).toBeNull();
    expect(answersRight(key, { [step]: wrong })).toBe(false);
    expect(gradedAnswers(key, { [step]: answer! })[step]?.correct).toBe(true);
  });
});

test("a prediction explains itself whatever was picked, and counts once it's made", () => {
  const key = {
    checks: [],
    questions: { 0: { answer: 1, explain: "It stays at 1.", predict: true } },
  };
  expect(gradeAnswer(key, 0, 0)).toEqual({ choice: 0, correct: false, explain: "It stays at 1." });
  expect(gradeAnswer(key, 0, 1)).toMatchObject({ correct: true });
  expect(answersRight(key, {})).toBe(false);
  expect(answersRight(key, { 0: 0 })).toBe(true);
});

test("what the learner sends is read carefully", () => {
  expect(() => readProject({ nope: true })).toThrow(BadRequest);
  expect(() => readProject("project")).toThrow(BadRequest);
  expect(readRepo({ branches: ["main"], commits: [], clean: true, tips: {} })).toEqual({
    branches: ["main"],
    commits: [],
    clean: true,
    tips: {},
  });
  expect(readRepo({ branches: "main" })).toBeUndefined();
  expect(readRepo({ branches: [], commits: [], clean: true, tips: { main: 1 } })).toBeUndefined();
});

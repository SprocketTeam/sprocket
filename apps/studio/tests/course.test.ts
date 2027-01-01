import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { checkValue, validateManifest, type Extension } from "@sprocket/lang";
import { describe, expect, test } from "vite-plus/test";
import {
  COURSES,
  lessonKey,
  OUTLINE,
  placeLessons,
  servedLesson,
  UNDER_THE_HOOD,
  type Course,
  type Lesson,
} from "@sprocket/course";
import { LESSON_SCHEMA } from "@sprocket/course/schema";
import {
  courseMap,
  currentLesson,
  academy,
  lessonDone,
  nextLesson,
  stepChecks,
  stepDone,
} from "../src/course/academy.ts";
import { toJavaScript } from "../src/extensions/typescript.ts";

// Tests of the lessons themselves are in the private lessons repository, because they have answers.

/** The outline's ready lessons, with nothing in them. */
const OUTLINED = placeLessons(
  OUTLINE.map(({ id }) => ({ id, starter: {}, steps: [], checks: [] })),
);

const check = (name: string) => ({
  name,
  steps: [{ do: "expectOutput" as const, toInclude: name }],
});
/** A lesson with every kind of step. */
const QUIZ = {
  id: "quiz",
  title: "Quiz",
  starter: { scenes: [{ id: "s", name: "S" }] },
  steps: [
    { title: "Read", body: "Words." },
    { title: "Watch", video: "https://youtu.be/abc" },
    {
      title: "Pick",
      question: { prompt: "Which?", choices: ["A", "B"], answer: 1 },
      checks: ["second"],
    },
  ],
  checks: [check("first"), check("second")],
} satisfies Lesson;

describe("course", () => {
  test("a course's map opens its lessons, and a course that needs a plan says which", () => {
    const [course] = COURSES;
    const list = OUTLINED;
    const shown = (of: Course, features: "academy.extra"[] = []) => {
      const [title, path] = courseMap(of, { list, done: ["make-it-respond"], features });
      const groups = path?.type === "path" ? path.groups : [];
      return { title, items: groups.flatMap((g) => g.items) };
    };
    const open = shown(course!);
    expect(open.items.find((i) => i.action === "open:make-it-respond")?.status).toBe("done");
    expect(open.items.filter((i) => i.action).length).toBe(
      list.filter((l) => l.course === course!.id).length,
    );

    const paid: Course = { ...course!, requires: "academy.extra" };
    expect(shown(paid).title).toMatchObject({ summary: "Part of Plus" });
    expect(shown(paid).items.some((i) => i.action)).toBe(false);
    expect(shown(paid, ["academy.extra"])).toEqual(open);
    expect(shown(UNDER_THE_HOOD).title).toMatchObject({ summary: "Coming soon" });
  });

  test("lesson ids are unique, courses to finish first exist, and hidden ones have no lessons to open", () => {
    const ids = OUTLINE.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    const open = COURSES.filter((c) => c.status === "open").map((c) => c.id);
    for (const { after, status } of COURSES)
      if (after && status !== "hidden") for (const id of after) expect(open).toContain(id);
    expect([...new Set(OUTLINED.map((l) => l.course))]).toEqual(open);
  });

  test("Academy is a manifest any import could send", () => {
    const { behaviors: _, blocks: __, builtIn: ___, module: ____, ...manifest } = academy;
    const checked = validateManifest(JSON.parse(JSON.stringify(manifest)));
    expect(checked.ok || checked.error).toBe(true);
  });

  test("a lesson that doesn't fit the schema says what's wrong", () => {
    const error = (patch: object) => {
      const result = checkValue({ ...QUIZ, ...patch }, LESSON_SCHEMA);
      return result.ok ? "" : `${result.path} ${result.message}`;
    };
    expect(error({})).toBe("");
    expect(error({ starter: "project" })).toContain("starter project");
    expect(error({ checks: [{ name: "x", steps: [{ do: "press", node: "A" }] }] })).toContain(
      "has to expect something",
    );
    expect(error({ checks: [{ name: "x", steps: [{ do: "eval", code: "1" }] }] })).toContain(
      "checks[0].steps[0] is a step Academy can't read",
    );
  });
});

test("what learners get has no solution, answers or hidden steps; the key keeps them all", () => {
  const [first, second] = QUIZ.checks;
  const lesson = {
    ...QUIZ,
    solution: { done: true },
    checks: [first!, { ...second!, hideSteps: true }],
  };
  const served = servedLesson(lesson);
  expect(served).not.toHaveProperty("solution");
  expect(served.steps[2]!.question).not.toHaveProperty("answer");
  expect(served.checks.map((c) => c.steps.length)).toEqual([1, 0]);
  const key = lessonKey(lesson);
  expect(key).toMatchObject({ checks: lesson.checks, solution: lesson.solution });
  expect(key.questions[2]?.answer).toBe(1);
});

test("Academy adds an Auto-solve devtools button that only works with a lesson open", () => {
  const { behaviors: _, blocks: __, builtIn: ___, module: ____, ...manifest } = academy;
  const checked = validateManifest(JSON.parse(JSON.stringify(manifest)));
  expect(checked.ok && checked.value.contributes.devtools).toEqual([
    expect.objectContaining({ id: "autoSolve", when: "lessonOpen" }),
  ]);
});

describe("steps with checks and questions", () => {
  const lesson = QUIZ;
  const pass = { name: "", passed: true, message: "" };
  const fail = { name: "", passed: false, message: "No" };

  test("fit the lesson schema, and a step needs a body, video or question", () => {
    expect(checkValue(lesson, LESSON_SCHEMA).ok).toBe(true);
    const empty = { ...lesson, steps: [{ title: "Nothing" }] };
    expect(checkValue(empty, LESSON_SCHEMA).ok).toBe(false);
  });

  test("a step is done when its checks pass and its question is right", () => {
    expect(stepChecks(lesson, 2)).toEqual([1]);
    expect(stepDone(lesson, 0, [pass, pass], {})).toBe(false);
    expect(stepDone(lesson, 2, [undefined, pass], { 2: { choice: 0, correct: false } })).toBe(
      false,
    );
    expect(stepDone(lesson, 2, [undefined, pass], { 2: { choice: 1, correct: true } })).toBe(true);
    expect(stepDone(lesson, 2, [undefined, fail], { 2: { choice: 1, correct: true } })).toBe(false);
  });

  test("a lesson is done once every check passes and every question is right", () => {
    expect(lessonDone(lesson, [undefined, pass], { 2: { choice: 1, correct: true } })).toBe(false);
    expect(lessonDone(lesson, [pass, pass], {})).toBe(false);
    expect(lessonDone(lesson, [pass, pass], { 2: { choice: 1, correct: true } })).toBe(true);
    expect(lessonDone(lesson, [pass, pass], { 2: { choice: 1, correct: true } })).toBe(true);
    const quizOnly = { ...lesson, checks: [], steps: lesson.steps.slice(0, 2) };
    expect(lessonDone(quizOnly, null, {})).toBe(true);
  });

  test("a prediction finishes with any answer, and a question only with the right one", () => {
    const asks = (predict: boolean): Lesson => ({
      id: "guess",
      title: "Guess",
      starter: {},
      steps: [{ title: "Guess", question: { prompt: "?", choices: ["A", "B"], predict } }],
      checks: [],
    });
    const wrong = { 0: { choice: 0, correct: false } };
    expect(lessonDone(asks(true), null, {})).toBe(false);
    expect(lessonDone(asks(true), null, wrong)).toBe(true);
    expect(stepDone(asks(true), 0, null, wrong)).toBe(true);
    expect(lessonDone(asks(false), null, wrong)).toBe(false);
  });
});

test("the lesson to go back to is the last one opened, or the first that isn't done", () => {
  expect(currentLesson([], [], null)).toBeUndefined();
  expect(currentLesson(OUTLINED, [], null)).toBe("make-it-respond");
  expect(currentLesson(OUTLINED, ["make-it-respond"], "make-it-respond")).toBe("handle-user-input");
  expect(nextLesson(OUTLINED, "make-it-respond")?.id).toBe("handle-user-input");
  // A course ends with a choice of courses, not with the next one.
  expect(nextLesson(OUTLINED, "start-quiz")).toBeUndefined();
  expect(nextLesson(OUTLINED, OUTLINED.at(-1)!.id)).toBeUndefined();
});

async function imported(file: string): Promise<Extension> {
  let manifest: unknown;
  const code = readFileSync(new URL(`../public/extensions/${file}`, import.meta.url), "utf8");
  const js = await toJavaScript(file, code);
  const ignore: object = new Proxy(() => ignore, { get: () => ignore });
  const api = new Proxy({}, { get: (_, key) => (key === "register" ? save : ignore) });
  const save = (m: unknown) => (manifest = m);
  runInNewContext(js, { Sprocket: api });
  const checked = validateManifest(manifest);
  if (!checked.ok) throw new Error(checked.error);
  return { ...checked.value, module: "", blocks: [], behaviors: {} };
}

test("the TypeScript example extensions load", async () => {
  expect((await imported("web-tools.ts")).contributes.blocks?.length).toBe(4);
  const theme = await imported("example-theme.ts");
  expect(theme.permissions).toEqual(["themes"]);
  expect(theme.contributes.themes?.map((t) => t.label)).toEqual(["Night"]);
});

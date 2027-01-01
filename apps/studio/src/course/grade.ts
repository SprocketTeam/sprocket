import type { LessonKey } from "@sprocket/course";
import type { RepoSnapshot, TestResult } from "@sprocket/lang";
import { runTests } from "../extensions/testing.ts";
import { isRecord } from "../isRecord.ts";
import { migrateProject } from "../project/migrate.ts";
import type { Project } from "../project/model.ts";
import { looksLikeProject } from "../project/unwrap.ts";
import type { GradedAnswer } from "./api.ts";

// The server's side of Academy's grading: runs on what the learner sent, against the lesson's key.

export class BadRequest extends Error {}

export function readProject(project: unknown): Project {
  if (!looksLikeProject(project)) throw new BadRequest("That isn't a Sprocket project.");
  try {
    return migrateProject(structuredClone(project));
  } catch {
    throw new BadRequest("That project couldn't be opened.");
  }
}

const strings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length <= 500 && value.every((v) => typeof v === "string");

export function readRepo(value: unknown): RepoSnapshot | undefined {
  if (!isRecord(value)) return undefined;
  const { branch, branches, clean, commits, tips } = value;
  if (!strings(branches) || !strings(commits) || typeof clean !== "boolean" || !isRecord(tips))
    return undefined;
  if (!Object.values(tips).every((t) => typeof t === "string")) return undefined;
  return {
    ...(typeof branch === "string" && { branch }),
    branches,
    clean,
    commits,
    tips: tips as Record<string, string>,
  };
}

/** Whether any script has a block from an extension. */
function usesExtension(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(usesExtension);
  if (!isRecord(value)) return false;
  return value.kind === "extension" || Object.values(value).some(usesExtension);
}

const NO_EXTENSIONS =
  "Lessons don't check projects with blocks from extensions. Delete those blocks, then check again.";

/** Runs the named checks, or all of them. A hidden check says only whether it passed. */
export function runKeyChecks(
  key: LessonKey,
  project: Project,
  repo: RepoSnapshot | undefined,
  names?: readonly string[],
): TestResult[] {
  const checks = names ? key.checks.filter((c) => names.includes(c.name)) : key.checks;
  // The learner's program runs on this server. A block that reaches the network could send what a
  // hidden check types to someone, or call an address as the server.
  if (usesExtension([project.files, project.bases, project.scenes]))
    return checks.map(({ name, hideSteps }) => ({
      name,
      passed: false,
      ...(!hideSteps && { message: NO_EXTENSIONS }),
    }));
  return checks.map((check) => {
    let result: TestResult;
    try {
      result = runTests(project, [check], repo)[0]!;
    } catch {
      result = { name: check.name, passed: false, message: "This check couldn't run." };
    }
    return check.hideSteps ? { name: result.name, passed: result.passed } : result;
  });
}

export function gradeAnswer(key: LessonKey, step: number, choice: number): GradedAnswer | null {
  const question = key.questions[step];
  if (!question) return null;
  const correct = choice === question.answer;
  const settled = correct || question.predict;
  return { choice, correct, ...(settled && question.explain && { explain: question.explain }) };
}

/** Every question answered right, and every prediction made. */
export const answersRight = (key: LessonKey, answers: Record<string, number>) =>
  Object.entries(key.questions).every(([step, q]) =>
    q.predict ? answers[step] !== undefined : answers[step] === q.answer,
  );

export function gradedAnswers(key: LessonKey, answers: Record<string, number>) {
  const graded: Record<number, GradedAnswer> = {};
  for (const [step, choice] of Object.entries(answers)) {
    const answer = gradeAnswer(key, Number(step), choice);
    if (answer) graded[Number(step)] = answer;
  }
  return graded;
}

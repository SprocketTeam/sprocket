import { kept } from "../hot.ts";

// A lesson's project is kept in the learner's account, so this device has it only until it's sent
// (ADR 0118). Its workspace names the learner too: the next one on a shared computer has another.

export const ACADEMY_ID = "sprocket.academy";
const PREFIX = `ext:${ACADEMY_ID}:`;

export const lessonWorkspace = (lesson: string, user: string) => `${PREFIX}${lesson}:${user}`;
/** Where a lesson's project was before accounts had them, for whoever used this browser. */
export const oldLessonWorkspace = (lesson: string) => `${PREFIX}${lesson}`;
export const isLessonWorkspace = (workspace: string) => workspace.startsWith(PREFIX);

export function lessonOfWorkspace(workspace: string) {
  const [lesson, user] = workspace.slice(PREFIX.length).split(":");
  return isLessonWorkspace(workspace) && lesson && user ? { lesson, user } : undefined;
}

/** The lesson workspaces with changes that the account doesn't have. Only those are kept on this device. */
export const unsentLessons = kept(import.meta.hot, "unsentLessons", () => new Set<string>());

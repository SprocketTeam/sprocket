import { useMemo } from "react";
import { createRequest } from "../../extensions/requests.ts";
import type { Diagnostic } from "@sprocket/lang";
import { store, useStudio, type Analysis, type StudioState } from "../../project/store.ts";
import { kept } from "../../hot.ts";
import { findFolder } from "../../project/folders.ts";
import { questionProblem } from "../../project/question.ts";
import { findScene, findScript, type Project } from "../../project/model.ts";
import { reveal, scriptFile } from "../panels/scriptRefs.ts";
import { showPanel } from "./dock/dock.ts";

/** The files and folders Problems is narrowed to, by id. Empty shows them all. */
export const problemScope = kept(import.meta.hot, "problemScope", () =>
  createRequest<readonly string[]>([]),
);

export function showProblems(scriptId?: string) {
  problemScope.set(scriptId ? [scriptId] : []);
  showPanel("problems");
}

/** The folders a script is in, the nearest first. A scene with files in it counts as one. */
function foldersAround(project: Project, scriptId: string) {
  const around: { id: string; name: string }[] = [];
  let at = findScript(project, scriptId)?.file?.folder;
  while (at !== undefined && !around.some((f) => f.id === at)) {
    const folder = findFolder(project, at);
    const scene = folder ? undefined : findScene(project, at);
    const found = folder ?? scene;
    if (!found) break;
    around.push({ id: found.id, name: found.name });
    at = folder ? folder.parent : (scene!.parent ?? scene!.folder);
  }
  return around;
}

/** The files with problems and the folders they're in, to filter by. */
export function problemPlaces(project: Project, scriptIds: Iterable<string>) {
  const files = new Map<string, string>();
  const folders = new Map<string, string>();
  for (const id of scriptIds) {
    files.set(id, scriptFile(project, id));
    for (const folder of foldersAround(project, id)) folders.set(folder.id, folder.name);
  }
  const listed = (places: Map<string, string>) =>
    [...places].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  return { files: listed(files), folders: listed(folders) };
}

export const inScope = (project: Project, scriptId: string, scope: readonly string[]) =>
  !scope.length ||
  scope.includes(scriptId) ||
  foldersAround(project, scriptId).some((f) => scope.includes(f.id));

export interface MissingVariable {
  nodeId: string;
  name: string;
  /** It's used in a statement, so a local variable has somewhere to go. */
  local: boolean;
}

export const missingOf = (
  analysis: Analysis,
  { nodeId, missingVariable: name }: Diagnostic,
): MissingVariable | undefined =>
  name === undefined
    ? undefined
    : { nodeId, name, local: analysis.statementOf.get(nodeId) !== undefined };

export function problemsIn(analyses: StudioState["analyses"]) {
  return Object.entries(analyses).flatMap(([scriptId, analysis]) =>
    analysis.checked.diagnostics.map((d) => ({
      scriptId,
      blockId: analysis.aliases.get(d.nodeId) ?? d.nodeId,
      message: d.message,
      privateNode: d.privateNode,
      missing: missingOf(analysis, d),
    })),
  );
}

export function useProblems() {
  const analyses = useStudio((s) => s.analyses);
  return useMemo(() => problemsIn(analyses), [analyses]);
}

/** Why `ask` or `confirm` can't use the project's own dialog, which no script has. */
export const useQuestionProblem = () => useStudio((s) => questionProblem(s.project));

export const hasProblems = () => problemsIn(store.state.analyses).length > 0;

let at = -1;

/** Reveals the next or previous problem, wrapping around. */
export function stepProblem(by: 1 | -1) {
  const problems = problemsIn(store.state.analyses);
  if (!problems.length) return;
  const n = problems.length;
  at = at < 0 || at >= n ? (by === 1 ? 0 : n - 1) : (at + by + n) % n;
  const problem = problems[at];
  reveal(problem.scriptId, problem.blockId);
}

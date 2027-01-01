import type { PrintResult } from "@sprocket/lang";
import {
  allScripts,
  type NodeScript,
  type Project,
  type Scene,
  type SceneNode,
} from "../../project/model.ts";
import { replaceCounting } from "../../project/scriptReplace.ts";
import { openScene } from "../scene/prefabMode.ts";
import {
  findPropMatches,
  findSceneNameMatches,
  replacePropsCounting,
  searchPattern,
  tryPattern,
  type PropResult,
  type SceneNameResult,
  type ReplaceTarget,
  type SearchOptions,
} from "../../project/propSearch.ts";
import { projectSceneWord } from "../../project/appProject.ts";
import { store, type Analysis } from "../../project/store.ts";
import { openScript, workspaceViews } from "../shell/dock/dock.ts";
import { shownText } from "../../project/codeLayout.ts";
import { pickView, revealLine, scriptViews, TYPESCRIPT, viewOf } from "../panels/scriptView.ts";

export interface Match {
  line: number;
  text: string;
  start: number;
  end: number;
  id?: string;
}

export interface Result {
  node: SceneNode;
  script: NodeScript;
  matches: Match[];
}

export function validPattern(query: string, regex: boolean) {
  return !regex || tryPattern(query, "") !== null;
}

function search(shown: PrintResult, pattern: RegExp, limit: number): Match[] {
  const owners: (string | undefined)[] = [];
  for (const [id, line] of shown.lines) owners[line] ??= id;
  const matches: Match[] = [];
  let owner: string | undefined;
  const lines = shown.code.split("\n");
  for (let i = 0; i < lines.length && matches.length < limit; i++) {
    const text = lines[i]!;
    owner = owners[i + 1] ?? owner;
    pattern.lastIndex = 0;
    const found = pattern.exec(text);
    if (found?.[0]) {
      const start = found.index;
      matches.push({ line: i + 1, text, start, end: start + found[0].length, id: owner });
    }
  }
  return matches;
}

export function findMatches(
  project: Project,
  analyses: Record<string, Analysis | undefined>,
  query: string,
  {
    matchCase = false,
    wholeWord = false,
    regex = false,
    scriptId = undefined as string | undefined,
    limit = Infinity,
  } = {},
): Result[] {
  if (!query) return [];
  const pattern = searchPattern(query, { matchCase, wholeWord, regex });
  if (!pattern) return [];
  const results: Result[] = [];
  let left = limit;
  for (const { node, script } of allScripts(project)) {
    if (left <= 0) break;
    if (scriptId && script.id !== scriptId) continue;
    const shown = shownText(project, script.id, analyses[script.id]);
    const matches = shown ? search(shown, pattern, left) : [];
    left -= matches.length;
    if (matches.length) results.push({ node, script, matches });
  }
  return results;
}

export function jumpToMatch({ node, script }: Pick<Result, "node" | "script">, match: Match) {
  // The script opens as what it's written in, like a newly opened one.
  const view = pickView(viewOf(script), scriptViews(workspaceViews().typescript));
  openScript(script.id, { view });
  if (view === TYPESCRIPT) {
    store.select(node.id);
    return revealLine({
      scriptId: script.id,
      line: match.line,
      start: match.start,
      end: match.end,
    });
  }
  if (!match.id) return store.select(node.id);
  // Shared variables and record types live in dialogs, not on the canvas.
  const { globals, records } = script.program;
  const global = globals.find((g) => g.id === match.id);
  const record = records.find((r) => r.id === match.id);
  if (global) store.openDialog({ kind: "variable", scriptId: script.id, name: global.name });
  else if (record) store.openDialog({ kind: "record", scriptId: script.id, name: record.name });
  else store.reveal(script.id, match.id);
}

/** Node names, props and public variable values in every scene and prefab, beside the scripts' matches. */
export function findNodeMatches(
  project: Project,
  query: string,
  options: SearchOptions = {},
): { nodes: PropResult[]; scenes: SceneNameResult[] } {
  const pattern = searchPattern(query, options);
  return {
    nodes: findPropMatches(project, pattern),
    scenes: findSceneNameMatches(project, pattern),
  };
}

export interface ReplaceScope extends ReplaceTarget {
  /** Only this script, or only the block on one of its lines. */
  scriptId?: string;
  ownerId?: string;
}

/**
 * One undoable change: the matches in `scope`, or all of them, replaced in the nodes, scenes and
 * scripts. Returns how many matches were skipped because the result wasn't valid there.
 */
export function replaceMatches(
  query: string,
  replacement: string,
  options: SearchOptions = {},
  { scriptId, ownerId, ...target }: ReplaceScope = {},
) {
  const pattern = searchPattern(query, options);
  if (!pattern) return 0;
  let skipped = 0;
  const inScript = scriptId !== undefined;
  const inNodes = Object.values(target).some((v) => v !== undefined);
  const what = inScript
    ? "a script"
    : inNodes
      ? `a ${projectSceneWord(store.state.project)}`
      : "the project";
  store.editProject(`Replaced ${query} with ${replacement} in ${what}`, (project) => {
    let next = project;
    skipped = 0;
    if (!inScript) {
      const replaced = replacePropsCounting(project, pattern, replacement, {
        ...target,
        regex: options.regex,
      });
      next = replaced.project;
      skipped = replaced.skipped;
    }
    if (!inNodes) {
      const replaced = replaceCounting(next, {
        pattern,
        replacement,
        regex: options.regex,
        scriptId,
        ownerId,
      });
      next = replaced.project;
      skipped += replaced.skipped;
    }
    return next;
  });
  return skipped;
}

export function jumpToNode({ node }: Pick<PropResult, "node">) {
  store.select(node.id);
}

export function jumpToScene(scene: Scene) {
  openScene(scene.id);
}

import { codeName } from "@sprocket/lang";
import {
  allNodes,
  allScripts,
  findNode,
  findScene,
  mapFiles,
  nameProblem,
  renameOwnScripts,
  sceneNameProblem,
  specOf,
  updateNode,
  updateScene,
  type Project,
  type PropSpec,
  type Scene,
  type SceneNode,
} from "./model.ts";
import { renameNodeRefs, renameSceneRefs } from "./refactor.ts";
import { nodesSeen } from "./scopeRename.ts";

export interface SearchOptions {
  matchCase?: boolean;
  wholeWord?: boolean;
  regex?: boolean;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function tryPattern(source: string, flags: string) {
  try {
    return new RegExp(source, flags);
  } catch {
    return null;
  }
}

export function searchPattern(
  query: string,
  { matchCase = false, wholeWord = false, regex = false }: SearchOptions = {},
) {
  if (!query) return null;
  const body = regex ? query : escape(query);
  return tryPattern(wholeWord ? `\\b(?:${body})\\b` : body, matchCase ? "g" : "gi");
}

export interface PropMatch {
  /** Tells a match apart on its node: `name`, a prop's name, or `field:<script id>:<variable>`. */
  key: string;
  /** What it's called in the list. */
  label: string;
  text: string;
  start: number;
  end: number;
}

export interface PropResult {
  scene: Scene;
  node: SceneNode;
  matches: PropMatch[];
}

export interface SceneNameResult {
  scene: Scene;
  match: PropMatch;
}

export const SCENE_NAME_KEY = "sceneName";

const SEARCHED = new Set(["text", "choice", "length", "color", "number"]);

function searchable(spec: PropSpec) {
  if (!SEARCHED.has(spec.kind)) return false;
  return spec.kind !== "text" || (!spec.image && !spec.sound && !spec.font);
}

interface Entry {
  key: string;
  label: string;
  value: string;
  spec?: PropSpec;
  /** Numbers read as text to search, and only take a replacement that's a number again. */
  number?: boolean;
  field?: { scriptId: string; name: string };
}

function entriesOf(node: SceneNode): Entry[] {
  const entries: Entry[] = [{ key: "name", label: "name", value: node.name }];
  for (const spec of specOf(node).props) {
    const value = node.props[spec.name];
    const number = spec.kind === "number" && typeof value === "number";
    if (!(typeof value === "string" ? spec.kind !== "number" : number) || !searchable(spec))
      continue;
    // An instance's other props follow its scene, so changing them here would be undone.
    if (node.instance && !node.overrides?.includes(spec.name)) continue;
    entries.push({
      key: spec.name,
      label: spec.name,
      value: String(value),
      spec,
      ...(number && { number }),
    });
  }
  for (const [scriptId, values] of Object.entries(node.fields ?? {})) {
    for (const [name, value] of Object.entries(values)) {
      if (typeof value !== "string" && typeof value !== "number") continue;
      entries.push({
        key: `field:${scriptId}:${name}`,
        label: name,
        value: String(value),
        field: { scriptId, name },
        ...(typeof value === "number" && { number: true }),
      });
    }
  }
  return entries;
}

function firstMatch(value: string, pattern: RegExp) {
  pattern.lastIndex = 0;
  const found = pattern.exec(value);
  return found?.[0] ? { start: found.index, end: found.index + found[0].length } : null;
}

// Code writes a name's spaces as `_`, which keeps every position the same.
export const matchName = (name: string, pattern: RegExp) =>
  firstMatch(name, pattern) ?? firstMatch(codeName(name), pattern);

/** Every node of every scene and template whose name, text-like or number props, or public variable values match. */
export function findPropMatches(project: Project, pattern: RegExp | null): PropResult[] {
  if (!pattern) return [];
  return project.scenes.flatMap((scene) =>
    allNodes(scene.root).flatMap((node) => {
      const matches = entriesOf(node).flatMap(({ key, label, value }): PropMatch[] => {
        const found = key === "name" ? matchName(value, pattern) : firstMatch(value, pattern);
        return found ? [{ key, label, text: value, ...found }] : [];
      });
      return matches.length ? [{ scene, node, matches }] : [];
    }),
  );
}

export function findSceneNameMatches(project: Project, pattern: RegExp | null): SceneNameResult[] {
  if (!pattern) return [];
  return project.scenes.flatMap((scene) => {
    const found = matchName(scene.name, pattern);
    if (!found) return [];
    return [{ scene, match: { key: SCENE_NAME_KEY, label: "name", text: scene.name, ...found } }];
  });
}

/** Renames one node, and what the scripts on its scene's nodes call it. */
export function renameInTree(project: Project, sceneId: string, id: string, to: string): Project {
  const root = findScene(project, sceneId)?.root ?? null;
  const from = findNode(root, id)?.name;
  if (!root || from === undefined || from === to) return project;
  const next = updateScene(project, sceneId, (s) => ({
    ...s,
    root: updateNode(root, id, (n) => ({ ...n, name: to })),
  }));
  return renamedRefs(next, sceneId, id, from, to);
}

// The scripts on a scene's nodes follow a node's new name, and its own script takes it too.
function renamedRefs(project: Project, sceneId: string, id: string, from: string, to: string) {
  const root = findScene(project, sceneId)?.root ?? null;
  const ids = new Set(allNodes(root).flatMap((n) => n.scripts ?? []));
  // A subscene's scripts see the nodes around it too.
  for (const ref of allScripts(project))
    if (!ids.has(ref.script.id) && nodesSeen(project, ref).some((seen) => seen.get(to)?.id === id))
      ids.add(ref.script.id);
  const next = mapFiles(project, ids, (s) => ({
    ...s,
    program: renameNodeRefs(s.program, from, to),
  }));
  const node = findNode(root, id);
  return node ? renameOwnScripts(next, node, from) : next;
}

/** Renames a scene, and what scripts call it. */
export function renameSceneIn(project: Project, id: string, name: string): Project {
  const scene = findScene(project, id);
  const trimmed = name.trim();
  if (!scene || scene.name === trimmed || sceneNameProblem(project, id, trimmed)) return project;
  return {
    ...updateScene(project, id, (s) => ({ ...s, name: trimmed })),
    ...(project.files && {
      files: project.files.map((f) => ({
        ...f,
        program: renameSceneRefs(f.program, scene.name, trimmed),
      })),
    }),
  };
}

export interface ReplaceTarget {
  sceneId?: string;
  nodeId?: string;
  /** `name`, a prop's name, a field's key, or `sceneName` for the scene's own name. */
  key?: string;
}

/** Replaces every match in a text, as a literal unless it's a regular expression. */
export function replaceText(value: string, pattern: RegExp, replacement: string, regex: boolean) {
  pattern.lastIndex = 0;
  return regex ? value.replace(pattern, replacement) : value.replace(pattern, () => replacement);
}

/** `replaceText` for a name, whose match may be in how code writes it; the rest keeps its spaces. */
export function replaceName(name: string, pattern: RegExp, replacement: string, regex: boolean) {
  if (firstMatch(name, pattern)) return replaceText(name, pattern, replacement, regex);
  const code = codeName(name);
  const one = new RegExp(pattern.source, `${pattern.flags.replace("g", "")}y`);
  let out = "";
  let at = 0;
  for (const { 0: found, index } of code.matchAll(pattern)) {
    if (!found) continue;
    const end = index + found.length;
    one.lastIndex = index;
    const next = regex ? code.replace(one, replacement) : undefined;
    out += name.slice(at, index);
    out += next?.slice(index, next.length - (code.length - end)) ?? replacement;
    at = end;
  }
  return out + name.slice(at);
}

/** A replaced number's text as a number, or undefined when it isn't one. */
export function numberFrom(text: string): number | undefined {
  const number = Number(text);
  return text.trim() !== "" && Number.isFinite(number) ? number : undefined;
}

function accepts(spec: PropSpec | undefined, value: string | number) {
  if (spec?.kind === "choice") return spec.options.includes(String(value));
  if (spec?.kind !== "number" || typeof value !== "number") return true;
  return (
    (spec.min === undefined || value >= spec.min) && (spec.max === undefined || value <= spec.max)
  );
}

/**
 * The project with the matches replaced: every one, or those in `target`. A new name that's taken
 * or blank, a choice the prop doesn't offer, and a number that isn't one are left as they were.
 */
export function replaceProps(
  project: Project,
  pattern: RegExp,
  replacement: string,
  options?: ReplaceTarget & { regex?: boolean },
): Project {
  return replacePropsCounting(project, pattern, replacement, options).project;
}

/** Like replaceProps, with how many matches were left as they were. */
export function replacePropsCounting(
  project: Project,
  pattern: RegExp,
  replacement: string,
  { regex = false, ...target }: ReplaceTarget & { regex?: boolean } = {},
): { project: Project; skipped: number } {
  let next = project;
  let skipped = 0;
  const nodeScoped = target.nodeId !== undefined;
  for (const { id: sceneId, name } of project.scenes) {
    if (target.sceneId && sceneId !== target.sceneId) continue;
    if (nodeScoped || (target.key && target.key !== SCENE_NAME_KEY)) continue;
    if (!matchName(name, pattern)) continue;
    const to = replaceName(name, pattern, replacement, regex).trim();
    if (to === name) continue;
    const renamed = renameSceneIn(next, sceneId, to);
    if (renamed === next) skipped++;
    next = renamed;
  }
  if (target.key === SCENE_NAME_KEY) return { project: next, skipped };

  let changed = next !== project;
  const renamed: { sceneId: string; id: string; from: string; to: string }[] = [];
  const scenes = next.scenes.map((scene) => {
    if (!scene.root || (target.sceneId && scene.id !== target.sceneId)) return scene;
    let root = scene.root;
    for (const { id } of allNodes(scene.root)) {
      if (target.nodeId && id !== target.nodeId) continue;
      const node = findNode(root, id)!;
      for (const { key, value, spec, number, field } of entriesOf(node)) {
        if (target.key && key !== target.key) continue;
        const isName = key === "name";
        if (!(isName ? matchName(value, pattern) : firstMatch(value, pattern))) continue;
        const text = (isName ? replaceName : replaceText)(value, pattern, replacement, regex);
        if (text === value) continue;
        if (isName) {
          const trimmed = text.trim();
          if (trimmed === value) continue;
          if (nameProblem(root, id, trimmed)) {
            skipped++;
            continue;
          }
          root = updateNode(root, id, (n) => ({ ...n, name: trimmed }));
          renamed.push({ sceneId: scene.id, id, from: node.name, to: trimmed });
          changed = true;
          continue;
        }
        const set = number ? numberFrom(text) : text;
        if (set === undefined || !accepts(spec, set)) {
          skipped++;
          continue;
        }
        root = updateNode(root, id, (n) =>
          field
            ? {
                ...n,
                fields: {
                  ...n.fields,
                  [field.scriptId]: { ...n.fields?.[field.scriptId], [field.name]: set },
                },
              }
            : { ...n, props: { ...n.props, [key]: set } },
        );
        changed = true;
      }
    }
    return root === scene.root ? scene : { ...scene, root };
  });
  if (!changed) return { project, skipped };
  const replaced = renamed.reduce<Project>(
    (out, r) => renamedRefs(out, r.sceneId, r.id, r.from, r.to),
    { ...next, scenes },
  );
  return { project: replaced, skipped };
}

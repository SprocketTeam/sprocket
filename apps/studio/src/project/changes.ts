import { check, printTypeScript, type CodeStyle } from "@sprocket/lang";
import { codeStyle } from "./codeLayout.ts";
import { folderPath } from "./folders.ts";
import {
  allNodes,
  findParent,
  findScene,
  findScript,
  findStyle,
  locateNode,
  sceneInfo,
  type Project,
  type SceneNode,
} from "./model.ts";

export type FileKind = "script" | "node" | "style";
export type FileStatus = "added" | "modified" | "deleted" | "renamed";

export interface ProjectFile {
  id: string;
  kind: FileKind;
  path: string;
}

export interface FileChange extends ProjectFile {
  status: FileStatus;
  oldPath?: string;
}

function nodePath(root: SceneNode | null, node: SceneNode): string {
  const names: string[] = [];
  for (let at: SceneNode | undefined = node; at; at = findParent(root, at.id))
    names.unshift(at.name);
  return names.join("/");
}

// Each page or scene is a folder, like a scene file in Godot; scripts are files in their folders.
export function projectFiles(project: Project): ProjectFile[] {
  return [
    ...project.scenes.flatMap((scene) => sceneFiles(scene.name, scene.root)),
    ...(project.files ?? []).map((f): ProjectFile => ({
      id: f.id,
      kind: "script",
      path: `${folderPath(project, f.folder)}${f.name}.ts`,
    })),
    ...(project.styles ?? []).map((s): ProjectFile => ({
      id: s.id,
      kind: "style",
      path: `${folderPath(project, s.folder)}${s.name}.style`,
    })),
  ];
}

function sceneFiles(folder: string, root: SceneNode | null): ProjectFile[] {
  return allNodes(root).map((node) => ({
    id: node.id,
    kind: "node",
    path: `${folder}/${nodePath(root, node)}.node`,
  }));
}

export function fileText(project: Project | undefined, id: string, kind: FileKind) {
  if (!project) return null;
  if (kind === "script") {
    const found = findScript(project, id);
    if (!found) return null;
    const scene = sceneInfo(project, found.scene, found.node);
    const { asyncFunctions } = check(found.script.program, scene);
    const print = (style?: CodeStyle) =>
      printTypeScript(found.script.program, asyncFunctions, scene, {
        className: found.script.name,
        style,
      }).code;
    const { draft } = found.script;
    return draft && draft.base === print() ? draft.text : print(codeStyle());
  }
  if (kind === "style") {
    const style = findStyle(project, id);
    if (!style) return null;
    const props = Object.entries(style.props).map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
    return [`name: ${style.name}`, `types: ${style.types?.join(", ") ?? "none"}`, ...props]
      .join("\n")
      .concat("\n");
  }
  const located = locateNode(project, id);
  if (!located) return null;
  const { node } = located;
  const parent = findParent(located.scene.root, id);
  const props = Object.entries(node.props).map(([k, v]) => `${k}: ${JSON.stringify(v)}`);
  const styles = (node.styles ?? []).map((s) => findStyle(project, s)?.name ?? s);
  return [
    `type: ${node.type}`,
    `name: ${node.name}`,
    `parent: ${parent?.name ?? "none"}`,
    ...(styles.length ? [`styles: ${styles.join(", ")}`] : []),
    ...props,
  ]
    .join("\n")
    .concat("\n");
}

const line = (name: string, value: unknown) => `${name}: ${JSON.stringify(value)}`;

/** A project file as Source Control's diff shows it: a script's code, or what a node or scene has. */
export function diffText(project: Project, id: string, kind: FileKind | "scene") {
  if (kind === "scene") {
    const scene = findScene(project, id);
    if (!scene) return null;
    const outline = (node: SceneNode, indent: string): string[] => [
      `${indent}${node.name} (${node.type})`,
      ...node.children.flatMap((c) => outline(c, `${indent}  `)),
    ];
    return [
      `name: ${scene.name}`,
      `folder: ${folderPath(project, scene.folder).slice(0, -1) || "none"}`,
      ...(scene.parent ? [`subscene of: ${findScene(project, scene.parent)?.name}`] : []),
      ...Object.entries(scene.settings).map(([k, v]) => line(k, v)),
      ...(scene.root ? ["nodes:", ...outline(scene.root, "  ")] : []),
      "",
    ].join("\n");
  }
  const text = fileText(project, id, kind);
  const node = kind === "node" && text !== null && locateNode(project, id)?.node;
  if (!node) return text;
  const names = (ids: string[]) => ids.map((s) => findScript(project, s)?.script.name ?? s);
  return [
    text.trimEnd(),
    ...(node.instance ? [`template: ${findScene(project, node.instance)?.name}`] : []),
    ...(node.modifiers?.length ? [`modifiers: ${node.modifiers.join(", ")}`] : []),
    ...(node.scripts?.length ? [`scripts: ${names(node.scripts).join(", ")}`] : []),
    ...Object.entries(node.fields ?? {}).flatMap(([script, values]) =>
      Object.entries(values).map(([k, v]) => line(`${names([script])[0]}.${k}`, v)),
    ),
    "",
  ].join("\n");
}

function sameLayout(before: Project, after: Project, id: string) {
  const layout = (p: Project) => JSON.stringify(findScript(p, id)?.script.layout ?? {});
  return layout(before) === layout(after);
}

export function fileChanges(before: Project | undefined, after: Project): FileChange[] {
  const old = new Map((before ? projectFiles(before) : []).map((f) => [`${f.id}:${f.kind}`, f]));
  const changes: FileChange[] = [];
  for (const file of projectFiles(after)) {
    const key = `${file.id}:${file.kind}`;
    const was = old.get(key);
    old.delete(key);
    if (!was) {
      changes.push({ ...file, status: "added" });
      continue;
    }
    const changed =
      fileText(before, file.id, file.kind) !== fileText(after, file.id, file.kind) ||
      (file.kind === "script" && !sameLayout(before!, after, file.id));
    if (was.path !== file.path) changes.push({ ...file, status: "renamed", oldPath: was.path });
    else if (changed) changes.push({ ...file, status: "modified" });
  }
  for (const file of old.values()) changes.push({ ...file, status: "deleted" });
  return changes.sort((a, b) => a.path.localeCompare(b.path));
}

export interface FileDiff extends FileChange {
  lines: DiffLine[];
  added: number;
  removed: number;
}

export function projectDiff(before: Project | undefined, after: Project): FileDiff[] {
  return fileChanges(before, after).map((change) => {
    const lines = diffLines(
      fileText(before, change.id, change.kind) ?? "",
      fileText(after, change.id, change.kind) ?? "",
    );
    return {
      ...change,
      lines,
      added: lines.filter((l) => l.kind === "added").length,
      removed: lines.filter((l) => l.kind === "removed").length,
    };
  });
}

export type DiffLine = {
  kind: "same" | "added" | "removed";
  text: string;
  old?: number;
  new?: number;
};

export function diffLines(before: string, after: string): DiffLine[] {
  const a = before ? before.replace(/\n$/, "").split("\n") : [];
  const b = after ? after.replace(/\n$/, "").split("\n") : [];
  const lcs = Array.from({ length: a.length + 1 }, () =>
    Array.from({ length: b.length + 1 }, () => 0),
  );
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      lcs[i]![j] =
        a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      out.push({ kind: "same", text: a[i]!, old: ++i, new: ++j });
    } else if (j < b.length && (i >= a.length || lcs[i]![j + 1]! >= lcs[i + 1]![j]!)) {
      out.push({ kind: "added", text: b[j]!, new: ++j });
    } else {
      out.push({ kind: "removed", text: a[i]!, old: ++i });
    }
  }
  return out;
}

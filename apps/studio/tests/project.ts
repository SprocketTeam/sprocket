import {
  defaultsFor,
  inferProjectType,
  PROJECT_SETTINGS,
  SCENE_SETTINGS,
  SCHEMA,
  type Project,
  type NodeScript,
  type SceneKind,
  type SceneNode,
  scriptsOf,
  type ScriptFile,
} from "../src/project/model.ts";
import { liftTree, type DraftNode, type DraftProject } from "../src/project/scriptFiles.ts";

/** Inline scripts become files attached to their nodes; one with a file's id replaces it. */
export function lifted(project: DraftProject): Project {
  const files = new Map<string, ScriptFile>((project.files ?? []).map((f) => [f.id, f]));
  const scenes = project.scenes.map((scene) => ({
    ...scene,
    root:
      scene.root &&
      liftTree(scene.root, (script, node) => {
        files.set(script.id, { ...files.get(script.id), ...script, extends: node.type });
        return script.id;
      }),
  }));
  return {
    ...project,
    type: project.type ?? inferProjectType({ scenes }),
    scenes,
    ...(files.size && { files: [...files.values()] }),
  };
}

/** A project of one scene with this tree. */
export function oneScene(root: DraftNode | null, type: SceneKind = "ui", name = "Test"): Project {
  return lifted({
    schema: SCHEMA,
    name,
    scenes: [{ id: "scene", name: "Main", root, settings: defaultsFor(SCENE_SETTINGS[type]) }],
    settings: defaultsFor(PROJECT_SETTINGS),
  });
}

export const rootOf = (project: Project) => project.scenes[0]!.root!;

export const withRoot = (project: Project, root: DraftNode): Project =>
  lifted({
    ...project,
    scenes: project.scenes.map((s, i) => (i === 0 ? { ...s, root } : s)),
  });

/** The script files attached to the node with this name. */
export const scriptsNamed = (project: Project, name: string) =>
  project.scenes
    .flatMap((s) => (s.root ? [s.root] : []))
    .flatMap(function all(n): (typeof n)[] {
      return [n, ...n.children.flatMap(all)];
    })
    .filter((n) => n.name === name)
    .flatMap((n) =>
      (n.scripts ?? []).flatMap((id) => project.files?.find((f) => f.id === id) ?? []),
    );

/** Writes scripts inline on a node; `lifted` (and `oneScene`, `withRoot`) makes them files. */
export function attach<T extends SceneNode>(node: T, ...scripts: NodeScript[]): T {
  (node as DraftNode).scripts = scripts;
  return node;
}

/** A node's script file, by place. */
export const scriptOn = (project: Project, node: SceneNode, at = 0) =>
  scriptsOf(project, node)[at]!;

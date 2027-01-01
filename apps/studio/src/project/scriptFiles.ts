import { newId } from "../id";
import {
  findFile,
  freshScriptName,
  inferProjectType,
  type Folder,
  type NodeScript,
  type Project,
  type ProjectType,
  type Scene,
  type SceneNode,
  type ScriptFile,
} from "./model.ts";

/** A node as code builds it: its scripts written inline, not yet files. */
export interface DraftNode extends Omit<SceneNode, "scripts" | "children"> {
  scripts?: (string | NodeScript)[];
  children: DraftNode[];
}

export interface DraftScene extends Omit<Scene, "root"> {
  root: DraftNode | null;
}

export interface DraftProject extends Omit<Project, "scenes" | "type"> {
  scenes: DraftScene[];
  type?: ProjectType;
}

/** The tree with each inline script handed to `take`, which makes it a file and returns its id. */
export function liftTree(
  node: DraftNode,
  take: (script: NodeScript, node: DraftNode) => string,
): SceneNode {
  const { scripts, children, ...rest } = node;
  let fields = rest.fields;
  const ids = scripts?.map((s) => {
    if (typeof s === "string") return s;
    const id = take(s, node);
    if (id !== s.id && fields?.[s.id]) {
      const { [s.id]: values, ...others } = fields;
      fields = { ...others, [id]: values! };
    }
    return id;
  });
  return {
    ...rest,
    ...(fields && { fields }),
    ...(ids && { scripts: ids }),
    children: children.map((c) => liftTree(c, take)),
  };
}

export const hasInlineScripts = (project: DraftProject) =>
  project.scenes.some((s) => s.root && treeHasInline(s.root));

const treeHasInline = (node: DraftNode): boolean =>
  !!node.scripts?.some((s) => typeof s !== "string") || node.children.some(treeHasInline);

/** Every inline script becomes a file attached to its node, in the folder `folderFor` picks. */
export function withScriptFiles(
  project: DraftProject,
  folderFor: (scene: DraftScene) => string | undefined,
): Project {
  const files: ScriptFile[] = [...(project.files ?? [])];
  const taken = new Set(files.map((f) => f.id));
  const scenes = project.scenes.map((scene): Scene => ({
    ...scene,
    root:
      scene.root &&
      liftTree(scene.root, (script, node) => {
        const id = taken.has(script.id) ? newId() : script.id;
        taken.add(id);
        const folder = folderFor(scene);
        files.push({ ...script, id, extends: node.type, ...(folder && { folder }) });
        return id;
      }),
  }));
  return {
    ...project,
    type: project.type ?? inferProjectType({ scenes }),
    scenes,
    ...(files.length && { files }),
  };
}

/** The top-level folder named `name` (or inside `parent`), made when it's missing. */
export function folderNamed(folders: Folder[], name: string, parent?: string): Folder {
  let found = folders.find((f) => f.name === name && f.parent === parent);
  if (!found) {
    found = { id: newId(), name, ...(parent !== undefined && { parent }) };
    folders.push(found);
  }
  return found;
}

/**
 * Brings a node tree's scripts from elsewhere (the Backpack, another project) into `project`:
 * files it already has stay attached, others are added as copies in the Scripts folder.
 */
export function bringScripts(
  project: Project,
  tree: DraftNode,
  scripts: ScriptFile[] = [],
): { project: Project; tree: SceneNode } {
  const byId = new Map(scripts.map((s) => [s.id, s]));
  const added: ScriptFile[] = [];
  const folders = [...(project.folders ?? [])];
  const copies = new Map<string, string>();
  const add = (script: NodeScript, extendsType: ScriptFile["extends"]) => {
    const next = { ...project, files: [...(project.files ?? []), ...added] };
    const file: ScriptFile = {
      ...script,
      id: newId(),
      name: freshScriptName(next, script.name),
      extends: extendsType,
      folder: folderNamed(folders, "Scripts").id,
    };
    added.push(file);
    return file.id;
  };
  const visit = (node: DraftNode): DraftNode => ({
    ...node,
    ...(node.scripts && {
      scripts: node.scripts.flatMap((s): (string | NodeScript)[] => {
        if (typeof s !== "string") return [s];
        if (findFile(project, s)) return [s];
        const from = byId.get(s);
        if (!from) return [];
        let id = copies.get(s);
        if (!id) copies.set(s, (id = add(from, from.extends ?? node.type)));
        return [id];
      }),
    }),
    ...(node.fields && {
      fields: Object.fromEntries(
        Object.entries(node.fields).map(([id, values]) => [copies.get(id) ?? id, values]),
      ),
    }),
    children: node.children.map(visit),
  });
  const lifted = liftTree(visit(tree), (script, node) => add(script, node.type));
  if (!added.length) return { project, tree: lifted };
  return {
    project: { ...project, files: [...(project.files ?? []), ...added], folders },
    tree: lifted,
  };
}

import { newId } from "../id";
import {
  allNodes,
  findStyle,
  isStyleProp,
  styleFilesOf,
  styleGroupsFor,
  type NodeClassName,
  type Project,
  type PropValue,
  type SceneNode,
  type StyleFile,
} from "./model.ts";
import { folderNamed } from "./scriptFiles.ts";

// Styles (ADR 0051): files in the Styles folder, attached to nodes or set for whole node types.

export const canStyle = (type: NodeClassName) => styleGroupsFor(type).length > 0;

/** The style props set on the node itself. */
export function ownStyleProps(node: SceneNode): Record<string, PropValue> {
  return Object.fromEntries(Object.entries(node.props).filter(([k]) => isStyleProp(node.type, k)));
}

export function freshStyleName(project: Project, base: string): string {
  const taken = new Set(styleFilesOf(project).map((s) => s.name));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base} ${n}`)) return `${base} ${n}`;
}

export function styleNameProblem(project: Project, id: string, name: string): string | undefined {
  const trimmed = name.trim();
  if (!trimmed) return "Enter a name";
  if (/[\\/:*?"<>|]/.test(trimmed)) return "A name can't have \\ / : * ? \" < > or |";
  if (styleFilesOf(project).some((s) => s.id !== id && s.name === trimmed))
    return `“${trimmed}” already exists`;
  return undefined;
}

/** A new style; without a folder it goes in Styles, made when missing. */
export function addStyleFile(
  project: Project,
  given: Partial<Omit<StyleFile, "id">> = {},
): [Project, StyleFile] {
  const folders = [...(project.folders ?? [])];
  const style: StyleFile = {
    id: newId(),
    name: freshStyleName(project, given.name ?? "Style"),
    props: given.props ?? {},
    ...(given.types?.length && { types: given.types }),
    folder: given.folder ?? folderNamed(folders, "Styles").id,
  };
  return [{ ...project, folders, styles: [...styleFilesOf(project), style] }, style];
}

export function updateStyle(
  project: Project,
  id: string,
  update: (style: StyleFile) => StyleFile,
): Project {
  if (!findStyle(project, id)) return project;
  return {
    ...project,
    styles: styleFilesOf(project).map((s) => (s.id === id ? update(s) : s)),
  };
}

export function attachStyle(node: SceneNode, id: string): SceneNode {
  if (node.styles?.includes(id)) return node;
  return { ...node, styles: [...(node.styles ?? []), id] };
}

export function detachStyle(node: SceneNode, id: string): SceneNode {
  if (!node.styles?.includes(id)) return node;
  const { styles, ...rest } = node;
  const left = styles.filter((s) => s !== id);
  return left.length ? { ...rest, styles: left } : rest;
}

/** The styles attached anywhere in a tree, to take along with it. */
export const stylesInTree = (project: Project, root: SceneNode): StyleFile[] =>
  [...new Set(allNodes(root).flatMap((n) => n.styles ?? []))].flatMap(
    (id) => findStyle(project, id) ?? [],
  );

const sameProps = (a: StyleFile, b: StyleFile) => {
  const keys = Object.keys(a.props);
  return (
    keys.length === Object.keys(b.props).length && keys.every((k) => a.props[k] === b.props[k])
  );
};

/** Brings a node tree's styles from another project, as `bringScripts` does its scripts. */
export function bringStyles(
  project: Project,
  tree: SceneNode,
  styles: StyleFile[] = [],
): { project: Project; tree: SceneNode } {
  let next = project;
  const ids = new Map<string, string>();
  const idHere = (id: string): string[] => {
    if (findStyle(project, id)) return [id];
    const known = ids.get(id);
    if (known) return [known];
    const from = styles.find((s) => s.id === id);
    if (!from) return [];
    let here = styleFilesOf(next).find((s) => s.name === from.name && sameProps(s, from));
    // Without `types`: arriving on one node mustn't restyle every node of its kind here.
    if (!here) [next, here] = addStyleFile(next, { name: from.name, props: from.props });
    ids.set(id, here.id);
    return [here.id];
  };
  const visit = (node: SceneNode): SceneNode => {
    const { styles: attached, ...rest } = node;
    const here = attached?.flatMap(idHere);
    return {
      ...rest,
      ...(here?.length && { styles: here }),
      children: node.children.map(visit),
    };
  };
  const brought = visit(tree);
  return { project: next, tree: brought };
}

/** Deletes a style and takes it off every node. */
export function removeStyleFile(project: Project, id: string): Project {
  const detach = (n: SceneNode): SceneNode => {
    const node = detachStyle(n, id);
    const children = n.children.map(detach);
    return node === n && children.every((c, i) => c === n.children[i]) ? n : { ...node, children };
  };
  return {
    ...project,
    styles: styleFilesOf(project).filter((s) => s.id !== id),
    scenes: project.scenes.map((s) => (s.root ? { ...s, root: detach(s.root) } : s)),
  };
}

/** The nodes a style is attached to, across every scene. */
export function styledNodes(project: Project, id: string) {
  return project.scenes.flatMap((scene) =>
    allNodes(scene.root)
      .filter((n) => n.styles?.includes(id))
      .map((node) => ({ scene, node })),
  );
}

/** The nodes a style can still be attached to, across every scene. */
export function unstyledNodes(project: Project, id: string) {
  return project.scenes.flatMap((scene) =>
    allNodes(scene.root)
      .filter((n) => canStyle(n.type) && !n.styles?.includes(id))
      .map((node) => ({ scene, node })),
  );
}

/** The prefab that gives a placed copy this style, so it can't be taken off the copy. */
export const prefabWithStyle = (project: Project, node: SceneNode, id: string) =>
  node.instance === undefined
    ? undefined
    : project.scenes.find((s) => s.id === node.instance && s.root?.styles?.includes(id));

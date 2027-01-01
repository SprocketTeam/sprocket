import { codeName, fromCopies } from "@sprocket/lang";
import { newId } from "../id";
import {
  allNodes,
  attachedTo,
  copyNode,
  findFile,
  freshScriptName,
  mapFiles,
  numberAfter,
  type Project,
  type SceneNode,
  type ScriptFile,
} from "./model.ts";
import { renameEventNodes, renameNodesIn } from "./refactor.ts";

/**
 * A copy of `node` for the same tree, with copies of its scripts that mean the copied nodes. A script
 * that's also on a node outside `node` is meant to be shared, so the copy runs the same file.
 */
export function copyWithScripts(
  project: Project,
  root: SceneNode | null,
  node: SceneNode,
): { project: Project; copy: SceneNode } {
  const copy = copyNode(root, node);
  const from = allNodes(node);
  const to = allNodes(copy);
  const inside = new Set(from.map((n) => n.id));
  const names = new Map(from.map((n, i) => [n.name, to[i]!.name]));
  const ids = new Map<string, string>();
  let files = project.files ?? [];
  from.forEach((original, i) => {
    for (const id of original.scripts ?? []) {
      const file = findFile(project, id);
      const homes = attachedTo(project, id);
      if (!file || ids.has(id) || homes.some((h) => !inside.has(h.node.id))) continue;
      // A file on no node came with a cut, or from another project, so it's the copy's already.
      const ours = !homes.length;
      const number = numberAfter(file.name, original.name);
      const base =
        number === undefined
          ? ours
            ? file.name
            : file.name.replace(/\d+$/, "") || file.name
          : `${codeName(to[i]!.name)}${number}`;
      const others = ours ? files.filter((f) => f.id !== id) : files;
      const { autoload: _, ...rest } = structuredClone(file);
      const made: ScriptFile = {
        ...rest,
        id: ours ? id : newId(),
        name: freshScriptName({ ...project, files: others }, base),
        program: renameNodesIn(rest.program, names),
      };
      files = ours ? files.map((f) => (f.id === id ? made : f)) : [...files, made];
      ids.set(id, made.id);
    }
  });
  if (!ids.size) return { project, copy };
  const swap = (n: SceneNode): SceneNode => ({
    ...n,
    ...(n.scripts && { scripts: n.scripts.map((id) => ids.get(id) ?? id) }),
    ...(n.fields && {
      fields: Object.fromEntries(
        Object.entries(n.fields).map(([id, values]) => [ids.get(id) ?? id, values]),
      ),
    }),
    children: n.children.map(swap),
  });
  return { project: { ...project, files }, copy: swap(copy) };
}

/**
 * A script says "when myself is bumped" with the name of the first node it's on. When another node
 * becomes the first, like when that one is deleted, those events take its name.
 */
export function keepOwnEvents(before: Project, after: Project): Project {
  let next = after;
  for (const { id, program } of after.files ?? []) {
    if (!program.scripts.some((s) => s.event.kind === "signal" && !fromCopies(s.event))) continue;
    const was = attachedTo(before, id)[0]?.node;
    const now = attachedTo(after, id)[0]?.node;
    if (!was || !now || was.id === now.id || was.name === now.name) continue;
    next = mapFiles(next, new Set([id]), (f) => ({
      ...f,
      program: renameEventNodes(f.program, new Map([[was.name, now.name]])),
    }));
  }
  return next;
}

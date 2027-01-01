import {
  allNodes,
  findScene,
  inferProjectType,
  isStyleProp,
  mapFiles,
  NODE_CLASSES,
  PROJECT_SETTINGS,
  renameOwnScripts,
  SCHEMA,
  settingsOf,
  specOf,
  updateScene,
  type Project,
  type SceneNode,
} from "./model.ts";
import { hasInlineScripts, withScriptFiles, type DraftProject } from "./scriptFiles.ts";
import { renameNodeRefs } from "./refactor.ts";

// A class that no longer exists opens as a plain node.
function withKnownType(saved: SceneNode): SceneNode {
  return saved.type in NODE_CLASSES ? saved : { ...saved, type: "Node" };
}

/**
 * A saved node with the props added to its class since then. They start at their defaults. Style props stay unset, so its styles show through.
 */
export function withDefaults(saved: SceneNode): SceneNode {
  const node = withKnownType(saved);
  const defaults = Object.fromEntries(
    specOf(node)
      .props.filter((p) => !isStyleProp(node.type, p.name))
      .map((p) => [p.name, p.default]),
  );
  return {
    ...node,
    props: { ...defaults, ...node.props },
    children: node.children.map(withDefaults),
  };
}

// Scripts find nodes by name, so the first node keeps a duplicated name and later ones get the
// next free one. A renamed node's own script follows it; other scripts keep the original.
export function dedupeNames(project: Project, sceneId: string): Project {
  const root = findScene(project, sceneId)?.root;
  if (!root) return project;
  const taken = new Set(allNodes(root).map((n) => n.name));
  const seen = new Set<string>();
  const renames: { node: SceneNode; from: string }[] = [];
  const visit = (node: SceneNode): SceneNode => {
    let next = node;
    if (seen.has(node.name)) {
      const base = node.name.replace(/\d+$/, "") || node.name;
      let n = 2;
      while (taken.has(`${base}${n}`)) n++;
      next = { ...node, name: `${base}${n}` };
      taken.add(next.name);
      renames.push({ node: next, from: node.name });
    }
    seen.add(next.name);
    return { ...next, children: next.children.map(visit) };
  };
  const deduped = visit(root);
  if (!renames.length) return project;
  let out = updateScene(project, sceneId, (s) => ({ ...s, root: deduped }));
  for (const { node, from } of renames) {
    out = mapFiles(out, new Set(node.scripts), (f) => ({
      ...f,
      program: renameNodeRefs(f.program, from, node.name),
    }));
    out = renameOwnScripts(out, node, from);
  }
  return out;
}

// A list with nothing in it isn't kept, as in the project's files.
function withoutEmptyLists(project: Project): Project {
  const { bases, assets, folders, files, styles, ...rest } = project;
  return {
    ...rest,
    ...(bases?.length && { bases }),
    ...(assets?.length && { assets }),
    ...(folders?.length && { folders }),
    ...(files?.length && { files }),
    ...(styles?.length && { styles }),
  };
}

/**
 * A saved project made ready to open: new props get their defaults, names are unique, scripts are
 * files, and settings are complete.
 */
export function migrateProject(saved: Project): Project {
  const draft = saved as unknown as DraftProject;
  const lifted = withoutEmptyLists(
    hasInlineScripts(draft) ? withScriptFiles(draft, () => undefined) : saved,
  );
  const project: Project = {
    ...lifted,
    schema: SCHEMA,
    type: lifted.type ?? inferProjectType(lifted),
    scenes: lifted.scenes.map((scene) => ({
      ...scene,
      root: scene.root && withDefaults(scene.root),
    })),
    settings: settingsOf(PROJECT_SETTINGS, lifted.settings ?? {}),
  };
  return project.scenes.reduce((out, scene) => dedupeNames(out, scene.id), project);
}

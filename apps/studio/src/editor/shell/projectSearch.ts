import { fuzzyScore } from "@sprocket/ui/lib/match";
import { assetsOf } from "../../project/assets.ts";
import {
  allScripts,
  type Asset,
  type NodeScript,
  type Project,
  type Scene,
  type SceneNode,
} from "../../project/model.ts";

export type Found = { id: string; name: string; detail?: string } & (
  | { kind: "scene"; scene: Scene }
  | { kind: "script"; script: NodeScript; node: SceneNode }
  | { kind: "node"; node: SceneNode }
  | { kind: "asset"; asset: Asset }
  | { kind: "style" }
);

/** Everything in a project that has a name and opens somewhere, with the nodes of the scene that's open first. */
export function projectItems(project: Project, sceneId?: string): Found[] {
  const scenes = project.scenes.toSorted(
    (a, b) => Number(b.id === sceneId) - Number(a.id === sceneId),
  );
  const nodes = scenes.flatMap((scene) => {
    const found: Found[] = [];
    // The root has its scene's name, so the scene stands for it.
    const add = (node: SceneNode) => {
      if (node !== scene.root)
        found.push({
          kind: "node",
          id: node.id,
          name: node.name,
          detail: `${node.type} in ${scene.name}`,
          node,
        });
      node.children.forEach(add);
    };
    if (scene.root) add(scene.root);
    return found;
  });
  return [
    ...allScripts(project).map(({ node, script }) => ({
      kind: "script" as const,
      id: script.id,
      name: `${script.name}.ts`,
      detail: script.name === node.name ? undefined : node.name,
      node,
      script,
    })),
    ...project.scenes.map((scene) => ({
      kind: "scene" as const,
      id: scene.id,
      name: scene.name,
      scene,
    })),
    ...nodes,
    ...assetsOf(project).map((asset) => ({
      kind: "asset" as const,
      id: asset.id,
      name: asset.name,
      asset,
    })),
    ...(project.styles ?? []).map((style) => ({
      kind: "style" as const,
      id: style.id,
      name: style.name,
    })),
  ];
}

// Letters far apart match nearly anything in a big project; below this they're noise.
const LEAST = 0.3;

/** How well a name fits what was typed, 0 when it doesn't. */
export const score = (name: string, query: string) => {
  const found = fuzzyScore(name, query);
  if (found >= LEAST) return found;
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return words.length > 1 && words.every((w) => name.toLowerCase().includes(w)) ? LEAST : 0;
};

/** What a project item is found by: a script's ending doesn't count against it until it's typed. */
export const searchName = (item: Found, query: string) =>
  item.kind === "script" && !query.includes(".") ? item.script.name : item.name;

/** The items that match, best first; ties keep the order they came in. */
export function ranked<T>(items: readonly T[], query: string, name: (item: T) => string) {
  return items
    .map((item) => ({ item, score: score(name(item), query) }))
    .filter((found) => found.score > 0)
    .sort((a, b) => b.score - a.score);
}

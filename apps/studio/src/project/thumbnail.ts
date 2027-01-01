import { mainScene, nodeSpec, type NodeClassName, type Project, type SceneNode } from "./model.ts";

// Characters first: a Sprite's own picture or its first animation frame, then anything else.
const CHARACTER_TYPES = new Set(["Sprite", "Animation"]);

function imagesOf(node: SceneNode): string[] {
  let props: { name: string; image?: boolean }[] = [];
  try {
    props = nodeSpec(node.type as NodeClassName).props as typeof props;
  } catch {
    return [];
  }
  const found: string[] = [];
  for (const prop of props) {
    const value = node.props[prop.name];
    if (prop.image && typeof value === "string" && value.trim()) found.push(value);
    if (prop.name === "frames" && Array.isArray(value) && typeof value[0] === "string" && value[0])
      found.push(value[0]);
  }
  return found;
}

/** The picture a project's card shows: `asset:<id>`, a web address, or a data URL. */
export function thumbnailOf(project: Project): string | undefined {
  const main = mainScene(project);
  const scenes = main ? [main, ...project.scenes.filter((s) => s !== main)] : project.scenes;
  let fallback: string | undefined;
  for (const scene of scenes) {
    const queue = scene.root ? [scene.root] : [];
    for (let node = queue.shift(); node; node = queue.shift()) {
      const [image] = imagesOf(node);
      if (image && CHARACTER_TYPES.has(node.type)) return image;
      fallback ??= image;
      queue.push(...node.children);
    }
    if (fallback) return fallback;
  }
  return fallback;
}

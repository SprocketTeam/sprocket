import { assetIdOf } from "../../../project/assets.ts";
import { nodeInScene } from "../../../project/spawned.ts";
import type { StudioState } from "../../../project/store.ts";

/** The picture a selected node shows: a Sprite's or Shape2D's image, or an Animation's first frame. */
export function imageOfNode(s: StudioState, id: string): string | undefined {
  const node = nodeInScene(s, id);
  if (!node) return undefined;
  const frames = Array.isArray(node.props.frames) ? node.props.frames : [];
  const sprite = assetIdOf(node.props.image);
  if (sprite) return sprite;
  if (node.type === "Animation") return frames.map(assetIdOf).find(Boolean);
  if (node.type === "Sprite")
    for (const child of node.children) {
      const first = Array.isArray(child.props.frames)
        ? assetIdOf(child.props.frames[0])
        : undefined;
      if (child.type === "Animation" && first) return first;
    }
  return undefined;
}

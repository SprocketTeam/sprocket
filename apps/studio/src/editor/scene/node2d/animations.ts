import { type PropValue, type SceneNode } from "../../../project/model.ts";
import { type AnimationPreview } from "../animationPreview.ts";
import { poseAt } from "../../../project/keyframes.ts";

export { spriteAnimations, type SpriteAnimation } from "../../../project/keyframes.ts";

/** The Animation panel's playhead posed on the sprite, while editing. */
export function previewPose(
  node: SceneNode,
  preview: AnimationPreview | null,
  _base: Record<string, PropValue>,
) {
  if (!preview) return undefined;
  const anim = node.children.find((c) => c.type === "Animation" && c.name === preview.animation);
  return anim && { ...poseAt(node, anim, preview.time), ...preview.changes };
}

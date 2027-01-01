import {
  cameraView,
  findParent,
  isA,
  locateNode,
  PROJECT_SETTINGS,
  settingsOf,
  type CameraView,
  type PropValue,
  type SceneNode,
} from "../../project/model.ts";
import type { StudioState } from "../../project/store.ts";
import { expandTree } from "../../project/instances.ts";
import { defaultsOf } from "../../project/style.ts";

/** Where the scene's camera looks now. Smoothed is what Game shows: the view catching up to it. */
export function liveCamera(
  s: StudioState,
  root: SceneNode | null,
  smoothed: boolean,
): CameraView | null {
  const live = s.running ? s.live : null;
  const size = settingsOf(PROJECT_SETTINGS, s.project.settings);
  const target = cameraView(
    root,
    // Other nodes only lend their x and y, which default to 0.
    (n) => {
      const own = live?.[n.id] ?? n.props;
      return n.type === "Camera2D" ? { ...defaultsOf(n.type), ...own } : own;
    },
    { w: Number(size.width), h: Number(size.height) },
  );
  const view = smoothed && s.running ? s.view : null;
  return target && view && target.smoothing ? { ...target, ...view } : target;
}

/** The world spot at the middle of the screen, with the camera's offset. */
export const lookedAt = (camera: CameraView) => ({
  x: camera.x + camera.offset.x,
  y: camera.y + camera.offset.y,
});

/** The world spot under a point on the screen, given from the screen's middle. */
export function worldAt(camera: CameraView, p: { x: number; y: number }) {
  const turn = (camera.rotation * Math.PI) / 180;
  const [x, y] = [p.x / camera.zoom, p.y / camera.zoom];
  const at = lookedAt(camera);
  return {
    x: at.x + x * Math.cos(turn) - y * Math.sin(turn),
    y: at.y + x * Math.sin(turn) + y * Math.cos(turn),
  };
}

export function sameCamera(a: CameraView | null, b: CameraView | null): boolean {
  if (!a || !b) return a === b;
  return (
    a.x === b.x &&
    a.y === b.y &&
    a.zoom === b.zoom &&
    a.offset.x === b.offset.x &&
    a.offset.y === b.offset.y &&
    a.rotation === b.rotation &&
    a.smoothing === b.smoothing &&
    a.limits.left === b.limits.left &&
    a.limits.top === b.limits.top &&
    a.limits.right === b.limits.right &&
    a.limits.bottom === b.limits.bottom
  );
}

export type Limits = CameraView["limits"];

export const LIMIT_PROPS = {
  left: "limitLeft",
  top: "limitTop",
  right: "limitRight",
  bottom: "limitBottom",
} as const;

const limitOf = (value: PropValue | undefined) =>
  value === "" || value === undefined || Number.isNaN(Number(value)) ? undefined : Number(value);

export function limitsOf(p: Record<string, PropValue>): Limits {
  return {
    left: limitOf(p.limitLeft),
    top: limitOf(p.limitTop),
    right: limitOf(p.limitRight),
    bottom: limitOf(p.limitBottom),
  };
}

/** Where the view's middle stops along one side, as the game keeps it inside the limits. */
export function clampAxis(at: number, half: number, lo?: number, hi?: number) {
  if (lo !== undefined && hi !== undefined && hi - lo < half * 2) return (lo + hi) / 2;
  if (lo !== undefined && at - half < lo) at = lo + half;
  if (hi !== undefined && at + half > hi) at = hi - half;
  return at;
}

/** Where a node's 2D parents put it, adding up their positions as the camera does. */
export function parentOffset(s: StudioState, id: string): { x: number; y: number } {
  // Inside a placed scene, the parents include the instance, which only the expanded tree has.
  const scene = locateNode(s.project, id.split("/")[0]!)?.scene;
  const root = scene ? expandTree(s.project, scene.root).root : null;
  let x = 0;
  let y = 0;
  for (let n = findParent(root, id); n; n = findParent(root, n.id)) {
    if (!isA(n.type, "Node2D")) continue;
    const p = s.live?.[n.id] ?? n.props;
    x += Number(p.x) || 0;
    y += Number(p.y) || 0;
  }
  return { x, y };
}

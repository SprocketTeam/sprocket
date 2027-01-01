import { newId } from "../../../id";
import {
  assetIdOf,
  assetRef,
  assetsOf,
  freeAssetName,
  putAssetBytes,
} from "../../../project/assets.ts";
import { formatTimes, frameTimes } from "../../../project/keyframes.ts";
import { locateNode, type Asset, type PropValue, type SceneNode } from "../../../project/model.ts";
import { store, useStudio, type StudioState } from "../../../project/store.ts";
import { frameStep } from "../animation/timeline.ts";

export interface FramesOf {
  /** The Animation node's id. */
  animation: string;
  name: string;
  /** The pictures in the order they show, and each one's place in the `frames` prop. */
  refs: string[];
  places: number[];
}

const framesProp = (node: SceneNode) => (Array.isArray(node.props.frames) ? node.props.frames : []);

/** The frames of an Animation as they show, first to last. */
export function framesIn(node: SceneNode): FramesOf {
  const frames = framesProp(node);
  const times = frameTimes(node.props);
  const places = frames.map((_, i) => i).sort((a, b) => times[a]! - times[b]! || a - b);
  return { animation: node.id, name: node.name, refs: places.map((i) => frames[i]!), places };
}

/** The selected Sprite's or Animation's node that shows this picture as a frame. */
function animationWith(s: StudioState, ref: string): SceneNode | undefined {
  const node = locateNode(s.project, s.selectedId)?.node;
  if (!node) return undefined;
  const candidates = node.type === "Animation" ? [node] : node.children;
  const own = candidates.filter((c) => c.type === "Animation" && framesProp(c).includes(ref));
  const playing = String(node.props.animation ?? "");
  return own.find((c) => c.name === playing) ?? own[0];
}

export function useFramesOf(asset: Asset): FramesOf | null {
  const node = useStudio((s) => animationWith(s, assetRef(asset.id)));
  return node ? framesIn(node) : null;
}

/** The frames in a new order. Each keeps the time its place had, so only the pictures trade places. */
export function reorderedFrames(
  props: Record<string, PropValue>,
  places: readonly number[],
  order: readonly number[],
): string[] {
  const frames = Array.isArray(props.frames) ? props.frames : [];
  const next = [...frames];
  places.forEach((place, i) => (next[place] = frames[places[order[i]!]!]!));
  return next;
}

/** The props with a picture put in right after the frame at `place`, which the later ones make room for. */
export function withFrameAfter(
  props: Record<string, PropValue>,
  place: number,
  ref: string,
): Record<string, PropValue> {
  const frames = Array.isArray(props.frames) ? props.frames : [];
  const times = frameTimes(props);
  const later = times.filter((t) => t > times[place]!);
  const at = later.length ? Math.min(...later) : times[place]! + frameStep(times);
  const step = later.length ? at - times[place]! : frameStep(times);
  const moved = times.map((t) => (t >= at - 1e-9 ? t + step : t));
  // Next to it in the list too, because `step` counts frames in its order.
  const put = <T>(list: readonly T[], item: T) => [
    ...list.slice(0, place + 1),
    item,
    ...list.slice(place + 1),
  ];
  return { frames: put(frames, ref), times: formatTimes(put(moved, at)) };
}

export function withoutFrame(
  props: Record<string, PropValue>,
  place: number,
): Record<string, PropValue> {
  const frames = Array.isArray(props.frames) ? props.frames : [];
  return {
    frames: frames.filter((_, i) => i !== place),
    times: formatTimes(frameTimes(props).filter((_, i) => i !== place)),
  };
}

/** Saves a picture and puts it in after a frame, as one step to undo. Returns its id. */
export async function addFrame(
  animation: string,
  place: number,
  near: Asset,
  blob: Blob,
): Promise<string | undefined> {
  const { workspace } = store.state;
  const id = newId();
  await putAssetBytes(workspace, id, blob);
  if (store.state.workspace !== workspace) return undefined;
  const node = locateNode(store.state.project, animation)?.node;
  if (!node) return undefined;
  const asset: Asset = {
    ...near,
    id,
    name: freeAssetName(
      assetsOf(store.state.project).map((a) => a.name),
      near.name,
    ),
    size: blob.size,
  };
  store.together(() => {
    store.addAssets([asset]);
    store.setProps(animation, withFrameAfter(node.props, place, assetRef(id)));
  });
  return id;
}

export const frameAssetId = (ref: string) => assetIdOf(ref);

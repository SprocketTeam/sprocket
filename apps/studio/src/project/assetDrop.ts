import { assetRef, isImage, isSound } from "./assets.ts";
import {
  addModifier,
  modifiersFor,
  modifiersOf,
  nodeClass,
  nodeSpec,
  type Asset,
  type NodeClassName,
  type SceneNode,
} from "./model.ts";
import { parseSound, soundItem } from "./sounds.ts";

/** An Inspector section an asset was dropped on: a class's props, or a modifier. */
export type DropSection = string | undefined;

function imageProp(node: SceneNode, section: DropSection) {
  const props = section
    ? (nodeClass(section as NodeClassName).props ?? [])
    : nodeSpec(node.type as NodeClassName).props;
  return props.find((p) => p.kind === "text" && p.image)?.name;
}

const takesFrames = (node: SceneNode, section: DropSection) =>
  node.type === "Animation" && (!section || section === "Animation");

const takesSounds = (node: SceneNode, section: DropSection) =>
  (!section || section === "Audio") &&
  (modifiersOf(node).includes("Audio") ||
    (!section && modifiersFor(node.type as NodeClassName).includes("Audio")));

/** Whether dropping an asset here can do anything, before the drop says which asset it is. */
export function takesAssets(node: SceneNode, section?: DropSection): boolean {
  if (section && !isClassOrAudio(section)) return false;
  return !!imageProp(node, section) || takesFrames(node, section) || takesSounds(node, section);
}

/** The node with every asset of a drag dropped on it. Where there's room for one picture, it's `grabbed`. */
export function withAssets(
  node: SceneNode,
  assets: Asset[],
  grabbed: Asset,
  section?: DropSection,
): SceneNode | null {
  const taken = takesFrames(node, section)
    ? assets
    : assets.filter((a) => !isImage(a) || a.id === grabbed.id);
  const next = taken.reduce((n, asset) => withAsset(n, asset, section) ?? n, node);
  return next === node ? null : next;
}

const isClassOrAudio = (section: string) =>
  section === "Audio" || !!nodeClass(section as NodeClassName);

/** The node with the asset dropped on it: an image is a new frame or its picture, a sound joins its Audio (added if need be). */
export function withAsset(node: SceneNode, asset: Asset, section?: DropSection): SceneNode | null {
  if (section && !isClassOrAudio(section)) return null;
  const ref = assetRef(asset.id);
  if (isImage(asset)) {
    if (takesFrames(node, section)) {
      const frames = Array.isArray(node.props.frames) ? node.props.frames : [];
      return { ...node, props: { ...node.props, frames: [...frames, ref] } };
    }
    const prop = imageProp(node, section);
    return prop ? { ...node, props: { ...node.props, [prop]: ref } } : null;
  }
  if (isSound(asset) && takesSounds(node, section)) {
    const withAudio = addModifier(node, "Audio");
    const own = withAudio.props["audio.sounds"];
    const sounds = Array.isArray(own) ? own.map(String) : [];
    const taken = new Set(sounds.map((s) => parseSound(s).name));
    const base = asset.name.replace(/\.[^.]+$/, "") || "sound";
    let name = base;
    for (let n = 2; taken.has(name); n++) name = `${base}${n}`;
    return {
      ...withAudio,
      props: {
        ...withAudio.props,
        "audio.sounds": [...sounds, soundItem({ name, sound: ref })],
      },
    };
  }
  return null;
}

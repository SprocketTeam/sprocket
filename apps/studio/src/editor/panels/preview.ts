import { createRequest } from "../../extensions/requests.ts";
import { assetIdOf, assetRef, findAsset, isFont, isImage, isSound } from "../../project/assets.ts";
import { fileText } from "../../project/changes.ts";
import { getSetting } from "../../settings.ts";
import { subsceneIds, startSubscene } from "../../project/instances.ts";
import {
  modifiersOf,
  findFile,
  findScene,
  isA,
  locateNode,
  sceneKind,
  type NodeScript,
  type Project,
  type Scene,
  type SceneNode,
  showsSubscenes,
} from "../../project/model.ts";
import { soundItems } from "../../project/sounds.ts";
import { defaultsOf } from "../../project/style.ts";
import { spawnedNow } from "../../project/spawned.ts";
import { store } from "../../project/store.ts";
import { openSpriteEditor, showPanel } from "../shell/dock/dock.ts";
import { openScene } from "../scene/prefabMode.ts";
import { frameNode } from "../scene/frame.ts";

/** What the Preview tab is showing: kept as an id so it follows edits to the node. */
export type PreviewTarget =
  | { kind: "node"; id: string }
  | { kind: "scene"; id: string }
  | { kind: "asset"; id: string }
  | { kind: "script"; id: string };

export interface SoundItem {
  label: string;
  name: string;
  /** Set when it's an uploaded sound, which can be played here. */
  asset?: string;
}

/** An asset file's facts, shown under its preview. */
export interface FileFacts {
  type: string;
  bytes: number;
}

export type Preview =
  | { kind: "image"; name: string; src?: string; size?: number; file?: FileFacts }
  | { kind: "audio"; name: string; src: string; file: FileFacts }
  | { kind: "font"; name: string; src: string; file: FileFacts }
  | { kind: "binary"; name: string; file: FileFacts }
  | { kind: "sound"; name: string; sounds: SoundItem[] }
  | { kind: "animation"; name: string; frames: string[]; fps: number; loop: boolean; size?: number }
  | { kind: "scene"; name: string; scene: Scene }
  | { kind: "script"; name: string; script: NodeScript; code: string };

export const previewTarget = createRequest<PreviewTarget | null>(null);

export function openPreview(target: PreviewTarget) {
  previewTarget.set(target);
  showPanel("peek");
}

/** What Space shows over the studio. */
export const quickLook = createRequest<PreviewTarget | null>(null);

/** What Quick Look has for a file, if anything: a folder, a page, and a style have no picture. */
export function quickLookTarget(project: Project, id: string): PreviewTarget | undefined {
  if (findAsset(project, id)) return { kind: "asset", id };
  if (findFile(project, id)) return { kind: "script", id };
  const scene = findScene(project, id);
  return scene?.root && sceneKind(scene) === "2d" ? { kind: "scene", id } : undefined;
}

/** Opens Quick Look on a file, and says whether it has one. */
export function openQuickLook(id: string): boolean {
  const target = quickLookTarget(store.state.project, id);
  if (target) quickLook.set(target);
  return !!target;
}

/** Where Settings > Files > Open Images In says. */
export function openImage(id: string) {
  if (getSetting("files.openImages") === "preview") openPreview({ kind: "asset", id });
  else openSpriteEditor(id);
}

const text = (v: unknown) => (typeof v === "string" ? v : "");

function ofNode(project: Project, node: SceneNode): Preview | null {
  if (node.instance) {
    const scene = findScene(project, node.instance);
    return scene?.root ? { kind: "scene", name: scene.name, scene } : null;
  }
  const p = { ...defaultsOf(node.type), ...node.props };
  switch (node.type) {
    case "Sprite": {
      const src = text(p.image);
      if (!src) return null;
      return { kind: "image", name: node.name, src, size: Number(p.size) };
    }
    case "Animation": {
      const frames = Array.isArray(p.frames) ? p.frames.map(text).filter(Boolean) : [];
      if (!frames.length) return null;
      return {
        kind: "animation",
        name: node.name,
        frames,
        fps: Math.max(0, Number(p.fps) || 0),
        loop: p.loop !== false,
        size: undefined,
      };
    }
    default: {
      if (!modifiersOf(node).includes("Audio")) return null;
      const sounds = soundItems(p["audio.sounds"])
        .flatMap((s) => [
          { label: `${s.name} intro`, name: s.intro },
          { label: s.name, name: s.sound },
        ])
        .filter((s) => s.name)
        .map((s) => ({ ...s, asset: assetIdOf(s.name) }));
      return sounds.length ? { kind: "sound", name: node.name, sounds } : null;
    }
  }
}

/** What to show for a target, or null when there's nothing (it was deleted, or has no picture or sound). */
export function previewOf(project: Project, target: PreviewTarget | null): Preview | null {
  if (!target) return null;
  if (target.kind === "node") {
    const found = locateNode(project, target.id);
    const preview = found && ofNode(project, found.node);
    if (found && preview?.kind === "animation") {
      // An animation shows at the size of the Sprite it's in.
      const sprite = found.scene.root && parentSprite(found.scene.root, target.id);
      const size = Number(sprite?.props.size ?? defaultsOf("Sprite").size);
      return { ...preview, size: size > 0 ? size : undefined };
    }
    return preview ?? null;
  }
  if (target.kind === "scene") {
    const scene = findScene(project, target.id);
    return scene?.root ? { kind: "scene", name: scene.name, scene } : null;
  }
  if (target.kind === "script") {
    const file = findFile(project, target.id);
    const code = file && fileText(project, file.id, "script");
    return file ? { kind: "script", name: file.name, script: file, code: code ?? "" } : null;
  }
  const asset = findAsset(project, target.id);
  if (!asset) return null;
  const file = { type: asset.type, bytes: asset.size };
  if (isImage(asset)) return { kind: "image", name: asset.name, src: assetRef(asset.id), file };
  if (isSound(asset)) return { kind: "audio", name: asset.name, src: assetRef(asset.id), file };
  if (isFont(asset)) return { kind: "font", name: asset.name, src: assetRef(asset.id), file };
  return { kind: "binary", name: asset.name, file };
}

const opensPreview = (node: SceneNode) =>
  (node.type === "Animation" && getSetting("files.openAnimations") === "preview") ||
  (node.type === "Sprite" && getSetting("files.openImages") === "preview");

function parentSprite(root: SceneNode, id: string): SceneNode | null {
  for (const child of root.children) {
    if (child.id === id) return root.type === "Sprite" ? root : null;
    const below = parentSprite(child, id);
    if (below) return below;
  }
  return null;
}

/** The image a Sprite edits in the Sprite Editor: its picture, or its first animation frame. */
export function spriteImageOf(node: SceneNode): string | undefined {
  if (node.type !== "Sprite") return undefined;
  return (
    assetIdOf(node.props.image) ??
    node.children
      .map((c) =>
        c.type === "Animation" && Array.isArray(c.props.frames)
          ? assetIdOf(c.props.frames[0])
          : undefined,
      )
      .find(Boolean)
  );
}

export function openInSpriteEditor(node: SceneNode) {
  const image = spriteImageOf(spawnedNow(store.state, node.id) ?? node);
  if (!image) return;
  store.select(node.id);
  openSpriteEditor(image);
}

export const drawnInSceneView = (node: SceneNode) =>
  isA(node.type, "Node2D") || isA(node.type, "Control");

export function showInSceneView(node: SceneNode) {
  store.select(node.id);
  frameNode(node.id);
}

/** The editor a node opens in on double-click: an Animation's timeline, or a Sprite's picture. Settings can say Preview instead. */
function editorOf(node: SceneNode): (() => void) | null {
  if (opensPreview(node)) return null;
  if (node.type === "Animation")
    return () => {
      store.select(node.id);
      showPanel("animation");
    };
  return spriteImageOf(node) ? () => openInSpriteEditor(node) : null;
}

/** Whether double-clicking this node does something: shows it in the Scene view, or opens an editor, a preview, or its starting subscene. */
export function opensOnDoubleClick(project: Project, node: SceneNode) {
  return (
    drawnInSceneView(node) ||
    !!node.instance ||
    showsSubscenes(node.type) ||
    editorOf(node) !== null ||
    ofNode(project, node) !== null
  );
}

/** Opens a node: a placed scene opens its scene, a Sprite with a picture the Sprite Editor, and one the Scene view draws shows there; otherwise a Subscenes node opens its starting subscene, an Animation its timeline, and the rest preview. */
export function openNode(project: Project, node: SceneNode) {
  if (node.instance) return openScene(node.instance);
  if (opensPreview(node) && ofNode(project, node))
    return openPreview({ kind: "node", id: node.id });
  if (spriteImageOf(node)) return openInSpriteEditor(node);
  if (drawnInSceneView(node)) return showInSceneView(node);
  if (showsSubscenes(node.type)) {
    const start = subsceneIds(project, node)[startSubscene(project, node)];
    if (start) openScene(start);
    return;
  }
  const edit = editorOf(node);
  if (edit) return edit();
  if (ofNode(project, node)) openPreview({ kind: "node", id: node.id });
}

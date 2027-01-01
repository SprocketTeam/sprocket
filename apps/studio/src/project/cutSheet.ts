import { newId } from "../id";
import { assetRef, assetsOf, isImage } from "./assets.ts";
import { foldersOf, freeFolderName } from "./folders.ts";
import {
  createNode,
  locateNode,
  uniqueName,
  updateNode,
  updateScene,
  type Asset,
  type Project,
} from "./model.ts";

export interface CutFrames {
  /** The folder's name, from the sheet: frames go in a folder beside it. */
  name: string;
  parent?: string;
  frames: Asset[];
  /** Adds an Animation with the frames to this Sprite, and plays it when it shows no other. */
  animation?: { spriteId: string; name: string; fps: number };
  smoothing: boolean;
}

/** The project with the cut frames in a new folder, and maybe an Animation made from them. */
export function withCutFrames(project: Project, cut: CutFrames): Project {
  const folder = { id: newId(), name: freeFolderName(project, cut.parent, cut.name) };
  const frames = cut.frames.map((f) => ({ ...f, folder: folder.id }));
  let next: Project = {
    ...project,
    folders: [
      ...foldersOf(project),
      { ...folder, ...(cut.parent !== undefined && { parent: cut.parent }) },
    ],
    assets: [...assetsOf(project), ...frames],
  };
  const at = cut.animation && locateNode(next, cut.animation.spriteId);
  if (cut.animation && at?.node.type === "Sprite") {
    const { scene, node: sprite } = at;
    const animation = createNode("Animation", uniqueName(scene.root, cut.animation.name));
    animation.props.frames = frames.map((f) => assetRef(f.id));
    animation.props.fps = cut.animation.fps;
    next = updateScene(next, scene.id, (s) => ({
      ...s,
      root:
        s.root &&
        updateNode(s.root, sprite.id, (n) => ({
          ...n,
          props: {
            ...n.props,
            ...(!n.props.animation && { animation: animation.name }),
            ...(!cut.smoothing && { smoothing: false }),
          },
          children: [...n.children, animation],
        })),
    }));
  }
  return next;
}

const stemOf = (name: string) => name.replace(/\.[^.]+$/, "").trim() || "sheet";

/**
 * The frames cut from each image, by its id: the images in the folder beside it that's named
 * after it, as cutting names them ("hero", or "hero 2" when that was taken).
 */
export function cutsBySheet(project: Project): Map<string, Asset[]> {
  const images = assetsOf(project).filter(isImage);
  const out = new Map<string, Asset[]>();
  for (const sheet of images) {
    const stem = stemOf(sheet.name);
    const stems = new Set(
      images.filter((a) => a.folder === sheet.folder).map((a) => stemOf(a.name)),
    );
    const folders = foldersOf(project).filter((f) => {
      if (f.parent !== sheet.folder) return false;
      if (f.name === stem) return true;
      const n = f.name.startsWith(`${stem} `) ? f.name.slice(stem.length + 1) : "";
      return /^\d+$/.test(n) && Number(n) >= 2 && !stems.has(f.name);
    });
    const cuts = images
      .filter((a) => folders.some((f) => f.id === a.folder))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (cuts.length) out.set(sheet.id, cuts);
  }
  return out;
}

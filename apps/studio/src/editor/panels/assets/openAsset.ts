import { createRequest } from "../../../extensions/requests.ts";
import { findAsset, isImage, isSound } from "../../../project/assets.ts";
import { addFromBackpack } from "../../../project/backpackNodes.ts";
import { getBackpack, isNodeItem } from "../../../project/backpackStore.ts";
import { findFolder } from "../../../project/folders.ts";
import { findFile, isPrefab, locateNode } from "../../../project/model.ts";
import { store } from "../../../project/store.ts";
import { openScene } from "../../scene/prefabMode.ts";
import { openScript } from "../../shell/dock/dock.ts";
import { openImage, openPreview } from "../preview.ts";
import type { AssetsContext } from "./assetsContext.ts";
import { BACKPACK } from "./places.ts";

/** The sound the panel plays in a dialog. */
export const previewedSound = createRequest<string | null>(null);

/** What a double-click and Enter do; `byKey` opens a scene without leaving the panel's keys. */
export function openAsset(
  { go, counts, place }: Pick<AssetsContext, "go" | "counts" | "place">,
  id: string,
  byKey = false,
) {
  const { project, selectedId } = store.state;
  const scene = project.scenes.find((s) => s.id === id);
  const asset = findAsset(project, id);
  const packed = getBackpack().find((item) => item.id === id);
  if (id === BACKPACK || findFolder(project, id)) go(id);
  else if (scene) {
    const prefab = isPrefab(project, scene);
    if (counts.get(id) && place !== id && !prefab) go(id);
    else openScene(id, byKey && !prefab);
  } else if (packed) {
    const under = locateNode(project, selectedId)?.node.id;
    if (isNodeItem(packed)) void addFromBackpack(id, under);
  } else if (!asset) openScript(id);
  else if (isImage(asset)) openImage(id);
  else if (isSound(asset)) previewedSound.set(id);
  else openPreview({ kind: "asset", id });
}

/** Whether it has a menu and a name of its own, which the Backpack's folder and a node's script don't. */
export const hasMenu = (id: string) => {
  const { project } = store.state;
  return !!(
    findFolder(project, id) ??
    project.scenes.find((s) => s.id === id) ??
    findAsset(project, id) ??
    findFile(project, id) ??
    getBackpack().find((item) => item.id === id)
  );
};

import { useEffect, useRef } from "react";
import { assetsOf, findAsset, isImage } from "../../../project/assets.ts";
import { type Asset, type Project } from "../../../project/model.ts";
import { store, useStudio } from "../../../project/store.ts";
import { selectInAssets } from "../../scene/sceneMenu.ts";
import { slicerImage } from "../slicer/slicerTarget.ts";
import { imageOfNode } from "./nodeImage.ts";

/**
 * An edit saves the picture under a new id, in the same place in the list with the same name;
 * Undo brings the old id back. Following the place keeps the editor on the same picture.
 */
function follow(project: Project, last: { id: string; index: number; name: string } | null) {
  if (!last) return undefined;
  const assets = assetsOf(project);
  const same = assets.find((a) => a.id === last.id);
  if (same) return same;
  const there = assets[last.index];
  return there &&
    isImage(there) &&
    there.name.replace(/\.\w+$/, "") === last.name.replace(/\.\w+$/, "")
    ? there
    : undefined;
}

/** The image the Slicer and Sprite Editor show: the last picked in Assets or the Explorer, or the selected node's. */
export function usePickedImage(): Asset | undefined {
  const project = useStudio((s) => s.project);
  const selectedId = useStudio((s) => s.selectedId);
  const picked = slicerImage.useValue();

  const tracked = useRef<{ id: string; index: number; name: string } | null>(null);
  // Selecting a node shows its picture, or nothing when it has none. With nothing selected, as when
  // a spawned copy goes, the picture stays.
  const lastSelected = useRef(selectedId);
  useEffect(() => {
    if (lastSelected.current === selectedId) return;
    lastSelected.current = selectedId;
    if (!selectedId) return slicerImage.set(slicerImage.get() ?? tracked.current?.id ?? null);
    slicerImage.set(imageOfNode(store.state, selectedId) ?? null);
  }, [selectedId]);

  const ofNode = useStudio((s) => imageOfNode(s, s.selectedId));
  const wanted = picked ?? ofNode;
  const direct = wanted ? findAsset(project, wanted) : undefined;
  const asset =
    direct && isImage(direct) ? direct : wanted ? follow(project, tracked.current) : undefined;
  useEffect(() => {
    if (!asset) return;
    tracked.current = {
      id: asset.id,
      index: assetsOf(store.state.project).findIndex((a) => a.id === asset.id),
      name: asset.name,
    };
  });
  return asset;
}

/** Leaves the picture, for the page that picks or makes one. The node goes too, because its picture would come back. */
export function leaveImage() {
  store.deselect();
  slicerImage.set(null);
}

/** Shows this picture in the Sprite Editor and selects it in Assets. */
export function showImage(id: string) {
  slicerImage.set(id);
  selectInAssets(id);
}

export const isSvg = (asset: Asset) => asset.type === "image/svg+xml";

import { ITEM_DRAG_TYPE } from "../../../project/folders.ts";
import { addFromBackpack, BACKPACK_DRAG_TYPE } from "../../../project/backpackNodes.ts";
import { findFile, findStyle } from "../../../project/model.ts";
import { store } from "../../../project/store.ts";

// A scene from Files or Assets is placed (instanced), a script or style file is attached, and a Backpack
// item is added as a copy.
export const isPlaceDrag = (e: React.DragEvent) =>
  e.dataTransfer.types.includes(ITEM_DRAG_TYPE) ||
  e.dataTransfer.types.includes(BACKPACK_DRAG_TYPE);

export function placeDropped(e: React.DragEvent, parentId: string) {
  const item = e.dataTransfer.getData(ITEM_DRAG_TYPE);
  if (item && store.state.project.scenes.some((s) => s.id === item))
    store.placeScene(item, parentId);
  else if (item && findFile(store.state.project, item)) store.attachScript(parentId, item);
  else if (item && findStyle(store.state.project, item)) store.attachStyle(parentId, item);
  const packed = e.dataTransfer.getData(BACKPACK_DRAG_TYPE);
  if (packed) void addFromBackpack(packed, parentId);
}

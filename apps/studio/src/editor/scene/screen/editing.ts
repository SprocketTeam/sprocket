import { droppedAssetId, droppedAssetIds, hasAssetDrag } from "../../../project/assets.ts";
import { store } from "../../../project/store.ts";

// An image or sound from Assets dropped on a node while editing; inner nodes take it first.
export const assetDropHandlers = (id: string) => ({
  onDragOver: (e: React.DragEvent<HTMLElement>) => {
    if (e.defaultPrevented || !hasAssetDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    e.currentTarget.dataset.assetOver = "";
  },
  onDragLeave: (e: React.DragEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null))
      delete e.currentTarget.dataset.assetOver;
  },
  onDrop: (e: React.DragEvent<HTMLElement>) => {
    delete e.currentTarget.dataset.assetOver;
    const assetId = droppedAssetId(e);
    if (e.defaultPrevented || !assetId) return;
    if (store.dropAsset(id, assetId, undefined, droppedAssetIds(e))) e.preventDefault();
  },
});

// While editing, clicks select, so the app's own cursor and text selection stay off.
export function editStyle(style: React.CSSProperties): React.CSSProperties {
  return { ...style, cursor: undefined, userSelect: undefined };
}

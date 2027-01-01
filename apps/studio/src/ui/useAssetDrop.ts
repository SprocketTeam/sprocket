import { useState } from "react";
import { droppedAssetId, droppedAssetIds, hasAssetDrag } from "../project/assets.ts";

/** Lets an element take an asset dragged from Assets. A field inside that takes it first wins. */
export function useAssetDrop(drop: ((assetId: string, ids: string[]) => boolean) | undefined) {
  const [over, setOver] = useState(false);
  if (!drop) return { over: false, dropProps: {} };
  const dropProps = {
    onDragOver: (e: React.DragEvent) => {
      if (!hasAssetDrag(e)) return;
      if (e.defaultPrevented) return setOver(false);
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      setOver(true);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
    },
    onDrop: (e: React.DragEvent) => {
      setOver(false);
      const id = droppedAssetId(e);
      if (e.defaultPrevented || !id) return;
      if (drop(id, droppedAssetIds(e))) e.preventDefault();
    },
  };
  return { over, dropProps };
}
